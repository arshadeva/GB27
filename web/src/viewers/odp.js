// Pembaca OpenDocument Presentasi (.odp) dan Gambar (.odg): slide dengan posisi bentuk, teks, gambar.
import { h, esc } from '../util.js';
import { openOdf, makeTextRenderer, A, ch, ch1, all, toPx, textCss } from './odf.js';
import { makeSlideDeck } from './slides.js';

function shapeCss(p) {
  let css = '';
  const fill = p['draw:fill'];
  if (fill === 'solid' || (!fill && p['draw:fill-color'])) { if (p['draw:fill-color'] && fill !== 'none') css += 'background:' + p['draw:fill-color'] + ';'; }
  if (fill === 'gradient' && p['draw:fill-color']) css += 'background:' + p['draw:fill-color'] + ';';
  const stroke = p['draw:stroke'];
  if (stroke && stroke !== 'none') {
    const w = Math.max(1, toPx(p['svg:stroke-width']) || 1);
    css += `border:${w.toFixed(1)}px ${stroke === 'dash' ? 'dashed' : 'solid'} ${p['svg:stroke-color'] || '#000'};`;
  }
  const op = p['draw:opacity'];
  if (op && /%$/.test(op)) css += 'opacity:' + parseFloat(op) / 100 + ';';
  return css;
}

