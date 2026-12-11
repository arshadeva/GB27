// Pembaca e-book EPUB: per bab, daftar isi, gambar dari dalam buku.
import JSZip from 'jszip';
import { h, parseXml, esc, desc, at, resolvePath, blobUrl, mimeOfImage } from '../util.js';
import { icon } from '../icons.js';
import { makeSurface } from '../ui/surface.js';

export async function render(ctx) {
  ctx.setLoading('Membuka buku…');
  const zip = await JSZip.loadAsync(ctx.u8);
  const read = async (p) => { const f = zip.file(p) || zip.file(decodeURIComponent(p)); return f ? f.async('string') : null; };
  const cont = await read('META-INF/container.xml');
  let opfPath = null;
  if (cont) { const rf = desc(parseXml(cont), 'rootfile')[0]; opfPath = rf ? at(rf, 'full-path') : null; }
  if (!opfPath) opfPath = Object.keys(zip.files).find((n) => /\.opf$/i.test(n));
  if (!opfPath) throw new Error('Struktur EPUB tidak dikenali.');
  const opf = parseXml(await read(opfPath));
  const manifest = {};
  for (const it of desc(opf, 'item')) manifest[at(it, 'id')] = { href: resolvePath(opfPath, at(it, 'href') || ''), type: at(it, 'media-type') || '', props: at(it, 'properties') || '' };
  const spine = desc(opf, 'itemref').map((r) => manifest[at(r, 'idref')]).filter((x) => x && /html|xml/.test(x.type));
  if (!spine.length) throw new Error('Buku tidak berisi bab.');
  const title = (desc(opf, 'title')[0] || {}).textContent || '';
  const author = (desc(opf, 'creator')[0] || {}).textContent || '';

  // daftar isi: nav EPUB3 atau NCX
  const toc = [];
  const navItem = Object.values(manifest).find((m) => /\bnav\b/.test(m.props));
  if (navItem) {
    const nav = parseXml(await read(navItem.href) || '<x/>');
    const navEl = desc(nav, 'nav').find((n) => /toc/.test(n.getAttribute('epub:type') || at(n, 'type') || '')) || desc(nav, 'nav')[0];
    if (navEl) for (const a of desc(navEl, 'a')) toc.push({ label: a.textContent.trim(), href: resolvePath(navItem.href, at(a, 'href') || '') });
  }
  if (!toc.length) {
    const ncx = Object.values(manifest).find((m) => /ncx/.test(m.type));
    if (ncx) {
      const nd = parseXml(await read(ncx.href) || '<x/>');
      for (const np of desc(nd, 'navPoint')) {
        const lbl = desc(np, 'text')[0];
        const c = desc(np, 'content')[0];
        if (lbl && c) toc.push({ label: lbl.textContent.trim(), href: resolvePath(ncx.href, at(c, 'src') || '') });
      }
    }
  }

  const surf = makeSurface(ctx.host, { cls: 'epub-surf', fitPad: 0 });
  const page = h('div', { class: 'epub-page' });
  surf.content.appendChild(page);
  const prev = h('button', { class: 'ibtn', html: icon('back'), 'aria-label': 'Bab sebelumnya' });
  const next = h('button', { class: 'ibtn', html: icon('chevr'), 'aria-label': 'Bab berikutnya' });
  const label = h('div', { class: 'ep-label' });
  ctx.bottom.appendChild(h('div', { class: 'ep-nav' }, prev, label, next));
  const urlCache = new Map();
  async function resUrl(p) {
    if (urlCache.has(p)) return urlCache.get(p);
    const f = zip.file(p) || zip.file(decodeURIComponent(p));
    let u = null;
    if (f) { const d = await f.async('uint8array'); u = blobUrl(d, mimeOfImage(p, d)); }
    urlCache.set(p, u);
    return u;
  }
  let idx = 0;
  async function show(i, anchor) {
    idx = Math.max(0, Math.min(spine.length - 1, i));
    const item = spine[idx];
    const src = await read(item.href);
    const doc = new DOMParser().parseFromString(src || '', /xhtml|xml/.test(item.type) ? 'application/xhtml+xml' : 'text/html');
    let bodyEl = doc.body || desc(doc, 'body')[0];
    if (!bodyEl || doc.getElementsByTagName('parsererror').length) {
      const d2 = new DOMParser().parseFromString(src || '', 'text/html');
      bodyEl = d2.body;
    }
    bodyEl.querySelectorAll('script, style, link, iframe, object, embed').forEach((e) => e.remove());
    for (const img of bodyEl.querySelectorAll('img, image')) {
      const attr = img.hasAttribute('src') ? 'src' : img.getAttribute('xlink:href') != null ? 'xlink:href' : 'href';
      const v = img.getAttribute(attr);
      if (!v || /^(data|https?):/.test(v)) continue;
      const u = await resUrl(resolvePath(item.href, v.split('#')[0]));
      if (u) img.setAttribute(attr, u);
    }
    page.innerHTML = '';
    page.appendChild(document.importNode(bodyEl, true));
    for (const el of page.querySelectorAll('[style]')) el.style.removeProperty('font-family');
    label.textContent = `Bab ${idx + 1} / ${spine.length}`;
    prev.disabled = idx === 0;
    next.disabled = idx === spine.length - 1;
    surf.scroller.scrollTop = 0;
    if (anchor) { const t = page.querySelector(`[id="${CSS.escape(anchor)}"]`); if (t) t.scrollIntoView(); }
  }
  prev.onclick = () => show(idx - 1);
  next.onclick = () => show(idx + 1);
  page.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    e.preventDefault();
    if (/^(https?:|mailto:)/i.test(href)) { window.open(href, '_blank'); return; }
    goHref(resolvePath(spine[idx].href, href));
  });
  function goHref(full) {
    const [p, anchor] = full.split('#');
    const i = spine.findIndex((s) => s.href === p || decodeURIComponent(s.href) === decodeURIComponent(p));
    if (i >= 0) show(i, anchor);
    else if (!p && anchor) { const t = page.querySelector(`[id="${CSS.escape(anchor)}"]`); if (t) t.scrollIntoView(); }
  }
  await show(0);
  ctx.setSubtitle(['EPUB', author].filter(Boolean).join(' · '));
  return {
    search: surf.search,
    zoomBy: surf.zoomBy,
    fit: () => surf.setZoom(1),
    toc: () => {
      if (!toc.length) { ctx.toast('Buku ini tidak punya daftar isi'); return; }
      ctx.openSheet('Daftar isi', toc.slice(0, 400).map((t) => ({ label: esc(t.label), icon: 'list', act: () => goHref(t.href) })));
    },
    info: () => [['Judul', title], ['Penulis', author], ['Jumlah bab', spine.length]],
    dispose() {},
  };
}
