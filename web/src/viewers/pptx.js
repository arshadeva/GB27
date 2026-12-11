// Pembaca PowerPoint modern (.pptx/.ppsx/.potx): susun ulang setiap slide dari XML-nya.
import JSZip from 'jszip';
import { parseXml, kids, kid, at, rid, num, resolvePath, mimeOfImage, isUnrenderableImage, blobUrl, esc } from '../util.js';
import { px, readTheme, readColor, css, fillEl, readFill, styleFill, readLine, dashArray, svgPaint, cssBg, shapeGeometry, arrowMarker, isLinePreset } from '../lib/dml.js';
import { renderChart } from '../lib/chart.js';
import { metafileImage } from '../lib/metasvg.js';
import { tiffToPng } from '../lib/tiff.js';
import { makeSlideDeck } from './slides.js';

const TRUE = (v) => v === '1' || v === 'true' || v === 'on';
const ptPx = (hundredthPt) => (hundredthPt / 100) * (96 / 72);

async function openPackage(u8) {
  const zip = await JSZip.loadAsync(u8);
  const files = new Map();
  zip.forEach((p, f) => { if (!f.dir) files.set(p.toLowerCase(), f); });
  const xmlCache = new Map();
  const get = (p) => files.get(String(p || '').toLowerCase());
  const xml = (p) => {
    if (!xmlCache.has(p)) xmlCache.set(p, (async () => { const f = get(p); return f ? parseXml(await f.async('string')) : null; })());
    return xmlCache.get(p);
  };
  const relCache = new Map();
  const rels = (part) => {
    if (!relCache.has(part)) {
      relCache.set(part, (async () => {
        const i = part.lastIndexOf('/');
        const rp = part.slice(0, i + 1) + '_rels/' + part.slice(i + 1) + '.rels';
        const doc = await xml(rp);
        const m = new Map();
        if (doc) for (const r of kids(doc.documentElement, 'Relationship')) {
          const ext = at(r, 'TargetMode') === 'External';
          m.set(at(r, 'Id'), { type: at(r, 'Type') || '', target: ext ? at(r, 'Target') : resolvePath(part, at(r, 'Target') || ''), external: ext });
        }
        return m;
      })());
    }
    return relCache.get(part);
  };
  const imgCache = new Map();
  const image = (p) => {
    if (!imgCache.has(p)) {
      imgCache.set(p, (async () => {
        const f = get(p);
        if (!f) return null;
        let data = await f.async('uint8array');
        let mime = mimeOfImage(p, data);
        if (/emf|wmf/.test(mime) || /\.(emf|wmf)$/i.test(p)) {
          const bm = metafileImage(data);
          if (!bm) return { url: null, mime: 'image/emf', bad: true };
          data = bm.u8; mime = bm.mime;
        }
        if (/tiff/.test(mime) || /\.tiff?$/i.test(p)) {
          try { data = new Uint8Array(await (await tiffToPng(data)).arrayBuffer()); mime = 'image/png'; } catch (e) { return { url: null, mime: 'image/tiff', bad: true }; }
        }
        if (isUnrenderableImage(mime)) return { url: null, mime, bad: true };
        return { url: blobUrl(data, mime), mime };
      })());
    }
    return imgCache.get(p);
  };
  return { zip, get, xml, rels, image };
}

const byType = (m, suffix) => { for (const r of m.values()) if (r.type.endsWith('/' + suffix)) return r; return null; };

function phInfo(el) {
  // nvSpPr / nvPicPr / nvGraphicFramePr / nvCxnSpPr > nvPr > ph
  const nv = kids(el).find((k) => /^nv/.test(k.localName));
  const ph = nv && kid(kid(nv, 'nvPr'), 'ph');
  if (!ph) return null;
  return { type: at(ph, 'type') || 'obj', idx: at(ph, 'idx'), el };
}
function normType(t) {
  if (t === 'ctrTitle' || t === 'title') return 'title';
  if (t === 'subTitle' || t === 'body' || t === 'obj' || t === 'tbl' || t === 'chart' || t === 'clipArt' || t === 'dgm' || t === 'media' || t === 'pic') return 'body';
  return t;
}
function indexPh(spTree) {
  const list = [];
  if (!spTree) return list;
  const walk = (node) => {
    for (const c of kids(node)) {
      if (c.localName === 'grpSp') walk(c);
      else { const p = phInfo(c); if (p) list.push(p); }
    }
  };
  walk(spTree);
  return list;
}
function findPh(list, ph, byIdx) {
  if (!list || !ph) return null;
  if (byIdx && ph.idx != null) { const m = list.find((p) => p.idx === ph.idx); if (m) return m.el; }
  const exact = list.find((p) => p.type === ph.type);
  if (exact) return exact.el;
  const nt = normType(ph.type);
  const m = list.find((p) => normType(p.type) === nt);
  return m ? m.el : null;
}

function readClrMap(el) {
  const m = {};
  if (!el) return m;
  for (const a of Array.from(el.attributes)) m[a.localName] = a.value;
  return m;
}

// ---------------------------------------------------------------- gaya teks

function mergeP(P, pPr) {
  if (!pPr) return;
  for (const a of Array.from(pPr.attributes)) P[a.localName] = a.value;
  for (const c of kids(pPr)) {
    const n = c.localName;
    if (n === 'defRPr') P.rprs.push(c);
    else if (n === 'buNone') P.bu = { type: 'none' };
    else if (n === 'buChar') P.bu = { type: 'char', char: at(c, 'char') };
    else if (n === 'buAutoNum') P.bu = { type: 'auto', scheme: at(c, 'type') || 'arabicPeriod', start: num(at(c, 'startAt'), 1) };
    else if (n === 'buBlip') P.bu = { type: 'char', char: '■' };
    else if (n === 'buClr') P.buClr = c;
    else if (n === 'buClrTx') P.buClr = null;
    else if (n === 'buSzPct') P.buSz = num(at(c, 'val')) / 1e5;
    else if (n === 'buSzPts') P.buSzPts = num(at(c, 'val'));
    else if (n === 'buSzTx') { P.buSz = null; P.buSzPts = null; }
    else if (n === 'buFont') P.buFont = at(c, 'typeface');
    else if (n === 'buFontTx') P.buFont = null;
    else if (n === 'lnSpc' || n === 'spcBef' || n === 'spcAft') P[n] = c;
  }
}
function mergeR(R, rPr) {
  if (!rPr) return;
  for (const a of Array.from(rPr.attributes)) R[a.localName] = a.value;
  for (const c of kids(rPr)) {
    const n = c.localName;
    if (n === 'solidFill' || n === 'gradFill' || n === 'noFill' || n === 'pattFill') R.fill = c;
    else if (n === 'latin' || n === 'ea' || n === 'cs' || n === 'sym') R[n] = at(c, 'typeface');
    else if (n === 'highlight') R.highlight = c;
    else if (n === 'hlinkClick') R.link = c;
  }
}

function autoNum(scheme, n) {
  const roman = (x) => {
    const t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    let s = '';
    for (const [v, r] of t) while (x >= v) { s += r; x -= v; }
    return s;
  };
  const alpha = (x) => { let s = ''; while (x > 0) { x--; s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26); } return s; };
  let v;
  if (/^alphaLc/.test(scheme)) v = alpha(n);
  else if (/^alphaUc/.test(scheme)) v = alpha(n).toUpperCase();
  else if (/^romanLc/.test(scheme)) v = roman(n);
  else if (/^romanUc/.test(scheme)) v = roman(n).toUpperCase();
  else v = String(n);
  if (/ParenBoth/.test(scheme)) return `(${v})`;
  if (/ParenR/.test(scheme)) return `${v})`;
  if (/Period/.test(scheme)) return `${v}.`;
  if (/Minus/.test(scheme)) return `- ${v} -`;
  return v;
}

