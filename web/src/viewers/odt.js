// Pembaca OpenDocument Teks (.odt).
import { h } from '../util.js';
import { makeSurface } from '../ui/surface.js';
import { openOdf, makeTextRenderer, A, all, ch1, toPx } from './odf.js';
import { docControls } from './rtf.js';

export async function render(ctx) {
  ctx.setLoading('Menyusun dokumen…');
  const odf = await openOdf(ctx.u8);
  const tr = makeTextRenderer(odf);
  const body = all(odf.cdoc.documentElement, 'text')[0] || all(odf.cdoc.documentElement, 'body')[0];
  if (!body) throw new Error('Isi dokumen tidak ditemukan.');
  // ukuran halaman dari tata letak halaman pertama
  let pw = 794, padT = 76, padR = 76, padB = 76, padL = 76;
  const master = odf.masters.get('Standard') || odf.masters.values().next().value;
  const layoutName = master ? A(master, 'style:page-layout-name') : null;
  const layout = layoutName ? odf.pageLayouts.get(layoutName) : odf.pageLayouts.values().next().value;
  const lp = layout ? ch1(layout, 'page-layout-properties') : null;
  if (lp) {
    pw = toPx(A(lp, 'fo:page-width')) || pw;
    padT = toPx(A(lp, 'fo:margin-top')) || padT;
    padB = toPx(A(lp, 'fo:margin-bottom')) || padB;
    padL = toPx(A(lp, 'fo:margin-left')) || padL;
    padR = toPx(A(lp, 'fo:margin-right')) || padR;
  }
  const html = await tr.blocks(body);
  const surf = makeSurface(ctx.host, { pageWidth: pw + 16, fitPad: 0 });
  surf.content.appendChild(h('div', { class: 'paper doc-flow odt', style: { width: Math.round(pw) + 'px', padding: `${padT}px ${padR}px ${padB}px ${padL}px`, minHeight: Math.round(pw * 1.414) + 'px' }, html }));
  surf.content.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a) { e.preventDefault(); const href = a.getAttribute('href'); if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank'); }
  });
  surf.fitWidth(1);
  return docControls(surf);
}
