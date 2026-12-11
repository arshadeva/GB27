// Gambar vektor Windows (EMF / WMF) -> SVG, supaya clip art, logo, dan rumus di dokumen Office lama tetap tampil.
import { dibToBmp, metafileToImage } from './emf.js';

const SYMBOL = (() => {
  // font "Symbol" -> Unicode (huruf Yunani & simbol matematika yang umum)
  const m = {};
  const gl = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ', gu = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ';
  const lat = 'abcdefghijklmnopqrstuvwxyz';
  for (let i = 0; i < 26; i++) { m[lat.charCodeAt(i)] = gl[i]; m[lat.toUpperCase().charCodeAt(i)] = gu[i]; }
  Object.assign(m, {
    0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0x60: '‾', 0x7e: '∼',
    0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '⁄', 0xa5: '∞', 0xa6: 'ƒ', 0xa7: '♣', 0xa8: '♦', 0xa9: '♥', 0xaa: '♠', 0xab: '↔', 0xac: '←',
    0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷',
    0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xc0: 'ℵ', 0xc4: '⊗', 0xc5: '⊕', 0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xc9: '⊃', 0xca: '⊇',
    0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉', 0xd0: '∠', 0xd1: '∇', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧',
    0xda: '∨', 0xdb: '⇔', 0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓', 0xe0: '◊', 0xe1: '〈', 0xe5: '∑', 0xe6: '⎛', 0xe7: '⎜', 0xe8: '⎝',
    0xe9: '⎡', 0xea: '⎢', 0xeb: '⎣', 0xec: '⎧', 0xed: '⎨', 0xee: '⎩', 0xef: '⎪', 0xf1: '〉', 0xf2: '∫', 0xf3: '⌠', 0xf4: '⎮', 0xf5: '⌡',
    0xf6: '⎞', 0xf7: '⎟', 0xf8: '⎠', 0xf9: '⎤', 0xfa: '⎥', 0xfb: '⎦', 0xfc: '⎫', 0xfd: '⎬', 0xfe: '⎭',
  });
  return m;
})();

const xesc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rgb = (c) => '#' + [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v.toString(16).padStart(2, '0')).join('');
const f2 = (v) => (Math.abs(v) < 1e7 ? +v.toFixed(2) : 0);

const CHARSET = { 128: 'shift_jis', 129: 'euc-kr', 130: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const decCache = {};
function decodeAnsi(bytes, charset) {
  if (charset === 2) return Array.from(bytes, (c) => String.fromCharCode(c)).join('');
  const enc = CHARSET[charset] || 'windows-1252';
  try { decCache[enc] = decCache[enc] || new TextDecoder(enc); return decCache[enc].decode(bytes); } catch (e) { return Array.from(bytes, (c) => String.fromCharCode(c)).join(''); }
}

// DIB 1-bit -> {w, h, bits[]} (baris dari atas), atau null
function monoDib(u8, off, offBits) {
  if (off < 0 || off + 40 > u8.length) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hs = dv.getUint32(off, true);
  if (hs < 40) return null;
  const w = dv.getInt32(off + 4, true), hh = dv.getInt32(off + 8, true), bpp = dv.getUint16(off + 14, true);
  if (bpp !== 1 || w <= 0 || w > 64 || !hh || Math.abs(hh) > 64) return null;
  const h = Math.abs(hh);
  let used = dv.getUint32(off + 32, true) || 2;
  const start = offBits >= 0 ? offBits : off + hs + used * 4;
  const stride = ((w + 31) >> 5) * 4;
  if (start + stride * h > u8.length) return null;
  const bits = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = hh > 0 ? h - 1 - y : y;
    for (let x = 0; x < w; x++) bits[y * w + x] = (u8[start + row * stride + (x >> 3)] >> (7 - (x & 7))) & 1;
  }
  return { w, h, bits };
}

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

function newDC() {
  return {
    mapMode: 1, winOrg: [0, 0], winExt: [1, 1], vpOrg: [0, 0], vpExt: [1, 1], winSet: false,
    world: [1, 0, 0, 1, 0, 0], pen: { style: 0, w: 0, color: '#000000', cosmetic: true }, brush: { style: 0, color: '#ffffff' },
    font: null, textColor: '#000000', bkColor: '#ffffff', bkMode: 2, textAlign: 0, polyFill: 1, cur: [0, 0], arcDir: 1, clip: null,
  };
}
const STOCK = {
  0: { kind: 'brush', style: 0, color: '#ffffff' }, 1: { kind: 'brush', style: 0, color: '#c0c0c0' }, 2: { kind: 'brush', style: 0, color: '#808080' },
  3: { kind: 'brush', style: 0, color: '#404040' }, 4: { kind: 'brush', style: 0, color: '#000000' }, 5: { kind: 'brush', style: 1 },
  6: { kind: 'pen', style: 0, w: 0, color: '#ffffff', cosmetic: true }, 7: { kind: 'pen', style: 0, w: 0, color: '#000000', cosmetic: true },
  8: { kind: 'pen', style: 5 }, 18: { kind: 'brush', style: 0, color: '#ffffff' }, 19: { kind: 'pen', style: 0, w: 0, color: '#000000', cosmetic: true },
};

