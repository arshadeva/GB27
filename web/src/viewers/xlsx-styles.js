// Membaca gaya sel .xlsx (warna isi, huruf, garis, perataan) yang tidak diberikan SheetJS versi komunitas.
import JSZip from 'jszip';
import { parseXml, kids, kid, at, desc, rid, resolvePath } from '../util.js';

const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];

function hexToRgb(hx) {
  const n = parseInt(hx, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function applyTint(hex6, tint) {
  if (!tint) return '#' + hex6;
  let [r, g, b] = hexToRgb(hex6).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hh = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    hh = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) return rgbToHex(l * 255, l * 255, l * 255);
  return rgbToHex(f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255);
}

function colorOf(el, theme) {
  if (!el) return null;
  if (at(el, 'auto') === '1' || at(el, 'auto') === 'true') return null;
  const tint = parseFloat(at(el, 'tint') || '0') || 0;
  const rgb = at(el, 'rgb');
  if (rgb) {
    const hx = rgb.length === 8 ? rgb.slice(2) : rgb.slice(-6);
    if (/^[0-9A-Fa-f]{6}$/.test(hx)) return applyTint(hx, tint);
  }
  const th = at(el, 'theme');
  if (th != null && theme) {
    const i = parseInt(th, 10);
    // urutan tema di SpreadsheetML: lt1, dk1, lt2, dk2, accent1..6, hlink, folHlink
    const order = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    const hx = theme[order[i]];
    if (hx) return applyTint(hx, tint);
  }
  const ix = at(el, 'indexed');
  if (ix != null) {
    const i = parseInt(ix, 10);
    if (i === 64 || i === 81) return null;
    if (i === 65) return null;
    if (INDEXED[i]) return applyTint(INDEXED[i], tint);
  }
  return null;
}

export function readTheme(xml) {
  const out = {};
  if (!xml) return out;
  const doc = parseXml(xml);
  const cs = desc(doc, 'clrScheme')[0];
  if (!cs) return out;
  for (const c of kids(cs)) {
    const v = kids(c)[0];
    if (!v) continue;
    let hx = at(v, 'val');
    if (v.localName === 'sysClr') hx = at(v, 'lastClr') || (at(v, 'val') === 'window' ? 'FFFFFF' : '000000');
    if (hx && /^[0-9A-Fa-f]{6}$/.test(hx)) out[c.localName] = hx;
  }
  return out;
}

const BORDER = { thin: '1px solid', hair: '1px dotted', dotted: '1px dotted', dashed: '1px dashed', dashDot: '1px dashed', dashDotDot: '1px dashed', medium: '2px solid', mediumDashed: '2px dashed', mediumDashDot: '2px dashed', mediumDashDotDot: '2px dashed', slantDashDot: '2px dashed', thick: '3px solid', double: '3px double' };

function parseStyles(xml, theme) {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const fonts = kids(kid(root, 'fonts'), 'font').map((f) => {
    const o = {};
    const b = kid(f, 'b');
    if (b && at(b, 'val') !== '0' && at(b, 'val') !== 'false') o.b = 1;
    const i = kid(f, 'i');
    if (i && at(i, 'val') !== '0' && at(i, 'val') !== 'false') o.i = 1;
    const u = kid(f, 'u');
    if (u && at(u, 'val') !== 'none') o.u = 1;
    const s = kid(f, 'strike');
    if (s && at(s, 'val') !== '0' && at(s, 'val') !== 'false') o.s = 1;
    const sz = at(kid(f, 'sz'), 'val');
    if (sz) o.sz = parseFloat(sz);
    o.color = colorOf(kid(f, 'color'), theme);
    o.name = at(kid(f, 'name'), 'val');
    return o;
  });
  const fills = kids(kid(root, 'fills'), 'fill').map((f) => {
    const pf = kid(f, 'patternFill');
    if (pf) {
      const pt = at(pf, 'patternType') || (kid(pf, 'fgColor') ? 'solid' : 'none');
      if (pt === 'none') return null;
      const fg = colorOf(kid(pf, 'fgColor'), theme);
      const bg = colorOf(kid(pf, 'bgColor'), theme);
      if (pt === 'solid') return fg || bg;
      if (pt === 'gray125' || pt === 'gray0625') return fg ? fg : null;
      return fg || bg || null;
    }
    const gf = kid(f, 'gradientFill');
    if (gf) {
      const stops = kids(gf, 'stop').map((s) => colorOf(kid(s, 'color'), theme)).filter(Boolean);
      return stops[0] || null;
    }
    return null;
  });
  const borders = kids(kid(root, 'borders'), 'border').map((b) => {
    const o = {};
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const e = kid(b, side) || (side === 'left' ? kid(b, 'start') : side === 'right' ? kid(b, 'end') : null);
      const st = e && at(e, 'style');
      if (st && BORDER[st]) o[side] = BORDER[st] + ' ' + (colorOf(kid(e, 'color'), theme) || '#000');
    }
    return o;
  });
  const xfs = kids(kid(root, 'cellXfs'), 'xf').map((x) => {
    const al = kid(x, 'alignment');
    return {
      font: fonts[parseInt(at(x, 'fontId') || '0', 10)] || {},
      fill: fills[parseInt(at(x, 'fillId') || '0', 10)] || null,
      border: borders[parseInt(at(x, 'borderId') || '0', 10)] || {},
      h: al ? at(al, 'horizontal') : null,
      v: al ? at(al, 'vertical') : null,
      wrap: al ? at(al, 'wrapText') === '1' || at(al, 'wrapText') === 'true' : false,
      indent: al ? parseInt(at(al, 'indent') || '0', 10) : 0,
      rot: al ? parseInt(at(al, 'textRotation') || '0', 10) : 0,
    };
  });
  const defFont = fonts[0] || {};
  return { xfs, defFont };
}

