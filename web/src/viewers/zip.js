// Isi arsip ZIP (dan XPS): daftar file, ketuk untuk membuka file di dalamnya.
import JSZip from 'jszip';
import { h, fmtSize } from '../util.js';
import { fileKind } from '../icons.js';
import { domSearch } from '../ui/search.js';

export async function render(ctx) {
  let zip;
  try {
    zip = await JSZip.loadAsync(ctx.u8);
  } catch (e) {
    throw new Error('Arsip ZIP rusak atau dikunci kata sandi.');
  }
  const files = Object.values(zip.files).filter((f) => !f.dir);
  const wrap = h('div', { class: 'surf' });
  const list = h('div', { class: 'zip-list' });
  if (ctx.kind === 'xps') list.appendChild(h('div', { class: 'note' }, 'Dokumen XPS belum bisa ditampilkan sebagai halaman. Berikut isi filenya.'));
  list.appendChild(h('div', { class: 'list-head' }, h('span', null, files.length + ' file di dalam arsip')));
  for (const f of files) {
    const parts = f.name.split('/');
    const name = parts.pop();
    const size = f._data && f._data.uncompressedSize;
    const row = h('div', { class: 'row' },
      h('div', { class: 'badge ' + fileKind(name).cls }, fileKind(name).label),
      h('div', { class: 'row-t' }, h('div', { class: 'row-n' }, name), h('div', { class: 'row-m' }, [parts.join('/'), size != null ? fmtSize(size) : ''].filter(Boolean).join(' · '))));
    row.onclick = async () => {
      if (f.options && f.options.encrypted) { ctx.toast('File ini dikunci kata sandi'); return; }
      ctx.setLoading('Membuka ' + name + '…');
      try {
        const data = await f.async('uint8array');
        ctx.openChild(data, name, '');
      } catch (e) {
        ctx.setLoading(null);
        ctx.toast('File tidak bisa dibuka: ' + e.message);
      }
    };
    list.appendChild(row);
  }
  wrap.appendChild(list);
  ctx.host.appendChild(wrap);
  return { search: domSearch(list), dispose() {} };
}