/** Mesin gambar bersama EMF & WMF. Koordinat keluaran = satuan "perangkat". */
function makeCanvas(pxPerMM) {
  let dc = newDC();
  const stack = [];
  const out = [];
  const defs = [];
  let clipId = 0, curClip = null, gOpen = false;
  let drawn = 0;
  let path = null; // d string saat BEGINPATH aktif
  let lineBuf = null;

  function page() {
    const m = dc.mapMode;
    let sx = 1, sy = 1;
    if (m === 7 || m === 8) {
      sx = dc.vpExt[0] / (dc.winExt[0] || 1);
      sy = dc.vpExt[1] / (dc.winExt[1] || 1);
      if (m === 7) { const a = Math.min(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * a; sy = Math.sign(sy || 1) * a; }
    } else if (m >= 2 && m <= 6) {
      const mm = { 2: 0.1, 3: 0.01, 4: 0.254, 5: 0.0254, 6: 25.4 / 1440 }[m];
      sx = mm * pxPerMM; sy = -mm * pxPerMM;
    }
    return [sx, sy];
  }
  function M() {
    const [a, b, c, d, e, f] = dc.world;
    const [sx, sy] = page();
    return [a * sx, b * sy, c * sx, d * sy, (e - dc.winOrg[0]) * sx + dc.vpOrg[0], (f - dc.winOrg[1]) * sy + dc.vpOrg[1]];
  }
  const T = (x, y, m = M()) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  const P = (x, y, m) => { const p = T(x, y, m); return f2(p[0]) + ' ' + f2(p[1]); };
  const scaleOf = (m = M()) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

  function ensureGroup() {
    if (dc.clip === curClip && gOpen) return;
    if (gOpen) out.push('</g>');
    curClip = dc.clip;
    if (curClip) {
      const id = 'c' + ++clipId;
      defs.push(`<clipPath id="${id}"><path d="${curClip}"/></clipPath>`);
      out.push(`<g clip-path="url(#${id})">`);
    } else out.push('<g>');
    gOpen = true;
  }
  function strokeAttr() {
    const p = dc.pen;
    if (!p || p.style === 5) return ' stroke="none"';
    const m = M();
    let w = p.cosmetic || !p.w ? 1 : p.w * scaleOf(m);
    let a = ` stroke="${p.color}" stroke-width="${f2(Math.max(w, 0.01))}"`;
    if (p.cosmetic || !p.w) a += ' vector-effect="non-scaling-stroke"';
    const st = p.style & 0xf;
    if (st >= 1 && st <= 4) {
      const u = Math.max(1, p.cosmetic || !p.w ? 1 : w);
      a += ` stroke-dasharray="${[0, `${u * 4} ${u * 2}`, `${u} ${u}`, `${u * 4} ${u * 2} ${u} ${u * 2}`, `${u * 4} ${u * 2} ${u} ${u * 2} ${u} ${u * 2}`][st]}"`;
    }
    const cap = p.endcap != null ? p.endcap : 0, join = p.join != null ? p.join : 0;
    a += ` stroke-linecap="${['round', 'square', 'butt'][cap] || 'round'}" stroke-linejoin="${['round', 'bevel', 'miter'][join] || 'round'}"`;
    return a;
  }
  function fillAttr(evenodd) {
    const b = dc.brush;
    if (!b || b.style === 1) return ' fill="none"';
    let a;
    if (b.style === 2) {
      // arsir: pola garis
      const id = 'h' + ++clipId;
      const hs = b.hatch || 0;
      const lines = [['M0 4H8'], ['M4 0V8'], ['M0 8L8 0'], ['M0 0L8 8'], ['M0 4H8M4 0V8'], ['M0 8L8 0M0 0L8 8']][hs] || ['M0 4H8'];
      defs.push(`<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse">${dc.bkMode === 2 ? `<rect width="8" height="8" fill="${dc.bkColor}"/>` : ''}<path d="${lines[0]}" stroke="${b.color}" stroke-width="1"/></pattern>`);
      a = ` fill="url(#${id})"`;
    } else if (b.style === 3 && b.mono) {
      // kuas pola 1-bit: bit 0 = warna teks, bit 1 = warna latar
      const { w, h, bits } = b.mono;
      let ones = 0;
      for (let i = 0; i < bits.length; i++) ones += bits[i];
      if (ones === 0 || ones === bits.length) a = ` fill="${ones ? dc.bkColor : dc.textColor}"`;
      else {
        const id = 'p' + ++clipId;
        let r = `<rect width="${w}" height="${h}" fill="${dc.bkColor}"/>`;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!bits[y * w + x]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${dc.textColor}"/>`;
        defs.push(`<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${r}</pattern>`);
        a = ` fill="url(#${id})"`;
      }
    } else if (b.style === 3 && b.img) {
      const id = 'p' + ++clipId;
      defs.push(`<pattern id="${id}" width="${b.img.w}" height="${b.img.h}" patternUnits="userSpaceOnUse"><image href="${b.img.url}" width="${b.img.w}" height="${b.img.h}"/></pattern>`);
      a = ` fill="url(#${id})"`;
    } else a = ` fill="${b.color || '#000'}"`;
    if (evenodd != null ? evenodd : dc.polyFill === 1) a += ' fill-rule="evenodd"';
    return a;
  }
  function flushLine() {
    if (!lineBuf) return;
    ensureGroup();
    out.push(`<path d="${lineBuf}" fill="none"${strokeAttr()}/>`);
    drawn++;
    lineBuf = null;
  }
  function shape(d, fill, stroke) {
    if (path != null) { path += d; return; }
    flushLine();
    if (!d) return;
    const fa = fill ? fillAttr() : ' fill="none"';
    const sa = stroke ? strokeAttr() : ' stroke="none"';
    if (fa === ' fill="none"' && sa === ' stroke="none"') return;
    ensureGroup();
    out.push(`<path d="${d}"${fa}${sa}/>`);
    drawn++;
  }
  function polyD(pts, close) {
    if (!pts.length) return '';
    const m = M();
    let d = 'M' + P(pts[0][0], pts[0][1], m);
    for (let i = 1; i < pts.length; i++) d += 'L' + P(pts[i][0], pts[i][1], m);
    return close ? d + 'Z' : d;
  }
  function bezD(start, pts, withMove) {
    const m = M();
    let d = withMove ? 'M' + P(start[0], start[1], m) : '';
    for (let i = 0; i + 2 < pts.length; i += 3) d += 'C' + P(pts[i][0], pts[i][1], m) + ' ' + P(pts[i + 1][0], pts[i + 1][1], m) + ' ' + P(pts[i + 2][0], pts[i + 2][1], m);
    return d;
  }
  // busur elips di ruang logika, dari sudut t0 sejauh sw (radian, y ke bawah) -> segmen bezier
  function arcSegs(cx, cy, rx, ry, t0, sw, m, withMove) {
    let d = '';
    const n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2) - 1e-9));
    const st = sw / n;
    const k = (4 / 3) * Math.tan(st / 4);
    let t = t0;
    const pt = (a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    if (withMove) { const p = pt(t); d += 'M' + P(p[0], p[1], m); }
    for (let i = 0; i < n; i++) {
      const t1 = t + st;
      const p0 = pt(t), p3 = pt(t1);
      const c1 = [p0[0] - k * rx * Math.sin(t), p0[1] + k * ry * Math.cos(t)];
      const c2 = [p3[0] + k * rx * Math.sin(t1), p3[1] - k * ry * Math.cos(t1)];
      d += 'C' + P(c1[0], c1[1], m) + ' ' + P(c2[0], c2[1], m) + ' ' + P(p3[0], p3[1], m);
      t = t1;
    }
    return d;
  }
  function ellipseD(l, t, r, b) {
    const m = M();
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2;
    return arcSegs(cx, cy, rx, ry, 0, Math.PI * 2, m, true) + 'Z';
  }
  function arcD(l, t, r, b, xs, ys, xe, ye, kind) {
    // kind: 0 arc, 1 chord, 2 pie
    const m = M();
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2 || 1, ry = Math.abs(b - t) / 2 || 1;
    const a0 = Math.atan2((ys - cy) / ry, (xs - cx) / rx), a1 = Math.atan2((ye - cy) / ry, (xe - cx) / rx);
    // GDI: berlawanan jarum jam (di layar y ke bawah = sudut mengecil)
    let sw = a1 - a0;
    if (dc.arcDir === 1) { while (sw >= 0) sw -= Math.PI * 2; } else { while (sw <= 0) sw += Math.PI * 2; }
    if (Math.abs(a1 - a0) < 1e-9) sw = dc.arcDir === 1 ? -Math.PI * 2 : Math.PI * 2;
    let d = '';
    if (kind === 2) d = 'M' + P(cx, cy, m) + 'L' + P(cx + rx * Math.cos(a0), cy + ry * Math.sin(a0), m) + arcSegs(cx, cy, rx, ry, a0, sw, m, false) + 'Z';
    else d = arcSegs(cx, cy, rx, ry, a0, sw, m, true) + (kind === 1 ? 'Z' : '');
    return d;
  }
  function rectD(l, t, r, b) {
    return polyD([[l, t], [r, t], [r, b], [l, b]], true);
  }
  function roundRectD(l, t, r, b, w, h) {
    const rx = Math.min(Math.abs(w) / 2, Math.abs(r - l) / 2), ry = Math.min(Math.abs(h) / 2, Math.abs(b - t) / 2);
    if (!rx || !ry) return rectD(l, t, r, b);
    const L = Math.min(l, r), R = Math.max(l, r), Tt = Math.min(t, b), B = Math.max(t, b);
    const m = M();
    let d = 'M' + P(L + rx, Tt, m) + 'L' + P(R - rx, Tt, m);
    d += arcSegs(R - rx, Tt + ry, rx, ry, -Math.PI / 2, Math.PI / 2, m, false) + 'L' + P(R, B - ry, m);
    d += arcSegs(R - rx, B - ry, rx, ry, 0, Math.PI / 2, m, false) + 'L' + P(L + rx, B, m);
    d += arcSegs(L + rx, B - ry, rx, ry, Math.PI / 2, Math.PI / 2, m, false) + 'L' + P(L, Tt + ry, m);
    d += arcSegs(L + rx, Tt + ry, rx, ry, Math.PI, Math.PI / 2, m, false) + 'Z';
    return d;
  }
  function image(url, x, y, w, h, rop) {
    if (path != null) return;
    flushLine();
    const m = M();
    const p0 = T(x, y, m), p1 = T(x + w, y + h, m);
    const X = Math.min(p0[0], p1[0]), Y = Math.min(p0[1], p1[1]), W = Math.abs(p1[0] - p0[0]), H = Math.abs(p1[1] - p0[1]);
    if (!W || !H) return;
    const fx = p1[0] < p0[0], fy = p1[1] < p0[1];
    const tf = fx || fy ? ` transform="translate(${f2(fx ? 2 * X + W : 0)} ${f2(fy ? 2 * Y + H : 0)}) scale(${fx ? -1 : 1} ${fy ? -1 : 1})"` : '';
    const blend = rop === 0x8800c6 ? ' style="mix-blend-mode:multiply"' : rop === 0xee0086 ? ' style="mix-blend-mode:screen"' : rop === 0x660046 ? ' style="mix-blend-mode:difference"' : '';
    ensureGroup();
    out.push(`<image href="${url}" x="${f2(X)}" y="${f2(Y)}" width="${f2(W)}" height="${f2(H)}" preserveAspectRatio="none"${tf}${blend}/>`);
    drawn++;
  }
  function dibUrl(u8, off, len) {
    const bm = dibToBmp(u8, off, len);
    if (!bm) return null;
    let w = 0, h = 0;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (off + 12 <= u8.length) {
      const hs = dv.getUint32(off, true);
      if (hs === 12) { w = dv.getUint16(off + 4, true); h = dv.getUint16(off + 6, true); } else if (off + 12 <= u8.length) { w = dv.getInt32(off + 4, true); h = Math.abs(dv.getInt32(off + 8, true)); }
    }
    return { url: `data:${bm.mime};base64,${b64(bm.u8)}`, w, h };
  }
  function text(str, x, y, opts = {}) {
    if (path != null || !str) return;
    flushLine();
    const f = dc.font || { h: -12, weight: 400, italic: false, face: 'Arial', esc: 0, under: false, strike: false };
    const m = M();
    let [X, Y] = T(x, y, m);
    const sc = Math.abs(m[3]) || scaleOf(m);
    let size = Math.abs(f.h || 12) * (f.h > 0 ? 0.82 : 1) * sc;
    if (!(size > 0)) size = 12;
    const ta = dc.textAlign;
    const hAlign = ta & 6, vAlign = ta & 24;
    let anchor = hAlign === 6 ? 'middle' : hAlign === 2 ? 'end' : 'start';
    let dy = vAlign === 24 ? 0 : vAlign === 8 ? -0.22 * size : 0.86 * size;
    let s = str;
    if (/symbol/i.test(f.face) || f.charset === 2) s = Array.from(s, (c) => { let k = c.charCodeAt(0); if (k >= 0xf000) k -= 0xf000; return SYMBOL[k] || String.fromCharCode(k); }).join('');
    else s = s.replace(/[-]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xf000));
    s = s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
    if (!s.trim()) return;
    if (opts.opaque && opts.rect) {
      const [l, t, r, b] = opts.rect;
      ensureGroup();
      const a = T(l, t, m), c = T(r, b, m);
      out.push(`<rect x="${f2(Math.min(a[0], c[0]))}" y="${f2(Math.min(a[1], c[1]))}" width="${f2(Math.abs(c[0] - a[0]))}" height="${f2(Math.abs(c[1] - a[1]))}" fill="${dc.bkColor}"/>`);
    }
    let xs = '';
    const rot = f.esc ? -f.esc / 10 : 0;
    if (opts.dx && opts.dx.length >= s.length && !rot && Math.abs(m[1]) < 1e-9 && s.length === str.length) {
      // posisi tiap huruf persis seperti di file
      let acc = x;
      const arr = [];
      let total = 0;
      for (let i = 0; i < s.length; i++) total += opts.dx[i];
      if (anchor === 'end') acc = x - total; else if (anchor === 'middle') acc = x - total / 2;
      for (let i = 0; i < s.length; i++) { arr.push(f2(T(acc, y, m)[0])); acc += opts.dx[i]; }
      xs = arr.join(' ');
      anchor = 'start';
    }
    const face = (f.face || 'Arial').replace(/[^\w \-]/g, '');
    let st = `font-family:'${face}',Arial,sans-serif;font-size:${f2(size)}px;`;
    if (f.weight >= 600) st += 'font-weight:bold;';
    if (f.italic) st += 'font-style:italic;';
    if (f.under || f.strike) st += `text-decoration:${f.under ? 'underline' : ''} ${f.strike ? 'line-through' : ''};`;
    ensureGroup();
    out.push(`<text x="${xs || f2(X)}" y="${f2(Y)}" dy="${f2(dy)}" fill="${dc.textColor}" text-anchor="${anchor}" style="${st}white-space:pre"${rot ? ` transform="rotate(${f2(rot)} ${f2(X)} ${f2(Y)})"` : ''}>${xesc(s)}</text>`);
    drawn++;
  }
  function setClipRect(l, t, r, b) {
    const d = rectD(l, t, r, b);
    // irisan dengan klip sebelumnya: cukup pakai yang terbaru bila sebelumnya kosong
    dc.clip = d;
  }
  return {
    get dc() { return dc; },
    set dc(v) { dc = v; },
    M, T,
    save() { flushLine(); stack.push(JSON.parse(JSON.stringify(dc))); },
    restore(n) {
      flushLine();
      let k = n < 0 ? -n : stack.length - n;
      if (k < 1) k = 1;
      let s = null;
      while (k-- > 0 && stack.length) s = stack.pop();
      if (s) dc = s;
    },
    moveTo(x, y) { if (path != null) { path += 'M' + P(x, y); } else { if (lineBuf) lineBuf += 'M' + P(x, y); } dc.cur = [x, y]; },
    lineTo(x, y) {
      if (path != null) { if (!/[ML][^A-Z]*$|[CZ]/.test(path) || path === '') path += 'M' + P(dc.cur[0], dc.cur[1]); path += 'L' + P(x, y); }
      else {
        if (!lineBuf) lineBuf = 'M' + P(dc.cur[0], dc.cur[1]);
        lineBuf += 'L' + P(x, y);
      }
      dc.cur = [x, y];
    },
    poly(pts, close, fill) {
      if (!pts.length) return;
      if (path != null) { path += polyD(pts, close); return; }
      shape(polyD(pts, close), fill, true);
    },
    polyTo(pts) {
      if (!pts.length) return;
      if (path != null) { for (const p of pts) path += 'L' + P(p[0], p[1]); }
      else { flushLine(); shape(polyD([dc.cur, ...pts], false), false, true); }
      dc.cur = pts[pts.length - 1];
    },
    polyPoly(groups, close, fill) {
      let d = '';
      for (const g of groups) d += polyD(g, close);
      if (path != null) { path += d; return; }
      shape(d, fill, true);
    },
    bezier(pts, to) {
      if (!pts.length) return;
      if (to) {
        const d = bezD(dc.cur, pts, path == null || !path);
        if (path != null) path += d; else shape(d, false, true);
        dc.cur = pts[pts.length - 1];
      } else {
        const d = bezD(pts[0], pts.slice(1), true);
        if (path != null) path += d; else shape(d, false, true);
      }
    },
    rect(l, t, r, b) { shape(rectD(l, t, r, b), true, true); },
    fillRect(l, t, r, b, color) {
      if (path != null) return;
      flushLine();
      const fa = color ? ` fill="${color}"` : fillAttr(false);
      if (fa === ' fill="none"') return;
      ensureGroup();
      out.push(`<path d="${rectD(l, t, r, b)}"${fa}/>`);
      drawn++;
    },
    monoOf: monoDib,
    roundRect(l, t, r, b, w, h) { shape(roundRectD(l, t, r, b, w, h), true, true); },
    ellipse(l, t, r, b) { shape(ellipseD(l, t, r, b), true, true); },
    arc(l, t, r, b, xs, ys, xe, ye, kind) {
      const d = arcD(l, t, r, b, xs, ys, xe, ye, kind);
      if (path != null) { path += d; return; }
      shape(d, kind > 0, true);
    },
    beginPath() { flushLine(); path = ''; },
    endPath() { /* path disimpan sampai dipakai */ this._path = path; path = null; },
    closeFigure() { if (path != null) path += 'Z'; },
    abortPath() { path = null; this._path = null; },
    usePath(fill, stroke) {
      const d = this._path != null ? this._path : path;
      path = null;
      this._path = null;
      if (d) shape(d, fill, stroke);
    },
    clipPath() {
      const d = this._path != null ? this._path : path;
      path = null;
      this._path = null;
      if (d) dc.clip = d;
    },
    resetClip() { dc.clip = null; },
    clipRect: setClipRect,
    image, dibUrl, text, flushLine,
    finish(vb) {
      flushLine();
      if (gOpen) out.push('</g>');
      if (!drawn) return null;
      const [x, y, w, h] = vb;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)}" width="${f2(w)}" height="${f2(h)}" preserveAspectRatio="none">${defs.length ? '<defs>' + defs.join('') + '</defs>' : ''}${out.join('')}</svg>`;
    },
  };
}

