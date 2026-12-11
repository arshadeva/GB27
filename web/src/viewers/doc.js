// Pembaca Word 97–2003 (.doc): teks, format karakter & paragraf, gaya, daftar, tabel, kolom isian, gambar, kotak teks, catatan kaki.
import { h, esc } from '../util.js';
import { readCFB } from '../lib/cfb.js';
import { makeSurface } from '../ui/surface.js';
import { docControls } from './rtf.js';
import { walk, rh, readBStore, readOpt, pibImage, firstBlip } from '../lib/officeart.js';
import { autoShapeSvg, plainArtColor, LINE_SPT } from '../lib/msoshape.js';

const ICO = ['', '#000000', '#0000ff', '#00ffff', '#00ff00', '#ff00ff', '#ff0000', '#ffff00', '#ffffff', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#c0c0c0'];
const TW = 15; // twips per px (96 dpi)
const WING = { '': '•', '': '▪', '': '➢', '': '❖', '': '✓', '': '■', '': '□', '': '❑', '': '●', '': '→', '': '►', '': '◊', '': '•', '': '–', '': '⇨', '': '➔' };

function cvColor(v) {
  // COLORREF: r g b fAuto
  if (((v >>> 24) & 0xff) === 0xff) return null;
  return '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const PCT = { 1: 100, 2: 5, 3: 10, 4: 20, 5: 25, 6: 30, 7: 40, 8: 50, 9: 60, 10: 70, 11: 75, 12: 80, 13: 90, 35: 2.5, 36: 7.5, 37: 12.5, 38: 15, 39: 17.5, 40: 22.5, 41: 27.5, 42: 32.5, 43: 35, 44: 37.5, 45: 42.5, 46: 45, 47: 47.5, 48: 52.5, 49: 55, 50: 57.5, 51: 62.5, 52: 65, 53: 67.5, 54: 72.5, 55: 77.5, 56: 82.5, 57: 85, 58: 87.5, 59: 92.5, 60: 95, 61: 97.5, 62: 97 };
/** Warna arsiran: fore/back (#hex atau null=otomatis), ipat = pola. */
function shdColor(fore, back, ipat) {
  if (ipat === 0xffff || ipat === 63) return null;
  if (!ipat) return back && back !== '#ffffff' ? back : back === '#ffffff' ? '#ffffff' : null;
  const pct = PCT[ipat] != null ? PCT[ipat] : 30;
  const f = fore || '#000000', b = back || '#ffffff';
  const hx = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const F = hx(f), B = hx(b);
  return '#' + F.map((v, i) => Math.round(B[i] + (v - B[i]) * pct / 100).toString(16).padStart(2, '0')).join('');
}

export async function render(ctx) {
  ctx.setLoading('Membaca dokumen Word…');
  const cfb = readCFB(ctx.u8);
  const wd = cfb.read('WordDocument');
  if (!wd) throw new Error('Bagian WordDocument tidak ditemukan. File mungkin rusak.');
  let res;
  try {
    res = await parseDoc(cfb, wd, ctx);
  } catch (e) {
    if (e && e.userFacing) throw e;
    console.warn('doc parse', e);
    res = legacyText(wd, cfb);
  }
  if (!ctx.alive()) return null;
  const surf = makeSurface(ctx.host, { pageWidth: res.pageW + 16, fitPad: 0 });
  const paper = h('div', { class: 'paper doc-flow wdoc', style: { width: Math.round(res.pageW) + 'px', padding: `${res.mt}px ${res.mr}px ${res.mb}px ${res.ml}px`, minHeight: Math.round(res.pageW * 1.294) + 'px' }, html: res.html });
  surf.content.appendChild(paper);
  surf.content.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank');
    else if (href.startsWith('#')) { const t = paper.querySelector(`[data-bm="${CSS.escape(href.slice(1))}"]`); if (t) surf.scroller.scrollTop = t.offsetTop * surf.zoom; }
  });
  surf.fitWidth(1);
  const ctl = docControls(surf);
  const heads = Array.from(paper.querySelectorAll('[data-h]'));
  if (heads.length > 1) {
    ctl.toc = () => ctx.openSheet('Daftar isi', heads.slice(0, 400).map((el) => ({ label: esc((' '.repeat(Math.max(0, +el.dataset.h - 1))) + el.textContent.slice(0, 80)), icon: 'list', act: () => { surf.scroller.scrollTop = el.offsetTop * surf.zoom - 8; } })));
  }
  ctl.info = () => [['Format', res.legacy ? 'Word 6/95 (hanya teks)' : 'Word 97–2003'], ['Paragraf', String(res.paras || '-')]];
  return ctl;
}

// ------------------------------------------------------------------ teks saja (Word 6/95 / cadangan)
function legacyText(wd, cfb) {
  const dv = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  let a = dv.getUint32(0x18, true), b = dv.getUint32(0x1c, true);
  let text;
  if (a > 0 && b > a && b <= wd.length) text = new TextDecoder('windows-1252').decode(wd.subarray(a, b));
  else {
    // ambil potongan teks yang bisa dibaca
    text = new TextDecoder('windows-1252').decode(wd).replace(/[^\x09\x0a\x0d\x20-\x7e -ÿ]+/g, '\n');
  }
  const paras = text.replace(/\x13[^\x14\x15]*\x14?/g, '').replace(/[\x15\x01\x08]/g, '').split(/[\r\x07\x0c]/);
  return { html: paras.map((p) => `<p>${esc(p) || '&#8203;'}</p>`).join(''), pageW: 816, mt: 96, mb: 96, ml: 96, mr: 96, legacy: true, paras: paras.length };
}

