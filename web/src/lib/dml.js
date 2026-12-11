// DrawingML: warna tema, isian, garis, dan bentuk (preset + custom) untuk PPTX.
import { kid, kids, at, num } from '../util.js';
import PRESETS from './presets.js';

export const EMU_PX = 9525;
export const px = (emu) => num(emu) / EMU_PX;

// ---------------------------------------------------------------- warna

const PRST = {
  black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', cyan: '00FFFF', magenta: 'FF00FF',
  gray: '808080', grey: '808080', ltGray: 'D3D3D3', dkGray: 'A9A9A9', orange: 'FFA500', purple: '800080', navy: '000080', maroon: '800000',
  olive: '808000', teal: '008080', silver: 'C0C0C0', lime: '00FF00', brown: 'A52A2A', pink: 'FFC0CB', gold: 'FFD700', darkBlue: '00008B',
  darkRed: '8B0000', darkGreen: '006400', lightBlue: 'ADD8E6', lightGreen: '90EE90', lightYellow: 'FFFFE0',
};
const COLOR_TAGS = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr']);

function hex(s) {
  s = String(s || '000000').replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const n = parseInt(s.slice(0, 6), 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
}
function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  return { h: hh, s, l };
}
function fromHsl(hh, s, l, a) {
  const f = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r, g, b;
  if (s === 0) r = g = b = l;
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = f(p, q, hh + 1 / 3); g = f(p, q, hh); b = f(p, q, hh - 1 / 3);
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255), a };
}
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const gam = (c) => { c = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, c)) * 255); };

/** Baca warna dari elemen warna atau dari induk yang berisi elemen warna. C = {theme, clrMap, ph} */
export function readColor(el, C) {
  if (!el) return null;
  let c = COLOR_TAGS.has(el.localName) ? el : null;
  if (!c) for (let k = el.firstElementChild; k; k = k.nextElementSibling) if (COLOR_TAGS.has(k.localName)) { c = k; break; }
  if (!c) return null;
  let col;
  switch (c.localName) {
    case 'srgbClr': col = hex(at(c, 'val')); break;
    case 'sysClr': col = hex(at(c, 'lastClr') || (at(c, 'val') === 'window' ? 'FFFFFF' : '000000')); break;
    case 'prstClr': col = hex(PRST[at(c, 'val')] || '000000'); break;
    case 'scrgbClr': col = { r: gam(num(at(c, 'r')) / 1e5), g: gam(num(at(c, 'g')) / 1e5), b: gam(num(at(c, 'b')) / 1e5), a: 1 }; break;
    case 'hslClr': col = fromHsl(num(at(c, 'hue')) / 21600000, num(at(c, 'sat')) / 1e5, num(at(c, 'lum')) / 1e5, 1); break;
    default: {
      const v = at(c, 'val');
      if (v === 'phClr') col = C && C.ph ? Object.assign({}, C.ph) : { r: 0, g: 0, b: 0, a: 1 };
      else {
        const map = (C && C.clrMap) || {};
        const name = map[v] || { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }[v] || v;
        const tc = (C && C.theme && C.theme.colors) || {};
        col = hex(tc[name] || tc[v] || DEFAULT_THEME[name] || '000000');
      }
    }
  }
  for (let m = c.firstElementChild; m; m = m.nextElementSibling) {
    const val = num(at(m, 'val')) / 1e5;
    switch (m.localName) {
      case 'alpha': col.a = val; break;
      case 'alphaMod': col.a *= val; break;
      case 'alphaOff': col.a = Math.max(0, Math.min(1, col.a + val)); break;
      case 'lumMod': case 'lumOff': case 'satMod': case 'satOff': case 'hueMod': case 'hueOff': case 'lum': case 'sat': case 'hue': {
        const hs = toHsl(col);
        if (m.localName === 'lumMod') hs.l *= val;
        else if (m.localName === 'lumOff') hs.l += val;
        else if (m.localName === 'lum') hs.l = val;
        else if (m.localName === 'satMod') hs.s *= val;
        else if (m.localName === 'satOff') hs.s += val;
        else if (m.localName === 'sat') hs.s = val;
        else if (m.localName === 'hueMod') hs.h *= val;
        else if (m.localName === 'hueOff') hs.h += num(at(m, 'val')) / 21600000;
        else if (m.localName === 'hue') hs.h = num(at(m, 'val')) / 21600000;
        hs.l = Math.max(0, Math.min(1, hs.l)); hs.s = Math.max(0, Math.min(1, hs.s)); hs.h = ((hs.h % 1) + 1) % 1;
        col = fromHsl(hs.h, hs.s, hs.l, col.a);
        break;
      }
      case 'tint': col = { r: gam(lin(col.r) * val + (1 - val)), g: gam(lin(col.g) * val + (1 - val)), b: gam(lin(col.b) * val + (1 - val)), a: col.a }; break;
      case 'shade': col = { r: gam(lin(col.r) * val), g: gam(lin(col.g) * val), b: gam(lin(col.b) * val), a: col.a }; break;
      case 'inv': col = { r: 255 - col.r, g: 255 - col.g, b: 255 - col.b, a: col.a }; break;
      case 'gray': { const y = Math.round(col.r * 0.3 + col.g * 0.59 + col.b * 0.11); col = { r: y, g: y, b: y, a: col.a }; break; }
      case 'comp': { const hs = toHsl(col); col = fromHsl((hs.h + 0.5) % 1, hs.s, hs.l, col.a); break; }
      default:
    }
  }
  return col;
}