// ---------------------------------------------------------------- EMF

function emfToSvg(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const i32 = (o) => dv.getInt32(o, true), u32 = (o) => dv.getUint32(o, true), i16 = (o) => dv.getInt16(o, true), u16 = (o) => dv.getUint16(o, true);
  const f32 = (o) => dv.getFloat32(o, true);
  const hdrSize = u32(4);
  const bounds = [i32(8), i32(12), i32(16), i32(20)];
  const frame = [i32(24), i32(28), i32(32), i32(36)];
  let devW = 1024, devH = 768, mmW = 320, mmH = 240;
  if (hdrSize >= 88) { devW = i32(72) || devW; devH = i32(76) || devH; mmW = i32(80) || mmW; mmH = i32(84) || mmH; }
  const pxPerMM = devW / mmW;
  const cv = makeCanvas(pxPerMM);
  const objs = [];
  const utf16 = (o, n) => { let s = ''; for (let i = 0; i < n && o + i * 2 + 1 < u8.length; i++) s += String.fromCharCode(u16(o + i * 2)); return s; };
  let pos = 0, guard = 0;
  while (pos + 8 <= u8.length && guard++ < 1000000) {
    const type = u32(pos), size = u32(pos + 4);
    if (size < 8 || pos + size > u8.length) break;
    const b = pos + 8;
    const dc = cv.dc;
    const pts32 = (o, n) => { const a = []; for (let i = 0; i < n && o + i * 8 + 8 <= pos + size; i++) a.push([i32(o + i * 8), i32(o + i * 8 + 4)]); return a; };
    const pts16 = (o, n) => { const a = []; for (let i = 0; i < n && o + i * 4 + 4 <= pos + size; i++) a.push([i16(o + i * 4), i16(o + i * 4 + 2)]); return a; };
    try {
      switch (type) {
        case 2: case 85: { const n = u32(b + 16); const p = type === 2 ? pts32(b + 20, n) : pts16(b + 20, n); cv.bezier(p, false); break; }
        case 3: case 86: { const n = u32(b + 16); cv.poly(type === 3 ? pts32(b + 20, n) : pts16(b + 20, n), true, true); break; }
        case 4: case 87: { const n = u32(b + 16); cv.poly(type === 4 ? pts32(b + 20, n) : pts16(b + 20, n), false, false); break; }
        case 5: case 88: { const n = u32(b + 16); cv.bezier(type === 5 ? pts32(b + 20, n) : pts16(b + 20, n), true); break; }
        case 6: case 89: { const n = u32(b + 16); cv.polyTo(type === 6 ? pts32(b + 20, n) : pts16(b + 20, n)); break; }
        case 7: case 8: case 90: case 91: {
          const np = u32(b + 16);
          let o = b + 24 + np * 4;
          const groups = [];
          for (let i = 0; i < np && i < 100000; i++) {
            const c = u32(b + 24 + i * 4);
            const big = type === 7 || type === 8;
            groups.push(big ? pts32(o, c) : pts16(o, c));
            o += c * (big ? 8 : 4);
          }
          cv.polyPoly(groups, type === 8 || type === 91, type === 8 || type === 91);
          break;
        }
        case 9: dc.winExt = [i32(b), i32(b + 4)]; break;
        case 10: dc.winOrg = [i32(b), i32(b + 4)]; break;
        case 11: dc.vpExt = [i32(b), i32(b + 4)]; break;
        case 12: dc.vpOrg = [i32(b), i32(b + 4)]; break;
        case 17: dc.mapMode = u32(b); break;
        case 18: dc.bkMode = u32(b); break;
        case 19: dc.polyFill = u32(b); break;
        case 22: dc.textAlign = u32(b); break;
        case 24: dc.textColor = rgb(u32(b)); break;
        case 25: dc.bkColor = rgb(u32(b)); break;
        case 27: cv.moveTo(i32(b), i32(b + 4)); break;
        case 30: cv.clipRect(i32(b), i32(b + 4), i32(b + 8), i32(b + 12)); break;
        case 33: cv.save(); break;
        case 34: cv.restore(i32(b)); break;
        case 35: dc.world = [f32(b), f32(b + 4), f32(b + 8), f32(b + 12), f32(b + 16), f32(b + 20)]; break;
        case 36: {
          const x = [f32(b), f32(b + 4), f32(b + 8), f32(b + 12), f32(b + 16), f32(b + 20)];
          const mode = u32(b + 24);
          const mul = (p, q) => [p[0] * q[0] + p[1] * q[2], p[0] * q[1] + p[1] * q[3], p[2] * q[0] + p[3] * q[2], p[2] * q[1] + p[3] * q[3], p[4] * q[0] + p[5] * q[2] + q[4], p[4] * q[1] + p[5] * q[3] + q[5]];
          if (mode === 1) dc.world = [1, 0, 0, 1, 0, 0];
          else if (mode === 2) dc.world = mul(x, dc.world);
          else if (mode === 3) dc.world = mul(dc.world, x);
          else if (mode === 4) dc.world = x;
          break;
        }
        case 37: {
          const ih = u32(b);
          const o = ih & 0x80000000 ? STOCK[ih & 0x7fffffff] : objs[ih];
          if (o && o.kind === 'pen') dc.pen = o;
          else if (o && o.kind === 'brush') dc.brush = o;
          else if (o && o.kind === 'font') dc.font = o;
          break;
        }
        case 38: {
          const style = u32(b + 4), w = i32(b + 8);
          objs[u32(b)] = { kind: 'pen', style: style & 0xf, w, color: rgb(u32(b + 16)), cosmetic: w <= 1, endcap: [0, 1, 2][(style >> 8) & 0xf], join: [0, 1, 2][(style >> 12) & 0xf] };
          break;
        }
        case 95: {
          const style = u32(b + 20), w = u32(b + 24), bstyle = u32(b + 28), col = u32(b + 32);
          objs[u32(b)] = { kind: 'pen', style: bstyle === 1 ? 5 : style & 0xf, w, color: rgb(col), cosmetic: !(style & 0x10000), endcap: (style >> 8) & 0xf, join: (style >> 12) & 0xf };
          break;
        }
        case 39: objs[u32(b)] = { kind: 'brush', style: u32(b + 4), color: rgb(u32(b + 8)), hatch: u32(b + 12) }; break;
        case 93: case 94: {
          const offBmi = u32(b + 8), cbBmi = u32(b + 12), offBits = u32(b + 16), cbBits = u32(b + 20);
          const mono = cbBmi ? monoDib(u8, pos + offBmi, pos + offBits) : null;
          const img = cbBmi && !mono ? cv.dibUrl(u8, pos + offBmi, cbBmi + cbBits) : null;
          objs[u32(b)] = { kind: 'brush', style: mono || img ? 3 : 0, img, mono, color: '#808080' };
          break;
        }
        case 40: objs[u32(b)] = null; break;
        case 82: {
          const o = b + 4;
          let face = utf16(o + 28, 32);
          face = face.split('\0')[0];
          objs[u32(b)] = { kind: 'font', h: i32(o), esc: i32(o + 8), weight: i32(o + 16), italic: !!u8[o + 20], under: !!u8[o + 21], strike: !!u8[o + 22], charset: u8[o + 23], face };
          break;
        }
        case 42: cv.ellipse(i32(b), i32(b + 4), i32(b + 8), i32(b + 12)); break;
        case 43: cv.rect(i32(b), i32(b + 4), i32(b + 8), i32(b + 12)); break;
        case 44: cv.roundRect(i32(b), i32(b + 4), i32(b + 8), i32(b + 12), i32(b + 16), i32(b + 20)); break;
        case 45: case 46: case 47: case 55:
          cv.arc(i32(b), i32(b + 4), i32(b + 8), i32(b + 12), i32(b + 16), i32(b + 20), i32(b + 24), i32(b + 28), type === 46 ? 1 : type === 47 ? 2 : 0);
          break;
        case 54: cv.lineTo(i32(b), i32(b + 4)); break;
        case 57: dc.arcDir = u32(b); break;
        case 59: cv.beginPath(); break;
        case 60: cv.endPath(); break;
        case 61: cv.closeFigure(); break;
        case 62: cv.usePath(true, false); break;
        case 63: cv.usePath(true, true); break;
        case 64: cv.usePath(false, true); break;
        case 67: cv.clipPath(); break;
        case 68: cv.abortPath(); break;
        case 75: { const cb = u32(b); const mode = u32(b + 4); if (mode === 5 && !cb) cv.resetClip(); break; }
        case 76: case 77: case 114: {
          const x = i32(b + 16), y = i32(b + 20), w = i32(b + 24), h = i32(b + 28);
          const rop = type === 114 ? 0 : u32(b + 32);
          const offBmi = u32(b + 76), cbBmi = u32(b + 80), offBits = u32(b + 84), cbBits = u32(b + 88);
          if (cbBmi && cbBits) {
            let im = null;
            if (offBits === offBmi + cbBmi) im = cv.dibUrl(u8, pos + offBmi, cbBmi + cbBits);
            else { const dib = new Uint8Array(cbBmi + cbBits); dib.set(u8.subarray(pos + offBmi, pos + offBmi + cbBmi)); dib.set(u8.subarray(pos + offBits, pos + offBits + cbBits), cbBmi); im = cv.dibUrl(dib, 0, dib.length); }
            if (im) cv.image(im.url, x, y, w, h, rop);
          } else if (rop === 0x42) cv.fillRect(x, y, x + w, y + h, '#000000');
          else if (rop === 0xff0062) cv.fillRect(x, y, x + w, y + h, '#ffffff');
          else if (dc.brush && dc.brush.style !== 1 && rop !== 0x00aa0029) cv.fillRect(x, y, x + w, y + h, null);
          break;
        }
        case 80: case 81: {
          const x = i32(b + 16), y = i32(b + 20);
          const offBmi = u32(b + 40), cbBmi = u32(b + 44), offBits = u32(b + 48), cbBits = u32(b + 52);
          let w, h, rop = 0xcc0020;
          if (type === 81) { rop = u32(b + 60); w = i32(b + 64); h = i32(b + 68); } else { w = i32(b + 32); h = i32(b + 36); }
          if (cbBmi && cbBits) {
            let im = null;
            if (offBits === offBmi + cbBmi) im = cv.dibUrl(u8, pos + offBmi, cbBmi + cbBits);
            else { const dib = new Uint8Array(cbBmi + cbBits); dib.set(u8.subarray(pos + offBmi, pos + offBmi + cbBmi)); dib.set(u8.subarray(pos + offBits, pos + offBits + cbBits), cbBmi); im = cv.dibUrl(dib, 0, dib.length); }
            if (im) cv.image(im.url, x, y, w, h, rop);
          }
          break;
        }
        case 83: case 84: {
          const t = b + 28;
          const rx = i32(t), ry = i32(t + 4), n = u32(t + 8), offStr = u32(t + 12), opt = u32(t + 16);
          const rect = [i32(t + 20), i32(t + 24), i32(t + 28), i32(t + 32)];
          const offDx = u32(t + 36);
          let s = '';
          if (type === 84) s = utf16(pos + offStr, Math.min(n, 10000));
          else s = decodeAnsi(u8.subarray(pos + offStr, Math.min(u8.length, pos + offStr + n)), dc.font && dc.font.charset);
          let dx = null;
          if (offDx && pos + offDx + n * 4 <= pos + size) {
            dx = [];
            const stp = opt & 0x2000 ? 8 : 4;
            for (let i = 0; i < n; i++) dx.push(i32(pos + offDx + i * stp));
          }
          let X = rx, Y = ry;
          if (dc.textAlign & 1) { X = dc.cur[0]; Y = dc.cur[1]; }
          cv.text(s, X, Y, { dx, opaque: !!(opt & 2), rect });
          if (dc.textAlign & 1 && dx) dc.cur = [X + dx.reduce((a, c) => a + c, 0), Y];
          break;
        }
        default: break;
      }
    } catch (e) { /* record rusak: lewati */ }
    if (type === 14) break;
    pos += size;
  }
  // kotak tampilan: frame (0,01 mm) -> satuan perangkat; cadangan: bounds
  let vb;
  const fw = frame[2] - frame[0], fh = frame[3] - frame[1];
  const bb = [bounds[0], bounds[1], bounds[2] - bounds[0] + 1, bounds[3] - bounds[1] + 1];
  if (fw > 0 && fh > 0) {
    const kx = devW / (mmW * 100), ky = devH / (mmH * 100);
    vb = [frame[0] * kx, frame[1] * ky, fw * kx, fh * ky];
    // bingkai yang jelas tidak cocok dengan isi gambar -> pakai batas isi
    if (bb[2] > 1 && bb[3] > 1 && (bb[0] + bb[2] > vb[0] + vb[2] * 1.15 || bb[1] + bb[3] > vb[1] + vb[3] * 1.15 || bb[0] < vb[0] - vb[2] * 0.15 || bb[1] < vb[1] - vb[3] * 0.15)) vb = bb;
  } else vb = bb;
  if (!(vb[2] > 0 && vb[3] > 0)) return null;
  return cv.finish(vb);
}