const GENERIC = ', Roboto, "Noto Sans", Arial, sans-serif';
function fontFamily(face, T) {
  if (!face) return null;
  if (face === '+mj-lt') face = T.major;
  else if (face === '+mn-lt') face = T.minor;
  else if (face === '+mj-ea') face = T.majorEa || T.major;
  else if (face === '+mn-ea') face = T.minorEa || T.minor;
  if (!face) return null;
  if (/symbol|wingdings|webdings/i.test(face)) return `"${face}"` + GENERIC;
  const serif = /times|georgia|cambria|garamond|book antiqua|palatino|serif|century schoolbook|bookman/i.test(face);
  const mono = /courier|consolas|mono|lucida console/i.test(face);
  return `"${face.replace(/"/g, '')}"` + (mono ? ', "Roboto Mono", monospace' : serif ? ', "Noto Serif", Georgia, serif' : GENERIC);
}

// karakter simbol Wingdings/Symbol yang sering dipakai untuk bullet
const WING = { '§': '■', '¨': '□', 'Ø': '➢', 'ü': '✔', 'û': '✘', 'l': '●', 'n': '■', 'q': '❑', 'v': '❖', '·': '•', 'à': '→', 'è': '➔', 'w': '◆', 'ð': '⇨', '': '■', '': '➢', '': '✔', '': '•', '': '■', '': '❖', '': '□', '': '❑', '': '●', '': '→' };
function bulletChar(ch, font) {
  if (!ch) return '•';
  if (font && /wingdings|symbol|webdings/i.test(font)) return WING[ch] || (ch.charCodeAt(0) >= 0xf000 ? WING[String.fromCharCode(ch.charCodeAt(0) - 0xf000)] || '•' : '•');
  if (ch.charCodeAt(0) >= 0xf000) return WING[ch] || '•';
  return ch;
}

// ---------------------------------------------------------------- penyaji

