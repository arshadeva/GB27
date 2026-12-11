// Bentuk OfficeArt lama (MSOSPT) -> geometri preset DrawingML, dipakai PPT dan DOC lama.
import { parseXml } from '../util.js';
import { shapeGeometry } from './dml.js';
import { customPath } from './officeart.js';

// tipe bentuk lama (MSOSPT) -> nama preset DrawingML
export const SPT = {
  1: 'rect', 2: 'roundRect', 3: 'ellipse', 4: 'diamond', 5: 'triangle', 6: 'rtTriangle', 7: 'parallelogram', 8: 'trapezoid', 9: 'hexagon', 10: 'octagon',
  11: 'plus', 12: 'star5', 13: 'rightArrow', 15: 'homePlate', 16: 'cube', 19: 'arc', 20: 'line', 21: 'plaque', 22: 'can', 23: 'donut',
  32: 'straightConnector1', 33: 'bentConnector2', 34: 'bentConnector3', 35: 'bentConnector4', 36: 'bentConnector5', 37: 'curvedConnector2', 38: 'curvedConnector3',
  41: 'borderCallout1', 42: 'borderCallout2', 44: 'callout1', 47: 'accentCallout1', 51: 'accentBorderCallout1', 55: 'chevron', 56: 'pentagon', 57: 'noSmoking',
  58: 'star8', 59: 'star16', 60: 'star32', 61: 'wedgeRectCallout', 62: 'wedgeRoundRectCallout', 63: 'wedgeEllipseCallout', 64: 'wave', 65: 'foldedCorner',
  66: 'leftArrow', 67: 'downArrow', 68: 'upArrow', 69: 'leftRightArrow', 70: 'upDownArrow', 71: 'irregularSeal1', 72: 'irregularSeal2', 73: 'lightningBolt',
  74: 'heart', 76: 'quadArrow', 77: 'leftArrowCallout', 78: 'rightArrowCallout', 79: 'upArrowCallout', 80: 'downArrowCallout', 84: 'bevel', 85: 'leftBracket',
  86: 'rightBracket', 87: 'leftBrace', 88: 'rightBrace', 89: 'leftUpArrow', 90: 'bentUpArrow', 91: 'bentArrow', 92: 'star24', 93: 'stripedRightArrow',
  94: 'notchedRightArrow', 95: 'blockArc', 96: 'smileyFace', 97: 'verticalScroll', 98: 'horizontalScroll', 99: 'circularArrow', 101: 'uturnArrow',
  102: 'curvedRightArrow', 103: 'curvedLeftArrow', 104: 'curvedUpArrow', 105: 'curvedDownArrow', 106: 'cloudCallout', 107: 'ellipseRibbon', 108: 'ellipseRibbon2',
  109: 'flowChartProcess', 110: 'flowChartDecision', 111: 'flowChartInputOutput', 112: 'flowChartPredefinedProcess', 113: 'flowChartInternalStorage',
  114: 'flowChartDocument', 115: 'flowChartMultidocument', 116: 'flowChartTerminator', 117: 'flowChartPreparation', 118: 'flowChartManualInput',
  119: 'flowChartManualOperation', 120: 'flowChartConnector', 121: 'flowChartPunchedCard', 122: 'flowChartPunchedTape', 123: 'flowChartSummingJunction',
  124: 'flowChartOr', 125: 'flowChartCollate', 126: 'flowChartSort', 127: 'flowChartExtract', 128: 'flowChartMerge', 130: 'flowChartOnlineStorage',
  131: 'flowChartMagneticTape', 132: 'flowChartMagneticDisk', 133: 'flowChartMagneticDrum', 134: 'flowChartDisplay', 135: 'flowChartDelay',
  176: 'flowChartAlternateProcess', 177: 'flowChartOffpageConnector', 183: 'sun', 184: 'moon', 185: 'bracketPair', 186: 'bracePair', 187: 'star4',
  188: 'doubleWave', 202: 'rect', 75: 'rect',
};
export const LINE_SPT = new Set([20, 32, 33, 34, 35, 36, 37, 38]);
const geomCache = new Map();
export function geomEl(prst) {
  if (!geomCache.has(prst)) geomCache.set(prst, parseXml(`<a:prstGeom xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" prst="${prst}"><a:avLst/></a:prstGeom>`).documentElement);
  return geomCache.get(prst);
}