export function css(col) {
  if (!col) return 'transparent';
  const a = Math.max(0, Math.min(1, col.a == null ? 1 : col.a));
  if (a >= 0.999) return '#' + ((1 << 24) | (col.r << 16) | (col.g << 8) | col.b).toString(16).slice(1);
  return `rgba(${col.r},${col.g},${col.b},${a.toFixed(3)})`;
}

export function mix(col, f) {
  // f < 0 menggelapkan, f > 0 mencerahkan (untuk isian "darken"/"lighten" pada bentuk preset)
  if (!col) return col;
  const t = f < 0 ? 0 : 255;
  const k = Math.abs(f);
  return { r: Math.round(col.r + (t - col.r) * k), g: Math.round(col.g + (t - col.g) * k), b: Math.round(col.b + (t - col.b) * k), a: col.a };
}

export const DEFAULT_THEME = {
  dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5',
  accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72',
};

export function readTheme(doc) {
  const t = { colors: Object.assign({}, DEFAULT_THEME), major: 'Calibri Light', minor: 'Calibri', majorEa: '', minorEa: '', fills: [], lines: [], effects: [], bgFills: [] };
  if (!doc) return t;
  const te = doc.documentElement;
  const elems = te.getElementsByTagNameNS('*', 'clrScheme');
  const cs = elems[0];
  if (cs) {
    for (const c of kids(cs)) {
      const s = kid(c, 'srgbClr');
      const y = kid(c, 'sysClr');
      if (s) t.colors[c.localName] = at(s, 'val');
      else if (y) t.colors[c.localName] = at(y, 'lastClr') || (at(y, 'val') === 'window' ? 'FFFFFF' : '000000');
    }
  }
  const fs = te.getElementsByTagNameNS('*', 'fontScheme')[0];
  if (fs) {
    const mj = kid(fs, 'majorFont'), mn = kid(fs, 'minorFont');
    if (mj) { t.major = at(kid(mj, 'latin'), 'typeface') || t.major; t.majorEa = at(kid(mj, 'ea'), 'typeface') || ''; }
    if (mn) { t.minor = at(kid(mn, 'latin'), 'typeface') || t.minor; t.minorEa = at(kid(mn, 'ea'), 'typeface') || ''; }
  }
  const fmt = te.getElementsByTagNameNS('*', 'fmtScheme')[0];
  if (fmt) {
    t.fills = kids(kid(fmt, 'fillStyleLst'));
    t.lines = kids(kid(fmt, 'lnStyleLst'));
    t.effects = kids(kid(fmt, 'effectStyleLst'));
    t.bgFills = kids(kid(fmt, 'bgFillStyleLst'));
  }
  return t;
}

