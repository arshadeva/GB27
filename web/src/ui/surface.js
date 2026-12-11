// Permukaan baca untuk dokumen berbasis HTML: gulir, zoom (cubit / tombol), pas lebar, cari.
import { h, clamp } from '../util.js';
import { attachPinch } from './pinch.js';
import { domSearch } from './search.js';

export function makeSurface(host, opts = {}) {
  const scroller = h('div', { class: 'surf' + (opts.cls ? ' ' + opts.cls : '') });
  const wrap = h('div', { class: 'surf-wrap' });
  const content = h('div', { class: 'surf-content' });
  wrap.appendChild(content);
  scroller.appendChild(wrap);
  host.appendChild(scroller);

  let zoom = 1;
  const minZ = opts.minZoom || 0.2;
  const maxZ = opts.maxZoom || 5;

  function setZoom(z, cx, cy) {
    z = clamp(z, minZ, maxZ);
    if (cx == null) { cx = scroller.clientWidth / 2; cy = scroller.clientHeight / 2; }
    const old = zoom;
    const px = (scroller.scrollLeft + cx) / old;
    const py = (scroller.scrollTop + cy) / old;
    zoom = z;
    wrap.style.zoom = String(z);
    scroller.scrollLeft = px * z - cx;
    scroller.scrollTop = py * z - cy;
    if (opts.onZoom) opts.onZoom(z);
  }

  function naturalWidth() {
    if (opts.pageWidth) return typeof opts.pageWidth === 'function' ? opts.pageWidth() : opts.pageWidth;
    return content.scrollWidth;
  }

  function fitWidth(maxFit = opts.maxFit || 1) {
    const w = naturalWidth();
    if (!w) return;
    const avail = scroller.clientWidth - (opts.fitPad != null ? opts.fitPad : 12);
    const z = Math.min(maxFit, avail / w);
    zoom = clamp(z, minZ, maxZ);
    wrap.style.zoom = String(zoom);
    if (opts.onZoom) opts.onZoom(zoom);
  }

  attachPinch(scroller, {
    preview(ratio, cx, cy) {
      if (ratio === 1) { wrap.style.transform = ''; return; }
      const r = clamp(zoom * ratio, minZ, maxZ) / zoom;
      wrap.style.transformOrigin = `${(scroller.scrollLeft + cx) / zoom}px ${(scroller.scrollTop + cy) / zoom}px`;
      wrap.style.transform = `scale(${r})`;
    },
    commit(ratio, cx, cy) {
      wrap.style.transform = '';
      setZoom(zoom * ratio, cx, cy);
    },
    doubleTap(cx, cy) {
      const w = naturalWidth();
      const fit = (scroller.clientWidth - 12) / (w || 1);
      if (zoom > fit * 1.3) {
        setZoom(Math.min(1, fit), cx, cy);
      } else setZoom(zoom * 2, cx, cy);
    },
  });

  const search = domSearch(content);

  return {
    scroller,
    wrap,
    content,
    get zoom() { return zoom; },
    setZoom,
    zoomBy: (f) => setZoom(zoom * f),
    fitWidth,
    search,
  };
}
