// Pembaca PowerPoint 97–2003 (.ppt/.pps): slide, bentuk, teks berformat, gambar, latar.
import { esc } from '../util.js';
import { readCFB } from '../lib/cfb.js';
import { rh, walk, readOpt, readBStore, pibImage, customPath } from '../lib/officeart.js';
import { shapeGeometry } from '../lib/dml.js';
import { SPT, LINE_SPT, geomEl } from '../lib/msoshape.js';
import { makeSlideDeck } from './slides.js';

const hex = (r, g, b) => '#' + [r, g, b].map((v) => (v & 255).toString(16).padStart(2, '0')).join('');
const MU = 6; // 576 master unit per inci -> 96 px per inci

export async function render(ctx) {
  ctx.setLoading('Membaca presentasi…');
  const cfb = readCFB(ctx.u8);
  const ppd = cfb.read('PowerPoint Document');
  if (!ppd) {
    if (cfb.has('PP40') || cfb.has('PP97_DUALSTORAGE')) throw Object.assign(new Error('Ini presentasi PowerPoint versi sangat lama (95 atau sebelumnya) yang belum didukung.'), { userFacing: true });
    throw new Error('Bagian "PowerPoint Document" tidak ditemukan.');
  }
  const pics = cfb.read('Pictures');
  const dv = new DataView(ppd.buffer, ppd.byteOffset, ppd.byteLength);
  const u16 = (o) => (o + 2 <= ppd.length ? dv.getUint16(o, true) : 0);
  const u32 = (o) => (o + 4 <= ppd.length ? dv.getUint32(o, true) : 0);
  const i16 = (o) => (o + 2 <= ppd.length ? dv.getInt16(o, true) : 0);
  const i32 = (o) => (o + 4 <= ppd.length ? dv.getInt32(o, true) : 0);

  // ---- Current User -> UserEditAtom -> persist directory
  const persist = new Map();
  let docRef = 1;
  try {
    const cu = cfb.read('Current User');
    let edit = -1;
    if (cu && cu.length >= 20) {
      const cdv = new DataView(cu.buffer, cu.byteOffset, cu.byteLength);
      const token = cdv.getUint32(12, true);
      if (token === 0xf3d1c4df) throw Object.assign(new Error('Presentasi ini dilindungi kata sandi, jadi isinya terenkripsi dan tidak bisa dibuka di sini.'), { userFacing: true });
      edit = cdv.getUint32(16, true);
    }
    const edits = [];
    let guard = 0;
    while (edit >= 0 && edit + 8 < ppd.length && guard++ < 1000) {
      const r = rh(ppd, edit);
      if (!r || r.type !== 0x0ff5) break;
      edits.push(r.body);
      if (r.len >= 32 && u32(r.body + 28)) throw Object.assign(new Error('Presentasi ini dilindungi kata sandi, jadi isinya terenkripsi dan tidak bisa dibuka di sini.'), { userFacing: true });
      const last = u32(r.body + 8);
      if (!last || last >= edit) break;
      edit = last;
    }
    if (!edits.length) throw new Error('no edit');
    docRef = u32(edits[0] + 16);
    for (let k = edits.length - 1; k >= 0; k--) {
      const pdOff = u32(edits[k] + 12);
      const pr = rh(ppd, pdOff);
      if (!pr || pr.type !== 0x1772) continue;
      let q = pr.body;
      const end = pr.body + pr.len;
      while (q + 4 <= end) {
        const v = u32(q);
        const start = v & 0xfffff, cnt = v >>> 20;
        q += 4;
        for (let i = 0; i < cnt && q + 4 <= end; i++, q += 4) persist.set(start + i, u32(q));
      }
    }
  } catch (e) {
    if (e.userFacing) throw e;
    // cadangan: pindai record level atas
    let q = 0;
    let id = 1;
    while (q + 8 <= ppd.length) {
      const r = rh(ppd, q);
      if (!r) break;
      if (r.type === 0x03e8) docRef = id;
      persist.set(id++, q);
      q = r.body + r.len;
    }
  }

  const docOff = persist.get(docRef);
  let doc = docOff != null ? rh(ppd, docOff) : null;
  if (!doc || doc.type !== 0x03e8) {
    // cari DocumentContainer secara langsung
    doc = null;
    walk(ppd, 0, ppd.length, (r) => { if (r.type === 0x03e8) { doc = r; return true; } return r.ver === 0xf; });
  }
  if (!doc) throw new Error('Struktur presentasi tidak dikenali.');
  const docEnd = doc.body + doc.len;

  // ---- ukuran slide, font, daftar slide, gambar
  let W = 960, H = 720;
  const fonts = [];
  const slideList = [];
  const masterList = [];
  let bstore = [];
  let dggRange = null;
  for (let q = doc.body; q + 8 <= docEnd;) {
    const r = rh(ppd, q);
    if (!r) break;
    if (r.type === 0x03e9) { W = i32(r.body) / MU; H = i32(r.body + 4) / MU; }
    else if (r.type === 0x03f2) {
      walk(ppd, r.body, r.body + r.len, (c) => {
        if (c.type === 0x0fb7) { let s = ''; for (let k = 0; k < 32; k++) { const ch = u16(c.body + k * 2); if (!ch) break; s += String.fromCharCode(ch); } fonts.push(s); }
        return false;
      });
    } else if (r.type === 0x0ff0) {
      const target = r.inst === 0 ? slideList : r.inst === 1 ? masterList : null;
      if (target) {
        let cur = null;
        let txt = null;
        for (let p = r.body; p + 8 <= r.body + r.len;) {
          const c = rh(ppd, p);
          if (!c) break;
          if (c.type === 0x03f3) { cur = { ref: u32(c.body), slideId: u32(c.body + 12), texts: [] }; target.push(cur); }
          else if (cur && c.type === 0x0f9f) { txt = { type: u32(c.body), text: '', style: null }; cur.texts.push(txt); }
          else if (cur && txt && c.type === 0x0fa0) txt.text = utf16(c.body, c.len);
          else if (cur && txt && c.type === 0x0fa8) txt.text = latin(c.body, c.len);
          else if (cur && txt && c.type === 0x0fa1) txt.style = { off: c.body, len: c.len };
          p = c.body + c.len;
        }
      }
    } else if (r.type === 0x040b) {
      walk(ppd, r.body, r.body + r.len, (c) => { if (c.type === 0xf000) { dggRange = [c.off, c.body + c.len]; return true; } return false; });
    }
    q = r.body + r.len;
  }
  if (dggRange) bstore = readBStore(ppd, dggRange[0], dggRange[1]);
  if (!(W > 50 && W < 5000)) W = 960;
  if (!(H > 50 && H < 5000)) H = 720;

  function utf16(off, len) { let s = ''; for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(u16(off + k)); return s; }
  function latin(off, len) { let s = ''; for (let k = 0; k < len; k++) s += String.fromCharCode(ppd[off + k]); return s; }

  // ---- gaya teks (TextPF/TextCF exception)
  function readCF(p, end) {
    const m = u32(p); p += 4;
    const cf = {};
    if (m & 0x3eb7) { const fs = u16(p); p += 2; if (m & 0x3c00) cf.pp9 = (fs >> 10) & 15; if (m & 1) cf.b = !!(fs & 1); if (m & 2) cf.i = !!(fs & 2); if (m & 4) cf.u = !!(fs & 4); if (m & 0x10) cf.shadow = !!(fs & 0x10); }
    if (m & 0x10000) { cf.font = u16(p); p += 2; }
    if (m & 0x200000) p += 2;
    if (m & 0x400000) p += 2;
    if (m & 0x800000) { cf.symFont = u16(p); p += 2; }
    if (m & 0x20000) { cf.size = u16(p); p += 2; }
    if (m & 0x40000) { cf.color = [ppd[p], ppd[p + 1], ppd[p + 2], ppd[p + 3]]; p += 4; }
    if (m & 0x80000) { cf.pos = i16(p); p += 2; }
    if (m & 0x100000) p += 4;
    if (m & 0x1000000) p += 2;
    if (m & 0x2000000) p += 2;
    if (m & 0x4000000) p += 4;
    return { cf, p: Math.min(p, end) };
  }
  function readPF(p, end) {
    const m = u32(p); p += 4;
    const pf = {};
    if (m & 0xf) { const f = u16(p); p += 2; if (m & 1) pf.bullet = !!(f & 1); if (m & 2) pf.bulletHasFont = !!(f & 2); if (m & 4) pf.bulletHasColor = !!(f & 4); if (m & 8) pf.bulletHasSize = !!(f & 8); }
    if (m & 0x80) { pf.bulletChar = u16(p); p += 2; }
    if (m & 0x10) { pf.bulletFont = u16(p); p += 2; }
    if (m & 0x40) { pf.bulletSize = i16(p); p += 2; }
    if (m & 0x20) { pf.bulletColor = [ppd[p], ppd[p + 1], ppd[p + 2], ppd[p + 3]]; p += 4; }
    if (m & 0x800) { pf.align = u16(p); p += 2; }
    if (m & 0x1000) { pf.line = i16(p); p += 2; }
    if (m & 0x2000) { pf.before = i16(p); p += 2; }
    if (m & 0x4000) { pf.after = i16(p); p += 2; }
    if (m & 0x100) { pf.left = i16(p); p += 2; }
    if (m & 0x400) { pf.indent = i16(p); p += 2; }
    if (m & 0x8000) p += 2;
    if (m & 0x100000) { const n = u16(p); p += 2 + n * 4; }
    if (m & 0x10000) p += 2;
    if (m & 0xe0000) p += 2;
    if (m & 0x200000) p += 2;
    return { pf, p: Math.min(p, end) };
  }
  function readStyleProps(st, textLen) {
    // -> {paras:[{count, level, pf}], chars:[{count, cf}]}
    const out = { paras: [], chars: [] };
    if (!st) return out;
    let p = st.off;
    const end = st.off + st.len;
    let covered = 0;
    while (p + 6 <= end && covered <= textLen) {
      const count = u32(p), level = u16(p + 4);
      const r = readPF(p + 6, end);
      out.paras.push({ count, level, pf: r.pf });
      covered += count;
      p = r.p;
      if (!count) break;
    }
    covered = 0;
    while (p + 4 <= end && covered <= textLen) {
      const count = u32(p);
      const r = readCF(p + 4, end);
      out.chars.push({ count, cf: r.cf });
      covered += count;
      p = r.p;
      if (!count) break;
    }
    return out;
  }
  function readMasterStyles(off, end) {
    // TextMasterStyleAtom per tipe teks -> [level] {pf, cf}
    const styles = {};
    walk(ppd, off, end, (r) => {
      if (r.type === 0x0fa3) {
        const lv = [];
        let p = r.body;
        const e = r.body + r.len;
        const n = u16(p); p += 2;
        for (let i = 0; i < n && p < e; i++) {
          if (r.inst >= 5) p += 2;
          const a = readPF(p, e); p = a.p;
          const b = readCF(p, e); p = b.p;
          lv.push({ pf: a.pf, cf: b.cf });
        }
        styles[r.inst] = lv;
      }
      return false;
    });
    return styles;
  }

  // ---- slide & master container
  const masterById = new Map();
  for (const m of masterList) masterById.set(m.slideId, m);
  const masterCache = new Map();
  function containerOf(ref) {
    const off = persist.get(ref);
    if (off == null) return null;
    const r = rh(ppd, off);
    return r && (r.type === 0x03ee || r.type === 0x03f8 || r.type === 0x0ff0 || r.type === 0x03f0) ? r : null;
  }
  function slideInfo(r) {
    // SlideAtom, skema warna, gambar (drawing)
    const info = { masterId: 0, flags: 0, scheme: null, drawing: null, styles: null, hidden: false };
    for (let p = r.body; p + 8 <= r.body + r.len;) {
      const c = rh(ppd, p);
      if (!c) break;
      if (c.type === 0x03ef) { info.masterId = u32(c.body + 12); info.flags = u16(c.body + 20); }
      else if (c.type === 0x07f0 && (c.inst === 1 || !info.scheme)) { info.scheme = []; for (let k = 0; k < 8; k++) info.scheme.push(hex(ppd[c.body + k * 4], ppd[c.body + k * 4 + 1], ppd[c.body + k * 4 + 2])); }
      else if (c.type === 0x040c) info.drawing = c;
      else if (c.type === 0x03f0) { /* SlideShowSlideInfoAtom */ }
      p = c.body + c.len;
    }
    if (r.type === 0x03f8) info.styles = readMasterStyles(r.body, r.body + r.len);
    return info;
  }
  function masterOf(id) {
    if (masterCache.has(id)) return masterCache.get(id);
    let m = null;
    const e = masterById.get(id);
    const r = e ? containerOf(e.ref) : null;
    if (r) {
      m = slideInfo(r);
      m.r = r;
      // master judul (0x03EE dengan master lain) -> warisi gaya dari master utama
      if (r.type === 0x03ee && m.masterId && m.masterId !== id) {
        const base = masterOf(m.masterId);
        if (base) { if (!m.styles) m.styles = base.styles; if (!m.scheme) m.scheme = base.scheme; m.base = base; }
      }
    }
    masterCache.set(id, m);
    return m;
  }

  // ---- warna OfficeArt
  function artColor(v, scheme, def, refs) {
    if (v == null) return def;
    const r = v & 255, g = (v >>> 8) & 255, b = (v >>> 16) & 255, f = (v >>> 24) & 255;
    if (f & 0x08) return (scheme && scheme[r]) || def;
    if (f & 0x10) {
      // warna turunan (mis. isi digelapkan/dicerahkan)
      const src = refs && (r === 0xf0 || r === 0xf7 || r === 0xf4 ? refs.fill : r === 0xf1 || r === 0xf2 ? refs.line || refs.fill : r === 0xf5 ? refs.back : null);
      if (!src || !/^#[0-9a-f]{6}$/i.test(src)) return def;
      let c = [1, 3, 5].map((k) => parseInt(src.substr(k, 2), 16));
      const proc = g & 0x0f;
      if (proc === 1) c = c.map((x) => Math.round((x * b) / 255));
      else if (proc === 2) c = c.map((x) => Math.round(x + ((255 - x) * (255 - b)) / 255));
      else if (proc === 3) c = c.map((x) => Math.min(255, x + b));
      else if (proc === 4) c = c.map((x) => Math.max(0, x - b));
      else if (proc === 5) c = c.map((x) => Math.max(0, b - x));
      if (g & 0x20) c = c.map((x) => 255 - x);
      return hex(c[0], c[1], c[2]);
    }
    return hex(r, g, b);
  }
  // gradasi OfficeArt -> {stops:[[warna, posisi]], ang (derajat, 0 = ke kanan, 90 = ke bawah), radial}
  function artGradient(o, scheme, fore, type) {
    const back = artColor(o.get(0x0183), scheme, '#ffffff', { fill: fore });
    let cols = [back, fore], fr = [0, 1];
    const arr = o.get(0x0197);
    if (arr && arr.complex && arr.complex.length >= 6) {
      const d = arr.complex, n = d[0] | (d[1] << 8), cb = d[4] | (d[5] << 8) || 8;
      const dd = new DataView(d.buffer, d.byteOffset, d.byteLength);
      const c2 = [], f2 = [];
      for (let k = 0; k < n && 6 + k * cb + 8 <= d.length; k++) {
        c2.push(artColor(dd.getUint32(6 + k * cb, true), scheme, fore, { fill: fore, back }));
        f2.push(dd.getInt32(6 + k * cb + 4, true) / 65536);
      }
      if (c2.length >= 2) { cols = c2; fr = f2; }
    }
    let focus = (o.get(0x018c) | 0) || 0;
    if (focus === 100 || focus === -100) cols = cols.slice().reverse();
    else if (focus) {
      if (focus < 0) focus += 100;
      const rc = cols.slice(1).reverse(), rf = [];
      for (let k = fr.length - 2; k >= 0; k--) rf.push(1 - (fr[k] * focus) / 100);
      fr = fr.map((x) => (x * focus) / 100).concat(rf);
      cols = rc.concat(cols);
    }
    const ang = 90 - (o.has(0x018b) ? (o.get(0x018b) | 0) / 65536 : 0);
    return { stops: cols.map((c, k) => [c, Math.max(0, Math.min(1, fr[k] != null ? fr[k] : k / (cols.length - 1)))]), ang, radial: type === 5 || type === 6 || type === 8 };
  }
  function gradSvg(id, g) {
    const st = g.stops.map(([c, p]) => `<stop offset="${p.toFixed(3)}" stop-color="${c}"/>`).join('');
    if (g.radial) return `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.7">${st}</radialGradient>`;
    const a = (g.ang * Math.PI) / 180;
    return `<linearGradient id="${id}" x1="${(0.5 - Math.cos(a) / 2).toFixed(3)}" y1="${(0.5 - Math.sin(a) / 2).toFixed(3)}" x2="${(0.5 + Math.cos(a) / 2).toFixed(3)}" y2="${(0.5 + Math.sin(a) / 2).toFixed(3)}">${st}</linearGradient>`;
  }
  function gradCss(g) {
    const st = g.stops.map(([c, p]) => `${c} ${(p * 100).toFixed(1)}%`).join(',');
    return g.radial ? `radial-gradient(circle,${st})` : `linear-gradient(${(g.ang + 90).toFixed(1)}deg,${st})`;
  }
  function cfColor(c, scheme) {
    if (!c) return null;
    if (c[3] === 0xfe) return hex(c[0], c[1], c[2]);
    if (c[3] < 8 && scheme) return scheme[c[3]];
    return null;
  }

  // ---- teks
  const DEF_SIZE = { 0: [44], 6: [44], 1: [32, 28, 24, 20, 20], 5: [32, 28, 24, 20, 20], 7: [28, 24, 20, 18, 18], 8: [24, 20, 18, 16, 16], 4: [18], 2: [12] };
  function textHtml(text, type, style, S, extra) {
    extra = extra || {};
    if (extra.slideNo && extra.slideNo.length) { const a = text.split(''); for (const q of extra.slideNo) if (q >= 0 && q < a.length) a[q] = '\ue000'; text = a.join(''); }
    const scheme = S.scheme;
    const mst = (S.master && S.master.styles) || {};
    const typeKey = type in DEF_SIZE ? type : 4;
    // tipe 5-8 mewarisi gaya judul/isi
    const parent = { 5: 1, 6: 0, 7: 1, 8: 1 }[typeKey];
    // level master hanya menyimpan perbedaan dari level sebelumnya
    const chain = (arr) => {
      const out = [];
      let prev = { pf: {}, cf: {} };
      for (let l = 0; l < 5; l++) {
        const x = arr && arr[l];
        if (x) prev = { pf: Object.assign({}, prev.pf, x.pf), cf: Object.assign({}, prev.cf, x.cf) };
        out.push(prev);
      }
      return out;
    };
    const own = chain(mst[typeKey]), par = parent != null ? chain(mst[parent]) : null;
    const base = own.map((o, l) => (par ? { pf: Object.assign({}, par[l].pf, o.pf), cf: Object.assign({}, par[l].cf, o.cf) } : o));
    const sp = readStyleProps(style, text.length);
    const paras = text.split(/\r/);
    let pi = 0, piLeft = sp.paras.length ? sp.paras[0].count : Infinity;
    let ci = 0, ciLeft = sp.chars.length ? sp.chars[0].count : Infinity;
    let out = '';
    let pos = 0;
    const counters = [];
    paras.forEach((para, idx) => {
      const prun = sp.paras[pi] || { level: 0, pf: {} };
      const level = Math.min(4, prun.level || 0);
      const mlv = base[level] || base[0] || { pf: {}, cf: {} };
      const pf = Object.assign({}, mlv.pf, prun.pf);
      const defSize = (DEF_SIZE[typeKey] || DEF_SIZE[1])[Math.min(level, (DEF_SIZE[typeKey] || DEF_SIZE[1]).length - 1)];
      let spans = '';
      let firstSize = null, firstCf = null;
      // karakter dalam paragraf (+1 untuk \r)
      let k = 0;
      while (k < para.length) {
        const run = sp.chars[ci] || { cf: {} };
        const take = Math.max(1, Math.min(para.length - k, ciLeft === Infinity ? para.length - k : ciLeft));
        const piece = para.substr(k, take);
        const cf = Object.assign({}, mlv.cf, run.cf);
        if (!firstCf) firstCf = run.cf;
        const size = cf.size || defSize;
        if (firstSize == null) firstSize = size;
        let st = `font-size:${(size * 4 / 3).toFixed(1)}px;`;
        if (cf.b) st += 'font-weight:bold;';
        if (cf.i) st += 'font-style:italic;';
        if (cf.u) st += 'text-decoration:underline;';
        const col = cfColor(cf.color, scheme) || (scheme ? (type === 0 || type === 6 ? scheme[3] : scheme[1]) : '#000');
        st += `color:${col};`;
        const fname = fonts[cf.font != null ? cf.font : 0];
        if (fname && !/symbol|wingdings/i.test(fname)) st += `font-family:'${fname.replace(/['"<>;]/g, '')}',Roboto,Arial,sans-serif;`;
        if (cf.pos) st += `vertical-align:${cf.pos > 0 ? 'super' : 'sub'};font-size:${(size * 4 / 3 * 0.65).toFixed(1)}px;`;
        if (cf.shadow) st += 'text-shadow:1px 1px 1px rgba(0,0,0,.35);';
        spans += `<span style="${st}">${esc(piece.replace(/\x0b/g, '\n')).replace(/\ue000/g, S.slideNo || '')}</span>`;
        k += take;
        ciLeft -= take;
        while (ciLeft <= 0 && ci < sp.chars.length - 1) { ci++; ciLeft += sp.chars[ci].count; }
      }
      // \r ikut dihitung di run karakter & paragraf
      ciLeft -= 1;
      while (ciLeft <= 0 && ci < sp.chars.length - 1) { ci++; ciLeft += sp.chars[ci].count; }
      pos += para.length + 1;
      piLeft -= para.length + 1;
      while (piLeft <= 0 && pi < sp.paras.length - 1) { pi++; piLeft += sp.paras[pi].count; }
      if (idx === paras.length - 1 && !para && paras.length > 1) return;
      const fsz = (firstSize || defSize) * 4 / 3;
      let bullet = '';
      const left = (pf.left || 0) / MU;
      if (pf.bullet && para.trim()) {
        let ch = '•';
        if (pf.bulletChar) {
          const c = String.fromCharCode(pf.bulletChar);
          const bf = fonts[pf.bulletFont] || '';
          ch = /wingdings|symbol/i.test(bf) ? ({ '§': '▪', 'Ø': '➢', 'ü': '✓', 'l': '●', 'n': '■', 'q': '❑', 'v': '❖', '·': '•', '¨': '□', 'à': '→', '': '▪', '': '➢', '': '✓', '': '●', '': '■', '': '❑', '': '❖', '': '•' }[c] || '•') : c;
        }
        // penomoran otomatis (ekstensi PowerPoint 2000+)
        const p9 = extra.p9 ? extra.p9[firstCf && firstCf.pp9 != null ? firstCf.pp9 : level] : null;
        if (p9 && (p9.hasAuto || p9.scheme != null)) {
          const sch = p9.scheme != null ? p9.scheme : 3;
          const prev = counters[level];
          const nnum = prev && prev.sch === sch ? prev.n + 1 : p9.start || 1;
          counters[level] = { sch, n: nnum, idx };
          ch = autoNum(nnum, sch);
        }
        const bcol = pf.bulletHasColor && pf.bulletColor ? cfColor(pf.bulletColor, scheme) : null;
        const bsz = pf.bulletHasSize && pf.bulletSize > 0 ? fsz * pf.bulletSize / 100 : fsz;
        const bw = Math.max(left - ((pf.indent || 0) / MU), bsz * (ch.length > 1 ? 0.6 * ch.length + 0.5 : 0.9));
        bullet = `<span style="display:inline-block;min-width:${bw.toFixed(1)}px;text-indent:0;font-size:${bsz.toFixed(1)}px;${bcol ? 'color:' + bcol + ';' : ''}">${esc(ch)}</span>`;
      }
      if (para.trim()) {
        if (!(counters[level] && counters[level].idx === idx)) counters[level] = null;
        for (let l = level + 1; l < 5; l++) counters[l] = null;
      }
      const align = ['left', 'center', 'right', 'justify', 'left', 'justify'][pf.align || 0] || 'left';
      let lh = 'line-height:1.2;';
      if (pf.line > 0) lh = `line-height:${(1.2 * pf.line / 100).toFixed(2)};`;
      else if (pf.line < 0) lh = `line-height:${(-pf.line / MU).toFixed(1)}px;`;
      const spc = (v) => (v > 0 ? (v / 100) * fsz * 1.2 : v < 0 ? -v / MU : 0);
      const mt = idx === 0 ? 0 : spc(pf.before || 0), mb = spc(pf.after || 0);
      out += `<p style="font-size:${fsz.toFixed(1)}px;${lh}text-align:${align};padding-left:${(bullet ? (pf.indent || 0) / MU : left).toFixed(1)}px;${bullet ? '' : `text-indent:${Math.max(-left, ((pf.indent || 0) - (pf.left || 0)) / MU).toFixed(1)}px;`}${mt ? `margin-top:${mt.toFixed(1)}px;` : ''}${mb ? `margin-bottom:${mb.toFixed(1)}px;` : ''}">${bullet}${spans || '​'}</p>`;
    });
    return out;
  }

  function autoNum(n, sch) {
    const alpha = (k) => { let r = ''; while (k > 0) { k--; r = String.fromCharCode(97 + (k % 26)) + r; k = Math.floor(k / 26); } return r; };
    const roman = (k) => { const t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let r = ''; for (const [v, c] of t) while (k >= v) { r += c; k -= v; } return r; };
    const a = alpha(n), A = a.toUpperCase(), r = roman(n), R = r.toUpperCase();
    return [a + '.', A + '.', n + ')', n + '.', '(' + r + ')', r + ')', r + '.', R + '.', '(' + a + ')', a + ')', '(' + A + ')', A + ')', '(' + n + ')', '' + n, '(' + R + ')', R + ')'][sch] || n + '.';
  }
  function readProp9(cd) {
    let res = null;
    if (!cd) return null;
    const cb = (r) => {
      if (r.type === 0x0fac) {
        res = [];
        let i = r.body;
        const e = r.body + r.len;
        while (i + 4 <= e && res.length < 64) {
          const m3 = ppd[i + 2], m4 = ppd[i + 3];
          let k = i + 4;
          const it = {};
          if (m3 & 0x80) { it.blip = i16(k); k += 2; }
          if (m4 & 2) { it.hasAuto = i16(k); k += 2; }
          if (m4 & 1) { it.scheme = u16(k); it.start = i16(k + 2); k += 4; }
          res.push(it);
          i = k;
          if (i + 4 >= e) break;
          i += 4;
          if (i + 4 >= e) break;
          const si = u32(i);
          i += 4;
          if (si & 0x40) i += 2;
          if (i + 4 >= e) break;
        }
        return true;
      }
      if (r.type === 0x138b && r.ver !== 0xf) return walk(ppd, r.body, r.body + r.len, cb);
      return false;
    };
    walk(ppd, cd.body, cd.body + cd.len, cb);
    return res;
  }

  // ---- bentuk
  function spProps(sp) {
    let fsp = null, anchor = null, child = null, textbox = null, ph = null, cd = null;
    const opt = new Map();
    for (let p = sp.body; p + 8 <= sp.body + sp.len;) {
      const c = rh(ppd, p);
      if (!c) break;
      if (c.type === 0xf00a) fsp = { spid: u32(c.body), flags: u32(c.body + 4), spt: c.inst };
      else if (c.type === 0xf00b || c.type === 0xf122) { for (const [k, v] of readOpt(ppd, c)) opt.set(k, v); }
      else if (c.type === 0xf010) {
        if (c.len >= 16) anchor = [i32(c.body), i32(c.body + 4), i32(c.body + 8), i32(c.body + 12)];
        else anchor = [i16(c.body), i16(c.body + 2), i16(c.body + 4), i16(c.body + 6)];
      } else if (c.type === 0xf00f) child = [i32(c.body), i32(c.body + 4), i32(c.body + 8), i32(c.body + 12)];
      else if (c.type === 0xf00d) textbox = c;
      else if (c.type === 0xf011) {
        cd = c;
        walk(ppd, c.body, c.body + c.len, (d) => { if (d.type === 0x0bc3) ph = { pos: i32(d.body), type: ppd[d.body + 4] }; return false; });
      }
      p = c.body + c.len;
    }
    return { fsp, opt, anchor, child, textbox, ph, cd };
  }
  // placeholder di master: tipe -> {opt, anchor}
  const phCache = new Map();
  function masterPhs(m) {
    if (!m || !m.drawing) return new Map();
    if (phCache.has(m)) return phCache.get(m);
    const out = new Map();
    walk(ppd, m.drawing.body, m.drawing.body + m.drawing.len, (r) => {
      if (r.type === 0xf004) {
        const pr = spProps(r);
        if (pr.ph && !out.has(pr.ph.type)) out.set(pr.ph.type, pr);
      }
      return false;
    });
    phCache.set(m, out);
    return out;
  }
  function phInherit(ph, S) {
    const t = ph.type;
    const want = t === 0x0d || t === 0x11 ? [1] : t === 0x0f ? [3, 1] : t === 0x10 ? [4, 2] : t >= 0x0e && t <= 0x1a ? [2] : [t];
    for (const m of [S.master, S.master && S.master.base]) {
      if (!m) continue;
      const map = masterPhs(m);
      for (const w of want) if (map.has(w)) return map.get(w);
    }
    return null;
  }
  const inheritable = (k) => (k >= 0x80 && k < 0xc0) || (k >= 0x180 && k < 0x200);

  async function shapeHtml(sp, S, T) {
    // sp: record SpContainer; T: {sx, sy, ox, oy} untuk anak grup
    let { fsp, opt, anchor, child, textbox, ph, cd } = spProps(sp);
    let outlineRef = -1;
    if (ph && !S.isMaster) {
      const base = phInherit(ph, S);
      if (base) {
        const merged = new Map();
        for (const [k, v] of base.opt) if (inheritable(k)) merged.set(k, v);
        for (const [k, v] of opt) merged.set(k, v);
        opt = merged;
        if (!anchor && !child && base.anchor) anchor = base.anchor;
      }
    }
    if (!fsp) return '';
    if (fsp.flags & 0x0400) return ''; // latar
    if (S.isMaster && ph) return '';
    const bool = opt.get(0x03bf);
    if (typeof bool === 'number' && (bool & 0x20000) && (bool & 0x2)) return ''; // tersembunyi
    const box = rectOf(child, anchor, T);
    if (!box) return '';
    let { x, y, w, hh } = box;
    const rotV = opt.get(0x0004);
    let rot = typeof rotV === 'number' ? (rotV | 0) / 65536 : 0;
    const flipH = !!(fsp.flags & 0x40), flipV = !!(fsp.flags & 0x80);
    // rotasi 45-135 / 225-315: anchor disimpan tertukar
    const nr = ((rot % 360) + 360) % 360;
    if ((nr >= 45 && nr < 135) || (nr >= 225 && nr < 315)) { const cx = x + w / 2, cy = y + hh / 2; [w, hh] = [hh, w]; x = cx - w / 2; y = cy - hh / 2; }
    let html = '';
    const scheme = S.scheme;
    const pos = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${Math.max(0, w).toFixed(1)}px;height:${Math.max(0, hh).toFixed(1)}px;${rot ? `transform:rotate(${rot.toFixed(1)}deg);` : ''}`;

    // gambar
    const pib = opt.get(0x0104);
    if (typeof pib === 'number' && pib > 0) {
      const img = await pibImage(bstore, pib, ppd, pics);
      if (img && img.url) {
        const ct = fx(opt.get(0x0100)), cb = fx(opt.get(0x0101)), cl = fx(opt.get(0x0102)), cr = fx(opt.get(0x0103));
        const fw = 1 - cl - cr, fh = 1 - ct - cb;
        const iw = fw > 0.01 ? w / fw : w, ih = fh > 0.01 ? hh / fh : hh;
        const flip = flipH || flipV ? `transform:scale(${flipH ? -1 : 1},${flipV ? -1 : 1});` : '';
        html += `<div style="position:absolute;inset:0;overflow:hidden;${flip}"><img src="${img.url}" loading="lazy" style="position:absolute;left:${(-cl * iw).toFixed(1)}px;top:${(-ct * ih).toFixed(1)}px;width:${iw.toFixed(1)}px;height:${ih.toFixed(1)}px;max-width:none"></div>`;
      } else if (!S.isMaster) html += `<div class="sl-ph" style="font-size:${Math.max(9, Math.min(16, Math.min(w, hh) / 8)).toFixed(0)}px">${img && img.bad ? 'Gambar vektor (EMF/WMF)' : 'Gambar'}</div>`;
    } else {
      // geometri
      const custom = (fsp.spt === 0 || !SPT[fsp.spt]) && opt.get(0x0145) ? customPath(opt, Math.max(1, w), Math.max(1, hh)) : null;
      const prst = custom ? null : SPT[fsp.spt];
      const fillBool = opt.get(0x01bf), lineBool = opt.get(0x01ff);
      let filled = !ph && fsp.spt !== 202 && (fsp.spt !== 0 || !!custom) && !LINE_SPT.has(fsp.spt);
      if (typeof fillBool === 'number' && (fillBool & 0x100000 || !(fillBool >>> 16))) filled = !!(fillBool & 0x10);
      let lined = !ph && fsp.spt !== 202 && (fsp.spt !== 0 || !!custom);
      if (typeof lineBool === 'number' && (lineBool & 0x80000 || !(lineBool >>> 16))) lined = !!(lineBool & 0x8);
      const fillType = opt.get(0x0180) || 0;
      let fillColor = artColor(opt.get(0x0181), scheme, scheme ? scheme[4] : '#ffffff');
      const fillOp = opt.has(0x0182) ? fx(opt.get(0x0182)) : 1;
      let fillBlipUrl = null;
      if (filled && (fillType === 2 || fillType === 3) && typeof opt.get(0x0186) === 'number') {
        const im = await pibImage(bstore, opt.get(0x0186), ppd, pics);
        if (im && im.url) fillBlipUrl = im.url;
      }
      const lineColor = artColor(opt.get(0x01c0), scheme, scheme ? scheme[1] : '#000000', { fill: fillColor });
      const lw = opt.has(0x01cb) ? Math.max(0.5, opt.get(0x01cb) / 9525) : 1;
      if ((prst || custom) && (filled || lined) && w >= 0 && hh >= 0) {
        const geo = custom ? { paths: [{ d: custom, fill: 'norm', stroke: true }] } : shapeGeometry(geomEl(prst), Math.max(1, w), Math.max(1, hh));
        if (geo) {
          const defs = [];
          let paint = filled ? fillColor : 'none';
          if (filled && fillBlipUrl) {
            defs.push(`<pattern id="pb${fsp.spid}" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${fillBlipUrl}" width="1" height="1" preserveAspectRatio="none"/></pattern>`);
            paint = `url(#pb${fsp.spid})`;
          } else if (filled && fillType >= 4 && fillType <= 8) {
            defs.push(gradSvg('lg' + fsp.spid, artGradient(opt, scheme, fillColor, fillType)));
            paint = `url(#lg${fsp.spid})`;
          }
          const dash = opt.get(0x01ce);
          const da = dash ? ` stroke-dasharray="${[0, '', `${lw * 3} ${lw}`, `${lw} ${lw}`, `${lw * 3} ${lw} ${lw} ${lw}`, `${lw * 3} ${lw} ${lw} ${lw} ${lw} ${lw}`, `${lw} ${lw}`, `${lw * 4} ${lw * 3}`, `${lw * 8} ${lw * 3}`][dash] || `${lw * 3} ${lw * 2}`}"` : '';
          const markerDefs = [];
          let mk = '';
          const head = opt.get(0x01d0), tail = opt.get(0x01d1);
          if (lined && (head || tail)) {
            const mid = 'm' + fsp.spid;
            if (head) { markerDefs.push(`<marker id="${mid}s" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse" fill="${lineColor}"><path d="M0 0L10 5L0 10Z"/></marker>`); mk += ` marker-start="url(#${mid}s)"`; }
            if (tail) { markerDefs.push(`<marker id="${mid}e" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto" fill="${lineColor}"><path d="M0 0L10 5L0 10Z"/></marker>`); mk += ` marker-end="url(#${mid}e)"`; }
          }
          let paths = '';
          for (const g of geo.paths) {
            const f = g.fill === 'none' ? 'none' : paint;
            const s = g.stroke && lined ? ` stroke="${lineColor}" stroke-width="${lw.toFixed(1)}"${da}${mk}` : ' stroke="none"';
            paths += `<path d="${g.d}" fill="${f}"${f !== 'none' && fillOp < 1 ? ` fill-opacity="${fillOp.toFixed(2)}"` : ''}${s}/>`;
          }
          const tf = flipH || flipV ? `transform:scale(${flipH ? -1 : 1},${flipV ? -1 : 1});` : '';
          html += `<svg class="sl-geo" width="${Math.max(1, w).toFixed(1)}" height="${Math.max(1, hh).toFixed(1)}" style="${tf}">${defs.length || markerDefs.length ? '<defs>' + defs.join('') + markerDefs.join('') + '</defs>' : ''}${paths}</svg>`;
        }
      }
    }

    // teks
    let text = null, ttype = 4, style = null;
    const slideNo = [];
    if (textbox) {
      walk(ppd, textbox.body, textbox.body + textbox.len, (c) => {
        if (c.type === 0x0f9f) ttype = u32(c.body);
        else if (c.type === 0x0fa0) text = utf16(c.body, c.len);
        else if (c.type === 0x0fa8) text = latin(c.body, c.len);
        else if (c.type === 0x0fa1) style = { off: c.body, len: c.len };
        else if (c.type === 0x0f9e) outlineRef = i32(c.body);
        else if (c.type === 0x0fd8) slideNo.push(i32(c.body));
        return false;
      });
      if (text == null && outlineRef >= 0 && S.outline && S.outline[outlineRef]) {
        const t = S.outline[outlineRef];
        text = t.text; ttype = t.type; style = t.style;
      }
    }
    if (text && text.replace(/[\r\s]/g, '')) {
      const insL = opt.has(0x0081) ? opt.get(0x0081) / 9525 : 9.6, insT = opt.has(0x0082) ? opt.get(0x0082) / 9525 : 4.8;
      const insR = opt.has(0x0083) ? opt.get(0x0083) / 9525 : 9.6, insB = opt.has(0x0084) ? opt.get(0x0084) / 9525 : 4.8;
      const anc = opt.get(0x0087) || 0;
      const just = [0, 3, 6, 7].includes(anc) ? 'flex-start' : [1, 4, 8].includes(anc) ? 'center' : 'flex-end';
      const wrapNone = opt.get(0x0085) === 2;
      html += `<div class="sl-tb" style="left:0;top:0;width:${Math.max(1, w).toFixed(1)}px;height:${Math.max(1, hh).toFixed(1)}px;padding:${insT.toFixed(1)}px ${insR.toFixed(1)}px ${insB.toFixed(1)}px ${insL.toFixed(1)}px;justify-content:${just};${wrapNone ? 'white-space:pre;' : ''}"><div>${textHtml(text, ttype, style, S, { p9: readProp9(cd), slideNo })}</div></div>`;
      if (ttype === 0 || ttype === 6) S.title = S.title || text.replace(/[\r\x0b]+/g, ' ').trim();
    }
    if (!html) return '';
    return `<div class="sl-sh" style="${pos}">${html}</div>`;
  }
  // posisi bentuk: ChildAnchor, atau ClientAnchor (top, left, right, bottom) — di dalam grup PPT
  // keduanya memakai koordinat grup (FSPGR)
  function rectOf(child, anchor, T) {
    let r = null;
    if (child) r = child;
    else if (anchor) r = [anchor[1], anchor[0], anchor[2], anchor[3]];
    if (!r) return null;
    if (T) return { x: (r[0] - T.ox) * T.sx, y: (r[1] - T.oy) * T.sy, w: (r[2] - r[0]) * T.sx, hh: (r[3] - r[1]) * T.sy };
    return { x: r[0] / MU, y: r[1] / MU, w: (r[2] - r[0]) / MU, hh: (r[3] - r[1]) / MU };
  }
  const fx = (v) => (typeof v === 'number' ? (v | 0) / 65536 : 0);

  async function groupHtml(gr, S, T, depth) {
    // SpgrContainer: anak pertama = bentuk grup itu sendiri
    let out = '';
    let first = true;
    let gT = T;
    let gx = null;
    for (let p = gr.body; p + 8 <= gr.body + gr.len;) {
      const c = rh(ppd, p);
      if (!c) break;
      if (c.type === 0xf004) {
        if (first) {
          // FSPGR (koordinat anak) + anchor grup
          let rect = null, anchor = null, childA = null, gflags = 0, grot = 0;
          walk(ppd, c.body, c.body + c.len, (d) => {
            if (d.type === 0xf00a) gflags = u32(d.body + 4);
            else if (d.type === 0xf00b) { const ro = readOpt(ppd, d).get(0x0004); if (typeof ro === 'number') grot = (ro | 0) / 65536; }
            else if (d.type === 0xf009) rect = [i32(d.body), i32(d.body + 4), i32(d.body + 8), i32(d.body + 12)];
            else if (d.type === 0xf010) anchor = d.len >= 16 ? [i32(d.body), i32(d.body + 4), i32(d.body + 8), i32(d.body + 12)] : [i16(d.body), i16(d.body + 2), i16(d.body + 4), i16(d.body + 6)];
            else if (d.type === 0xf00f) childA = [i32(d.body), i32(d.body + 4), i32(d.body + 8), i32(d.body + 12)];
            return false;
          });
          const bx = rect && depth > 0 ? rectOf(childA, anchor, T) : null;
          if (bx) {
            let { x, y, w, hh } = bx;
            const nr = ((grot % 360) + 360) % 360;
            if ((nr >= 45 && nr < 135) || (nr >= 225 && nr < 315)) { const cx = x + w / 2, cy = y + hh / 2; [w, hh] = [hh, w]; x = cx - w / 2; y = cy - hh / 2; }
            const rw = rect[2] - rect[0] || 1, rhh = rect[3] - rect[1] || 1;
            gT = { ox: rect[0], oy: rect[1], sx: w / rw, sy: hh / rhh };
            const fh = gflags & 0x40, fv = gflags & 0x80;
            gx = { x, y, w, hh, tf: grot || fh || fv ? `transform:${grot ? `rotate(${grot.toFixed(1)}deg)` : ''}${fh || fv ? ` scale(${fh ? -1 : 1},${fv ? -1 : 1})` : ''};` : '' };
          }
          first = false;
        } else out += await shapeHtml(c, S, gx ? gT : null);
      } else if (c.type === 0xf003) out += await groupHtml(c, S, gx ? gT : T, depth + 1);
      p = c.body + c.len;
    }
    if (gx) return `<div class="sl-sh" style="left:${gx.x.toFixed(1)}px;top:${gx.y.toFixed(1)}px;width:${gx.w.toFixed(1)}px;height:${gx.hh.toFixed(1)}px;${gx.tf}">${out}</div>`;
    return out;
  }

  async function drawingHtml(info, S) {
    if (!info || !info.drawing) return '';
    let tree = null;
    walk(ppd, info.drawing.body, info.drawing.body + info.drawing.len, (r) => { if (r.type === 0xf003) { tree = r; return true; } return false; });
    return tree ? groupHtml(tree, S, null, 0) : '';
  }
  async function backgroundCss(info, scheme) {
    if (!info || !info.drawing) return null;
    let bg = null;
    walk(ppd, info.drawing.body, info.drawing.body + info.drawing.len, (r) => {
      if (r.type === 0xf004) {
        let isBg = false;
        const o = new Map();
        walk(ppd, r.body, r.body + r.len, (c) => {
          if (c.type === 0xf00a && u32(c.body + 4) & 0x400) isBg = true;
          if (c.type === 0xf00b) for (const [k, v] of readOpt(ppd, c)) o.set(k, v);
          return false;
        });
        if (isBg) { bg = o; return true; }
      }
      return false;
    });
    if (!bg) return null;
    const type = bg.get(0x0180) || 0;
    const col = artColor(bg.get(0x0181), scheme, scheme ? scheme[0] : '#ffffff');
    if ((type === 2 || type === 3) && typeof bg.get(0x0186) === 'number') {
      const im = await pibImage(bstore, bg.get(0x0186), ppd, pics);
      if (im && im.url) return `background:${col} url("${im.url}") center/${type === 2 ? 'auto' : '100% 100%'} ${type === 2 ? 'repeat' : 'no-repeat'};`;
    }
    if (type >= 4 && type <= 8) return `background:${gradCss(artGradient(bg, scheme, col, type))};`;
    return `background:${col};`;
  }

  // ---- susun semua slide
  const slides = [];
  for (let i = 0; i < slideList.length; i++) {
    if (!ctx.alive()) return null;
    ctx.setLoading(`Menyusun slide ${i + 1} dari ${slideList.length}…`, (i + 1) / slideList.length);
    const e = slideList[i];
    try {
      const r = containerOf(e.ref);
      if (!r) throw new Error('slide hilang');
      const info = slideInfo(r);
      const master = masterOf(info.masterId);
      const scheme = (info.flags & 2 || !info.scheme) && master && master.scheme ? master.scheme : info.scheme || (master && master.scheme) || ['#ffffff', '#000000', '#808080', '#000000', '#bbe0e3', '#333399', '#009999', '#99cc00'];
      const S = { scheme, master, outline: e.texts, title: '', slideNo: String(i + 1) };
      let bg = null;
      if (!(info.flags & 4)) bg = await backgroundCss(info, scheme);
      if (!bg && master) bg = (await backgroundCss(master, scheme)) || (master.base ? await backgroundCss(master.base, scheme) : null);
      let html = '';
      if (info.flags & 1 || !info.drawing) {
        if (master && master.base && master.flags & 1) html += await drawingHtml(master.base, Object.assign({}, S, { isMaster: true }));
        if (master) html += await drawingHtml(master, Object.assign({}, S, { isMaster: true }));
      }
      html += await drawingHtml(info, S);
      if (!html.replace(/<[^>]+>/g, '').trim() && e.texts.length) {
        // cadangan: tampilkan teks outline
        html += `<div class="sl-sh" style="left:${W * 0.08}px;top:${H * 0.08}px;width:${W * 0.84}px;height:${H * 0.84}px"><div class="sl-tb" style="left:0;top:0;width:100%;height:100%"><div>${e.texts.map((t) => textHtml(t.text, t.type, t.style, S)).join('')}</div></div></div>`;
      }
      const title = S.title || ((e.texts.find((t) => t.type === 0 || t.type === 6) || {}).text || '').replace(/[\r\x0b]+/g, ' ');
      slides.push({ html, bg: bg || `background:${scheme[0] || '#fff'};`, title });
    } catch (err) {
      console.warn('ppt slide', i + 1, err);
      const texts = e.texts.map((t) => `<p>${esc(t.text.replace(/\r/g, ' '))}</p>`).join('');
      slides.push({ html: `<div class="sl-sh" style="left:5%;top:5%;width:90%;height:90%;font-size:24px">${texts || '<div class="sl-ph">Slide tidak bisa ditampilkan</div>'}</div>`, bg: 'background:#fff;' });
    }
  }
  if (!slides.length) throw new Error('Tidak ada slide yang bisa dibaca dari presentasi ini.');
  return makeSlideDeck(ctx, { width: W, height: H, slides });
}