// ---------------------------------------------------------------- isian & garis

const FILL_TAGS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

/** Cari elemen isian langsung di dalam el (spPr, bgPr, tcPr, rPr...). */
export function fillEl(el) {
  if (!el) return null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (FILL_TAGS.has(c.localName)) return c;
  return null;
}

/** Ubah elemen isian jadi objek {type, color, stops, angle, radial, blip, tile}. */
export function readFill(f, C) {
  if (!f) return null;
  switch (f.localName) {
    case 'noFill': return { type: 'none' };
    case 'solidFill': return { type: 'solid', color: readColor(f, C) || { r: 0, g: 0, b: 0, a: 1 } };
    case 'gradFill': {
      const stops = [];
      for (const gs of kids(kid(f, 'gsLst'), 'gs')) stops.push({ pos: num(at(gs, 'pos')) / 1e5, color: readColor(gs, C) });
      stops.sort((a, b) => a.pos - b.pos);
      if (!stops.length) return { type: 'none' };
      const linE = kid(f, 'lin');
      const pathE = kid(f, 'path');
      const g = { type: 'grad', stops, angle: linE ? num(at(linE, 'ang')) / 60000 : 90, radial: !!pathE && !linE, color: stops[Math.floor(stops.length / 2)].color };
      if (pathE) {
        const r = kid(pathE, 'fillToRect');
        const l = num(at(r, 'l')) / 1e5, tt = num(at(r, 't')) / 1e5, rr = num(at(r, 'r')) / 1e5, b = num(at(r, 'b')) / 1e5;
        g.cx = (l + (1 - rr)) / 2; g.cy = (tt + (1 - b)) / 2;
      }
      return g;
    }
    case 'pattFill': {
      const fg = readColor(kid(f, 'fgClr'), C), bg = readColor(kid(f, 'bgClr'), C);
      const prst = at(f, 'prst') || '';
      // pola dirata-rata: campuran fg/bg sesuai kepadatan pola
      const m = /pct(\d+)/.exec(prst);
      const k = m ? parseInt(m[1], 10) / 100 : /dk|solid/i.test(prst) ? 0.6 : /lt/i.test(prst) ? 0.25 : 0.4;
      if (!fg) return bg ? { type: 'solid', color: bg } : { type: 'none' };
      if (!bg) return { type: 'solid', color: fg };
      return { type: 'solid', color: { r: Math.round(bg.r + (fg.r - bg.r) * k), g: Math.round(bg.g + (fg.g - bg.g) * k), b: Math.round(bg.b + (fg.b - bg.b) * k), a: Math.max(fg.a, bg.a) } };
    }
    case 'blipFill': {
      const blip = kid(f, 'blip');
      const src = kid(f, 'srcRect');
      let alpha = 1;
      const am = blip && kid(blip, 'alphaModFix');
      if (am) alpha = num(at(am, 'amt'), 100000) / 1e5;
      return { type: 'blip', blip, tile: !!kid(f, 'tile'), src, alpha };
    }
    case 'grpFill': return C && C.grpFill ? C.grpFill : { type: 'none' };
    default: return null;
  }
}

/** Isian dari referensi gaya tema (fillRef idx). */
export function styleFill(ref, C) {
  if (!ref) return null;
  const idx = num(at(ref, 'idx'));
  if (!idx) return { type: 'none' };
  const ph = readColor(ref, C);
  const list = idx >= 1000 ? C.theme.bgFills : C.theme.fills;
  const el = list[(idx >= 1000 ? idx - 1000 : idx) - 1];
  if (!el) return ph ? { type: 'solid', color: ph } : null;
  return readFill(el, Object.assign({}, C, { ph }));
}