export async function render(ctx) {
  ctx.setLoading('Menyusun slide…');
  const odf = await openOdf(ctx.u8);
  const tr = makeTextRenderer(odf);
  const pres = all(odf.cdoc.documentElement, ctx.sub === 'odg' ? 'drawing' : 'presentation')[0] || all(odf.cdoc.documentElement, 'drawing')[0];
  if (!pres) throw new Error('Isi presentasi tidak ditemukan.');
  const pages = ch(pres, 'page');
  let W = 1024, H = 768;
  const firstMaster = pages[0] ? odf.masters.get(A(pages[0], 'draw:master-page-name')) : null;
  const layout = firstMaster ? odf.pageLayouts.get(A(firstMaster, 'style:page-layout-name')) : odf.pageLayouts.values().next().value;
  const lp = layout ? ch1(layout, 'page-layout-properties') : null;
  if (lp) { W = toPx(A(lp, 'fo:page-width')) || W; H = toPx(A(lp, 'fo:page-height')) || H; }

  async function shapeHtml(el, isMaster) {
    const ln = el.localName;
    if (ln === 'g') {
      let s = '';
      for (const c of ch(el)) s += await shapeHtml(c, isMaster);
      return s;
    }
    if (!/^(frame|custom-shape|rect|ellipse|circle|line|polygon|polyline|path|connector|caption|measure)$/.test(ln)) return '';
    const pclass = A(el, 'presentation:class');
    if (isMaster && pclass && pclass !== 'graphic') return '';
    const x = toPx(A(el, 'svg:x')) || 0;
    const y = toPx(A(el, 'svg:y')) || 0;
    const w = toPx(A(el, 'svg:width')) || 0;
    const hh = toPx(A(el, 'svg:height')) || 0;
    const gp = odf.props(A(el, 'draw:style-name') || A(el, 'presentation:style-name'), 'graphic');
    const prp = A(el, 'presentation:style-name') ? odf.props(A(el, 'presentation:style-name'), 'presentation') : {};
    const pp = Object.assign({}, prp, gp);
    let css = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;`;
    const tf = A(el, 'draw:transform');
    if (tf) {
      const rm = /rotate\s*\(\s*(-?[\d.e-]+)\s*\)/.exec(tf);
      const tm = /translate\s*\(\s*(-?[\d.]+\w*)\s+(-?[\d.]+\w*)\s*\)/.exec(tf);
      if (rm && tm) {
        css = `left:${toPx(tm[1]).toFixed(1)}px;top:${toPx(tm[2]).toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;transform-origin:0 0;transform:rotate(${(-parseFloat(rm[1]) * 180 / Math.PI).toFixed(2)}deg);`;
      }
    }
    if (ln === 'line' || ln === 'connector') {
      const x1 = toPx(A(el, 'svg:x1')) || 0, y1 = toPx(A(el, 'svg:y1')) || 0, x2 = toPx(A(el, 'svg:x2')) || 0, y2 = toPx(A(el, 'svg:y2')) || 0;
      const col = pp['svg:stroke-color'] || '#000';
      const sw = Math.max(1, toPx(pp['svg:stroke-width']) || 1);
      return `<svg class="sl-line" style="left:0;top:0;width:${W}px;height:${H}px" viewBox="0 0 ${W} ${H}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}"/></svg>`;
    }
    let inner = '';
    if (ln === 'frame') {
      const img = ch1(el, 'image');
      const tb = ch1(el, 'text-box');
      const tbl = ch1(el, 'table');
      if (img && !tb) {
        const url = await odf.image(A(img, 'xlink:href'));
        inner = url ? `<img src="${url}" style="width:100%;height:100%;object-fit:fill">` : '<span class="img-missing" style="width:100%;height:100%">gambar</span>';
        return `<div class="sl-sh" style="${css}">${inner}</div>`;
      }
      if (tbl) {
        inner = await tr.block(tbl);
        return `<div class="sl-sh sl-txt" style="${css}">${inner}</div>`;
      }
      if (tb) inner = await tr.blocks(tb);
      else if (ch1(el, 'object') || ch1(el, 'object-ole')) inner = '<span class="img-missing" style="width:100%;height:100%">objek</span>';
    } else {
      inner = await tr.blocks(el);
      css += shapeCss(pp);
      const geo = ch1(el, 'enhanced-geometry');
      const type = geo ? A(geo, 'draw:type') : ln;
      if (/ellipse|circle/.test(type || '')) css += 'border-radius:50%;';
      else if (/round-rectangle|round-quadrat/.test(type || '')) css += 'border-radius:12%;';
    }
    if (ln === 'frame') css += shapeCss(gp);
    const va = pp['draw:textarea-vertical-align'];
    css += `justify-content:${va === 'middle' ? 'center' : va === 'bottom' ? 'flex-end' : ln === 'frame' ? 'flex-start' : 'center'};`;
    css += textCss(pp);
    const pad = toPx(pp['fo:padding-left']) || (ln === 'frame' ? 4 : 6);
    css += `padding:${pad.toFixed(1)}px;`;
    const align = ln === 'frame' ? '' : 'text-align:center;';
    return `<div class="sl-sh sl-txt" style="${css}${align}">${inner}</div>`;
  }

  async function bgCss(page) {
    let p = odf.props(A(page, 'draw:style-name'), 'drawing-page');
    if (!p['draw:fill'] || p['draw:fill'] === 'none') {
      const m = odf.masters.get(A(page, 'draw:master-page-name'));
      if (m) p = Object.assign({}, odf.props(A(m, 'draw:style-name'), 'drawing-page'), p['draw:fill'] ? p : {});
    }
    if (p['draw:fill'] === 'bitmap' && p['draw:fill-image-name']) return '';
    if ((p['draw:fill'] === 'solid' || p['draw:fill'] === 'gradient') && p['draw:fill-color']) return 'background:' + p['draw:fill-color'] + ';';
    return '';
  }

  const masterCache = new Map();
  async function masterHtml(name) {
    if (masterCache.has(name)) return masterCache.get(name);
    const m = odf.masters.get(name);
    let s = '';
    if (m) for (const c of ch(m)) s += await shapeHtml(c, true);
    masterCache.set(name, s);
    return s;
  }

  const slides = [];
  for (const pg of pages) {
    let s = await masterHtml(A(pg, 'draw:master-page-name'));
    for (const c of ch(pg)) {
      if (c.localName === 'notes' || c.localName === 'forms' || c.localName === 'animations') continue;
      s += await shapeHtml(c, false);
    }
    slides.push({ html: s, bg: await bgCss(pg), title: A(pg, 'draw:name') || '' });
  }
  return makeSlideDeck(ctx, { width: W, height: H, slides, cls: 'odp' });
}