const DASH = (lw) => [0, '', `${lw * 3} ${lw}`, `${lw} ${lw}`, `${lw * 3} ${lw} ${lw} ${lw}`, `${lw * 3} ${lw} ${lw} ${lw} ${lw} ${lw}`, `${lw} ${lw}`, `${lw * 4} ${lw * 3}`, `${lw * 8} ${lw * 3}`];

/**
 * SVG sederhana untuk autoshape (isi solid / gambar, garis, putus-putus, panah).
 * color(v, def) mengubah OfficeArtCOLORREF jadi warna CSS.
 */
export function autoShapeSvg(spt, opt, w, h, o) {
  const custom = (spt === 0 || !SPT[spt]) && opt.get(0x0145) ? customPath(opt, Math.max(1, w), Math.max(1, h)) : null;
  const prst = custom ? null : SPT[spt];
  if (!prst && !custom) return '';
  const fillBool = opt.get(0x01bf), lineBool = opt.get(0x01ff);
  let filled = spt !== 202 && !LINE_SPT.has(spt);
  if (typeof fillBool === 'number' && (fillBool & 0x100000 || !(fillBool >>> 16))) filled = !!(fillBool & 0x10);
  let lined = spt !== 202;
  if (typeof lineBool === 'number' && (lineBool & 0x80000 || !(lineBool >>> 16))) lined = !!(lineBool & 0x8);
  if (!filled && !lined) return '';
  const geo = custom ? { paths: [{ d: custom, fill: 'norm', stroke: true }] } : shapeGeometry(geomEl(prst), Math.max(1, w), Math.max(1, h));
  if (!geo) return '';
  const id = o.id || Math.random().toString(36).slice(2);
  const fillColor = o.color(opt.get(0x0181), '#ffffff');
  const fillOp = opt.has(0x0182) ? (opt.get(0x0182) | 0) / 65536 : 1;
  const lineColor = o.color(opt.get(0x01c0), '#000000');
  const lw = opt.has(0x01cb) ? Math.max(0.5, opt.get(0x01cb) / 9525) : 1;
  const defs = [];
  let paint = filled ? fillColor : 'none';
  if (filled && o.blipUrl) {
    defs.push(`<pattern id="pb${id}" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="${o.blipUrl}" width="1" height="1" preserveAspectRatio="none"/></pattern>`);
    paint = `url(#pb${id})`;
  }
  const dash = opt.get(0x01ce);
  const da = dash ? ` stroke-dasharray="${DASH(lw)[dash] || `${lw * 3} ${lw * 2}`}"` : '';
  let mk = '';
  const head = opt.get(0x01d0), tail = opt.get(0x01d1);
  if (lined && (head || tail)) {
    if (head) { defs.push(`<marker id="m${id}s" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse" fill="${lineColor}"><path d="M0 0L10 5L0 10Z"/></marker>`); mk += ` marker-start="url(#m${id}s)"`; }
    if (tail) { defs.push(`<marker id="m${id}e" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto" fill="${lineColor}"><path d="M0 0L10 5L0 10Z"/></marker>`); mk += ` marker-end="url(#m${id}e)"`; }
  }
  let paths = '';
  for (const g of geo.paths) {
    const f = g.fill === 'none' ? 'none' : paint;
    const s = g.stroke && lined ? ` stroke="${lineColor}" stroke-width="${lw.toFixed(1)}"${da}${mk}` : ' stroke="none"';
    paths += `<path d="${g.d}" fill="${f}"${f !== 'none' && fillOp < 1 ? ` fill-opacity="${fillOp.toFixed(2)}"` : ''}${s}/>`;
  }
  const tf = o.flipH || o.flipV ? `transform:scale(${o.flipH ? -1 : 1},${o.flipV ? -1 : 1});` : '';
  return `<svg width="${Math.max(1, w).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" style="position:absolute;left:0;top:0;overflow:visible;${tf}">${defs.length ? '<defs>' + defs.join('') + '</defs>' : ''}${paths}</svg>`;
}

/** OfficeArtCOLORREF biasa (tanpa skema warna slide). */
export function plainArtColor(v, def) {
  if (typeof v !== 'number') return def;
  const flags = (v >>> 24) & 0xff;
  if (flags & 0x10) return def; // indeks sistem
  if (flags & 0x08) return def; // indeks skema
  return '#' + [v & 255, (v >> 8) & 255, (v >> 16) & 255].map((x) => x.toString(16).padStart(2, '0')).join('');
}