/** Garis dari elemen a:ln (+ fallback dari gaya tema). */
export function readLine(ln, C, ref) {
  let base = null;
  if (ref) {
    const idx = num(at(ref, 'idx'));
    if (idx > 0 && C.theme.lines[idx - 1]) base = readLineRaw(C.theme.lines[idx - 1], Object.assign({}, C, { ph: readColor(ref, C) }));
    else if (idx > 0) base = { color: readColor(ref, C), width: 1, dash: null };
  }
  if (!ln) return base;
  const own = readLineRaw(ln, C);
  if (!base) return own.color === undefined ? (own.width ? { ...own, color: null } : own) : own;
  return {
    color: own.color !== undefined ? own.color : base.color,
    width: own.wSet ? own.width : base.width,
    dash: own.dash || base.dash,
    head: own.head || base.head,
    tail: own.tail || base.tail,
    cap: own.cap || base.cap,
    grad: own.grad || base.grad,
  };
}
function readLineRaw(ln, C) {
  const out = { width: 1, wSet: false, dash: null };
  const w = at(ln, 'w');
  if (w != null) { out.width = Math.max(0.5, px(w)); out.wSet = true; }
  const f = fillEl(ln);
  if (f) {
    const fill = readFill(f, C);
    out.color = fill && fill.type !== 'none' ? fill.color || null : null;
    if (fill && fill.type === 'grad') out.grad = fill;
  }
  const d = kid(ln, 'prstDash');
  if (d) out.dash = at(d, 'val');
  const he = kid(ln, 'headEnd'), te = kid(ln, 'tailEnd');
  if (he && at(he, 'type') && at(he, 'type') !== 'none') out.head = { type: at(he, 'type'), w: at(he, 'w'), len: at(he, 'len') };
  if (te && at(te, 'type') && at(te, 'type') !== 'none') out.tail = { type: at(te, 'type'), w: at(te, 'w'), len: at(te, 'len') };
  out.cap = at(ln, 'cap');
  return out;
}

export function dashArray(dash, w) {
  const k = Math.max(1, w);
  switch (dash) {
    case 'dash': return `${4 * k} ${3 * k}`;
    case 'sysDash': return `${3 * k} ${k}`;
    case 'dot': case 'sysDot': return `${k} ${k}`;
    case 'dashDot': case 'sysDashDot': return `${4 * k} ${3 * k} ${k} ${3 * k}`;
    case 'lgDash': return `${8 * k} ${3 * k}`;
    case 'lgDashDot': return `${8 * k} ${3 * k} ${k} ${3 * k}`;
    case 'lgDashDotDot': case 'sysDashDotDot': return `${8 * k} ${3 * k} ${k} ${3 * k} ${k} ${3 * k}`;
    default: return '';
  }
}

let uid = 0;
export const nextId = (p) => (p || 'g') + (++uid).toString(36);

/** Hasilkan paint SVG (warna atau url(#id)) dan tambahkan definisi gradien ke defs. */
export function svgPaint(fill, defs, imgUrl) {
  if (!fill || fill.type === 'none') return 'none';
  if (fill.type === 'solid') return css(fill.color);
  if (fill.type === 'grad') {
    const id = nextId('gr');
    const stops = fill.stops.map((s) => `<stop offset="${(s.pos * 100).toFixed(1)}%" stop-color="${css(Object.assign({}, s.color, { a: 1 }))}" stop-opacity="${(s.color.a == null ? 1 : s.color.a).toFixed(3)}"/>`).join('');
    if (fill.radial) {
      defs.push(`<radialGradient id="${id}" cx="${fill.cx == null ? 0.5 : fill.cx}" cy="${fill.cy == null ? 0.5 : fill.cy}" r="0.75">${stops}</radialGradient>`);
    } else {
      const a = (fill.angle * Math.PI) / 180;
      const c = Math.cos(a) / 2, s = Math.sin(a) / 2;
      defs.push(`<linearGradient id="${id}" x1="${(0.5 - c).toFixed(3)}" y1="${(0.5 - s).toFixed(3)}" x2="${(0.5 + c).toFixed(3)}" y2="${(0.5 + s).toFixed(3)}">${stops}</linearGradient>`);
    }
    return `url(#${id})`;
  }
  if (fill.type === 'blip' && imgUrl) {
    const id = nextId('pt');
    defs.push(`<pattern id="${id}" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${imgUrl}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" opacity="${fill.alpha}"/></pattern>`);
    return `url(#${id})`;
  }
  return 'none';
}