function decodeRef(ref) {
  let c = 0, i = 0;
  while (i < ref.length) {
    const ch = ref.charCodeAt(i);
    if (ch >= 65 && ch <= 90) c = c * 26 + (ch - 64);
    else if (ch >= 97 && ch <= 122) c = c * 26 + (ch - 96);
    else if (ch !== 36) break;
    i++;
  }
  const r = parseInt(ref.slice(i).replace('$', ''), 10);
  return { c: c - 1, r: r - 1 };
}

function scanSheet(xml) {
  const cells = new Map(); // "r,c" -> xf
  const rowXf = new Map();
  const cols = [];
  let showGrid = true;
  let frozen = null;
  const tagRe = /<(?:[\w]+:)?(row|c|col|sheetView|pane|sheetFormatPr)\b([^>]*)>/g;
  const attrRe = (name) => new RegExp('\\s' + name + '="([^"]*)"');
  const A = { r: attrRe('r'), s: attrRe('s'), min: attrRe('min'), max: attrRe('max'), style: attrRe('style'), customFormat: attrRe('customFormat') };
  let m;
  let row = -1;
  let col = -1;
  let count = 0;
  while ((m = tagRe.exec(xml))) {
    const tag = m[1];
    const a = m[2];
    if (tag === 'c') {
      const rr = A.r.exec(a);
      if (rr) { const p = decodeRef(rr[1]); row = isNaN(p.r) ? row : p.r; col = p.c; } else col++;
      const s = A.s.exec(a);
      if (s && s[1] !== '0') {
        cells.set(row + ',' + col, parseInt(s[1], 10));
        if (++count > 3000000) break;
      }
    } else if (tag === 'row') {
      const rr = A.r.exec(a);
      row = rr ? parseInt(rr[1], 10) - 1 : row + 1;
      col = -1;
      const s = A.s.exec(a);
      const cf = A.customFormat.exec(a);
      if (s && cf && (cf[1] === '1' || cf[1] === 'true')) rowXf.set(row, parseInt(s[1], 10));
    } else if (tag === 'col') {
      const mn = A.min.exec(a), mx = A.max.exec(a), st = A.style.exec(a);
      if (mn && mx && st && st[1] !== '0') cols.push({ min: parseInt(mn[1], 10) - 1, max: parseInt(mx[1], 10) - 1, xf: parseInt(st[1], 10) });
    } else if (tag === 'sheetView') {
      if (/\sshowGridLines="(0|false)"/.test(a)) showGrid = false;
    } else if (tag === 'pane') {
      if (/state="frozen/.test(a)) {
        const xs = /xSplit="([\d.]+)"/.exec(a), ys = /ySplit="([\d.]+)"/.exec(a);
        frozen = { c: xs ? Math.round(parseFloat(xs[1])) : 0, r: ys ? Math.round(parseFloat(ys[1])) : 0 };
      }
    }
  }
  return { cells, rowXf, cols, showGrid, frozen };
}

/** Mengembalikan gaya per lembar (urutan sama dengan workbook.xml), atau null bila gagal. */
export async function readXlsxStyles(u8) {
  const zip = await JSZip.loadAsync(u8);
  const wbFile = zip.file('xl/workbook.xml');
  if (!wbFile) return null;
  const wb = parseXml(await wbFile.async('string'));
  const rels = {};
  const rf = zip.file('xl/_rels/workbook.xml.rels');
  if (rf) for (const r of desc(parseXml(await rf.async('string')), 'Relationship')) rels[at(r, 'Id')] = { target: at(r, 'Target'), type: at(r, 'Type') || '' };
  let themeXml = null;
  const themeRel = Object.values(rels).find((r) => /theme$/.test(r.type));
  const tf = zip.file(themeRel ? resolvePath('xl/workbook.xml', themeRel.target) : 'xl/theme/theme1.xml');
  if (tf) themeXml = await tf.async('string');
  const theme = readTheme(themeXml);
  const stRel = Object.values(rels).find((r) => /\/styles$/.test(r.type));
  const sf = zip.file(stRel ? resolvePath('xl/workbook.xml', stRel.target) : 'xl/styles.xml');
  const styles = sf ? parseStyles(await sf.async('string'), theme) : { xfs: [], defFont: {} };
  const sheets = [];
  for (const s of desc(wb, 'sheet')) {
    const r = rels[rid(s, 'id')];
    let info = null;
    if (r && /worksheet$/.test(r.type)) {
      const f = zip.file(resolvePath('xl/workbook.xml', r.target));
      if (f) {
        try { info = scanSheet(await f.async('string')); } catch (e) { info = null; }
      }
    }
    sheets.push({ name: at(s, 'name'), info });
  }
  return { styles, sheets, theme };
}
