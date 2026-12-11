// Pembaca PDF memakai pdf.js (Mozilla): halaman dirender saat terlihat, bisa cari, zoom, daftar isi, kata sandi.
import { h, clamp } from '../util.js';
import { icon } from '../icons.js';
import { attachPinch } from '../ui/pinch.js';

const BASE = new URL('pdfjs/', document.baseURI).href;
let libP = null;

function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  document.head.appendChild(h('link', { rel: 'stylesheet', href }));
}

export function loadPdfLib() {
  if (!libP) {
    libP = (async () => {
      const lib = await import(/* @vite-ignore */ BASE + 'pdf.min.mjs');
      globalThis.pdfjsLib = lib;
      lib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs';
      const viewer = await import(/* @vite-ignore */ BASE + 'pdf_viewer.mjs');
      loadCss(BASE + 'pdf_viewer.css');
      return { lib, viewer };
    })();
    libP.catch(() => { libP = null; });
  }
  return libP;
}

export async function render(ctx) {
  const { lib, viewer: PV } = await loadPdfLib();
  ctx.setLoading('Membuka PDF…');

  const wrap = h('div', { class: 'pdf-wrap' });
  const inner = h('div', { class: 'pdfViewer' });
  wrap.appendChild(inner);
  ctx.host.appendChild(wrap);
  const pill = h('div', { class: 'pill fade' });
  ctx.host.appendChild(pill);

  const eventBus = new PV.EventBus();
  const linkService = new PV.PDFLinkService({ eventBus, externalLinkTarget: PV.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow' });
  const findController = new PV.PDFFindController({ eventBus, linkService, updateMatchesCountOnProgress: true });
  const mem = (navigator.deviceMemory || 4);
  const pdfViewer = new PV.PDFViewer({
    container: wrap,
    viewer: inner,
    eventBus,
    linkService,
    findController,
    textLayerMode: 1,
    annotationMode: lib.AnnotationMode.ENABLE_FORMS,
    maxCanvasPixels: mem <= 2 ? 4194304 : 8388608,
    enableDetailCanvas: true,
    supportsPinchToZoom: true,
  });
  linkService.setViewer(pdfViewer);

  const params = {
    cMapUrl: BASE + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: BASE + 'standard_fonts/',
    wasmUrl: BASE + 'wasm/',
    iccUrl: BASE + 'iccs/',
    isEvalSupported: false,
    enableXfa: true,
    useSystemFonts: true,
  };

  let cancelled = false;
  async function open(src) {
    const task = lib.getDocument(Object.assign({}, params, src));
    task.onPassword = async (update, reason) => {
      ctx.setLoading(null);
      const pw = await ctx.dialog({
        title: reason === 2 ? 'Kata sandi salah' : 'PDF ini dikunci',
        body: reason === 2 ? 'Coba masukkan lagi kata sandinya.' : 'Masukkan kata sandi untuk membuka file ini.',
        input: { type: 'password', placeholder: 'Kata sandi' },
        ok: 'Buka',
      });
      if (pw == null) { cancelled = true; task.destroy(); return; }
      ctx.setLoading('Membuka PDF…');
      update(pw);
    };
    task.onProgress = (p) => {
      if (p && p.total && !src.url) return;
      if (p && p.total) ctx.setLoading('Memuat PDF…', Math.min(1, p.loaded / p.total));
    };
    try {
      return { task, pdf: await task.promise };
    } catch (e) {
      if (cancelled) { const c = new Error('dibatalkan'); c.cancelled = true; throw c; }
      throw e;
    }
  }

  let opened;
  if (ctx.u8) {
    opened = await open({ data: ctx.u8 });
  } else {
    try {
      opened = await open({ url: ctx.info.url, rangeChunkSize: 262144, disableAutoFetch: true });
    } catch (e) {
      if (e.cancelled) throw e;
      // cadangan: unduh utuh dulu
      const buf = new Uint8Array(await (await fetch(ctx.info.url)).arrayBuffer());
      opened = await open({ data: buf });
    }
  }
  const { task, pdf } = opened;
  if (!ctx.alive()) { task.destroy(); return {}; }

  const n = pdf.numPages;
  let pillT = 0;
  const showPill = () => {
    pill.textContent = `${pdfViewer.currentPageNumber} / ${n}`;
    pill.classList.remove('fade');
    clearTimeout(pillT);
    pillT = setTimeout(() => pill.classList.add('fade'), 1600);
  };
  eventBus.on('pagesinit', () => {
    pdfViewer.currentScaleValue = 'page-width';
    showPill();
  });
  eventBus.on('pagechanging', showPill);
  wrap.addEventListener('scroll', () => { if (pill.classList.contains('fade')) showPill(); }, { passive: true });

  eventBus.on('updatefindmatchescount', ({ matchesCount }) => ctx.searchCount({ index: matchesCount.current, total: matchesCount.total }));
  eventBus.on('updatefindcontrolstate', ({ state, matchesCount }) => {
    if (state === 1) ctx.searchCount({ index: 0, total: 0 });
    else if (matchesCount) ctx.searchCount({ index: matchesCount.current, total: matchesCount.total, pending: state === 3 });
  });

  pdfViewer.setDocument(pdf);
  linkService.setDocument(pdf, null);

  // cubit untuk zoom
  attachPinch(wrap, {
    preview(ratio, cx, cy) {
      if (ratio === 1) { inner.style.transform = ''; return; }
      const r = clamp(pdfViewer.currentScale * ratio, 0.25, 8) / pdfViewer.currentScale;
      inner.style.transformOrigin = `${wrap.scrollLeft + cx}px ${wrap.scrollTop + cy}px`;
      inner.style.transform = `scale(${r})`;
    },
    commit(ratio, cx, cy) {
      inner.style.transform = '';
      const rect = wrap.getBoundingClientRect();
      const target = clamp(pdfViewer.currentScale * ratio, 0.25, 8);
      pdfViewer.updateScale({ scaleFactor: target / pdfViewer.currentScale, origin: [rect.left + cx, rect.top + cy], drawingDelay: 250 });
    },
    doubleTap(cx, cy) {
      const rect = wrap.getBoundingClientRect();
      const fitW = pdfViewer.currentScaleValue === 'page-width';
      if (!fitW && pdfViewer.currentScale > 1.2) { pdfViewer.currentScaleValue = 'page-width'; return; }
      pdfViewer.updateScale({ scaleFactor: 2, origin: [rect.left + cx, rect.top + cy], drawingDelay: 250 });
    },
  });

  // tombol zoom kecil
  const zb = h('div', { class: 'zoombtns' },
    h('button', { html: icon('zoomin'), 'aria-label': 'Perbesar', onclick: () => pdfViewer.updateScale({ scaleFactor: 1.25, drawingDelay: 200 }) }),
    h('button', { html: icon('zoomout'), 'aria-label': 'Perkecil', onclick: () => pdfViewer.updateScale({ scaleFactor: 0.8, drawingDelay: 200 }) }));
  ctx.host.appendChild(zb);

  let lastQ = '';
  const findOpts = (q, type, prev) => ({ source: null, type, query: q, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: !!prev, matchDiacritics: false });

  let meta = null;
  pdf.getMetadata().then((m) => { meta = m; }).catch(() => {});

  return {
    search: {
      run(q) { lastQ = q; eventBus.dispatch('find', findOpts(q, '')); return { index: 0, total: 0, pending: true }; },
      next(d) { eventBus.dispatch('find', findOpts(lastQ, 'again', d < 0)); return { index: 0, total: 0, pending: true }; },
      clear() { lastQ = ''; eventBus.dispatch('findbarclose', { source: null }); },
    },
    zoomBy: (f) => pdfViewer.updateScale({ scaleFactor: f, drawingDelay: 200 }),
    fit: () => { pdfViewer.currentScaleValue = 'page-width'; },
    gotoLabel: 'Ke halaman…',
    async goto() {
      const v = await ctx.dialog({ title: 'Ke halaman', body: `Halaman 1 sampai ${n}`, input: { type: 'number', value: String(pdfViewer.currentPageNumber) }, ok: 'Buka' });
      const p = parseInt(v, 10);
      if (p >= 1 && p <= n) pdfViewer.currentPageNumber = p;
    },
    async toc() {
      const outline = await pdf.getOutline().catch(() => null);
      if (!outline || !outline.length) { ctx.toast('Dokumen ini tidak punya daftar isi'); return; }
      const items = [];
      const walk = (list, depth) => {
        for (const it of list) {
          if (items.length > 400) return;
          items.push({ label: ' '.repeat(Math.min(depth, 4)) + (it.title || '(tanpa judul)'), icon: depth ? 'chevr' : 'list', act: () => { if (it.dest) linkService.goToDestination(it.dest); else if (it.url) window.open(it.url, '_blank'); } });
          if (it.items && it.items.length) walk(it.items, depth + 1);
        }
      };
      walk(outline, 0);
      ctx.openSheet('Daftar isi', items);
    },
    info() {
      const out = [['Jumlah halaman', n]];
      const i = meta && meta.info;
      if (i) {
        if (i.Title) out.push(['Judul', i.Title]);
        if (i.Author) out.push(['Penulis', i.Author]);
        if (i.Creator) out.push(['Dibuat dengan', i.Creator]);
        if (i.Producer) out.push(['Producer', i.Producer]);
        if (i.PDFFormatVersion) out.push(['Versi PDF', i.PDFFormatVersion]);
      }
      return out;
    },
    onResize() {
      if (pdfViewer.currentScaleValue === 'page-width') pdfViewer.currentScaleValue = 'page-width';
    },
    dispose() {
      clearTimeout(pillT);
      try { pdfViewer.cleanup(); } catch (e) { /* abaikan */ }
      try { task.destroy(); } catch (e) { /* abaikan */ }
    },
  };
}