/** Latar CSS untuk isian (dipakai latar slide & sel tabel). */
export function cssBg(fill, imgUrl) {
  if (!fill || fill.type === 'none') return '';
  if (fill.type === 'solid') return `background:${css(fill.color)};`;
  if (fill.type === 'grad') {
    const st = fill.stops.map((s) => `${css(s.color)} ${(s.pos * 100).toFixed(1)}%`).join(',');
    if (fill.radial) return `background:radial-gradient(circle at ${((fill.cx == null ? 0.5 : fill.cx) * 100).toFixed(0)}% ${((fill.cy == null ? 0.5 : fill.cy) * 100).toFixed(0)}%,${st});`;
    return `background:linear-gradient(${(fill.angle + 90).toFixed(1)}deg,${st});`;
  }
  if (fill.type === 'blip' && imgUrl) return `background:url("${imgUrl}") center/${fill.tile ? 'auto' : '100% 100%'} ${fill.tile ? 'repeat' : 'no-repeat'};`;
  return '';
}

// ---------------------------------------------------------------- geometri

const ANG = 60000;
function builtins(w, h) {
  const ss = Math.min(w, h), ls = Math.max(w, h);
  return {
    w, h, l: 0, t: 0, r: w, b: h, hc: w / 2, vc: h / 2, ss, ls,
    wd2: w / 2, wd3: w / 3, wd4: w / 4, wd5: w / 5, wd6: w / 6, wd8: w / 8, wd10: w / 10, wd12: w / 12, wd32: w / 32,
    hd2: h / 2, hd3: h / 3, hd4: h / 4, hd5: h / 5, hd6: h / 6, hd8: h / 8, hd10: h / 10, hd12: h / 12, hd32: h / 32,
    ssd2: ss / 2, ssd4: ss / 4, ssd6: ss / 6, ssd8: ss / 8, ssd16: ss / 16, ssd32: ss / 32,
    cd2: 10800000, cd4: 5400000, cd8: 2700000, '3cd4': 16200000, '3cd8': 8100000, '5cd8': 13500000, '7cd8': 18900000,
  };
}
function evalGuides(list, V) {
  if (!list) return;
  for (const [name, fmla] of list) {
    if (!fmla) continue;
    const p = String(fmla).trim().split(/\s+/);
    const g = (i) => { const s = p[i]; if (s == null) return 0; const n = Number(s); return isFinite(n) ? n : V[s] != null ? V[s] : 0; };
    const op = p[0];
    let v = 0;
    const rad = (a) => (a / ANG) * Math.PI / 180;
    switch (op) {
      case 'val': v = g(1); break;
      case '*/': v = g(3) ? (g(1) * g(2)) / g(3) : 0; break;
      case '+-': v = g(1) + g(2) - g(3); break;
      case '+/': v = g(3) ? (g(1) + g(2)) / g(3) : 0; break;
      case '?:': v = g(1) > 0 ? g(2) : g(3); break;
      case 'abs': v = Math.abs(g(1)); break;
      case 'at2': v = (Math.atan2(g(2), g(1)) * 180 / Math.PI) * ANG; break;
      case 'cat2': v = g(1) * Math.cos(Math.atan2(g(3), g(2))); break;
      case 'cos': v = g(1) * Math.cos(rad(g(2))); break;
      case 'max': v = Math.max(g(1), g(2)); break;
      case 'min': v = Math.min(g(1), g(2)); break;
      case 'mod': v = Math.sqrt(g(1) * g(1) + g(2) * g(2) + g(3) * g(3)); break;
      case 'pin': v = g(2) < g(1) ? g(1) : g(2) > g(3) ? g(3) : g(2); break;
      case 'sat2': v = g(1) * Math.sin(Math.atan2(g(3), g(2))); break;
      case 'sin': v = g(1) * Math.sin(rad(g(2))); break;
      case 'sqrt': v = Math.sqrt(Math.max(0, g(1))); break;
      case 'tan': v = g(1) * Math.tan(rad(g(2))); break;
      default: v = 0;
    }
    V[name] = isFinite(v) ? v : 0;
  }
}

