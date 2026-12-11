// Tampilan dek slide bersama (PPTX, PPT, ODP): slide disusun ke bawah, pas lebar layar, bisa cubit-zoom.
import { h, esc } from '../util.js';
import { makeSurface } from '../ui/surface.js';

export function makeSlideDeck(ctx, { width, height, slides, cls }) {
  const W = Math.max(100, Math.round(width));
  const H = Math.max(80, Math.round(height));
  const surf = makeSurface(ctx.host, { cls: 'deck-surf', pageWidth: W + 24, fitPad: 0, maxFit: 4 });
  const deck = h('div', { class: 'slides ' + (cls || '') });
  const els = [];
  slides.forEach((s, i) => {
    const el = h('div', { class: 'slide', style: `width:${W}px;height:${H}px;${s.bg || ''}`, html: s.html });
    const fz = Math.max(12, Math.round(W / 34));
    const wrap = h('div', { class: 'slide-wrap' + (s.hidden ? ' sl-hidden' : ''), style: `width:${W}px` }, el,
      h('div', { class: 'slide-no', style: `font-size:${fz}px` }, `${i + 1} / ${slides.length}${s.hidden ? ' · slide tersembunyi' : ''}`),
      s.notes ? h('details', { class: 'sl-notes', style: `font-size:${fz}px` }, h('summary', null, 'Catatan pembicara'), h('div', null, s.notes)) : null);
    deck.appendChild(wrap);
    els.push(wrap);
  });
  if (!slides.length) deck.appendChild(h('div', { class: 'msg' }, 'Presentasi ini tidak berisi slide.'));
  surf.content.appendChild(deck);
  surf.fitWidth(4);
  deck.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href') || '';
    if (/^(https?:|mailto:|tel:)/i.test(href)) window.open(href, '_blank');
    else { const m = /^#slide(\d+)$/.exec(href); if (m && els[+m[1] - 1]) surf.scroller.scrollTop = els[+m[1] - 1].offsetTop * surf.zoom - 8; }
  });

  const pill = h('div', { class: 'pill fade' });
  ctx.host.appendChild(pill);
  let pillT = 0;
  function current() {
    const top = surf.scroller.scrollTop / surf.zoom + 40;
    let idx = 0;
    for (let i = 0; i < els.length; i++) if (els[i].offsetTop <= top) idx = i;
    return idx;
  }
  surf.scroller.addEventListener('scroll', () => {
    if (!els.length) return;
    pill.textContent = `Slide ${current() + 1} / ${els.length}`;
    pill.classList.remove('fade');
    clearTimeout(pillT);
    pillT = setTimeout(() => pill.classList.add('fade'), 1400);
  }, { passive: true });

  return {
    search: surf.search,
    zoomBy: surf.zoomBy,
    fit: () => surf.fitWidth(4),
    gotoLabel: 'Ke slide…',
    async goto() {
      const v = await ctx.dialog({ title: 'Ke slide', body: `Slide 1 sampai ${els.length}`, input: { type: 'number', value: String(current() + 1) }, ok: 'Buka' });
      const n = parseInt(v, 10);
      if (n >= 1 && n <= els.length) surf.scroller.scrollTop = els[n - 1].offsetTop * surf.zoom - 8;
    },
    toc: slides.some((s) => s.title) ? () => ctx.openSheet('Daftar slide', slides.map((s, i) => ({ label: `${i + 1}. ${esc((s.title || '(tanpa judul)').slice(0, 80))}`, icon: 'slides', act: () => { surf.scroller.scrollTop = els[i].offsetTop * surf.zoom - 8; } }))) : null,
    info: () => [['Jumlah slide', els.length], ['Ukuran slide', `${W} × ${H} px`]],
    onResize: () => surf.fitWidth(4),
    dispose() { clearTimeout(pillT); },
  };
}