// ------------------------------------------------------------------ parser utama
async function parseDoc(cfb, wd, ctx) {
  const wdv = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  const ident = wdv.getUint16(0, true);
  if (ident !== 0xa5ec && ident !== 0xa5dc) throw new Error('bukan Word 97');
  const nFib = wdv.getUint16(2, true);
  const flags = wdv.getUint16(0x0a, true);
  if (flags & 0x0100) {
    const e = new Error('Dokumen Word ini dilindungi kata sandi, jadi isinya terenkripsi dan tidak bisa dibuka di sini. Buka di Microsoft Word dengan kata sandinya lalu simpan tanpa kata sandi.');
    e.userFacing = true;
    throw e;
  }
  if (nFib < 101) return legacyText(wd, cfb);
  const tbl = cfb.read(flags & 0x0200 ? '1Table' : '0Table') || cfb.read('1Table') || cfb.read('0Table');
  if (!tbl) throw new Error('tabel hilang');
  const data = cfb.read('Data');
  const tdv = new DataView(tbl.buffer, tbl.byteOffset, tbl.byteLength);
  const tu16 = (o) => (o + 2 <= tbl.length ? tdv.getUint16(o, true) : 0);
  const tu32 = (o) => (o + 4 <= tbl.length ? tdv.getUint32(o, true) : 0);
  const ti32 = (o) => (o + 4 <= tbl.length ? tdv.getInt32(o, true) : 0);

  // FIB
  let p = 32;
  const csw = wdv.getUint16(p, true); p += 2 + csw * 2;
  const cslw = wdv.getUint16(p, true); const lw = p + 2; p += 2 + cslw * 4;
  const lwv = (i) => wdv.getInt32(lw + i * 4, true);
  const ccpText = lwv(3), ccpFtn = lwv(4), ccpHdd = lwv(5), ccpAtn = lwv(7), ccpEdn = lwv(8), ccpTxbx = lwv(9);
  const cbRgFcLcb = wdv.getUint16(p, true); const fcBase = p + 2;
  const FC = (i) => (i < cbRgFcLcb ? [wdv.getUint32(fcBase + i * 8, true), wdv.getUint32(fcBase + i * 8 + 4, true)] : [0, 0]);

  // ---- tabel potongan (piece table)
  const prcs = [];
  const pieces = [];
  {
    const [fcClx, lcbClx] = FC(33);
    let q = fcClx;
    const end = fcClx + lcbClx;
    while (q < end && q < tbl.length) {
      const t = tbl[q];
      if (t === 1) { const cb = tu16(q + 1); prcs.push(tbl.subarray(q + 3, q + 3 + cb)); q += 3 + cb; }
      else if (t === 2) {
        const lcb = tu32(q + 1);
        const n = Math.floor((lcb - 4) / 12);
        const cps = q + 5, pcds = cps + (n + 1) * 4;
        for (let i = 0; i < n; i++) {
          const fcv = tu32(pcds + i * 8 + 2);
          const comp = (fcv & 0x40000000) !== 0;
          pieces.push({ cp0: tu32(cps + i * 4), cp1: tu32(cps + (i + 1) * 4), fc: comp ? (fcv & 0x3fffffff) / 2 : fcv, comp, prm: tu16(pcds + i * 8 + 6) });
        }
        break;
      } else break;
    }
    if (!pieces.length) {
      const fcMin = wdv.getUint32(0x18, true);
      pieces.push({ cp0: 0, cp1: ccpText + ccpFtn + ccpHdd + ccpAtn + ccpEdn + ccpTxbx + 1, fc: fcMin, comp: true, prm: 0 });
    }
  }
  const pieceText = pieces.map((pc) => {
    const n = pc.cp1 - pc.cp0;
    if (pc.comp) return new TextDecoder('windows-1252').decode(wd.subarray(pc.fc, Math.min(wd.length, pc.fc + n)));
    const end = Math.min(wd.length, pc.fc + n * 2);
    return new TextDecoder('utf-16le').decode(wd.subarray(pc.fc, end - ((end - pc.fc) & 1)));
  });

  // ---- FKP CHPX / PAPX
  function readBte(idx, isPap) {
    const [fc, lcb] = FC(idx);
    const runs = [];
    if (!lcb) return runs;
    const n = Math.floor((lcb - 4) / 8);
    for (let i = 0; i < n; i++) {
      const pn = tu32(fc + (n + 1) * 4 + i * 4) & 0x3fffff;
      const off = pn * 512;
      if (off + 512 > wd.length) continue;
      const cnt = wd[off + 511];
      for (let k = 0; k < cnt; k++) {
        const f0 = wdv.getUint32(off + k * 4, true), f1 = wdv.getUint32(off + (k + 1) * 4, true);
        if (!isPap) {
          const b = wd[off + (cnt + 1) * 4 + k];
          let g = null;
          if (b) { const cb = wd[off + b * 2]; g = wd.subarray(off + b * 2 + 1, off + b * 2 + 1 + cb); }
          runs.push({ f0, f1, g });
        } else {
          const b = wd[off + (cnt + 1) * 4 + k * 13];
          let istd = 0, g = null;
          if (b) {
            const pos = off + b * 2;
            let cb = wd[pos], d = pos + 1, len;
            if (cb === 0) { cb = wd[pos + 1]; len = cb * 2; d = pos + 2; } else len = cb * 2 - 1;
            istd = wdv.getUint16(d, true);
            g = wd.subarray(d + 2, Math.min(d + len, wd.length));
          }
          runs.push({ f0, f1, istd, g });
        }
      }
    }
    runs.sort((a, b) => a.f0 - b.f0);
    return runs;
  }
  const chpRuns = readBte(12, false);
  const papRuns = readBte(13, true);
  const findRun = (runs, fc) => {
    let lo = 0, hi = runs.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (runs[m].f1 <= fc) lo = m + 1;
      else if (runs[m].f0 > fc) hi = m - 1;
      else return m;
    }
    return -1;
  };

  // ---- font
  const fonts = [];
  {
    const [fc, lcb] = FC(15);
    if (lcb) {
      let cData = tu16(fc);
      let q = fc + 4;
      if (cData === 0xffff) { cData = tu16(fc + 2); q = fc + 6; }
      for (let i = 0; i < cData && q < fc + lcb; i++) {
        const cch = tbl[q];
        let name = '';
        for (let k = q + 1 + 39; k + 1 < q + 1 + cch; k += 2) { const c = tu16(k); if (!c) break; name += String.fromCharCode(c); }
        fonts.push(name);
        q += 1 + cch;
      }
    }
  }

  // ---- sprm
  function* sprms(buf, start, end) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let q = start;
    while (q + 2 <= end) {
      const op = dv.getUint16(q, true);
      q += 2;
      const spra = op >> 13;
      let len;
      if (spra === 0 || spra === 1) len = 1;
      else if (spra === 2 || spra === 4 || spra === 5) len = 2;
      else if (spra === 3) len = 4;
      else if (spra === 7) len = 3;
      else if (op === 0xd608 || op === 0xd606) { if (q + 2 > end) return; len = dv.getUint16(q, true) - 1; q += 2; }
      else { if (q >= end) return; len = buf[q]; q += 1; if (op === 0xc615 && len === 255) len = 0; }
      if (len < 0 || q + len > end + 1) return;
      yield { op, q, len, dv, buf };
      q += len;
    }
  }
  const s8 = (x) => x.buf[x.q];
  const s16 = (x) => (x.q + 2 <= x.buf.length ? x.dv.getUint16(x.q, true) : 0);
  const si16 = (x) => (x.q + 2 <= x.buf.length ? x.dv.getInt16(x.q, true) : 0);
  const s32 = (x) => (x.q + 4 <= x.buf.length ? x.dv.getUint32(x.q, true) : 0);

  function toggle(v, base) { return v === 0 ? false : v === 1 ? true : v === 0x80 ? !!base : v === 0x81 ? !base : !!v; }
  function applyChp(c, g, base) {
    if (!g) return;
    base = base || {};
    for (const x of sprms(g, 0, g.length)) {
      switch (x.op) {
        case 0x0835: c.b = toggle(s8(x), base.b); break;
        case 0x0836: c.i = toggle(s8(x), base.i); break;
        case 0x0837: c.strike = toggle(s8(x), base.strike); break;
        case 0x2a53: c.dstrike = toggle(s8(x), base.dstrike); break;
        case 0x083a: c.smallcaps = toggle(s8(x), base.smallcaps); break;
        case 0x083b: c.caps = toggle(s8(x), base.caps); break;
        case 0x083c: c.vanish = toggle(s8(x), base.vanish); break;
        case 0x0838: c.outline = toggle(s8(x), base.outline); break;
        case 0x2a3e: c.ul = s8(x); break;
        case 0x4a43: c.hps = s16(x); break;
        case 0x2a42: c.color = ICO[s8(x)] || null; break;
        case 0x6870: c.color = cvColor(s32(x)); break;
        case 0x4a4f: c.ftc = s16(x); break;
        case 0x4a50: c.ftcEa = s16(x); break;
        case 0x4a51: c.ftcOther = s16(x); break;
        case 0x2a48: c.iss = s8(x); break;
        case 0x2a0c: c.hl = ICO[s8(x)] || null; break;
        case 0x6a03: c.pic = s32(x); break;
        case 0x0855: c.spec = !!s8(x); break;
        case 0x0856: c.obj = !!s8(x); break;
        case 0x0806: c.data = !!s8(x); break;
        case 0x4a30: c.cistd = s16(x); break;
        case 0x4866: { const v = s16(x); const col = shdColor(ICO[v & 31] || null, ICO[(v >> 5) & 31] || null, v >> 10); if (col && col !== '#ffffff') c.shd = col; break; }
        case 0xca71: { if (x.len >= 8) { const fore = x.dv.getUint32(x.q, true), back = x.dv.getUint32(x.q + 4, true); const ip = x.len >= 10 ? x.dv.getUint16(x.q + 8, true) : 0; const col = shdColor(cvColor(fore), cvColor(back), ip); if (col && col !== '#ffffff') c.shd = col; } break; }
        case 0x4845: c.kern = s16(x); break;
        case 0x8840: c.spc = si16(x); break;
        default:
      }
    }
  }
  function applyPap(pp, g) {
    if (!g) return;
    for (const x of sprms(g, 0, g.length)) {
      switch (x.op) {
        case 0x2403: case 0x2461: pp.jc = s8(x); break;
        case 0x2416: pp.inTable = !!s8(x); break;
        case 0x2417: pp.ttp = !!s8(x); break;
        case 0x6649: pp.itap = s32(x); if (pp.itap > 0) pp.inTable = true; break;
        case 0x664a: pp.itap = (pp.itap || 0) + x.dv.getInt32(x.q, true); break;
        case 0x840f: case 0x845e: pp.left = si16(x); break;
        case 0x840e: case 0x845d: pp.right = si16(x); break;
        case 0x8411: case 0x8460: pp.left1 = si16(x); break;
        case 0xa413: pp.before = s16(x); break;
        case 0xa414: pp.after = s16(x); break;
        case 0x6412: pp.line = si16(x); pp.lineMult = x.q + 4 <= x.buf.length ? x.dv.getInt16(x.q + 2, true) : 1; break;
        case 0x260a: pp.ilvl = s8(x); break;
        case 0x460b: pp.ilfo = s16(x); break;
        case 0x2640: pp.outLvl = s8(x); break;
        case 0x4600: pp.istd = s16(x); break;
        case 0x442d: { const v = s16(x); pp.shd = shdColor(ICO[v & 31] || null, ICO[(v >> 5) & 31] || null, v >> 10); break; }
        case 0xc64d: { if (x.len >= 8) { const fore = x.dv.getUint32(x.q, true), back = x.dv.getUint32(x.q + 4, true); const ip = x.len >= 10 ? x.dv.getUint16(x.q + 8, true) : 0; pp.shd = shdColor(cvColor(fore), cvColor(back), ip); } break; }
        case 0xd608: pp.tdef = { q: x.q, len: x.len, buf: x.buf, dv: x.dv }; break;
        case 0xd609: pp.shd80 = { q: x.q, len: x.len, dv: x.dv }; break;
        case 0xd612: case 0xd670: pp.shdNew = { q: x.q, len: x.len, dv: x.dv }; break;
        case 0xd616: case 0xd671: pp.shdNew2 = { q: x.q, len: x.len, dv: x.dv }; break;
        case 0xd60c: case 0xd672: pp.shdNew3 = { q: x.q, len: x.len, dv: x.dv }; break;
        case 0xd660: pp.shdTable = { q: x.q, len: x.len, dv: x.dv }; break;
        case 0xd620: case 0xd62f: (pp.setBrc || (pp.setBrc = [])).push({ q: x.q, len: x.len, buf: x.buf, dv: x.dv, v80: x.op === 0xd620 }); break;
        case 0xd605: pp.tblBrc80 = { q: x.q, len: x.len, buf: x.buf }; break;
        case 0xd613: pp.tblBrc = { q: x.q, len: x.len, buf: x.buf, dv: x.dv }; break;
        case 0x5400: pp.tjc = s16(x); break;
        case 0x548a: pp.tjc = s8(x); break;
        case 0x9407: pp.rowH = si16(x); break;
        case 0x2423: pp.pageBreakBefore = !!s8(x); break;
        case 0x246d: pp.contextual = !!s8(x); break;
        default:
      }
    }
  }

  // ---- stylesheet
  const styles = [];
  let defFtc = 0;
  {
    const [fc, lcb] = FC(1);
    if (lcb) {
      const cbStshi = tu16(fc);
      const sh = fc + 2;
      const cstd = tu16(sh);
      const cbBase = tu16(sh + 2) || 10;
      defFtc = tu16(sh + 12);
      let q = sh + cbStshi;
      for (let i = 0; i < cstd && q < fc + lcb; i++) {
        const cb = tu16(q);
        const st = q + 2;
        q += 2 + cb;
        if (!cb) { styles.push(null); continue; }
        const w0 = tu16(st), w1 = tu16(st + 2), w2 = tu16(st + 4);
        const sti = w0 & 0xfff, stk = w1 & 0xf, base = w1 >> 4, cupx = w2 & 0xf;
        let r = st + cbBase;
        const cch = tu16(r);
        let name = '';
        for (let k = 0; k < cch && k < 255; k++) name += String.fromCharCode(tu16(r + 2 + k * 2));
        r += 2 + cch * 2 + 2;
        const upx = [];
        for (let u = 0; u < cupx && r < st + cb; u++) {
          if ((r - st) & 1) r++;
          const cbu = tu16(r);
          upx.push(tbl.subarray(r + 2, r + 2 + cbu));
          r += 2 + cbu;
        }
        styles.push({ sti, stk, base, name, upx });
      }
    }
  }
  const resolved = new Map();
  function styleProps(istd, depth = 0) {
    if (resolved.has(istd)) return resolved.get(istd);
    const st = styles[istd];
    let pap = {}, chp = { hps: 20, ftc: defFtc };
    if (st && st.base !== 0xfff && st.base !== istd && depth < 12) {
      const b = styleProps(st.base, depth + 1);
      pap = Object.assign({}, b.pap); chp = Object.assign({}, b.chp);
    }
    if (st) {
      if (st.stk === 1) {
        if (st.upx[0] && st.upx[0].length > 2) applyPap(pap, st.upx[0].subarray(2));
        const base = Object.assign({}, chp);
        if (st.upx[1]) applyChp(chp, st.upx[1], base);
      } else if (st.stk === 2) {
        const base = Object.assign({}, chp);
        if (st.upx[0]) applyChp(chp, st.upx[0], base);
      }
      if (st.stk === 1 && st.sti >= 1 && st.sti <= 9) pap.heading = st.sti;
      if (st.stk === 1 && st.sti === 62) pap.heading = 1;
    }
    const out = { pap, chp, name: st ? st.name : '' };
    resolved.set(istd, out);
    return out;
  }

  // ---- daftar bernomor
  const lists = new Map();
  const lfos = [];
  {
    const [fc, lcb] = FC(73);
    if (lcb) {
      const n = tu16(fc);
      const lstfs = [];
      for (let i = 0; i < n; i++) {
        const o = fc + 2 + i * 28;
        lstfs.push({ lsid: ti32(o), simple: tbl[o + 26] & 1 });
      }
      let q = fc + 2 + n * 28;
      for (const l of lstfs) {
        const lvls = [];
        const cnt = l.simple ? 1 : 9;
        for (let k = 0; k < cnt && q + 28 <= tbl.length; k++) {
          const start = ti32(q), nfc = tbl[q + 4], jc = tbl[q + 5] & 3, follow = tbl[q + 15];
          const cbChpx = tbl[q + 24], cbPapx = tbl[q + 25];
          q += 28;
          const papx = tbl.subarray(q, q + cbPapx); q += cbPapx;
          const chpx = tbl.subarray(q, q + cbChpx); q += cbChpx;
          const cch = tu16(q);
          let xst = '';
          for (let c = 0; c < cch; c++) xst += String.fromCharCode(tu16(q + 2 + c * 2));
          q += 2 + cch * 2;
          lvls.push({ start, nfc, jc, follow, papx, chpx, xst });
        }
        lists.set(l.lsid, lvls);
      }
    }
    const [fo, lo] = FC(74);
    if (lo) {
      const n = tu32(fo);
      for (let i = 0; i < n; i++) lfos.push(ti32(fo + 4 + i * 16));
    }
  }
  const counters = new Map();
  function fmtNum(n, nfc) {
    const roman = (x) => { const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, r] of t) while (x >= v) { s += r; x -= v; } return s; };
    const alpha = (x) => { let s = ''; while (x > 0) { x--; s = String.fromCharCode(65 + (x % 26)) + s; x = Math.floor(x / 26); } return s; };
    switch (nfc) {
      case 1: return roman(n);
      case 2: return roman(n).toLowerCase();
      case 3: return alpha(n);
      case 4: return alpha(n).toLowerCase();
      case 22: return String(n).padStart(2, '0');
      case 255: return '';
      default: return String(n);
    }
  }
  function listLabel(pap) {
    if (!pap.ilfo || pap.ilfo === 2047) return null;
    const lsid = lfos[pap.ilfo - 1];
    const lv = lsid != null ? lists.get(lsid) : null;
    if (!lv) return null;
    const ilvl = Math.min(lv.length - 1, pap.ilvl || 0);
    const L = lv[ilvl];
    if (!L) return null;
    let cs = counters.get(lsid);
    if (!cs) { cs = []; counters.set(lsid, cs); }
    cs[ilvl] = cs[ilvl] == null ? L.start : cs[ilvl] + 1;
    for (let k = ilvl + 1; k < 9; k++) cs[k] = null;
    let text = '';
    if (L.nfc === 23) {
      const ch = L.xst || '•';
      text = Array.from(ch).map((c) => WING[c] || (c.charCodeAt(0) >= 0xf000 ? '•' : c)).join('');
    } else {
      for (const c of L.xst) {
        const code = c.charCodeAt(0);
        if (code < 9) { const lvl = lv[code]; const v = cs[code] == null ? (lvl ? lvl.start : 1) : cs[code]; text += fmtNum(v, lvl ? lvl.nfc : 0); }
        else text += c;
      }
    }
    const chp = {};
    applyChp(chp, L.chpx, {});
    return { text, follow: L.follow, papx: L.papx, chp };
  }

  // ---- bagian (ukuran halaman)
  let pageW = 816, mt = 96, mb = 96, ml = 120, mr = 120;
  {
    const [fc, lcb] = FC(6);
    if (lcb >= 16) {
      const fcSepx = ti32(fc + 8 + 2);
      if (fcSepx > 0 && fcSepx + 2 < wd.length) {
        const cb = wdv.getUint16(fcSepx, true);
        const g = wd.subarray(fcSepx + 2, fcSepx + 2 + cb);
        for (const x of sprms(g, 0, g.length)) {
          if (x.op === 0xb01f) pageW = s16(x) / TW;
          else if (x.op === 0xb021) ml = s16(x) / TW;
          else if (x.op === 0xb022) mr = s16(x) / TW;
          else if (x.op === 0x9023) mt = Math.abs(si16(x)) / TW;
          else if (x.op === 0x9024) mb = Math.abs(si16(x)) / TW;
        }
      }
    }
    if (!(pageW > 200 && pageW < 3000)) pageW = 816;
    ml = Math.min(ml, pageW / 3); mr = Math.min(mr, pageW / 3);
  }

  // ---- gambar mengambang & kotak teks
  const dggBuf = (() => { const [fc, lcb] = FC(50); return lcb ? tbl.subarray(fc, fc + lcb) : null; })();
  let bstore = [];
  const shapes = new Map();
  if (dggBuf) {
    try {
      bstore = readBStore(dggBuf, 0, dggBuf.length);
      const ddv = new DataView(dggBuf.buffer, dggBuf.byteOffset, dggBuf.byteLength);
      const parseSp = (a, b) => {
        const sh = { spid: 0, pib: 0, txid: 0, anchor: null, rect: null, line: false };
        walk(dggBuf, a, b, (c) => {
          if (c.type === 0xf00a) { sh.spid = ddv.getUint32(c.body, true); sh.shapeType = c.inst; sh.fspFlags = ddv.getUint32(c.body + 4, true); }
          else if (c.type === 0xf00b || c.type === 0xf122) {
            const m = readOpt(dggBuf, c);
            if (c.type === 0xf00b) sh.opt = m;
            if (typeof m.get(0x104) === 'number') sh.pib = m.get(0x104);
            if (!sh.pib && typeof m.get(0x186) === 'number') sh.pib = m.get(0x186);
            if (typeof m.get(0x80) === 'number') sh.txid = m.get(0x80);
            if (typeof m.get(0x181) === 'number') sh.fill = m.get(0x181);
            if (typeof m.get(0x1bf) === 'number') sh.fillOn = (m.get(0x1bf) & 0x10) !== 0 || (m.get(0x1bf) & 0x100000) === 0;
            if (typeof m.get(0x1c0) === 'number') sh.lineColor = m.get(0x1c0);
            if (typeof m.get(0x1ff) === 'number') sh.lineOff = (m.get(0x1ff) & 0x80000) !== 0 && (m.get(0x1ff) & 0x8) === 0;
          } else if (c.type === 0xf009) sh.rect = [ddv.getInt32(c.body, true), ddv.getInt32(c.body + 4, true), ddv.getInt32(c.body + 8, true), ddv.getInt32(c.body + 12, true)];
          else if (c.type === 0xf00f) sh.anchor = [ddv.getInt32(c.body, true), ddv.getInt32(c.body + 4, true), ddv.getInt32(c.body + 8, true), ddv.getInt32(c.body + 12, true)];
          return c.type === 0xf003;
        });
        return sh;
      };
      const parseGroup = (a, b, depth) => {
        const g = { group: true, children: [] };
        let first = true;
        let q = a;
        while (q + 8 <= b) {
          const r = rh(dggBuf, q);
          if (!r) break;
          const e = Math.min(b, r.body + r.len);
          if (r.type === 0xf004) {
            const sh = parseSp(r.body, e);
            if (first) { Object.assign(g, sh, { group: true, children: g.children }); first = false; }
            else { g.children.push(sh); if (sh.spid) shapes.set(sh.spid, sh); }
          } else if (r.type === 0xf003 && depth < 8) {
            const sub = parseGroup(r.body, e, depth + 1);
            g.children.push(sub);
            if (sub.spid) shapes.set(sub.spid, sub);
            first = false;
          }
          q = r.body + r.len;
        }
        return g;
      };
      // OfficeArtContent: DggContainer, lalu (dgglbl 1 byte + DgContainer) untuk tiap gambar
      const d0 = rh(dggBuf, 0);
      let q = d0 ? d0.body + d0.len : dggBuf.length;
      let guard = 0;
      while (q + 9 <= dggBuf.length && guard++ < 16) {
        const r = rh(dggBuf, q + 1);
        if (!r || r.type !== 0xf002) break;
        walk(dggBuf, r.body, r.body + r.len, (c) => {
          if (c.type === 0xf003) {
            const top = parseGroup(c.body, c.body + c.len, 0);
            // anak level atas = bentuk yang dijangkar FSPA
            for (const ch of top.children) if (ch.spid) shapes.set(ch.spid, ch);
            return true;
          }
          return false;
        });
        q = r.body + r.len;
      }
    } catch (e) { console.warn('dgg', e); }
  }
  const spaByCp = new Map();
  {
    const [fc, lcb] = FC(40);
    if (lcb) {
      const n = Math.floor((lcb - 4) / 30);
      for (let i = 0; i < n; i++) {
        const cp = tu32(fc + i * 4);
        const o = fc + (n + 1) * 4 + i * 26;
        spaByCp.set(cp, { spid: tu32(o), w: (ti32(o + 12) - ti32(o + 4)) / TW, h: (ti32(o + 16) - ti32(o + 8)) / TW, flags: tu16(o + 20), cTxbx: ti32(o + 22) });
      }
    }
  }
  // cerita kotak teks
  const txbxStart = ccpText + ccpFtn + ccpHdd + ccpAtn + ccpEdn;
  const txbxByLid = new Map();
  {
    const [fc, lcb] = FC(56);
    if (lcb && ccpTxbx > 0) {
      const n = Math.floor((lcb - 4) / 26);
      for (let i = 0; i < n; i++) {
        const c0 = tu32(fc + i * 4), c1 = tu32(fc + (i + 1) * 4);
        const o = fc + (n + 1) * 4 + i * 22;
        txbxByLid.set(ti32(o + 14), [txbxStart + c0, txbxStart + c1]);
      }
    }
  }

  // ---- catatan kaki
  const fnRefs = new Map();
  const footnotes = [];
  {
    const [fr, lr] = FC(2), [ft, lt] = FC(3);
    if (lr && lt && ccpFtn > 0) {
      const n = Math.floor((lr - 4) / 6);
      const nt = Math.floor((lt - 4) / 4);
      for (let i = 0; i < n && i < nt; i++) {
        const cp = tu32(fr + i * 4);
        const t0 = tu32(ft + i * 4), t1 = tu32(ft + (i + 1) * 4);
        fnRefs.set(cp, String(i + 1));
        footnotes.push([ccpText + t0, ccpText + t1]);
      }
    }
  }
  const endnotes = [];
  {
    const [fr, lr] = FC(46), [ft, lt] = FC(47);
    const base = ccpText + ccpFtn + ccpHdd + ccpAtn;
    if (lr && lt && ccpEdn > 0) {
      const n = Math.floor((lr - 4) / 6);
      const nt = Math.floor((lt - 4) / 4);
      const rom = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
      for (let i = 0; i < n && i < nt; i++) {
        const lab = rom[i] || String(i + 1);
        fnRefs.set(tu32(fr + i * 4), lab);
        endnotes.push([base + tu32(ft + i * 4), base + tu32(ft + (i + 1) * 4), lab]);
      }
    }
  }
  // header & footer bagian pertama
  const hdd = [];
  {
    const [fc, lcb] = FC(11);
    if (lcb && ccpHdd > 0) {
      const n = Math.floor(lcb / 4);
      const base = ccpText + ccpFtn;
      for (let i = 0; i < n; i++) hdd.push(base + tu32(fc + i * 4));
    }
  }

  // ------------------------------------------------ pembangun paragraf dari rentang CP
  function charsOf(cp0, cp1) {
    // -> array segmen {cp, fc, ch} per karakter (dalam bentuk paralel)
    const segs = [];
    for (let i = 0; i < pieces.length; i++) {
      const pc = pieces[i];
      const a = Math.max(cp0, pc.cp0), b = Math.min(cp1, pc.cp1);
      if (a >= b) continue;
      segs.push({ pi: i, a, b });
    }
    segs.sort((x, y) => x.a - y.a);
    return segs;
  }
  function pieceGrpprl(pc) {
    if (!pc.prm) return null;
    if (pc.prm & 1) return prcs[pc.prm >> 1] || null;
    return null;
  }

  /** Paragraf dalam rentang CP: [{items:[{t:'text'|'spec', text, chp, cp, ch}], pap, mark}] */
  function paragraphsOf(cp0, cp1) {
    const out = [];
    let items = [];
    let run = null;
    const flush = () => { if (run) { items.push(run); run = null; } };
    for (const sg of charsOf(cp0, cp1)) {
      const pc = pieces[sg.pi];
      const txt = pieceText[sg.pi];
      const bpc = pc.comp ? 1 : 2;
      const pg = pieceGrpprl(pc);
      let ri = -1;
      for (let cp = sg.a; cp < sg.b; cp++) {
        const k = cp - pc.cp0;
        const ch = txt[k];
        if (ch === undefined) break;
        const fc = pc.fc + k * bpc;
        if (ri < 0 || !chpRuns[ri] || fc < chpRuns[ri].f0 || fc >= chpRuns[ri].f1) ri = findRun(chpRuns, fc);
        const code = ch.charCodeAt(0);
        if (code === 13 || code === 7) {
          flush();
          const pr = findRun(papRuns, fc);
          out.push({ items, pr: pr >= 0 ? papRuns[pr] : null, pg, mark: code, cp });
          items = [];
          continue;
        }
        if (code < 32 && code !== 9 || code === 0x1e || code === 0x1f) {
          flush();
          items.push({ t: 'spec', ch: code, ri, pg, cp, fc });
          continue;
        }
        if (run && run.ri === ri && run.pg === pg) run.text += ch;
        else { flush(); run = { t: 'text', text: ch, ri, pg, cp, fc }; }
      }
    }
    flush();
    if (items.length) out.push({ items, pr: null, pg: null, mark: 13, cp: cp1 });
    return out;
  }

  function papOf(para) {
    const istd = para.pr ? para.pr.istd : 0;
    const sp = styleProps(istd);
    let pap = Object.assign({ istd }, sp.pap);
    if (para.pr) applyPap(pap, para.pr.g);
    if (para.pg) applyPap(pap, para.pg);
    // indentasi dari level daftar, lalu langsung paragraf lagi
    let label = null;
    if (pap.ilfo) {
      label = listLabelLazy(pap);
      if (label) {
        const p2 = Object.assign({ istd }, sp.pap);
        applyPap(p2, label.papx);
        if (para.pr) applyPap(p2, para.pr.g);
        if (para.pg) applyPap(p2, para.pg);
        pap = p2;
      }
    }
    return { pap, sp, label };
  }
  const listLabelLazy = (pap) => ({ lazy: true, pap, papx: (() => { const lsid = lfos[pap.ilfo - 1]; const lv = lsid != null ? lists.get(lsid) : null; const L = lv && lv[Math.min(lv.length - 1, pap.ilvl || 0)]; return L ? L.papx : null; })() });

  function chpOf(item, sp) {
    const base = Object.assign({}, sp.chp);
    const c = Object.assign({}, base);
    const run = item.ri >= 0 ? chpRuns[item.ri] : null;
    if (run && run.g) {
      // gaya karakter dulu
      for (const x of sprms(run.g, 0, run.g.length)) {
        if (x.op === 0x4a30) { const cs = styleProps(s16(x)); Object.assign(c, cs.chp); break; }
      }
      applyChp(c, run.g, base);
    }
    if (item.pg) applyChp(c, item.pg, base);
    return c;
  }

  function fontCss(ftc) {
    const f = fonts[ftc];
    if (!f) return '';
    if (/symbol|wingdings|webdings/i.test(f)) return '';
    const serif = /times|georgia|cambria|garamond|book antiqua|palatino|serif|bookman|century/i.test(f);
    const mono = /courier|consolas|mono|lucida console/i.test(f);
    return `font-family:'${f.replace(/["'<>;\\]/g, '')}',${mono ? "'Roboto Mono',monospace" : serif ? "'Noto Serif',serif" : 'Roboto,Arial,sans-serif'};`;
  }
  function spanCss(c) {
    let s = '';
    if (c.b) s += 'font-weight:bold;';
    if (c.i) s += 'font-style:italic;';
    const dec = [];
    if (c.ul) dec.push('underline');
    if (c.strike || c.dstrike) dec.push('line-through');
    if (dec.length) s += `text-decoration:${dec.join(' ')};` + (c.ul === 3 ? 'text-decoration-style:double;' : c.ul === 4 ? 'text-decoration-style:dotted;' : '');
    if (c.hps && c.hps !== 24) s += `font-size:${(c.hps / 2).toFixed(1)}pt;`;
    if (c.color) s += `color:${c.color};`;
    if (c.ftc != null) s += fontCss(c.ftc);
    if (c.iss === 1) s += 'vertical-align:super;font-size:smaller;';
    else if (c.iss === 2) s += 'vertical-align:sub;font-size:smaller;';
    if (c.caps) s += 'text-transform:uppercase;';
    if (c.smallcaps) s += 'font-variant:small-caps;';
    if (c.hl) s += `background:${c.hl};`;
    else if (c.shd) s += `background:${c.shd};`;
    if (c.spc) s += `letter-spacing:${(c.spc / 20).toFixed(1)}pt;`;
    return s;
  }

  // ------------------------------------------------ penyajian
  const fieldStack = [];
  const fieldHidden = () => fieldStack.some((f) => f.phase === 'instr');
  const curLink = () => { for (let i = fieldStack.length - 1; i >= 0; i--) if (fieldStack[i].phase === 'result' && fieldStack[i].link) return fieldStack[i].link; return null; };

  async function picHtml(c) {
    if (!data || c.pic == null) return '';
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const off = c.pic;
    if (off + 68 > data.length) return '';
    const lcb = dv.getInt32(off, true), cbHeader = dv.getUint16(off + 4, true);
    if (lcb < cbHeader || off + lcb > data.length + 8 || cbHeader < 0x3a) return '';
    const mm = dv.getInt16(off + 6, true);
    const dxaGoal = dv.getInt16(off + 28, true), dyaGoal = dv.getInt16(off + 30, true);
    const mx = dv.getUint16(off + 32, true) || 1000, my = dv.getUint16(off + 34, true) || 1000;
    let start = off + cbHeader;
    if (mm === 0x66) start += 1 + data[start];
    const img = await firstBlip(data, start, Math.min(data.length, off + lcb));
    const w = (dxaGoal * mx) / 1000 / TW, hh = (dyaGoal * my) / 1000 / TW;
    const size = w > 2 && hh > 2 ? `width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;` : '';
    if (img && img.url) return `<img src="${img.url}" style="${size}max-width:100%;object-fit:contain;vertical-align:bottom">`;
    if (img && img.bad) return `<span class="img-missing" style="${size}display:inline-flex">gambar</span>`;
    return '';
  }

  async function shapeInner(sh, w, hh, depth) {
    if (!sh) return '';
    if (sh.group && sh.children && sh.children.length) {
      const r = sh.rect || [0, 0, 1, 1];
      const rw = r[2] - r[0] || 1, rhh = r[3] - r[1] || 1;
      let out = '';
      for (const ch of sh.children) {
        const a = ch.anchor || ch.rect;
        if (!a) continue;
        const x = ((a[0] - r[0]) / rw) * w, y = ((a[1] - r[1]) / rhh) * hh;
        const cw = ((a[2] - a[0]) / rw) * w, chh = ((a[3] - a[1]) / rhh) * hh;
        out += `<div style="position:absolute;left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${cw.toFixed(1)}px;height:${chh.toFixed(1)}px">${await shapeInner(ch, cw, chh, depth)}</div>`;
      }
      return out;
    }
    if (sh.pib) {
      const img = await pibImage(bstore, sh.pib, dggBuf, wd);
      if (img && img.url) return `<img src="${img.url}" style="width:100%;height:100%;object-fit:fill;display:block">`;
      if (img && img.bad) return '<span class="img-missing" style="width:100%;height:100%;display:flex">gambar</span>';
    }
    const range = txbxByLid.get(sh.spid);
    let geo = '';
    if (sh.opt && sh.shapeType !== 202 && sh.shapeType !== 75 && !(sh.fspFlags & 0x0400)) {
      const ff = sh.fspFlags || 0;
      geo = autoShapeSvg(sh.shapeType, sh.opt, w, hh, { id: 'd' + sh.spid, color: plainArtColor, flipH: !!(ff & 0x40), flipV: !!(ff & 0x80) });
      const rot = sh.opt.get(0x0004);
      if (geo && typeof rot === 'number' && rot) geo = `<div style="position:absolute;inset:0;transform:rotate(${((rot | 0) / 65536).toFixed(1)}deg)">${geo}</div>`;
    }
    if (range && depth < 2) {
      const inner = await blocksHtml(range[0], range[1], depth + 1);
      if (geo) return `${geo}<div class="doc-txbx" style="position:absolute;inset:0;margin:0;overflow:hidden;background:none;border:0;display:flex;flex-direction:column;justify-content:center">${inner}</div>`;
      const fillOn = sh.fillOn !== false && sh.fill != null;
      const bg = fillOn ? `background:${cvColor(sh.fill) || '#fff'};` : '';
      const bd = sh.lineOff ? '' : `border:1px solid ${sh.lineColor != null ? cvColor(sh.lineColor) || '#000' : '#000'};`;
      return `<div class="doc-txbx" style="position:absolute;inset:0;margin:0;overflow:hidden;${bg}${bd}">${inner}</div>`;
    }
    return geo;
  }

  async function floatHtml(cp, depth) {
    const spa = spaByCp.get(cp);
    if (!spa) return '';
    const sh = shapes.get(spa.spid);
    if (!sh) return '';
    const thin = !sh.group && !sh.pib && LINE_SPT.has(sh.shapeType);
    const w = thin ? Math.max(0, spa.w) : Math.max(4, spa.w), hh = thin ? Math.max(0, spa.h) : Math.max(4, spa.h);
    if (!sh.group && sh.pib) {
      const img = await pibImage(bstore, sh.pib, dggBuf, wd);
      if (img && img.url) return `<img src="${img.url}" style="width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;max-width:100%;object-fit:contain;display:inline-block;vertical-align:top;margin:2px">`;
    }
    const inner = await shapeInner(sh, w, hh, depth);
    if (!inner) return '';
    return `<div class="doc-float" style="width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px">${inner}</div>`;
  }

  async function inlineHtml(para, sp, depth) {
    let html = '';
    for (const it of para.items) {
      if (it.t === 'spec') {
        const ch = it.ch;
        if (ch === 0x13) { fieldStack.push({ phase: 'instr', instr: '' }); continue; }
        if (ch === 0x14) {
          const f = fieldStack[fieldStack.length - 1];
          if (f) {
            f.phase = 'result';
            const m = /^\s*HYPERLINK\s+(?:\\l\s+)?"([^"]*)"(?:\s+\\l\s+"([^"]*)")?/i.exec(f.instr);
            if (m) f.link = /\\l/.test(f.instr) && !/^\w+:/.test(m[1]) ? '#' + (m[2] || m[1]) : m[1] + (m[2] ? '#' + m[2] : '');
          }
          continue;
        }
        if (ch === 0x15) { fieldStack.pop(); continue; }
        if (fieldHidden()) continue;
        const c = chpOf(it, sp);
        if (c.vanish) continue;
        if (ch === 0x01 && (c.spec || c.pic != null)) {
          const top = fieldStack[fieldStack.length - 1];
          if (top && top.hadFloat) continue;
          if (!c.obj || c.pic != null) html += await picHtml(c);
          continue;
        }
        if (ch === 0x08) {
          const fh = await floatHtml(it.cp, depth);
          if (fh && fieldStack.length) fieldStack[fieldStack.length - 1].hadFloat = true;
          html += fh;
          continue;
        }
        if (ch === 0x02) { const n = fnRefs.get(it.cp); if (n && depth === 0) html += `<sup class="fn-ref">${n}</sup>`; continue; }
        if (ch === 0x0b) { html += '<br>'; continue; }
        if (ch === 0x0c) { html += '<hr class="pg-break">'; continue; }
        if (ch === 0x0e) { html += '<br>'; continue; }
        if (ch === 0x1e) { html += '-'; continue; }
        if (ch === 0x1f) { html += '&shy;'; continue; }
        continue;
      }
      if (fieldStack.length && fieldStack[fieldStack.length - 1].phase === 'instr') { fieldStack[fieldStack.length - 1].instr += it.text; continue; }
      if (fieldHidden()) continue;
      const c = chpOf(it, sp);
      if (c.vanish) continue;
      let txt = it.text;
      if (c.ftc != null && /symbol|wingdings/i.test(fonts[c.ftc] || '')) txt = Array.from(txt).map((ch) => WING[ch] || WING[String.fromCharCode(0xf000 + ch.charCodeAt(0))] || ch).join('');
      let span = `<span style="${spanCss(c)}">${esc(txt).replace(/\t/g, '<span class="wtab"></span>')}</span>`;
      const link = curLink();
      if (link) span = `<a href="${esc(link)}">${span}</a>`;
      html += span;
    }
    return html;
  }

  function paraCss(pap) {
    let s = '';
    const jc = { 1: 'center', 2: 'right', 3: 'justify', 4: 'justify', 5: 'center' }[pap.jc];
    if (jc) s += `text-align:${jc};`;
    if (pap.left) s += `margin-left:${(pap.left / TW).toFixed(1)}px;`;
    if (pap.right) s += `margin-right:${(pap.right / TW).toFixed(1)}px;`;
    if (pap.left1) s += `text-indent:${(pap.left1 / TW).toFixed(1)}px;`;
    s += `margin-top:${((pap.before || 0) / TW).toFixed(1)}px;margin-bottom:${((pap.after || 0) / TW).toFixed(1)}px;`;
    if (pap.line) {
      if (pap.lineMult === 1 || pap.lineMult == null) { if (pap.line > 0) s += `line-height:${((pap.line / 240) * 1.15).toFixed(3)};`; }
      else s += `line-height:${(Math.abs(pap.line) / TW).toFixed(1)}px;`;
    }
    if (pap.shd) s += `background:${pap.shd};`;
    if (pap.pageBreakBefore) s += 'page-break-before:always;';
    return s;
  }

  async function paragraphHtml(para, depth, ctxBefore, ctxAfter) {
    const { pap: pap0, sp, label: lazy } = papOf(para);
    const pap = ctxBefore || ctxAfter ? Object.assign({}, pap0, ctxBefore ? { before: 0 } : null, ctxAfter ? { after: 0 } : null) : pap0;
    let lbl = '';
    if (lazy && lazy.lazy) {
      const L = listLabel(pap);
      if (L && L.text) {
        const c = Object.assign({}, sp.chp, L.chp);
        const hang = pap.left1 < 0 ? -pap.left1 / TW : 0;
        if (L.follow === 0 && hang > 0) lbl = `<span class="lst-lbl" style="${spanCss(c)}min-width:${hang.toFixed(1)}px">${esc(L.text)}</span>`;
        else lbl = `<span class="lst-lbl" style="${spanCss(c)}">${esc(L.text)}</span>${L.follow === 0 ? '<span class="wtab"></span>' : L.follow === 1 ? ' ' : ''}`;
      }
    }
    const inner = await inlineHtml(para, sp, depth);
    const hl = pap.heading || (pap.outLvl != null && pap.outLvl < 9 ? pap.outLvl + 1 : 0);
    const attrs = hl && inner.replace(/<[^>]+>/g, '').trim() ? ` data-h="${hl}"` : '';
    return `<div class="p" style="${paraCss(pap)}"${attrs}>${lbl}${inner || '&#8203;'}</div>`;
  }

  function tdefInfo(pap) {
    const t = pap.tdef;
    if (!t) return null;
    const n = t.buf[t.q];
    const xs = [];
    for (let i = 0; i <= n; i++) xs.push(t.dv.getInt16(t.q + 1 + i * 2, true));
    const tcs = [];
    const tcBase = t.q + 1 + (n + 1) * 2;
    for (let i = 0; i < n; i++) {
      const o = tcBase + i * 20;
      if (o + 20 > t.q + t.len) { tcs.push({ grf: 0 }); continue; }
      const grf = t.dv.getUint16(o, true);
      const brc = [];
      for (let k = 0; k < 4; k++) brc.push(t.buf.subarray(o + 4 + k * 4, o + 8 + k * 4));
      tcs.push({ grf, brc });
    }
    return { n, xs, tcs };
  }
  function brc80Css(b) {
    if (!b || b.length < 4) return null;
    if (b[0] === 0xff && b[1] === 0xff && b[2] === 0xff && b[3] === 0xff) return 'none';
    const w = b[0], type = b[1], ico = b[2];
    if (!type) return null;
    if (type === 0xff) return 'none';
    return `${Math.max(1, Math.round((w / 8) * 1.33))}px ${type === 3 ? 'double' : type === 6 || type === 7 ? 'dotted' : type >= 22 && type <= 23 ? 'dashed' : 'solid'} ${ICO[ico] || '#000'}`;
  }
  function tableBorders(pap) {
    const out = {};
    const names = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];
    if (pap.tblBrc80) {
      for (let i = 0; i < 6; i++) out[names[i]] = brc80Css(pap.tblBrc80.buf.subarray(pap.tblBrc80.q + i * 4, pap.tblBrc80.q + i * 4 + 4));
    }
    if (pap.tblBrc && pap.tblBrc.len >= 48) {
      for (let i = 0; i < 6; i++) {
        const o = pap.tblBrc.q + i * 8;
        const cv = pap.tblBrc.dv.getUint32(o, true), w = pap.tblBrc.buf[o + 4], type = pap.tblBrc.buf[o + 5];
        out[names[i]] = !type || type === 0xff ? 'none' : `${Math.max(1, Math.round((w / 8) * 1.33))}px ${type === 3 ? 'double' : 'solid'} ${cvColor(cv) || '#000'}`;
      }
    }
    return out;
  }
  function cellShade(pap, i) {
    const arr = i < 22 ? pap.shdNew : i < 44 ? pap.shdNew2 : pap.shdNew3;
    const k = i < 22 ? i : i < 44 ? i - 22 : i - 44;
    if (arr && arr.len >= (k + 1) * 10) {
      const o = arr.q + k * 10;
      const fore = arr.dv.getUint32(o, true), back = arr.dv.getUint32(o + 4, true), ip = arr.dv.getUint16(o + 8, true);
      const c = shdColor(cvColor(fore), cvColor(back), ip);
      if (c) return c;
    }
    if (pap.shdTable && pap.shdTable.len >= 10) {
      const o = pap.shdTable.q;
      const fore = pap.shdTable.dv.getUint32(o, true), back = pap.shdTable.dv.getUint32(o + 4, true), ip = pap.shdTable.dv.getUint16(o + 8, true);
      const c = shdColor(cvColor(fore), cvColor(back), ip);
      if (c) return c;
    }
    if (false && pap.shdNew && pap.shdNew.len >= (i + 1) * 10) {
      const o = pap.shdNew.q + i * 10;
      const fore = pap.shdNew.dv.getUint32(o, true), back = pap.shdNew.dv.getUint32(o + 4, true), ip = pap.shdNew.dv.getUint16(o + 8, true);
      const c = shdColor(cvColor(fore), cvColor(back), ip);
      if (c) return c;
    }
    if (pap.shd80 && pap.shd80.len >= (i + 1) * 2) {
      const v = pap.shd80.dv.getUint16(pap.shd80.q + i * 2, true);
      const fore = v & 31, back = (v >> 5) & 31, ip = v >> 10;
      const c = shdColor(ICO[fore] || null, ICO[back] || null, ip);
      if (c) return c;
    }
    return null;
  }

  async function tableHtml(rows, depth) {
    // rows: [{cells: [html], pap}]
    const grid = rows.map((r) => ({ r, info: tdefInfo(r.pap) || { n: r.cells.length, xs: null, tcs: [] } }));
    // gabung vertikal: hitung rowspan
    const skip = new Set();
    const rowspan = new Map();
    grid.forEach((g, ri) => {
      g.info.tcs.forEach((tc, ci) => {
        if (tc && tc.grf & 0x20 && !(tc.grf & 0x40)) {
          // sel lanjutan: cari sel awal di atas dengan x yang sama
          const x0 = g.info.xs ? g.info.xs[ci] : ci;
          for (let up = ri - 1; up >= 0; up--) {
            const gu = grid[up];
            const cj = gu.info.xs ? gu.info.xs.indexOf(x0) : ci;
            if (cj < 0) break;
            const key = up + ':' + cj;
            if (!skip.has(key)) { rowspan.set(key, (rowspan.get(key) || 1) + 1); break; }
          }
          skip.add(ri + ':' + ci);
        }
      });
    });
    const first = grid[0];
    const B = tableBorders(first.r.pap);
    // kisi kolom gabungan dari semua batas sel (supaya baris dengan pembagian berbeda tetap rapi)
    const bset = new Set();
    let allX = true;
    for (const g of grid) { if (!g.info.xs) { allX = false; break; } for (const x of g.info.xs) bset.add(x); }
    const bounds = allX ? Array.from(bset).sort((a, b) => a - b) : null;
    const x0 = bounds ? bounds[0] : 0;
    const totalW = bounds ? (bounds[bounds.length - 1] - x0) / TW : null;
    const jc = first.r.pap.tjc === 1 ? 'margin-left:auto;margin-right:auto;' : first.r.pap.tjc === 2 ? 'margin-left:auto;' : '';
    const indent = bounds && x0 > 0 && !jc ? `margin-left:${(x0 / TW).toFixed(1)}px;` : '';
    let html = `<table class="doc-tbl" style="${totalW ? `width:${totalW.toFixed(1)}px;` : ''}${jc}${indent}">`;
    if (bounds && bounds.length > 1) html += '<colgroup>' + bounds.slice(1).map((b, i) => `<col style="width:${((b - bounds[i]) / TW).toFixed(1)}px">`).join('') + '</colgroup>';
    grid.forEach((g, ri) => {
      const rh = g.r.pap.rowH ? `height:${(Math.abs(g.r.pap.rowH) / TW).toFixed(1)}px;` : '';
      html += `<tr style="${rh}">`;
      const n = Math.max(g.r.cells.length, 0);
      if (bounds && g.info.xs) {
        const lead = bounds.indexOf(g.info.xs[0]);
        if (lead > 0 && ri === 0) html += `<td colspan="${lead}" style="border:none"></td>`;
      }
      for (let ci = 0; ci < n; ci++) {
        if (skip.has(ri + ':' + ci)) continue;
        const tc = g.info.tcs[ci] || { grf: 0 };
        if (tc.grf & 2) continue;
        let span = 1;
        while (ci + span < n && g.info.tcs[ci + span] && g.info.tcs[ci + span].grf & 2) span++;
        let cspan = span;
        if (bounds && g.info.xs && g.info.xs[ci + span] != null) {
          const a0 = bounds.indexOf(g.info.xs[ci]), a1 = bounds.indexOf(g.info.xs[ci + span]);
          if (a0 >= 0 && a1 > a0) cspan = a1 - a0;
        }
        let st = '';
        const sides = ['top', 'left', 'bottom', 'right'];
        const own = {};
        for (const sb of g.r.pap.setBrc || []) {
          const first = sb.buf[sb.q], lim = sb.buf[sb.q + 1], which = sb.buf[sb.q + 2];
          if (ci < first || ci >= lim) continue;
          let v;
          if (sb.v80) v = brc80Css(sb.buf.subarray(sb.q + 3, sb.q + 7));
          else {
            const cv = sb.dv.getUint32(sb.q + 3, true), w = sb.buf[sb.q + 7], type = sb.buf[sb.q + 8];
            v = !type || type === 0xff ? 'none' : `${Math.max(1, Math.round((w / 8) * 1.33))}px ${type === 3 ? 'double' : type === 6 || type === 7 ? 'dotted' : 'solid'} ${cvColor(cv) || '#000'}`;
          }
          if (which & 1) own.top = v;
          if (which & 2) own.left = v;
          if (which & 4) own.bottom = v;
          if (which & 8) own.right = v;
        }
        sides.forEach((side, k) => {
          let v = own[side] != null ? own[side] : tc.brc ? brc80Css(tc.brc[k]) : null;
          if (v == null) {
            const outer = (side === 'top' && ri === 0) || (side === 'bottom' && ri === grid.length - 1) || (side === 'left' && ci === 0) || (side === 'right' && ci + span >= n);
            v = outer ? B[side] : side === 'top' || side === 'bottom' ? B.insideH : B.insideV;
          }
          st += `border-${side}:${v || 'none'};`;
        });
        const sh = cellShade(g.r.pap, ci);
        if (sh) st += `background:${sh};`;
        const va = (tc.grf >> 7) & 3;
        if (va === 1) st += 'vertical-align:middle;';
        else if (va === 2) st += 'vertical-align:bottom;';
        const rs = rowspan.get(ri + ':' + ci);
        html += `<td${cspan > 1 ? ` colspan="${cspan}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''} style="${st}">${g.r.cells[ci]}</td>`;
      }
      html += '</tr>';
    });
    return html + '</table>';
  }

  async function blocksHtml(cp0, cp1, depth) {
    const paras = paragraphsOf(cp0, cp1);
    let html = '';
    let rows = [];
    let cells = [];
    let cell = '';
    let lastPap = null;
    for (let i = 0; i < paras.length; i++) {
      if (!ctx.alive()) return html;
      if ((i & 255) === 255) { ctx.setLoading(`Menyusun dokumen… ${Math.round((i / paras.length) * 100)}%`); await new Promise((r) => setTimeout(r, 0)); }
      const para = paras[i];
      const { pap } = papOf(para);
      const prevPap = i > 0 ? papOf(paras[i - 1]).pap : null;
      const nextPap = i + 1 < paras.length ? papOf(paras[i + 1]).pap : null;
      const cB = !!(pap.contextual && prevPap && prevPap.istd === pap.istd);
      const cA = !!(pap.contextual && nextPap && nextPap.istd === pap.istd);
      if (pap.inTable || para.mark === 7) {
        if (pap.ttp || (pap.itap === 1 && pap.ttp)) {
          // akhir baris
          if (cell) { cells.push(cell); cell = ''; }
          rows.push({ cells, pap });
          cells = [];
          lastPap = pap;
          continue;
        }
        const ph = await paragraphHtml(para, depth, cB, cA);
        cell += ph;
        if (para.mark === 7) { cells.push(cell); cell = ''; }
        continue;
      }
      if (rows.length || cells.length) {
        if (cell) { cells.push(cell); cell = ''; }
        if (cells.length) rows.push({ cells, pap: lastPap || pap });
        html += await tableHtml(rows, depth);
        rows = []; cells = [];
      }
      html += await paragraphHtml(para, depth, cB, cA);
    }
    if (rows.length || cells.length) {
      if (cell) cells.push(cell);
      if (cells.length) rows.push({ cells, pap: lastPap || {} });
      html += await tableHtml(rows, depth);
    }
    return html;
  }

  ctx.setLoading('Menyusun dokumen…');
  const story = async (i) => {
    if (hdd.length < i + 2) return '';
    const a = hdd[i], b = hdd[i + 1];
    if (b - a <= 1) return '';
    const out = await blocksHtml(a, b, 1);
    fieldStack.length = 0;
    return out.replace(/<[^>]+>|\u200b|&#8203;/g, '').trim() || /<img/.test(out) ? out : '';
  };
  const header = (await story(7)) || (await story(10)) || (await story(6));
  const footer = (await story(9)) || (await story(11)) || (await story(8));
  let html = header ? `<div class="doc-hdr">${header}</div>` : '';
  html += await blocksHtml(0, ccpText, 0);
  fieldStack.length = 0;
  if (footnotes.length) {
    html += '<hr class="fn-sep">';
    for (let i = 0; i < footnotes.length; i++) {
      const [a, b] = footnotes[i];
      const inner = await blocksHtml(a, b, 1);
      html += `<div class="fn"><sup>${i + 1}</sup>${inner}</div>`;
      fieldStack.length = 0;
    }
  }
  if (endnotes.length) {
    html += '<hr class="fn-sep">';
    for (const [a, b, lab] of endnotes) {
      const inner = await blocksHtml(a, b, 1);
      html += `<div class="fn"><sup>${lab}</sup>${inner}</div>`;
      fieldStack.length = 0;
    }
  }
  if (footer) html += `<div class="doc-ftr">${footer}</div>`;
  return { html, pageW, mt, mb, ml, mr, paras: (html.match(/<p /g) || []).length };
}