function readGeomXml(el) {
  // custGeom / prstGeom avLst dari XML jadi struktur seperti presets.js
  const toList = (e) => kids(e, 'gd').map((g) => [at(g, 'name'), at(g, 'fmla')]);
  const d = {};
  const av = kid(el, 'avLst');
  if (av) d.av = toList(av);
  const gd = kid(el, 'gdLst');
  if (gd) d.gd = toList(gd);
  const r = kid(el, 'rect');
  if (r) d.rect = [at(r, 'l'), at(r, 't'), at(r, 'r'), at(r, 'b')];
  const pl = kid(el, 'pathLst');
  if (pl) {
    d.p = kids(pl, 'path').map((p) => {
      const o = { c: [] };
      if (at(p, 'w')) o.w = num(at(p, 'w'));
      if (at(p, 'h')) o.h = num(at(p, 'h'));
      if (at(p, 'fill')) o.f = at(p, 'fill');
      if (at(p, 'stroke') === 'false' || at(p, 'stroke') === '0') o.s = 0;
      for (const c of kids(p)) {
        const pts = [];
        for (const pt of kids(c, 'pt')) pts.push(at(pt, 'x'), at(pt, 'y'));
        const ln = c.localName;
        if (ln === 'moveTo') o.c.push(['M', ...pts]);
        else if (ln === 'lnTo') o.c.push(['L', ...pts]);
        else if (ln === 'cubicBezTo') o.c.push(['C', ...pts]);
        else if (ln === 'quadBezTo') o.c.push(['Q', ...pts]);
        else if (ln === 'arcTo') o.c.push(['A', at(c, 'wR'), at(c, 'hR'), at(c, 'stAng'), at(c, 'swAng')]);
        else if (ln === 'close') o.c.push(['Z']);
      }
      return o;
    });
  }
  return d;
}

const f2 = (n) => (Math.round(n * 100) / 100).toString();

/**
 * Hitung path SVG untuk geometri bentuk.
 * geomEl: elemen prstGeom atau custGeom. Hasil: {paths:[{d, fill, stroke}], rect:{l,t,r,b}} atau null.
 */