// ---------------------------------------------------------------- WMF

function wmfToSvg(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const i16 = (o) => dv.getInt16(o, true), u16 = (o) => dv.getUint16(o, true), u32 = (o) => dv.getUint32(o, true);
  let pos = 0;
  let bbox = null;
  if (u32(0) === 0x9ac6cdd7) { bbox = [i16(6), i16(8), i16(10), i16(12)]; pos = 22; }
  if (pos + 18 > u8.length) return null;
  pos += u16(pos + 2) * 2;
  const cv = makeCanvas(96 / 25.4);
  const objs = [];
  const add = (o) => { let i = 0; while (objs[i]) i++; objs[i] = o; };
  const ansi = (o, n, charset) => {
    // huruf 2-byte (CJK) yang terhitung 1: byte keduanya ada di bantalan
    if (n % 2 === 1 && (charset === 128 || charset === 129 || charset === 134 || charset === 136) && u8[o + n - 1] >= 0x81 && !isLeadPaired(o, n)) n++;
    return decodeAnsi(u8.subarray(o, Math.min(u8.length, o + n)), charset);
  };
  const isLeadPaired = (o, n) => { let i = 0; while (i < n) { if (u8[o + i] >= 0x81) i += 2; else i++; } return i === n; };
  // Jendela (window) pertama = bingkai gambar; pemutar WMF memetakan jendela ke kotak tujuan.
  // jendela yang berlaku saat gambar pertama dibuat
  let org = null, ext = null;
  const DRAW = new Set([0x0213, 0x0418, 0x041b, 0x061c, 0x0817, 0x081a, 0x0830, 0x0324, 0x0325, 0x0538, 0x0521, 0x0a32, 0x0f43, 0x0b41, 0x0940, 0x061d]);
  for (let q = pos, g = 0; q + 6 <= u8.length && g < 1000000; g++) {
    const sz = u32(q) * 2, fn = u16(q + 4);
    if (sz < 6 || q + sz > u8.length || fn === 0) break;
    if (fn === 0x020b) org = [i16(q + 8), i16(q + 6)];
    if (fn === 0x020c) ext = [i16(q + 8), i16(q + 6)];
    if (DRAW.has(fn) && ext) break;
    q += sz;
  }
  if (!ext && bbox) { ext = [bbox[2] - bbox[0], bbox[3] - bbox[1]]; org = org || [bbox[0], bbox[1]]; }
  if (!ext || !ext[0] || !ext[1]) return null;
  org = org || [0, 0];
  {
    const dc0 = cv.dc;
    dc0.mapMode = 8; dc0.winOrg = org.slice(); dc0.winExt = ext.slice();
    dc0.vpExt = [Math.abs(ext[0]), Math.abs(ext[1])]; dc0.vpOrg = [0, 0];
  }
  let guard = 0;
  while (pos + 6 <= u8.length && guard++ < 1000000) {
    const sz = u32(pos) * 2, fn = u16(pos + 4);
    if (sz < 6 || pos + sz > u8.length) break;
    const p = pos + 6;
    const dc = cv.dc;
    const pts = (o, n) => { const a = []; for (let i = 0; i < n && o + i * 4 + 4 <= pos + sz; i++) a.push([i16(o + i * 4), i16(o + i * 4 + 2)]); return a; };
    try {
      switch (fn) {
        case 0x0000: break;
        case 0x0102: dc.bkMode = u16(p); break;
        case 0x0106: dc.polyFill = u16(p); break;
        case 0x012e: dc.textAlign = u16(p); break;
        case 0x001e: cv.save(); break;
        case 0x0127: cv.restore(i16(p)); break;
        case 0x0201: dc.bkColor = rgb(u32(p)); break;
        case 0x0209: dc.textColor = rgb(u32(p)); break;
        case 0x020b: dc.winOrg = [i16(p + 2), i16(p)]; break;
        case 0x020c: dc.winExt = [i16(p + 2), i16(p)]; break;
        case 0x020f: dc.winOrg = [dc.winOrg[0] + i16(p + 2), dc.winOrg[1] + i16(p)]; break;
        case 0x0213: cv.lineTo(i16(p + 2), i16(p)); break;
        case 0x0214: cv.moveTo(i16(p + 2), i16(p)); break;
        case 0x0416: cv.clipRect(i16(p + 6), i16(p + 4), i16(p + 2), i16(p)); break;
        case 0x0418: cv.ellipse(i16(p + 6), i16(p + 4), i16(p + 2), i16(p)); break;
        case 0x041b: cv.rect(i16(p + 6), i16(p + 4), i16(p + 2), i16(p)); break;
        case 0x061c: cv.roundRect(i16(p + 10), i16(p + 8), i16(p + 6), i16(p + 4), i16(p + 2), i16(p)); break;
        case 0x0817: case 0x081a: case 0x0830:
          cv.arc(i16(p + 14), i16(p + 12), i16(p + 10), i16(p + 8), i16(p + 6), i16(p + 4), i16(p + 2), i16(p), fn === 0x0830 ? 1 : fn === 0x081a ? 2 : 0);
          break;
        case 0x0324: cv.poly(pts(p + 2, i16(p)), true, true); break;
        case 0x0325: cv.poly(pts(p + 2, i16(p)), false, false); break;
        case 0x0538: {
          const n = u16(p);
          let o = p + 2 + n * 2;
          const groups = [];
          for (let i = 0; i < n; i++) { const c = u16(p + 2 + i * 2); groups.push(pts(o, c)); o += c * 4; }
          cv.polyPoly(groups, true, true);
          break;
        }
        case 0x02fa: {
          const style = u16(p), w = i16(p + 2);
          add({ kind: 'pen', style: style & 0xf, w, color: rgb(u32(p + 6)), cosmetic: w <= 1, endcap: (style >> 8) & 0xf, join: (style >> 12) & 0xf });
          break;
        }
        case 0x02fc: add({ kind: 'brush', style: u16(p), color: rgb(u32(p + 2)), hatch: u16(p + 6) }); break;
        case 0x0142: {
          const mono = monoDib(u8, p + 4, -1);
          const im = mono ? null : cv.dibUrl(u8, p + 4, pos + sz - p - 4);
          add({ kind: 'brush', style: mono || im ? 3 : 0, img: im, mono, color: '#808080' });
          break;
        }
        case 0x02fb: {
          let face = '';
          for (let i = 0; i < 32 && p + 18 + i < pos + sz; i++) { const c = u8[p + 18 + i]; if (!c) break; face += String.fromCharCode(c); }
          add({ kind: 'font', h: i16(p), esc: i16(p + 4), weight: i16(p + 8), italic: !!u8[p + 10], under: !!u8[p + 11], strike: !!u8[p + 12], charset: u8[p + 13], face });
          break;
        }
        case 0x00f7: case 0x01f9: case 0x06ff: add({ kind: 'other' }); break;
        case 0x012d: {
          const o = objs[u16(p)];
          if (o && o.kind === 'pen') dc.pen = o;
          else if (o && o.kind === 'brush') dc.brush = o;
          else if (o && o.kind === 'font') dc.font = o;
          break;
        }
        case 0x01f0: objs[u16(p)] = null; break;
        case 0x0521: {
          const n = i16(p);
          const s = ansi(p + 2, n, dc.font && dc.font.charset);
          const o = p + 2 + ((n + 1) & ~1);
          let X = i16(o + 2), Y = i16(o);
          if (dc.textAlign & 1) { X = dc.cur[0]; Y = dc.cur[1]; }
          cv.text(s, X, Y);
          break;
        }
        case 0x0a32: {
          let Y = i16(p), X = i16(p + 2);
          const n = i16(p + 4), opt = u16(p + 6);
          let o = p + 8;
          let rect = null;
          if (opt & 6) { rect = [i16(o), i16(o + 2), i16(o + 4), i16(o + 6)]; o += 8; }
          const s = ansi(o, n, dc.font && dc.font.charset);
          o += (n + 1) & ~1;
          let dx = null;
          if (o + n * 2 <= pos + sz) { dx = []; for (let i = 0; i < n; i++) dx.push(i16(o + i * 2)); }
          if (dc.textAlign & 1) { X = dc.cur[0]; Y = dc.cur[1]; }
          cv.text(s, X, Y, { dx, opaque: !!(opt & 2), rect });
          if (dc.textAlign & 1 && dx) dc.cur = [X + dx.reduce((a, c) => a + c, 0), Y];
          break;
        }
        case 0x0f43: case 0x0b41: case 0x0940: {
          const rop = u32(p);
          let x, y, w, h, dib;
          if (fn === 0x0f43) { h = i16(p + 14); w = i16(p + 16); y = i16(p + 18); x = i16(p + 20); dib = p + 22; }
          else if (fn === 0x0b41) { h = i16(p + 12); w = i16(p + 14); y = i16(p + 16); x = i16(p + 18); dib = p + 20; }
          else { h = i16(p + 8); w = i16(p + 10); y = i16(p + 12); x = i16(p + 14); dib = p + 16; }
          if (dib + 40 <= pos + sz) {
            const im = cv.dibUrl(u8, dib, pos + sz - dib);
            if (im) cv.image(im.url, x, y, w, h, rop);
          } else if (fn !== 0x0f43) {
            // tanpa bitmap: isi dengan kuas (PATCOPY)
            const yy = i16(p + (fn === 0x0b41 ? 14 : 10)), xx = i16(p + (fn === 0x0b41 ? 16 : 12));
            const hh = i16(p + (fn === 0x0b41 ? 10 : 6)), ww = i16(p + (fn === 0x0b41 ? 12 : 8));
            if (dc.brush && dc.brush.style !== 1) cv.fillRect(xx, yy, xx + ww, yy + hh, null);
          }
          break;
        }
        case 0x061d: {
          const rop = u32(p), h = i16(p + 4), w = i16(p + 6), y = i16(p + 8), x = i16(p + 10);
          if (rop === 0x42 || rop === 0xff0062) cv.fillRect(x, y, x + w, y + h, rop === 0x42 ? '#000000' : '#ffffff');
          else if (dc.brush && dc.brush.style !== 1) cv.fillRect(x, y, x + w, y + h, null);
          break;
        }
        case 0x012c: cv.resetClip(); break;
        default: break;
      }
    } catch (e) { /* lewati record rusak */ }
    if (fn === 0) break;
    pos += sz;
  }
  return cv.finish([0, 0, Math.abs(ext[0]), Math.abs(ext[1])]);
}

/** EMF atau WMF -> teks SVG, atau null bila tidak ada yang bisa digambar. */
export function metafileToSvg(u8) {
  if (!u8 || u8.length < 40) return null;
  try {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) === 1 && u8.length > 44 && dv.getUint32(40, true) === 0x464d4520) return emfToSvg(u8);
    const k = dv.getUint32(0, true);
    if (k === 0x9ac6cdd7 || dv.getUint16(0, true) === 1 || dv.getUint16(0, true) === 2) return wmfToSvg(u8);
  } catch (e) {
    console.warn('metafile', e);
  }
  return null;
}

/** EMF/WMF -> {u8, mime}: gambar vektor (SVG) bila bisa, kalau tidak bitmap di dalamnya. */
export function metafileImage(u8) {
  const svg = metafileToSvg(u8);
  if (svg) return { u8: new TextEncoder().encode(svg), mime: 'image/svg+xml' };
  return metafileToImage(u8);
}
