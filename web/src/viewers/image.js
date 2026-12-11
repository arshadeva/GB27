// Pembaca gambar: PNG, JPG, GIF, WEBP, BMP, SVG, AVIF dengan zoom cubit.
import { h, blobUrl, mimeOfImage } from '../util.js';
import { makeSurface } from '../ui/surface.js';
import { tiffToPng } from '../lib/tiff.js';

export async function render(ctx) {
  const sub = ctx.sub;
  if (sub === 'heic') throw new Error('Gambar HEIC belum bisa ditampilkan di aplikasi ini. Coba "Buka dengan aplikasi lain".');
  let url;
  if (sub === 'tiff') {
    ctx.setLoading('Mengubah gambar TIFF…');
    const png = new Uint8Array(await (await tiffToPng(ctx.u8)).arrayBuffer());
    url = blobUrl(png, 'image/png');
  } else {
    const mime = sub === 'svg' ? 'image/svg+xml' : mimeOfImage(ctx.info.name, ctx.u8);
    url = blobUrl(ctx.u8, mime);
  }
  const img = h('img', { class: 'img-view', src: url, alt: '' });
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Gambar rusak atau formatnya tidak didukung.')); });
  const surf = makeSurface(ctx.host, { cls: 'img-surf', pageWidth: () => img.naturalWidth + 16, maxFit: 1, maxZoom: 8, fitPad: 0 });
  surf.content.appendChild(img);
  surf.fitWidth(1);
  return {
    zoomBy: surf.zoomBy,
    fit: () => surf.fitWidth(1),
    info: () => [['Dimensi', img.naturalWidth + ' × ' + img.naturalHeight + ' px']],
    onResize: () => surf.fitWidth(1),
    dispose() {},
  };
}
