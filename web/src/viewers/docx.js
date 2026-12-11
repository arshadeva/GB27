// Pembaca Word .docx memakai docx-preview (tata letak halaman, tabel, gambar, header/footer).
import { renderAsync } from 'docx-preview';
import { h } from '../util.js';
import { makeSurface } from '../ui/surface.js';
import { simpleDocx } from './docx-simple.js';
import { metafileImage } from '../lib/metasvg.js';
import { blobUrl } from '../util.js';

// gambar EMF/WMF (tidak didukung browser) diubah jadi SVG/bitmap
async function fixMetafiles(root) {
  for (const img of root.querySelectorAll('img[src^="blob:"]')) {
    try {
      const u8 = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
      const dv = new DataView(u8.buffer);
      const isEmf = u8.length > 44 && dv.getUint32(0, true) === 1 && dv.getUint32(40, true) === 0x464d4520;
      const isWmf = u8.length > 18 && (dv.getUint32(0, true) === 0x9ac6cdd7 || ((dv.getUint16(0, true) === 1 || dv.getUint16(0, true) === 2) && dv.getUint16(2, true) === 9));
      if (!isEmf && !isWmf) continue;
      const m = metafileImage(u8);
      if (m) img.src = blobUrl(m.u8, m.mime);
    } catch (e) { /* biarkan */ }
  }
}

export async function render(ctx) {
  ctx.setLoading('Menyusun halaman Word…');
  const surf = makeSurface(ctx.host, { cls: 'docx-surf', pageWidth: () => pageWidth(), fitPad: 0 });
  const styleBox = h('div', { class: 'docx-styles' });
  ctx.host.appendChild(styleBox);
  let mode = 'docx-preview';
  try {
    await renderAsync(ctx.u8, surf.content, styleBox, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: true,
      experimental: true,
      trimXmlDeclaration: true,
      useBase64URL: false,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      renderComments: false,
      renderAltChunks: true,
      renderChanges: false,
      debug: false,
    });
    if (!surf.content.querySelector('section')) throw new Error('kosong');
    await fixMetafiles(surf.content);
  } catch (e) {
    console.warn('docx-preview gagal, pakai cara sederhana', e);
    mode = 'sederhana';
    surf.content.innerHTML = '';
    styleBox.innerHTML = '';
    const html = await simpleDocx(ctx.u8);
    surf.content.appendChild(h('div', { class: 'paper doc-flow', style: { width: '794px', padding: '72px 76px', minHeight: '1123px' }, html }));
  }

  function pageWidth() {
    let w = 0;
    surf.content.querySelectorAll('section.docx, .paper').forEach((s) => { w = Math.max(w, s.offsetWidth); });
    return (w || 794) + 16;
  }

  // tautan di dokumen dibuka di browser
  surf.content.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href && href.startsWith('#')) {
      e.preventDefault();
      const t = surf.content.querySelector(`[id="${CSS.escape(href.slice(1))}"], a[name="${CSS.escape(href.slice(1))}"]`);
      if (t) t.scrollIntoView({ block: 'start' });
    } else if (href) {
      e.preventDefault();
      window.open(href, '_blank');
    }
  });

  surf.fitWidth(1);
  const pages = surf.content.querySelectorAll('section.docx').length;

  let reading = false;
  return {
    search: surf.search,
    zoomBy: surf.zoomBy,
    fit: () => surf.fitWidth(reading ? 1 : 1),
    setReading(on) {
      reading = on;
      surf.scroller.classList.toggle('reading', on);
      if (on) surf.setZoom(1);
      else surf.fitWidth(1);
      surf.scroller.scrollTop = 0;
    },
    info: () => [['Halaman (perkiraan)', pages || '-'], ['Mesin tampilan', mode]],
    onResize: () => { if (!reading) surf.fitWidth(1); },
    dispose() {},
  };
}
