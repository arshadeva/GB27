// Bagian bersama untuk OpenDocument (ODT/ODP): gaya, teks, daftar, tabel, gambar.
import JSZip from 'jszip';
import { parseXml, esc, blobUrl, mimeOfImage, isUnrenderableImage } from '../util.js';
import { metafileImage } from '../lib/metasvg.js';

export function A(el, q) {
  if (!el || !el.getAttribute) return null;
  const v = el.getAttribute(q);
  if (v != null) return v;
  const local = q.split(':').pop();
  const a = el.attributes;
  for (let i = 0; i < a.length; i++) if (a[i].localName === local) return a[i].value;
  return null;
}
export function ch(el, local) {
  const out = [];
  if (!el) return out;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!local || c.localName === local) out.push(c);
  return out;
}
export function ch1(el, local) {
  if (!el) return null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === local) return c;
  return null;
}
export function all(el, local) {
  return el ? Array.from(el.getElementsByTagNameNS('*', local)) : [];
}

export function toPx(v) {
  if (v == null) return null;
  const m = /^(-?[\d.]+)\s*(cm|mm|in|pt|pc|px)?$/.exec(String(v).trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case 'cm': return n * 37.795;
    case 'mm': return n * 3.7795;
    case 'in': return n * 96;
    case 'pt': return n * 4 / 3;
    case 'pc': return n * 16;
    default: return n;
  }
}

