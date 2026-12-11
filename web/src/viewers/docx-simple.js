// Cadangan pembaca .docx yang sederhana (dipakai kalau docx-preview gagal).
import JSZip from 'jszip';
import { parseXml, kids, kid, at, esc, rid, resolvePath, blobUrl, mimeOfImage, desc } from '../util.js';
import { metafileImage } from '../lib/metasvg.js';

export async function simpleDocx(u8) {
  const zip = await JSZip.loadAsync(u8);
  let mainPath = 'word/document.xml';
  const rootRels = zip.file('_rels/.rels');
  if (rootRels) {
    const x = parseXml(await rootRels.async('string'));
    for (const r of desc(x, 'Relationship')) if (/officeDocument$/.test(at(r, 'Type') || '')) mainPath = (at(r, 'Target') || mainPath).replace(/^\//, '');
  }
  const f = zip.file(mainPath);
  if (!f) throw new Error('Isi dokumen tidak ditemukan.');
  const doc = parseXml(await f.async('string'));
  const rels = {};
  const relsFile = zip.file(mainPath.replace(/([^/]+)$/, '_rels/$1.rels'));
  if (relsFile) {
    const x = parseXml(await relsFile.async('string'));
    for (const r of desc(x, 'Relationship')) rels[at(r, 'Id')] = { target: at(r, 'Target'), mode: at(r, 'TargetMode') };
  }
  const imgCache = {};
  async function img(id) {
    const r = rels[id];
    if (!r || r.mode === 'External') return '';
    const p = resolvePath(mainPath, r.target);
    if (imgCache[p] != null) return imgCache[p];
    const zf = zip.file(p);
    if (!zf) return '';
    const data = await zf.async('uint8array');
    const mime = mimeOfImage(p, data);
    if (/emf|wmf/.test(mime)) { const m = metafileImage(data); imgCache[p] = m ? blobUrl(m.u8, m.mime) : ''; } else imgCache[p] = blobUrl(data, mime);
    return imgCache[p];
  }

  async function runs(p) {
    let out = '';
    for (const c of kids(p)) {
      const n = c.localName;
      if (n === 'r') out += await run(c);
      else if (n === 'hyperlink') {
        const r = rels[rid(c, 'id')];
        const inner = (await Promise.all(kids(c, 'r').map(run))).join('');
        out += r ? `<a href="${esc(r.target)}">${inner}</a>` : inner;
      } else if (n === 'ins' || n === 'smartTag' || n === 'sdt' || n === 'fldSimple') {
        const box = n === 'sdt' ? kid(c, 'sdtContent') : c;
        out += await runs(box || c);
      }
    }
    return out;
  }

  async function run(r) {
    const pr = kid(r, 'rPr');
    let s = '';
    for (const c of kids(r)) {
      const n = c.localName;
      if (n === 't') s += esc(c.textContent);
      else if (n === 'tab') s += '&emsp;';
      else if (n === 'br' || n === 'cr') s += at(c, 'type') === 'page' ? '<hr class="pg-break">' : '<br>';
      else if (n === 'drawing' || n === 'pict' || n === 'object') {
        const blips = desc(c, 'blip');
        for (const b of blips) {
          const u = await img(rid(b, 'embed'));
          s += u ? `<img src="${u}">` : '<span class="img-missing">gambar</span>';
        }
        const vimg = desc(c, 'imagedata');
        for (const v of vimg) {
          const u = await img(rid(v, 'id'));
          s += u ? `<img src="${u}">` : '';
        }
      }
    }
    if (!s || !pr) return s;
    const st = [];
    if (kid(pr, 'b') && at(kid(pr, 'b'), 'val') !== '0' && at(kid(pr, 'b'), 'val') !== 'false') s = `<b>${s}</b>`;
    if (kid(pr, 'i') && at(kid(pr, 'i'), 'val') !== '0' && at(kid(pr, 'i'), 'val') !== 'false') s = `<i>${s}</i>`;
    if (kid(pr, 'u') && at(kid(pr, 'u'), 'val') !== 'none') s = `<u>${s}</u>`;
    if (kid(pr, 'strike')) s = `<s>${s}</s>`;
    const col = at(kid(pr, 'color'), 'val');
    if (col && /^[0-9A-Fa-f]{6}$/.test(col)) st.push('color:#' + col);
    const sz = at(kid(pr, 'sz'), 'val');
    if (sz) st.push('font-size:' + parseInt(sz, 10) / 2 + 'pt');
    const hl = at(kid(pr, 'highlight'), 'val');
    if (hl && hl !== 'none') st.push('background:' + hl);
    const va = at(kid(pr, 'vertAlign'), 'val');
    if (va === 'superscript') s = `<sup>${s}</sup>`;
    else if (va === 'subscript') s = `<sub>${s}</sub>`;
    return st.length ? `<span style="${st.join(';')}">${s}</span>` : s;
  }

  async function para(p) {
    const pr = kid(p, 'pPr');
    const style = at(kid(pr, 'pStyle'), 'val') || '';
    const jc = at(kid(pr, 'jc'), 'val');
    const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' ? 'justify' : '';
    const num = kid(pr, 'numPr');
    let inner = await runs(p);
    if (num) inner = '•&ensp;' + inner;
    const m = /^(heading|judul)\s*(\d)$/i.exec(style.replace(/([a-z])(\d)$/i, '$1 $2'));
    const tag = m ? 'h' + Math.min(6, +m[2]) : /^title$/i.test(style) ? 'h1' : 'p';
    return `<${tag}${align ? ` style="text-align:${align}"` : ''}>${inner || '&nbsp;'}</${tag}>`;
  }

  async function table(t) {
    let s = '<table>';
    for (const tr of kids(t, 'tr')) {
      s += '<tr>';
      for (const tc of kids(tr, 'tc')) {
        const span = at(kid(kid(tc, 'tcPr'), 'gridSpan'), 'val');
        s += `<td${span ? ` colspan="${span}"` : ''}>${await block(tc)}</td>`;
      }
      s += '</tr>';
    }
    return s + '</table>';
  }

  async function block(el) {
    let s = '';
    for (const c of kids(el)) {
      const n = c.localName;
      if (n === 'p') s += await para(c);
      else if (n === 'tbl') s += await table(c);
      else if (n === 'sdt') s += await block(kid(c, 'sdtContent') || c);
      else if (n === 'customXml' || n === 'ins') s += await block(c);
    }
    return s;
  }

  const body = kid(doc.documentElement, 'body') || doc.documentElement;
  return block(body);
}