export async function render(ctx) {
  ctx.setLoading('Membuka presentasi…');
  const pkg = await openPackage(ctx.u8);
  const rootRels = await pkg.rels('');
  const mainRel = byType(rootRels, 'officeDocument');
  const presPath = mainRel ? mainRel.target : 'ppt/presentation.xml';
  const pres = await pkg.xml(presPath);
  if (!pres) throw new Error('Isi presentasi tidak ditemukan (ppt/presentation.xml).');
  const pe = pres.documentElement;
  const sz = kid(pe, 'sldSz');
  const W = sz ? px(at(sz, 'cx')) : 960;
  const H = sz ? px(at(sz, 'cy')) : 540;
  const presRels = await pkg.rels(presPath);
  const defaultTextStyle = kid(pe, 'defaultTextStyle');
  const slidePaths = [];
  for (const s of kids(kid(pe, 'sldIdLst'), 'sldId')) {
    const r = presRels.get(rid(s, 'id'));
    if (r) slidePaths.push(r.target);
  }
  if (!slidePaths.length) {
    // dokumen tanpa daftar slide: cari file slide langsung
    pkg.zip.forEach((p) => { const m = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(p); if (m) slidePaths.push(p); });
    slidePaths.sort((a, b) => parseInt(a.replace(/\D+/g, ''), 10) - parseInt(b.replace(/\D+/g, ''), 10));
  }
  const tblStylesRel = byType(presRels, 'tableStyles');
  const tblStylesDoc = tblStylesRel ? await pkg.xml(tblStylesRel.target) : null;

  const masterCache = new Map();
  async function loadMaster(p) {
    if (!masterCache.has(p)) {
      masterCache.set(p, (async () => {
        const doc = await pkg.xml(p);
        const rels = await pkg.rels(p);
        const thRel = byType(rels, 'theme');
        const theme = readTheme(thRel ? await pkg.xml(thRel.target) : null);
        const root = doc ? doc.documentElement : null;
        const cSld = kid(root, 'cSld');
        const tx = kid(root, 'txStyles');
        return {
          path: p, doc, rels, theme, root, cSld,
          spTree: kid(cSld, 'spTree'),
          clrMap: readClrMap(kid(root, 'clrMap')),
          styles: { title: kid(tx, 'titleStyle'), body: kid(tx, 'bodyStyle'), other: kid(tx, 'otherStyle') },
          phs: indexPh(kid(cSld, 'spTree')),
        };
      })());
    }
    return masterCache.get(p);
  }
  const layoutCache = new Map();
  async function loadLayout(p) {
    if (!layoutCache.has(p)) {
      layoutCache.set(p, (async () => {
        const doc = await pkg.xml(p);
        const rels = await pkg.rels(p);
        const mRel = byType(rels, 'slideMaster');
        const master = mRel ? await loadMaster(mRel.target) : null;
        const root = doc ? doc.documentElement : null;
        const cSld = kid(root, 'cSld');
        return { path: p, doc, rels, master, root, cSld, spTree: kid(cSld, 'spTree'), phs: indexPh(kid(cSld, 'spTree')), ovr: kid(kid(root, 'clrMapOvr'), 'overrideClrMapping') };
      })());
    }
    return layoutCache.get(p);
  }

  const slides = [];
  for (let si = 0; si < slidePaths.length; si++) {
    if (!ctx.alive()) return null;
    ctx.setLoading(`Menyusun slide ${si + 1} dari ${slidePaths.length}…`, (si + 1) / slidePaths.length);
    try {
      slides.push(await renderSlide(slidePaths[si], si + 1));
    } catch (e) {
      console.warn('slide', si + 1, e);
      slides.push({ html: `<div class="sl-ph">Slide ${si + 1} tidak bisa ditampilkan</div>`, bg: 'background:#fff;' });
    }
  }
  if (!ctx.alive()) return null;
  return makeSlideDeck(ctx, { width: W, height: H, slides });

  async function renderSlide(sp, slideNum) {
    const doc = await pkg.xml(sp);
    if (!doc) throw new Error('slide hilang');
    const root = doc.documentElement;
    const rels = await pkg.rels(sp);
    const lRel = byType(rels, 'slideLayout');
    const layout = lRel ? await loadLayout(lRel.target) : null;
    const master = layout && layout.master ? layout.master : null;
    const theme = master ? master.theme : readTheme(null);
    let clrMap = master ? Object.assign({}, master.clrMap) : {};
    if (layout && layout.ovr) clrMap = Object.assign(clrMap, readClrMap(layout.ovr));
    const sOvr = kid(kid(root, 'clrMapOvr'), 'overrideClrMapping');
    if (sOvr) clrMap = Object.assign(clrMap, readClrMap(sOvr));
    const C = { theme, clrMap, ph: null };
    const cSld = kid(root, 'cSld');

    // latar
    let bgCss = 'background:#fff;';
    for (const [src, srels] of [[cSld, rels], [layout && layout.cSld, layout && layout.rels], [master && master.cSld, master && master.rels]]) {
      const bg = src && kid(src, 'bg');
      if (!bg) continue;
      const bgPr = kid(bg, 'bgPr');
      const bgRef = kid(bg, 'bgRef');
      let fill = null;
      if (bgPr) fill = readFill(fillEl(bgPr), C);
      else if (bgRef) fill = styleFill(bgRef, C);
      if (fill) {
        let url = null;
        if (fill.type === 'blip') url = await blipUrl(fill.blip, srels);
        bgCss = 'background:#fff;' + cssBg(fill, url);
        break;
      }
    }

    const base = { C, slideNum, theme, master, layout };
    let html = '';
    const showMaster = at(root, 'showMasterSp') !== '0' && at(root, 'showMasterSp') !== 'false';
    if (showMaster && layout) {
      const layShowMaster = at(layout.root, 'showMasterSp') !== '0' && at(layout.root, 'showMasterSp') !== 'false';
      if (layShowMaster && master && master.spTree) html += await renderTree(master.spTree, Object.assign({}, base, { rels: master.rels, level: 'master' }), ROOT_T);
      if (layout.spTree) html += await renderTree(layout.spTree, Object.assign({}, base, { rels: layout.rels, level: 'layout' }), ROOT_T);
    }
    html += await renderTree(kid(cSld, 'spTree'), Object.assign({}, base, { rels, level: 'slide' }), ROOT_T);

    // judul & catatan
    let title = '';
    for (const p of indexPh(kid(cSld, 'spTree'))) if (normType(p.type) === 'title') { title = textOf(p.el).trim(); if (title) break; }
    let notes = '';
    const nRel = byType(rels, 'notesSlide');
    if (nRel) {
      const nd = await pkg.xml(nRel.target);
      if (nd) for (const p of indexPh(kid(kid(nd.documentElement, 'cSld'), 'spTree'))) if (p.type === 'body') notes += textOf(p.el, '\n').trim() + '\n';
    }
    return { html, bg: bgCss, title: title.replace(/\s+/g, ' '), notes: notes.trim(), hidden: at(root, 'show') === '0' };
  }

  function textOf(el, sep) {
    const out = [];
    for (const p of Array.from(el.getElementsByTagNameNS('*', 'p'))) {
      if (p.namespaceURI && !/drawingml/.test(p.namespaceURI)) continue;
      let s = '';
      for (const t of Array.from(p.getElementsByTagNameNS('*', 't'))) s += t.textContent;
      out.push(s);
    }
    return out.join(sep || ' ');
  }

  async function blipUrl(blip, rels) {
    if (!blip || !rels) return null;
    const id = rid(blip, 'embed') || rid(blip, 'link');
    const r = id && rels.get(id);
    if (!r || r.external) return null;
    const img = await pkg.image(r.target);
    return img ? img.url : null;
  }

  // ------------------------------------------------ pohon bentuk
  async function renderTree(tree, S, T) {
    if (!tree) return '';
    let out = '';
    for (const el of kids(tree)) {
      try {
        out += await renderNode(el, S, T);
      } catch (e) {
        console.warn('shape', e);
      }
    }
    return out;
  }

  async function renderNode(el, S, T) {
    switch (el.localName) {
      case 'sp': case 'cxnSp': return renderSp(el, S, T);
      case 'pic': return renderPic(el, S, T);
      case 'grpSp': return renderGroup(el, S, T);
      case 'graphicFrame': return renderFrame(el, S, T);
      case 'AlternateContent': {
        const fb = kid(el, 'Fallback');
        const ch = kid(el, 'Choice');
        const pick = fb && kids(fb).length ? fb : ch;
        return pick ? renderTree(pick, S, T) : '';
      }
      case 'contentPart': return '';
      default: return '';
    }
  }

  function xfrmOf(el) {
    const sp = kids(el).find((k) => k.localName === 'spPr' || k.localName === 'grpSpPr');
    return (sp && kid(sp, 'xfrm')) || kid(el, 'xfrm');
  }

  /** Posisi dalam px relatif ke wadah, dengan pewarisan xfrm placeholder. */
  function box(el, S, T, inh) {
    let x = xfrmOf(el);
    if ((!x || !kid(x, 'off')) && inh) for (const e of inh) { const xx = e && xfrmOf(e); if (xx && kid(xx, 'off')) { x = xx; break; } }
    if (!x) return null;
    const off = kid(x, 'off'), ext = kid(x, 'ext');
    const ox = num(at(off, 'x')), oy = num(at(off, 'y'));
    const cx = num(at(ext, 'cx')), cy = num(at(ext, 'cy'));
    return {
      x: (ox - T.ox) * T.sx / 9525, y: (oy - T.oy) * T.sy / 9525, w: cx * T.sx / 9525, h: cy * T.sy / 9525,
      rot: num(at(x, 'rot')) / 60000, flipH: TRUE(at(x, 'flipH')), flipV: TRUE(at(x, 'flipV')), xf: x,
    };
  }
  function posCss(b) { return `left:${b.x.toFixed(2)}px;top:${b.y.toFixed(2)}px;width:${Math.max(0, b.w).toFixed(2)}px;height:${Math.max(0, b.h).toFixed(2)}px;` + (b.rot ? `transform:rotate(${b.rot.toFixed(2)}deg);` : ''); }

  function inherited(el, S) {
    // rantai placeholder: [layoutPh, masterPh] untuk slide; [masterPh] untuk layout
    const ph = phInfo(el);
    if (!ph) return { ph: null, chain: [] };
    const chain = [];
    if (S.level === 'slide') {
      const lp = S.layout ? findPh(S.layout.phs, ph, true) : null;
      if (lp) chain.push(lp);
      const lph = lp ? phInfo(lp) : ph;
      const mp = S.master ? findPh(S.master.phs, lph || ph, false) : null;
      if (mp) chain.push(mp);
    } else if (S.level === 'layout') {
      const mp = S.master ? findPh(S.master.phs, ph, false) : null;
      if (mp) chain.push(mp);
    }
    return { ph, chain };
  }

  async function renderGroup(el, S, T) {
    const b = box(el, S, T);
    const x = xfrmOf(el);
    if (!b || !x) return renderTree(el, S, T);
    const chOff = kid(x, 'chOff'), chExt = kid(x, 'chExt');
    const ext = kid(x, 'ext');
    const sx = chExt && num(at(chExt, 'cx')) ? num(at(ext, 'cx')) / num(at(chExt, 'cx')) : 1;
    const sy = chExt && num(at(chExt, 'cy')) ? num(at(ext, 'cy')) / num(at(chExt, 'cy')) : 1;
    const T2 = { ox: num(at(chOff, 'x')), oy: num(at(chOff, 'y')), sx: sx * T.sx, sy: sy * T.sy };
    const gpr = kid(el, 'grpSpPr');
    const gf = gpr ? readFill(fillEl(gpr), S.C) : null;
    const S2 = gf && gf.type !== 'none' ? Object.assign({}, S, { C: Object.assign({}, S.C, { grpFill: gf }) }) : S;
    let tf = b.rot ? `rotate(${b.rot.toFixed(2)}deg)` : '';
    if (b.flipH) tf += ' scaleX(-1)';
    if (b.flipV) tf += ' scaleY(-1)';
    const inner = await renderTree(el, S2, T2);
    return `<div class="sl-sh" style="left:${b.x.toFixed(2)}px;top:${b.y.toFixed(2)}px;width:${b.w.toFixed(2)}px;height:${b.h.toFixed(2)}px;${tf ? 'transform:' + tf + ';' : ''}">${inner}</div>`;
  }

  function shapeStyle(el, chain, S) {
    // spPr isian/garis + p:style, dengan pewarisan dari placeholder
    const spPr = kid(el, 'spPr');
    let style = kid(el, 'style');
    if (!style) for (const c of chain) { const s = kid(c, 'style'); if (s) { style = s; break; } }
    const C = S.C;
    let fill = null;
    const fe = fillEl(spPr);
    if (fe) fill = readFill(fe, C);
    else for (const c of chain) { const f2 = fillEl(kid(c, 'spPr')); if (f2) { fill = readFill(f2, C); break; } }
    if (!fill && style) fill = styleFill(kid(style, 'fillRef'), C);
    if (kid(el, 'nvSpPr') && at(el, 'useBgFill') === '1') fill = { type: 'solid', color: { r: 255, g: 255, b: 255, a: 1 } };
    let lnEl = kid(spPr, 'ln');
    if (!lnEl) for (const c of chain) { const l = kid(kid(c, 'spPr'), 'ln'); if (l) { lnEl = l; break; } }
    const line = readLine(lnEl, C, style ? kid(style, 'lnRef') : null);
    let fontColor = null, fontFace = null;
    if (style) {
      const fr = kid(style, 'fontRef');
      if (fr) { fontColor = readColor(fr, C); fontFace = at(fr, 'idx') === 'major' ? '+mj-lt' : at(fr, 'idx') === 'minor' ? '+mn-lt' : null; }
    }
    // bayangan
    let shadow = null;
    let shC = C;
    let effEl = kid(spPr, 'effectLst');
    if (!effEl && style) {
      const er = kid(style, 'effectRef');
      const idx = er ? num(at(er, 'idx')) : 0;
      const es = idx > 0 ? C.theme.effects[idx - 1] : null;
      if (es) effEl = kid(es, 'effectLst');
      if (effEl && er) shC = Object.assign({}, C, { ph: readColor(er, C) });
    }
    const os = effEl && kid(effEl, 'outerShdw');
    if (os) {
      const dist = px(at(os, 'dist')), dir = (num(at(os, 'dir')) / 60000) * Math.PI / 180, blur = px(at(os, 'blurRad'));
      const col = readColor(os, shC) || { r: 0, g: 0, b: 0, a: 0.4 };
      shadow = `drop-shadow(${(dist * Math.cos(dir)).toFixed(1)}px ${(dist * Math.sin(dir)).toFixed(1)}px ${(blur / 2).toFixed(1)}px ${css(col)})`;
    }
    return { fill, line, fontColor, fontFace, shadow };
  }

  async function geometrySvg(el, b, st, S, chain) {
    const spPr = kid(el, 'spPr');
    let geomEl = kid(spPr, 'prstGeom') || kid(spPr, 'custGeom');
    if (!geomEl) for (const c of chain) { const g = kid(kid(c, 'spPr'), 'prstGeom') || kid(kid(c, 'spPr'), 'custGeom'); if (g) { geomEl = g; break; } }
    const w = Math.max(0, b.w), hgt = Math.max(0, b.h);
    const geo = shapeGeometry(geomEl, w, hgt);
    const hasFill = st.fill && st.fill.type !== 'none';
    const hasLine = st.line && st.line.color;
    if (!geo || (!hasFill && !hasLine)) return { svg: '', rect: geo ? geo.rect : { l: 0, t: 0, r: w, b: hgt } };
    const defs = [];
    let fillUrl = null;
    if (st.fill && st.fill.type === 'blip') fillUrl = await blipUrl(st.fill.blip, S.rels);
    const paint = hasFill ? svgPaint(st.fill, defs, fillUrl) : 'none';
    const lw = hasLine ? st.line.width : 0;
    const stroke = hasLine ? css(st.line.color) : 'none';
    const dash = hasLine ? dashArray(st.line.dash, lw) : '';
    let markers = '';
    if (hasLine && (st.line.head || st.line.tail)) {
      const mc = css(Object.assign({}, st.line.color, { a: 1 }));
      markers = arrowMarker(st.line.head, mc, lw, defs, true) + arrowMarker(st.line.tail, mc, lw, defs, false);
    }
    let paths = '';
    for (const p of geo.paths) {
      let f = 'none';
      if (p.fill !== 'none' && hasFill) {
        if (p.fill === 'darken' || p.fill === 'darkenLess' || p.fill === 'lighten' || p.fill === 'lightenLess') {
          const k = { darken: 0.4, darkenLess: 0.2, lighten: 0.4, lightenLess: 0.2 }[p.fill];
          f = paint;
          paths += `<path d="${p.d}" fill="${paint}" stroke="none"/><path d="${p.d}" fill="${/darken/.test(p.fill) ? '#000' : '#fff'}" fill-opacity="${k}" stroke="none"/>`;
          if (p.stroke && hasLine) paths += `<path d="${p.d}" fill="none" stroke="${stroke}" stroke-width="${lw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
          continue;
        }
        f = paint;
      }
      const s = p.stroke && hasLine ? ` stroke="${stroke}" stroke-width="${lw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"${st.line.cap === 'rnd' ? ' stroke-linecap="round"' : ''}${markers}` : ' stroke="none"';
      paths += `<path d="${p.d}" fill="${f}"${s}/>`;
    }
    let tf = '';
    if (b.flipH || b.flipV) tf = `transform:scale(${b.flipH ? -1 : 1},${b.flipV ? -1 : 1});`;
    const svg = `<svg class="sl-geo" width="${w.toFixed(2)}" height="${hgt.toFixed(2)}" viewBox="0 0 ${w.toFixed(2)} ${hgt.toFixed(2)}" style="${tf}${st.shadow ? 'filter:' + st.shadow + ';' : ''}">${defs.length ? '<defs>' + defs.join('') + '</defs>' : ''}${paths}</svg>`;
    return { svg, rect: geo.rect };
  }

  async function renderSp(el, S, T) {
    const { ph, chain } = inherited(el, S);
    // placeholder di layout/master tidak ditampilkan (hanya teks contoh)
    if (ph && S.level !== 'slide') return '';
    const b = box(el, S, T, chain);
    if (!b) return '';
    const st = shapeStyle(el, chain, S);
    const g = await geometrySvg(el, b, st, S, chain);
    const tx = kid(el, 'txBody');
    let text = '';
    if (tx && textOf(tx).trim() !== '' || (tx && kids(tx, 'p').some((p) => kid(p, 'fld')))) {
      let rect = g.rect;
      const txx = kid(el, 'txXfrm');
      if (txx && b.xf) {
        const o1 = kid(b.xf, 'off'), o2 = kid(txx, 'off'), e2 = kid(txx, 'ext');
        if (o1 && o2 && e2) {
          const l = (num(at(o2, 'x')) - num(at(o1, 'x'))) * T.sx / 9525, t = (num(at(o2, 'y')) - num(at(o1, 'y'))) * T.sy / 9525;
          rect = { l, t, r: l + num(at(e2, 'cx')) * T.sx / 9525, b: t + num(at(e2, 'cy')) * T.sy / 9525 };
        }
      }
      text = await renderText(el, tx, b, rect, st, S, ph, chain);
    }
    if (!g.svg && !text) return '';
    const link = hlinkOf(el, S);
    const inner = g.svg + text;
    return `<div class="sl-sh" style="${posCss(b)}">${link ? `<a href="${esc(link)}" style="position:absolute;inset:0;display:block">${inner}</a>` : inner}</div>`;
  }

  function hlinkOf(el, S) {
    const nv = kids(el).find((k) => /^nv/.test(k.localName));
    const c = nv && kid(kid(nv, 'cNvPr'), 'hlinkClick');
    if (!c) return null;
    const r = S.rels.get(rid(c, 'id'));
    if (r && r.external) return r.target;
    if (r && /slide$/.test(r.type)) { const i = slidePaths.indexOf(r.target); if (i >= 0) return '#slide' + (i + 1); }
    return null;
  }

  // ------------------------------------------------ teks
  function textStyleSources(S, ph, chain) {
    const m = S.master;
    const src = [defaultTextStyle];
    if (ph) {
      const nt = normType(ph.type);
      src.push(m ? (nt === 'title' ? m.styles.title : nt === 'body' ? m.styles.body : m.styles.other) : null);
      for (let i = chain.length - 1; i >= 0; i--) src.push(kid(kid(chain[i], 'txBody'), 'lstStyle'));
    } else if (m) src.push(m.styles.other);
    return src.filter(Boolean);
  }

  async function renderText(el, tx, b, rect, st, S, ph, chain) {
    let bp = {};
    for (let i = chain.length - 1; i >= 0; i--) { const e = kid(kid(chain[i], 'txBody'), 'bodyPr'); if (e) Object.assign(bp, attrs(e), { autofit: kid(e, 'normAutofit') || bp.autofit }); }
    const ownBp = kid(tx, 'bodyPr');
    if (ownBp) Object.assign(bp, attrs(ownBp), { autofit: kid(ownBp, 'normAutofit') || (kid(ownBp, 'noAutofit') || kid(ownBp, 'spAutoFit') ? null : bp.autofit) });
    const ins = (k, d) => (bp[k] != null ? px(bp[k]) : d);
    const lI = ins('lIns', 9.6), tI = ins('tIns', 4.8), rI = ins('rIns', 9.6), bI = ins('bIns', 4.8);
    const fontScale = bp.autofit ? num(at(bp.autofit, 'fontScale'), 100000) / 1e5 : 1;
    const lnRed = bp.autofit ? num(at(bp.autofit, 'lnSpcReduction'), 0) / 1e5 : 0;
    const anchor = bp.anchor || (ph && normType(ph.type) === 'title' ? 'ctr' : 't');
    const just = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';
    const vert = bp.vert;
    let w = rect.r - rect.l, hgt = rect.b - rect.t;
    let wm = '';
    if (vert === 'vert' || vert === 'eaVert' || vert === 'wordArtVert' || vert === 'mongolianVert') wm = 'writing-mode:vertical-rl;';
    else if (vert === 'vert270') wm = 'writing-mode:vertical-rl;transform:rotate(180deg);';
    const nowrap = bp.wrap === 'none';
    const sources = textStyleSources(S, ph, chain);
    const body = await paragraphs(tx, sources, [kid(tx, 'lstStyle')].filter(Boolean), Object.assign({}, S, { fontColor: st.fontColor, fontFace: st.fontFace || (ph && normType(ph.type) === 'title' ? '+mj-lt' : '+mn-lt'), fontScale, lnRed }));
    let rotFix = '';
    if (b.flipV && !b.flipH) rotFix = 'transform:rotate(180deg);';
    const cols = bp.numCol && num(bp.numCol) > 1 ? `column-count:${num(bp.numCol)};column-gap:${px(bp.spcCol || 0).toFixed(1)}px;` : '';
    return `<div class="sl-tb" style="left:${rect.l.toFixed(2)}px;top:${rect.t.toFixed(2)}px;width:${Math.max(1, w).toFixed(2)}px;height:${Math.max(1, hgt).toFixed(2)}px;padding:${tI.toFixed(1)}px ${rI.toFixed(1)}px ${bI.toFixed(1)}px ${lI.toFixed(1)}px;justify-content:${just};${nowrap ? 'white-space:pre;' : ''}${wm}${rotFix}"><div style="${cols}">${body}</div></div>`;
  }

  function attrs(e) {
    const o = {};
    for (const a of Array.from(e.attributes)) o[a.localName] = a.value;
    return o;
  }

  async function paragraphs(tx, sources, own, S) {
    const T = S.theme;
    let out = '';
    const counters = [];
    let first = true;
    for (const p of kids(tx, 'p')) {
      const pPr = kid(p, 'pPr');
      const lvl = Math.min(8, num(at(pPr, 'lvl'), 0)) + 1;
      const P = { rprs: [] };
      for (const s of sources) { mergeP(P, kid(s, 'defPPr')); mergeP(P, kid(s, `lvl${lvl}pPr`)); }
      const baseR = {};
      for (const r of P.rprs) mergeR(baseR, r);
      // warna dari gaya bentuk (fontRef) mengalahkan warna gaya master
      if (S.fontColor) delete baseR.fill;
      P.rprs = [];
      for (const s of own) { mergeP(P, kid(s, 'defPPr')); mergeP(P, kid(s, `lvl${lvl}pPr`)); }
      mergeP(P, pPr);
      for (const r of P.rprs) mergeR(baseR, r);
      // isi
      const parts = [];
      let firstSize = null;
      let hasText = false;
      for (const c of kids(p)) {
        const n = c.localName;
        if (n === 'r' || n === 'fld') {
          const R = Object.assign({}, baseR);
          mergeR(R, kid(c, 'rPr'));
          let t = kid(c, 't') ? kid(c, 't').textContent : '';
          if (n === 'fld' && /slidenum/i.test(at(c, 'type') || '')) t = String(S.slideNum);
          if (!t) continue;
          hasText = true;
          const sz = num(R.sz, 1800) * S.fontScale;
          if (firstSize == null) firstSize = sz;
          parts.push(runHtml(t, R, sz, S));
        } else if (n === 'br') {
          const R = Object.assign({}, baseR);
          mergeR(R, kid(c, 'rPr'));
          if (firstSize == null) firstSize = num(R.sz, 1800) * S.fontScale;
          parts.push('<br>');
        } else if (n === 'AlternateContent' || n === 'm') {
          const s = (c.textContent || '').trim();
          if (s) { parts.push(runHtml(s, baseR, num(baseR.sz, 1800) * S.fontScale, S)); hasText = true; }
        }
      }
      const endR = Object.assign({}, baseR);
      mergeR(endR, kid(p, 'endParaRPr'));
      if (firstSize == null) firstSize = num(endR.sz, 1800) * S.fontScale;
      const fsPx = ptPx(firstSize);
      // bullet
      let bullet = '';
      const marL = px(P.marL || 0), indent = px(P.indent || 0);
      if (hasText && P.bu && P.bu.type !== 'none') {
        let ch;
        if (P.bu.type === 'auto') {
          counters.length = lvl;
          counters[lvl - 1] = (counters[lvl - 1] || P.bu.start - 1) + 1;
          ch = autoNum(P.bu.scheme, counters[lvl - 1]);
        } else ch = bulletChar(P.bu.char, P.buFont);
        const bsz = P.buSzPts ? ptPx(P.buSzPts) : fsPx * (P.buSz || 1);
        const bcol = P.buClr ? css(readColor(P.buClr, S.C)) : runColor(baseR, S);
        const bw = indent < 0 ? -indent : Math.max(bsz * 0.9, 8);
        const bfont = P.bu.type === 'auto' ? fontFamily(baseR.latin || S.fontFace, T) : 'Roboto, "Noto Sans Symbols 2", "Noto Sans Symbols", sans-serif';
        bullet = `<span style="display:inline-block;min-width:${bw.toFixed(1)}px;text-indent:0;font-size:${bsz.toFixed(1)}px;color:${bcol};font-family:${esc(bfont || 'sans-serif')};font-weight:normal;font-style:normal;text-decoration:none;white-space:pre">${esc(ch)}</span>`;
      } else if (hasText) counters.length = Math.min(counters.length, lvl - 1);
      // spasi
      let lh = 'line-height:1.2;';
      if (P.lnSpc) {
        const pct = kid(P.lnSpc, 'spcPct'), pts = kid(P.lnSpc, 'spcPts');
        if (pct) lh = `line-height:${(1.2 * (num(at(pct, 'val')) / 1e5) * (1 - S.lnRed)).toFixed(3)};`;
        else if (pts) lh = `line-height:${ptPx(num(at(pts, 'val'))).toFixed(1)}px;`;
      } else if (S.lnRed) lh = `line-height:${(1.2 * (1 - S.lnRed)).toFixed(3)};`;
      const spc = (e) => {
        if (!e) return 0;
        const pct = kid(e, 'spcPct'), pts = kid(e, 'spcPts');
        if (pct) return (num(at(pct, 'val')) / 1e5) * fsPx * 1.2;
        if (pts) return ptPx(num(at(pts, 'val')));
        return 0;
      };
      const mt = first ? 0 : spc(P.spcBef), mb = spc(P.spcAft);
      const algn = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify', justLow: 'justify', l: 'left' }[P.algn] || 'left';
      const rtl = TRUE(P.rtl) ? 'direction:rtl;' : '';
      const pad = `padding-left:${marL.toFixed(1)}px;text-indent:${indent.toFixed(1)}px;`;
      const content = parts.length ? parts.join('') : '​';
      out += `<p style="font-size:${fsPx.toFixed(2)}px;${lh}text-align:${algn};${pad}${mt ? `margin-top:${mt.toFixed(1)}px;` : ''}${mb ? `margin-bottom:${mb.toFixed(1)}px;` : ''}${rtl}">${bullet}${content}</p>`;
      first = false;
    }
    return out;
  }

  function runColor(R, S) {
    if (R.fill) {
      const f = readFill(R.fill, S.C);
      if (f && f.type === 'grad') return css(f.stops[0].color);
      if (f && f.color) return css(f.color);
      if (f && f.type === 'none') return 'transparent';
    }
    if (S.fontColor) return css(S.fontColor);
    return css(defaultTx(S));
  }
  function defaultTx(S) {
    const name = (S.C.clrMap && S.C.clrMap.tx1) || 'dk1';
    const hx = S.C.theme.colors[name] || '000000';
    const n = parseInt(hx, 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }

  function runHtml(t, R, sz, S) {
    let st = `font-size:${ptPx(sz).toFixed(2)}px;`;
    if (TRUE(R.b)) st += 'font-weight:bold;';
    if (TRUE(R.i)) st += 'font-style:italic;';
    const dec = [];
    if (R.u && R.u !== 'none') dec.push('underline');
    if (R.strike && R.strike !== 'noStrike') dec.push('line-through');
    if (dec.length) st += `text-decoration:${dec.join(' ')};`;
    st += `color:${runColor(R, S)};`;
    const fam = fontFamily(R.latin || R.ea || S.fontFace, S.theme);
    if (fam) st += `font-family:${esc(fam)};`;
    const bl = num(R.baseline, 0);
    if (bl) st += `vertical-align:${bl > 0 ? 'super' : 'sub'};font-size:${(ptPx(sz) * 0.65).toFixed(2)}px;`;
    if (R.cap === 'all') st += 'text-transform:uppercase;';
    else if (R.cap === 'small') st += 'font-variant:small-caps;';
    if (R.spc) st += `letter-spacing:${ptPx(num(R.spc)).toFixed(2)}px;`;
    if (R.highlight) { const hc = readColor(R.highlight, S.C); if (hc) st += `background:${css(hc)};`; }
    let txt = esc(t.replace(/\u000b/g, '\n'));
    if (R.sym && /wingdings|symbol/i.test(R.sym)) txt = esc(Array.from(t).map((c) => bulletChar(c, R.sym)).join(''));
    let html = `<span style="${st}">${txt}</span>`;
    if (R.link) {
      const r = S.rels && S.rels.get(rid(R.link, 'id'));
      if (r && r.external) html = `<a href="${esc(r.target)}" style="color:inherit">${html}</a>`;
    }
    return html;
  }

  // ------------------------------------------------ gambar
  async function renderPic(el, S, T) {
    const { ph, chain } = inherited(el, S);
    if (ph && S.level !== 'slide') return '';
    const b = box(el, S, T, chain);
    if (!b) return '';
    const bf = kid(el, 'blipFill');
    const blip = kid(bf, 'blip');
    const spPr = kid(el, 'spPr');
    const geom = kid(spPr, 'prstGeom');
    const prst = geom ? at(geom, 'prst') : 'rect';
    let radius = '';
    if (prst === 'ellipse') radius = 'border-radius:50%;';
    else if (prst === 'roundRect') radius = `border-radius:${(Math.min(b.w, b.h) * 0.16667).toFixed(1)}px;`;
    const id = blip ? rid(blip, 'embed') || rid(blip, 'link') : null;
    const r = id ? S.rels.get(id) : null;
    let img = null;
    if (r && !r.external) img = await pkg.image(r.target);
    else if (r && r.external && /^https?:/i.test(r.target)) img = { url: r.target };
    const ln = readLine(kid(spPr, 'ln'), S.C, kid(kid(el, 'style'), 'lnRef'));
    const border = ln && ln.color ? `outline:${ln.width.toFixed(1)}px solid ${css(ln.color)};outline-offset:-${(ln.width / 2).toFixed(1)}px;` : '';
    const media = (() => { const nv = kid(el, 'nvPicPr'); const nvPr = nv && kid(nv, 'nvPr'); return nvPr && (kid(nvPr, 'videoFile') || kid(nvPr, 'audioFile') || kid(nvPr, 'extLst') && /media/i.test(nvPr.innerHTML || '')); })();
    if (!img || !img.url) {
      const label = img && img.bad ? (/tiff/.test(img.mime) ? 'Gambar TIFF' : 'Gambar vektor (EMF/WMF)') : 'Gambar tidak ditemukan';
      return `<div class="sl-sh" style="${posCss(b)}"><div class="sl-ph" style="font-size:${Math.max(9, Math.min(16, Math.min(b.w, b.h) / 8)).toFixed(0)}px">${label}</div></div>`;
    }
    // potongan (srcRect)
    const src = kid(bf, 'srcRect');
    const cl = num(at(src, 'l')) / 1e5, ct = num(at(src, 't')) / 1e5, cr = num(at(src, 'r')) / 1e5, cb = num(at(src, 'b')) / 1e5;
    const fw = 1 - cl - cr, fh = 1 - ct - cb;
    const iw = fw > 0.001 ? b.w / fw : b.w, ih = fh > 0.001 ? b.h / fh : b.h;
    let filt = '';
    if (blip) {
      if (kid(blip, 'grayscl')) filt += 'grayscale(1) ';
      const lum = kid(blip, 'lum');
      if (lum) { const br = num(at(lum, 'bright')) / 1e5, co = num(at(lum, 'contrast')) / 1e5; if (br) filt += `brightness(${(1 + br).toFixed(2)}) `; if (co) filt += `contrast(${(1 + co).toFixed(2)}) `; }
      const am = kid(blip, 'alphaModFix');
      if (am) filt += `opacity(${(num(at(am, 'amt'), 100000) / 1e5).toFixed(2)}) `;
    }
    const flip = b.flipH || b.flipV ? `transform:scale(${b.flipH ? -1 : 1},${b.flipV ? -1 : 1});` : '';
    const imgTag = `<img src="${img.url}" loading="lazy" decoding="async" style="position:absolute;left:${(-cl * iw).toFixed(2)}px;top:${(-ct * ih).toFixed(2)}px;width:${iw.toFixed(2)}px;height:${ih.toFixed(2)}px;max-width:none;${filt ? 'filter:' + filt + ';' : ''}">`;
    const play = media ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:40px;color:#fff;text-shadow:0 0 8px #000">▶</div>' : '';
    const link = hlinkOf(el, S);
    const inner = `<div style="position:absolute;inset:0;overflow:hidden;${radius}${flip}">${imgTag}</div>${play}`;
    return `<div class="sl-sh" style="${posCss(b)}${radius}${border}">${link ? `<a href="${esc(link)}">${inner}</a>` : inner}</div>`;
  }

  // ------------------------------------------------ bingkai grafik (tabel/grafik/SmartArt/OLE)
  async function renderFrame(el, S, T) {
    const { ph, chain } = inherited(el, S);
    if (ph && S.level !== 'slide') return '';
    const b = box(el, S, T, chain);
    if (!b) return '';
    const gd = kid(kid(el, 'graphic'), 'graphicData');
    if (!gd) return '';
    const uri = at(gd, 'uri') || '';
    if (/table$/.test(uri)) {
      const tbl = kid(gd, 'tbl');
      return tbl ? `<div class="sl-sh" style="${posCss(b)}">${await renderTable(tbl, S)}</div>` : '';
    }
    if (/chart$/.test(uri)) {
      const ch = kid(gd, 'chart');
      const r = ch && S.rels.get(rid(ch, 'id'));
      const cd = r ? await pkg.xml(r.target) : null;
      let svg = '';
      try { svg = cd ? renderChart(cd, b.w, b.h, S.C) : ''; } catch (e) { console.warn('chart', e); }
      if (!svg) svg = '<div class="sl-ph">Grafik</div>';
      return `<div class="sl-sh" style="${posCss(b)}">${svg}</div>`;
    }
    if (/diagram$/.test(uri)) {
      const rl = kid(gd, 'relIds');
      const dm = rl && S.rels.get(rid(rl, 'dm'));
      let drawPath = null;
      if (dm) {
        const dmDoc = await pkg.xml(dm.target);
        const ext = dmDoc && Array.from(dmDoc.getElementsByTagNameNS('*', 'dataModelExt'))[0];
        const relId = ext && at(ext, 'relId');
        const dr = relId && S.rels.get(relId);
        if (dr) drawPath = dr.target;
        else drawPath = dm.target.replace(/data(\d*)\.xml$/i, 'drawing$1.xml');
      }
      const dd = drawPath ? await pkg.xml(drawPath) : null;
      const tree = dd && Array.from(dd.getElementsByTagNameNS('*', 'spTree'))[0];
      if (!tree) return `<div class="sl-sh" style="${posCss(b)}"><div class="sl-ph">Diagram SmartArt</div></div>`;
      const drels = await pkg.rels(drawPath);
      const S2 = Object.assign({}, S, { rels: drels, level: 'slide-dgm' });
      const inner = await renderTree(tree, S2, ROOT_T);
      return `<div class="sl-sh" style="${posCss(b)}">${inner}</div>`;
    }
    // OLE/objek lain: tampilkan gambar pratinjau jika ada
    const pic = Array.from(gd.getElementsByTagNameNS('*', 'pic'))[0];
    if (pic) {
      const blip = Array.from(pic.getElementsByTagNameNS('*', 'blip'))[0];
      const r = blip && S.rels.get(rid(blip, 'embed'));
      const img = r && !r.external ? await pkg.image(r.target) : null;
      if (img && img.url) return `<div class="sl-sh" style="${posCss(b)}"><img src="${img.url}" style="width:100%;height:100%;object-fit:fill"></div>`;
    }
    return `<div class="sl-sh" style="${posCss(b)}"><div class="sl-ph">Objek tersemat</div></div>`;
  }

  // ------------------------------------------------ tabel
  function tableStyleParts(tbl, S) {
    const tblPr = kid(tbl, 'tblPr');
    const idEl = kid(tblPr, 'tableStyleId');
    const sid = idEl ? idEl.textContent.trim() : null;
    let style = null;
    if (tblStylesDoc && sid) style = kids(tblStylesDoc.documentElement, 'tblStyle').find((s) => at(s, 'styleId') === sid) || null;
    const inline = kid(tblPr, 'tableStyle');
    if (inline) style = kid(inline, 'tblStyle') || inline;
    const flags = { firstRow: TRUE(at(tblPr, 'firstRow')), firstCol: TRUE(at(tblPr, 'firstCol')), lastRow: TRUE(at(tblPr, 'lastRow')), lastCol: TRUE(at(tblPr, 'lastCol')), bandRow: TRUE(at(tblPr, 'bandRow')), bandCol: TRUE(at(tblPr, 'bandCol')) };
    return { style, flags, sid, tblPr };
  }

  function partProps(part, C) {
    // -> {fill, bold, italic, color, borders:{left,right,top,bottom,insideH,insideV}}
    const o = { borders: {} };
    if (!part) return o;
    const tcTx = kid(part, 'tcTxStyle');
    if (tcTx) {
      if (at(tcTx, 'b') === 'on') o.bold = true; else if (at(tcTx, 'b') === 'off') o.bold = false;
      if (at(tcTx, 'i') === 'on') o.italic = true;
      const col = readColor(tcTx, C) || readColor(kid(tcTx, 'fontRef'), C);
      if (col) o.color = col;
    }
    const tcs = kid(part, 'tcStyle');
    if (tcs) {
      const f = kid(tcs, 'fill');
      if (f) o.fill = readFill(fillEl(f), C);
      const fr = kid(tcs, 'fillRef');
      if (fr && !o.fill) o.fill = styleFill(fr, C);
      const bdr = kid(tcs, 'tcBdr');
      if (bdr) for (const side of kids(bdr)) {
        const ln = kid(side, 'ln');
        const lr = kid(side, 'lnRef');
        const l = ln ? readLine(ln, C) : lr ? readLine(null, C, lr) : null;
        o.borders[side.localName] = l;
      }
    }
    return o;
  }

  function fallbackStyle(C) {
    // "Medium Style 2 – Accent 1" bawaan PowerPoint
    const a = { r: 0, g: 0, b: 0, a: 1 };
    const hx = C.theme.colors.accent1 || '4472C4';
    const n = parseInt(hx, 16);
    a.r = (n >> 16) & 255; a.g = (n >> 8) & 255; a.b = n & 255;
    const tint = (k) => ({ r: Math.round(a.r + (255 - a.r) * (1 - k)), g: Math.round(a.g + (255 - a.g) * (1 - k)), b: Math.round(a.b + (255 - a.b) * (1 - k)), a: 1 });
    const white = { r: 255, g: 255, b: 255, a: 1 };
    const wl = { color: white, width: 1.33 };
    const brd = { left: wl, right: wl, top: wl, bottom: wl, insideH: wl, insideV: wl };
    return {
      wholeTbl: { fill: { type: 'solid', color: tint(0.2) }, borders: brd },
      band1H: { fill: { type: 'solid', color: tint(0.4) }, borders: {} },
      band1V: { fill: { type: 'solid', color: tint(0.4) }, borders: {} },
      firstRow: { fill: { type: 'solid', color: a }, bold: true, color: white, borders: { bottom: { color: white, width: 3 } } },
      lastRow: { fill: { type: 'solid', color: a }, bold: true, color: white, borders: { top: { color: white, width: 3 } } },
      firstCol: { fill: { type: 'solid', color: a }, bold: true, color: white, borders: {} },
      lastCol: { fill: { type: 'solid', color: a }, bold: true, color: white, borders: {} },
    };
  }

  async function renderTable(tbl, S) {
    const C = S.C;
    const { style, flags, sid } = tableStyleParts(tbl, S);
    let parts;
    if (style) {
      parts = {};
      for (const n of ['wholeTbl', 'band1H', 'band2H', 'band1V', 'band2V', 'firstRow', 'lastRow', 'firstCol', 'lastCol', 'nwCell', 'neCell', 'swCell', 'seCell']) {
        const pe = kid(style, n);
        if (pe) parts[n] = partProps(pe, C);
      }
    } else if (sid) parts = fallbackStyle(C);
    else parts = {};
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => px(at(g, 'w')));
    const rows = kids(tbl, 'tr');
    const nR = rows.length, nC = cols.length;
    const totalW = cols.reduce((a, b) => a + b, 0);
    let html = `<table class="sl-tbl" style="width:${totalW.toFixed(1)}px"><colgroup>${cols.map((w) => `<col style="width:${w.toFixed(1)}px">`).join('')}</colgroup>`;
    const otherSrc = [defaultTextStyle, S.master && S.master.styles.other].filter(Boolean);
    for (let ri = 0; ri < nR; ri++) {
      const tr = rows[ri];
      html += `<tr style="height:${px(at(tr, 'h')).toFixed(1)}px">`;
      let ci = 0;
      for (const tc of kids(tr, 'tc')) {
        const c0 = ci;
        ci += 1;
        if (TRUE(at(tc, 'hMerge')) || TRUE(at(tc, 'vMerge'))) continue;
        const span = num(at(tc, 'gridSpan'), 1), rspan = num(at(tc, 'rowSpan'), 1);
        ci = c0 + 1;
        // gabungkan bagian gaya sesuai posisi
        const applied = [parts.wholeTbl];
        if (flags.bandCol) applied.push(((flags.firstCol ? c0 - 1 : c0) % 2 === 0) ? parts.band1V : parts.band2V);
        if (flags.bandRow && !(flags.firstRow && ri === 0) && !(flags.lastRow && ri + rspan >= nR)) applied.push(((flags.firstRow ? ri - 1 : ri) % 2 === 0) ? parts.band1H : parts.band2H);
        if (flags.firstCol && c0 === 0) applied.push(parts.firstCol);
        if (flags.lastCol && c0 + span >= nC) applied.push(parts.lastCol);
        if (flags.lastRow && ri + rspan >= nR) applied.push(parts.lastRow);
        if (flags.firstRow && ri === 0) applied.push(parts.firstRow);
        let fill = null, bold = null, italic = null, color = null;
        const bd = {};
        const isFirstR = ri === 0, isLastR = ri + rspan >= nR, isFirstC = c0 === 0, isLastC = c0 + span >= nC;
        for (const p of applied) {
          if (!p) continue;
          if (p.fill) fill = p.fill;
          if (p.bold != null) bold = p.bold;
          if (p.italic != null) italic = p.italic;
          if (p.color) color = p.color;
          const B = p.borders || {};
          if (B.left && isFirstC) bd.left = B.left;
          if (B.right && isLastC) bd.right = B.right;
          if (B.top && isFirstR) bd.top = B.top;
          if (B.bottom && isLastR) bd.bottom = B.bottom;
          if (B.insideV) { if (!isFirstC) bd.left = B.insideV; if (!isLastC) bd.right = B.insideV; }
          if (B.insideH) { if (!isFirstR) bd.top = B.insideH; if (!isLastR) bd.bottom = B.insideH; }
          if (B.left && !isFirstC && p !== parts.wholeTbl) bd.left = B.left;
          if (B.right && !isLastC && p !== parts.wholeTbl) bd.right = B.right;
          if (B.top && !isFirstR && p !== parts.wholeTbl) bd.top = B.top;
          if (B.bottom && !isLastR && p !== parts.wholeTbl) bd.bottom = B.bottom;
        }
        const tcPr = kid(tc, 'tcPr');
        const ownFill = fillEl(tcPr);
        if (ownFill) fill = readFill(ownFill, C);
        for (const [tag, side] of [['lnL', 'left'], ['lnR', 'right'], ['lnT', 'top'], ['lnB', 'bottom']]) {
          const l = kid(tcPr, tag);
          if (l) bd[side] = kid(l, 'noFill') ? null : readLine(l, C);
        }
        let st = '';
        if (fill && fill.type !== 'none') st += cssBg(fill);
        for (const side of ['left', 'right', 'top', 'bottom']) {
          const l = bd[side];
          if (l && l.color) st += `border-${side}:${Math.max(0.75, l.width).toFixed(1)}px ${l.dash && l.dash !== 'solid' ? 'dashed' : 'solid'} ${css(l.color)};`;
        }
        const mar = (k, d) => (at(tcPr, k) != null ? px(at(tcPr, k)) : d);
        st += `padding:${mar('marT', 4.8).toFixed(1)}px ${mar('marR', 9.6).toFixed(1)}px ${mar('marB', 4.8).toFixed(1)}px ${mar('marL', 9.6).toFixed(1)}px;`;
        const an = at(tcPr, 'anchor');
        st += `vertical-align:${an === 'ctr' ? 'middle' : an === 'b' ? 'bottom' : 'top'};`;
        const txb = kid(tc, 'txBody');
        let inner = '';
        if (txb) {
          const synth = bold || italic ? fakeLst(bold, italic) : null;
          const S2 = Object.assign({}, S, { fontColor: color || null, fontFace: '+mn-lt', fontScale: 1, lnRed: 0 });
          inner = await paragraphs(txb, otherSrc.concat(synth ? [synth] : []), kid(txb, 'lstStyle') ? [kid(txb, 'lstStyle')] : [], S2);
        }
        const tv = at(tcPr, 'vert');
        if (tv && tv !== 'horz') inner = `<div style="writing-mode:vertical-rl;${tv === 'vert270' ? 'transform:rotate(180deg);' : ''}">${inner}</div>`;
        html += `<td${span > 1 ? ` colspan="${span}"` : ''}${rspan > 1 ? ` rowspan="${rspan}"` : ''} style="${st}">${inner}</td>`;
      }
      html += '</tr>';
    }
    return html + '</table>';
  }
}

const ROOT_T = { ox: 0, oy: 0, sx: 1, sy: 1 };

// lstStyle tiruan untuk tebal/miring dari gaya tabel
const fakeCache = new Map();
function fakeLst(bold, italic) {
  const k = `${bold ? 1 : 0}${italic ? 1 : 0}`;
  if (!fakeCache.has(k)) {
    const ns = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    let lv = '';
    for (let i = 1; i <= 9; i++) lv += `<a:lvl${i}pPr><a:defRPr${bold ? ' b="1"' : ''}${italic ? ' i="1"' : ''}/></a:lvl${i}pPr>`;
    fakeCache.set(k, parseXml(`<a:lstStyle xmlns:a="${ns}">${lv}</a:lstStyle>`).documentElement);
  }
  return fakeCache.get(k);
}