export async function openOdf(u8) {
  const zip = await JSZip.loadAsync(u8);
  const read = async (p) => { const f = zip.file(p); return f ? f.async('string') : null; };
  const content = await read('content.xml');
  if (!content) throw new Error('content.xml tidak ditemukan.');
  const stylesXml = await read('styles.xml');
  const cdoc = parseXml(content);
  const sdoc = stylesXml ? parseXml(stylesXml) : null;
  const styles = new Map();
  const listStyles = new Map();
  const defaults = {};
  const pageLayouts = new Map();
  const masters = new Map();

  function addStyles(root) {
    if (!root) return;
    for (const box of ['styles', 'automatic-styles', 'master-styles']) {
      for (const sec of all(root, box)) {
        for (const s of ch(sec)) {
          const ln = s.localName;
          if (ln === 'style') styles.set(A(s, 'style:name'), s);
          else if (ln === 'default-style') defaults[A(s, 'style:family')] = s;
          else if (ln === 'list-style') listStyles.set(A(s, 'style:name'), s);
          else if (ln === 'page-layout') pageLayouts.set(A(s, 'style:name'), s);
          else if (ln === 'master-page') masters.set(A(s, 'style:name'), s);
        }
      }
    }
  }
  addStyles(sdoc && sdoc.documentElement);
  addStyles(cdoc.documentElement);

  const propCache = new Map();
  function props(name, family) {
    const key = name + '|' + family;
    if (propCache.has(key)) return propCache.get(key);
    const out = {};
    const chain = [];
    let s = name ? styles.get(name) : null;
    const seen = new Set();
    while (s && !seen.has(s)) {
      seen.add(s);
      chain.unshift(s);
      const p = A(s, 'style:parent-style-name');
      s = p ? styles.get(p) : null;
    }
    const fam = family || (chain[0] && A(chain[0], 'style:family'));
    if (fam && defaults[fam]) chain.unshift(defaults[fam]);
    for (const st of chain) {
      for (const pp of ch(st)) {
        if (!/-properties$/.test(pp.localName)) continue;
        const a = pp.attributes;
        for (let i = 0; i < a.length; i++) out[a[i].name] = a[i].value;
      }
    }
    propCache.set(key, out);
    return out;
  }

  const imgCache = new Map();
  async function image(href) {
    if (!href) return null;
    const p = href.replace(/^\.\//, '');
    if (imgCache.has(p)) return imgCache.get(p);
    const f = zip.file(p);
    let url = null;
    if (f) {
      const data = await f.async('uint8array');
      const mime = mimeOfImage(p, data);
      if (/emf|wmf/.test(mime)) { const m = metafileImage(data); if (m) url = blobUrl(m.u8, m.mime); } else if (!isUnrenderableImage(mime)) url = blobUrl(data, mime);
    }
    imgCache.set(p, url);
    return url;
  }

  return { zip, cdoc, sdoc, styles, listStyles, pageLayouts, masters, props, image };
}

const BORDER_KEYS = ['fo:border', 'fo:border-left', 'fo:border-right', 'fo:border-top', 'fo:border-bottom'];
export function textCss(p) {
  let css = '';
  if (p['fo:font-weight'] === 'bold' || /^[6-9]00$/.test(p['fo:font-weight'] || '')) css += 'font-weight:700;';
  if (p['fo:font-style'] === 'italic') css += 'font-style:italic;';
  const u = p['style:text-underline-style'];
  const t = p['style:text-line-through-style'];
  const deco = [];
  if (u && u !== 'none') deco.push('underline');
  if (t && t !== 'none') deco.push('line-through');
  if (deco.length) css += 'text-decoration:' + deco.join(' ') + ';';
  if (p['fo:color']) css += 'color:' + p['fo:color'] + ';';
  if (p['fo:font-size'] && !/%$/.test(p['fo:font-size'])) css += 'font-size:' + p['fo:font-size'] + ';';
  if (p['fo:background-color'] && p['fo:background-color'] !== 'transparent' && !p['fo:text-align']) css += 'background-color:' + p['fo:background-color'] + ';';
  const pos = p['style:text-position'];
  if (pos && /^(super|33%)/.test(pos)) css += 'vertical-align:super;font-size:70%;';
  else if (pos && /^(sub|-33%)/.test(pos)) css += 'vertical-align:sub;font-size:70%;';
  if (p['fo:text-transform'] === 'uppercase') css += 'text-transform:uppercase;';
  return css;
}
export function paraCss(p) {
  let css = '';
  const al = p['fo:text-align'];
  if (al) css += 'text-align:' + (al === 'start' ? 'left' : al === 'end' ? 'right' : al) + ';';
  for (const k of ['fo:margin-left', 'fo:margin-right', 'fo:margin-top', 'fo:margin-bottom', 'fo:text-indent', 'fo:padding']) {
    if (p[k] && !/%$/.test(p[k])) css += k.slice(3) + ':' + p[k] + ';';
  }
  if (p['fo:background-color'] && p['fo:background-color'] !== 'transparent') css += 'background-color:' + p['fo:background-color'] + ';';
  if (p['fo:line-height'] && /%$/.test(p['fo:line-height'])) css += 'line-height:' + parseFloat(p['fo:line-height']) / 100 * 1.15 + ';';
  for (const k of BORDER_KEYS) if (p[k] && p[k] !== 'none') css += k.slice(3) + ':' + p[k].replace(/(\d)\s*(cm|mm|in|pt)/, (m, a, u) => a + u) + ';';
  return css;
}

/** Mengubah isi teks ODF menjadi HTML. */
export function makeTextRenderer(odf) {
  const { props, listStyles, image } = odf;

  async function inline(el) {
    let s = '';
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { s += esc(n.nodeValue); continue; }
      if (n.nodeType !== 1) continue;
      const ln = n.localName;
      if (ln === 'span') {
        const css = textCss(props(A(n, 'text:style-name'), 'text'));
        const inner = await inline(n);
        s += css ? `<span style="${css}">${inner}</span>` : inner;
      } else if (ln === 'a') {
        s += `<a href="${esc(A(n, 'xlink:href') || '')}">${await inline(n)}</a>`;
      } else if (ln === 's') s += '&nbsp;'.repeat(Math.max(1, parseInt(A(n, 'text:c') || '1', 10)));
      else if (ln === 'tab') s += '&emsp;';
      else if (ln === 'line-break') s += '<br>';
      else if (ln === 'frame') s += await frame(n, true);
      else if (ln === 'note') {
        const cit = ch1(n, 'note-citation');
        const body = ch1(n, 'note-body');
        s += `<sup class="note">${esc(cit ? cit.textContent : '*')}</sup>`;
        if (body) s += `<span class="note-body"> [${(await blocks(body)).replace(/<\/?p[^>]*>/g, ' ')}] </span>`;
      } else if (ln === 'annotation' || ln === 'bookmark' || ln === 'bookmark-start' || ln === 'bookmark-end' || ln === 'soft-page-break' || ln === 'reference-mark-start' || ln === 'reference-mark-end') {
        /* abaikan */
      } else s += await inline(n);
    }
    return s;
  }

  async function frame(n, isInline) {
    const w = toPx(A(n, 'svg:width'));
    const hh = toPx(A(n, 'svg:height'));
    const img = ch1(n, 'image');
    if (img) {
      const url = await image(A(img, 'xlink:href'));
      const st = w ? `width:${Math.round(w)}px;max-width:100%;` : '';
      if (!url) return `<span class="img-missing" style="${st}${hh ? `height:${Math.round(hh)}px;` : ''}">gambar</span>`;
      return `<img src="${url}" style="${st}height:auto;${isInline ? 'vertical-align:middle;' : ''}">`;
    }
    const tb = ch1(n, 'text-box');
    if (tb) return `<span class="textbox" style="display:inline-block;${w ? `width:${Math.round(w)}px;` : ''}">${await blocks(tb)}</span>`;
    const obj = ch1(n, 'object');
    if (obj) return '<span class="img-missing">objek</span>';
    return '';
  }

  async function para(el, tag = 'p', extraCss = '') {
    const p = props(A(el, 'text:style-name'), 'paragraph');
    const css = paraCss(p) + textCss(p) + extraCss;
    const inner = await inline(el);
    return `<${tag}${css ? ` style="${css}"` : ''}>${inner || '&nbsp;'}</${tag}>`;
  }

  async function list(el, level = 1, styleName) {
    const sname = A(el, 'text:style-name') || styleName;
    const ls = sname ? listStyles.get(sname) : null;
    let ordered = false;
    if (ls) {
      for (const lv of ch(ls)) {
        if (parseInt(A(lv, 'text:level') || '1', 10) === level) { ordered = lv.localName === 'list-level-style-number' && !!A(lv, 'style:num-format'); break; }
      }
    }
    const tag = ordered ? 'ol' : 'ul';
    let s = `<${tag}>`;
    for (const it of ch(el)) {
      if (it.localName !== 'list-item' && it.localName !== 'list-header') continue;
      let inner = '';
      for (const c of ch(it)) {
        if (c.localName === 'list') inner += await list(c, level + 1, sname);
        else inner += await block(c);
      }
      s += `<li${it.localName === 'list-header' ? ' style="list-style:none"' : ''}>${inner}</li>`;
    }
    return s + `</${tag}>`;
  }

  async function table(el) {
    let s = '<table class="odt-table">';
    const rows = [];
    const collect = (box) => {
      for (const c of ch(box)) {
        if (c.localName === 'table-row') rows.push(c);
        else if (c.localName === 'table-header-rows' || c.localName === 'table-rows' || c.localName === 'table-row-group') collect(c);
      }
    };
    collect(el);
    let count = 0;
    for (const r of rows) {
      const rep = Math.min(parseInt(A(r, 'table:number-rows-repeated') || '1', 10), 50);
      let rowHtml = '<tr>';
      let hasContent = false;
      for (const c of ch(r)) {
        if (c.localName !== 'table-cell') continue;
        const crep = Math.min(parseInt(A(c, 'table:number-columns-repeated') || '1', 10), 30);
        const cs = A(c, 'table:number-columns-spanned');
        const rs = A(c, 'table:number-rows-spanned');
        const css = paraCss(props(A(c, 'table:style-name'), 'table-cell'));
        const inner = await blocks(c);
        if (inner.replace(/<[^>]+>|&nbsp;/g, '').trim()) hasContent = true;
        for (let k = 0; k < crep; k++) rowHtml += `<td${cs && cs !== '1' ? ` colspan="${cs}"` : ''}${rs && rs !== '1' ? ` rowspan="${rs}"` : ''}${css ? ` style="${css}"` : ''}>${inner}</td>`;
      }
      rowHtml += '</tr>';
      for (let k = 0; k < (hasContent ? rep : Math.min(rep, 2)); k++) s += rowHtml;
      if (++count > 5000) break;
    }
    return s + '</table>';
  }

  async function block(c) {
    const ln = c.localName;
    if (ln === 'p') return para(c, 'p');
    if (ln === 'h') {
      const lv = Math.min(6, Math.max(1, parseInt(A(c, 'text:outline-level') || '1', 10)));
      return para(c, 'h' + lv);
    }
    if (ln === 'list') return list(c);
    if (ln === 'table') return table(c);
    if (ln === 'section' || ln === 'index-body' || ln === 'table-of-content' || ln === 'alphabetical-index' || ln === 'illustration-index' || ln === 'bibliography' || ln === 'user-index' || ln === 'object-index' || ln === 'table-index') {
      const body = ln === 'section' || ln === 'index-body' ? c : ch1(c, 'index-body') || c;
      return blocks(body);
    }
    if (ln === 'frame') return `<p>${await frame(c, false)}</p>`;
    if (ln === 'soft-page-break') return '';
    return '';
  }

  async function blocks(el) {
    let s = '';
    for (const c of ch(el)) s += await block(c);
    return s;
  }

  return { inline, blocks, block, para, frame };
}