export function shapeGeometry(geomEl, w, h) {
  let def = null;
  let avOverride = null;
  if (geomEl && geomEl.localName === 'prstGeom') {
    const prst = at(geomEl, 'prst') || 'rect';
    def = PRESETS[prst];
    const av = kid(geomEl, 'avLst');
    if (av) avOverride = kids(av, 'gd').map((g) => [at(g, 'name'), at(g, 'fmla')]);
    if (!def) def = PRESETS.rect;
  } else if (geomEl && geomEl.localName === 'custGeom') {
    def = readGeomXml(geomEl);
  } else def = PRESETS.rect;
  if (!def || !def.p) return null;
  const V = builtins(w, h);
  evalGuides(def.av, V);
  if (avOverride) {
    // nilai adj dari dokumen; nama "adj" di preset bisa juga "adj1"
    for (const [n, f] of avOverride) evalGuides([[n, f]], V);
  }
  evalGuides(def.gd, V);
  const val = (s) => { if (s == null) return 0; const n = Number(s); return isFinite(n) ? n : V[s] != null ? V[s] : 0; };
  const paths = [];
  for (const p of def.p) {
    const sx = p.w ? w / p.w : 1, sy = p.h ? h / p.h : 1;
    let d = '';
    let cx = 0, cy = 0, sx0 = 0, sy0 = 0;
    for (const c of p.c) {
      const t = c[0];
      if (t === 'M' || t === 'L') {
        cx = val(c[1]) * sx; cy = val(c[2]) * sy;
        if (t === 'M') { sx0 = cx; sy0 = cy; }
        d += `${t}${f2(cx)} ${f2(cy)}`;
      } else if (t === 'C') {
        const a = [1, 2, 3, 4, 5, 6].map((i) => val(c[i]) * (i % 2 ? sx : sy));
        d += `C${a.map(f2).join(' ')}`;
        cx = a[4]; cy = a[5];
      } else if (t === 'Q') {
        const a = [1, 2, 3, 4].map((i) => val(c[i]) * (i % 2 ? sx : sy));
        d += `Q${a.map(f2).join(' ')}`;
        cx = a[2]; cy = a[3];
      } else if (t === 'A') {
        const wR = val(c[1]) * sx, hR = val(c[2]) * sy;
        const st = val(c[3]) / ANG, sw = val(c[4]) / ANG;
        if (!wR || !hR) continue;
        // sudut visual -> parameter elips
        const par = (deg) => { const r = (deg * Math.PI) / 180; return Math.atan2(wR * Math.sin(r), hR * Math.cos(r)); };
        const a0 = par(st);
        const ccx = cx - wR * Math.cos(a0), ccy = cy - hR * Math.sin(a0);
        const seg = Math.abs(sw) >= 359.9 ? 2 : 1;
        for (let k = 1; k <= seg; k++) {
          const endAng = st + (sw * k) / seg;
          const a1 = par(endAng);
          // atan2 kehilangan putaran: gunakan sudut asli untuk menentukan busur besar
          const ex = ccx + wR * Math.cos(a1), ey = ccy + hR * Math.sin(a1);
          const large = Math.abs(sw / seg) > 180 ? 1 : 0;
          const sweep = sw > 0 ? 1 : 0;
          d += `A${f2(wR)} ${f2(hR)} 0 ${large} ${sweep} ${f2(ex)} ${f2(ey)}`;
          cx = ex; cy = ey;
        }
      } else if (t === 'Z') {
        d += 'Z';
        cx = sx0; cy = sy0;
      }
    }
    paths.push({ d, fill: p.f || 'norm', stroke: p.s !== 0 });
  }
  let rect = { l: 0, t: 0, r: w, b: h };
  if (def.rect) rect = { l: val(def.rect[0]), t: val(def.rect[1]), r: val(def.rect[2]), b: val(def.rect[3]) };
  return { paths, rect };
}

export function isLinePreset(geomEl) {
  const p = geomEl && geomEl.localName === 'prstGeom' ? at(geomEl, 'prst') : '';
  return /^(line|straightConnector1|bentConnector[2-5]|curvedConnector[2-5]|arc|leftBracket|rightBracket|leftBrace|rightBrace|bracketPair|bracePair)$/.test(p || '');
}

/** Marker ujung panah untuk garis. */
export function arrowMarker(end, color, w, defs, isStart) {
  if (!end) return '';
  const id = nextId('ar');
  const sz = (v, d) => (v === 'sm' ? 2 : v === 'lg' ? 5 : d);
  const mw = sz(end.w, 3), ml = sz(end.len, 3);
  let shape;
  switch (end.type) {
    case 'oval': shape = `<ellipse cx="${ml / 2}" cy="${mw / 2}" rx="${ml / 2}" ry="${mw / 2}"/>`; break;
    case 'diamond': shape = `<path d="M0 ${mw / 2}L${ml / 2} 0L${ml} ${mw / 2}L${ml / 2} ${mw}Z"/>`; break;
    case 'stealth': shape = `<path d="M0 0L${ml} ${mw / 2}L0 ${mw}L${ml * 0.3} ${mw / 2}Z"/>`; break;
    case 'arrow': shape = `<path d="M0 0L${ml} ${mw / 2}L0 ${mw}" fill="none" stroke="${color}" stroke-width="${0.9}"/>`; break;
    default: shape = `<path d="M0 0L${ml} ${mw / 2}L0 ${mw}Z"/>`;
  }
  defs.push(`<marker id="${id}" viewBox="0 0 ${ml} ${mw}" refX="${end.type === 'oval' || end.type === 'diamond' ? ml / 2 : ml * 0.85}" refY="${mw / 2}" markerWidth="${ml}" markerHeight="${mw}" orient="${isStart ? 'auto-start-reverse' : 'auto'}" markerUnits="strokeWidth" fill="${color}">${shape}</marker>`);
  return ` marker-${isStart ? 'start' : 'end'}="url(#${id})"`;
}
