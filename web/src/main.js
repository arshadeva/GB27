// DokuLite — aplikasi utama: beranda (terbaru / semua dokumen) dan layar pembaca.
import { h, $, extOf, fmtSize, fmtDate, revokeAll } from './util.js';
import { icon, fileKind } from './icons.js';
import { bridge, isAndroid, setHandlers } from './bridge.js';
import { detect, KIND_NAME } from './detect.js';

const LOADERS = {
  pdf: () => import('./viewers/pdf.js'),
  docx: () => import('./viewers/docx.js'),
  sheet: () => import('./viewers/sheet.js'),
  pptx: () => import('./viewers/pptx.js'),
  doc: () => import('./viewers/doc.js'),
  ppt: () => import('./viewers/ppt.js'),
  rtf: () => import('./viewers/rtf.js'),
  odt: () => import('./viewers/odt.js'),
  odp: () => import('./viewers/odp.js'),
  epub: () => import('./viewers/epub.js'),
  html: () => import('./viewers/html.js'),
  mht: () => import('./viewers/html.js'),
  eml: () => import('./viewers/html.js'),
  text: () => import('./viewers/text.js'),
  json: () => import('./viewers/text.js'),
  markdown: () => import('./viewers/text.js'),
  wordxml: () => import('./viewers/text.js'),
  image: () => import('./viewers/image.js'),
  zip: () => import('./viewers/zip.js'),
  xps: () => import('./viewers/zip.js'),
};

const S = {
  tab: 'recent',
  scan: null,
  scanning: false,
  filter: 'all',
  sort: 'date',
  query: '',
  cur: null, // info file yang sedang dibuka
  viewer: null, // kontroler pembaca
  openSeq: 0,
  night: localStorage.getItem('dl_night') === '1',
  reading: false,
};

const app = document.getElementById('app');
const home = h('div', { class: 'screen home' });
const viewerEl = h('div', { class: 'screen viewer hidden' });
const toastEl = h('div', { class: 'toast' });
const sheetEl = h('div', { class: 'sheet-back hidden' });
app.append(home, viewerEl, toastEl, sheetEl);

// ------------------------------------------------------------------ util UI

let toastT = 0;
function toast(msg, ms = 2400) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function openSheet(title, items) {
  sheetEl.innerHTML = '';
  const box = h('div', { class: 'sheet' }, h('div', { class: 'sheet-grip' }), title ? h('div', { class: 'sheet-title' }, title) : null);
  for (const it of items) {
    if (!it) continue;
    if (it.sep) { box.appendChild(h('div', { class: 'sheet-sep' })); continue; }
    const b = h('button', { class: 'sheet-item' + (it.on ? ' on' : ''), html: icon(it.icon || 'chevr') + `<span>${it.label}</span>` + (it.on != null ? `<i class="tog ${it.on ? 'on' : ''}"></i>` : '') });
    b.onclick = () => { closeSheet(); setTimeout(() => it.act(), 10); };
    box.appendChild(b);
  }
  sheetEl.appendChild(box);
  sheetEl.classList.remove('hidden');
  requestAnimationFrame(() => sheetEl.classList.add('show'));
}
function closeSheet() {
  sheetEl.classList.remove('show');
  setTimeout(() => sheetEl.classList.add('hidden'), 180);
}
sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });

function dialog({ title, body, input, ok = 'OK', cancel = 'Batal' }) {
  return new Promise((resolve) => {
    const back = h('div', { class: 'dlg-back' });
    const inp = input ? h('input', { class: 'dlg-input', type: input.type || 'text', placeholder: input.placeholder || '', value: input.value || '' }) : null;
    const done = (v) => { back.remove(); resolve(v); };
    const box = h('div', { class: 'dlg' },
      h('div', { class: 'dlg-title' }, title),
      body ? h('div', { class: 'dlg-body', html: body }) : null,
      inp,
      h('div', { class: 'dlg-btns' },
        cancel ? h('button', { class: 'btn ghost', onclick: () => done(null) }, cancel) : null,
        h('button', { class: 'btn primary', onclick: () => done(inp ? inp.value : true) }, ok)));
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value); });
    back.appendChild(box);
    app.appendChild(back);
    if (inp) setTimeout(() => inp.focus(), 50);
    back._close = () => done(null);
  });
}

// ------------------------------------------------------------------ beranda

function badge(name) {
  const k = fileKind(name);
  return h('div', { class: 'badge ' + k.cls }, k.label);
}

function renderHome() {
  home.innerHTML = '';
  const top = h('div', { class: 'appbar' },
    h('div', { class: 'brand', html: `<span class="logo">${icon('file')}</span><span><b>DokuLite</b><small>Pembuka semua dokumen</small></span>` }),
    h('button', { class: 'ibtn light', html: icon('info'), onclick: about, 'aria-label': 'Tentang' }));
  const hero = h('div', { class: 'hero' },
    h('button', { class: 'btn primary big', html: icon('open') + '<span>Pilih File</span>', onclick: () => bridge.pickFile() }),
    h('div', { class: 'formats' }, ...['PDF', 'Word', 'Excel', 'PowerPoint', 'TXT', 'RTF', 'ODT', 'EPUB', 'CSV'].map((f) => h('span', null, f))));

  const cats = [
    { k: 'pdf', label: 'PDF', cls: 'k-pdf' }, { k: 'word', label: 'Word', cls: 'k-word' }, { k: 'excel', label: 'Excel', cls: 'k-excel' },
    { k: 'ppt', label: 'PPT', cls: 'k-ppt' }, { k: 'text', label: 'Teks', cls: 'k-txt' }, { k: 'other', label: 'Lainnya', cls: 'k-other' },
  ];
  const counts = {};
  if (S.scan) for (const f of S.scan) { const g = fileKind(f.name).group; counts[g] = (counts[g] || 0) + 1; }
  const catRow = h('div', { class: 'cats' }, ...cats.map((c) => h('button', {
    class: 'cat' + (S.tab === 'all' && S.filter === c.k ? ' on' : ''),
    onclick: () => { S.tab = 'all'; S.filter = S.filter === c.k ? 'all' : c.k; renderHome(); ensureScan(); },
  }, h('span', { class: 'cat-ic ' + c.cls }, c.label.slice(0, 1)), h('span', { class: 'cat-l' }, c.label), S.scan ? h('span', { class: 'cat-n' }, String(counts[c.k] || 0)) : null)));

  const tabs = h('div', { class: 'tabs' },
    h('button', { class: 'tab' + (S.tab === 'recent' ? ' on' : ''), html: icon('clock') + 'Terbaru', onclick: () => { S.tab = 'recent'; renderHome(); } }),
    h('button', { class: 'tab' + (S.tab === 'all' ? ' on' : ''), html: icon('files') + 'Semua Dokumen', onclick: () => { S.tab = 'all'; renderHome(); ensureScan(); } }));

  const body = h('div', { class: 'list-wrap' });
  home.append(top, h('div', { class: 'home-scroll' }, hero, catRow, tabs, body));
  if (S.tab === 'recent') renderRecent(body);
  else renderAll(body);
}

function renderRecent(body) {
  const list = bridge.recents();
  if (!list.length) {
    body.appendChild(h('div', { class: 'empty', html: `${icon('clock', 'big')}<b>Belum ada file yang dibuka</b><span>Tekan <b>Pilih File</b>, atau buka dokumen dari WhatsApp / File Manager lalu pilih <b>DokuLite</b>.</span>` }));
    return;
  }
  const head = h('div', { class: 'list-head' }, h('span', null, list.length + ' file'), h('button', { class: 'link', onclick: async () => { if (await dialog({ title: 'Hapus riwayat?', body: 'Daftar file terbaru akan dikosongkan. File aslinya tidak ikut terhapus.', ok: 'Hapus' })) { bridge.clearRecents(); renderHome(); } } }, 'Hapus riwayat'));
  body.appendChild(head);
  for (const r of list) {
    const row = h('div', { class: 'row' },
      badge(r.name),
      h('div', { class: 'row-t' }, h('div', { class: 'row-n' }, r.name), h('div', { class: 'row-m' }, [fmtSize(r.size), fmtDate(r.time)].filter(Boolean).join(' · '))),
      h('button', { class: 'ibtn sm', html: icon('close'), 'aria-label': 'Hapus dari daftar', onclick: (e) => { e.stopPropagation(); bridge.removeRecent(r.id); renderHome(); } }));
    row.onclick = () => { loadingSoon(r.name); bridge.openRecent(r.id); };
    body.appendChild(row);
  }
}

function ensureScan(force) {
  if (!isAndroid) return;
  if (!bridge.hasAllFiles()) return;
  if (S.scanning || (S.scan && !force)) return;
  S.scanning = true;
  renderHome();
  bridge.scan();
}

function renderAll(body) {
  if (!isAndroid) {
    body.appendChild(h('div', { class: 'empty', html: `${icon('files', 'big')}<b>Pemindaian dokumen hanya ada di aplikasi Android</b>` }));
    return;
  }
  if (!bridge.hasAllFiles()) {
    body.appendChild(h('div', { class: 'perm' },
      h('div', { class: 'perm-ic', html: icon('shield') }),
      h('b', null, 'Tampilkan semua dokumen di HP'),
      h('p', null, 'Supaya DokuLite bisa menemukan semua file PDF, Word, Excel, dan PowerPoint di memori HP, izinkan akses file. File tidak pernah dikirim ke mana pun. Tanpa izin ini kamu tetap bisa membuka file lewat tombol Pilih File.'),
      h('button', { class: 'btn primary', onclick: () => bridge.requestAllFiles() }, 'Izinkan Akses File')));
    return;
  }
  if (S.scanning && !S.scan) {
    body.appendChild(h('div', { class: 'empty', html: '<div class="spin"></div><b>Mencari dokumen…</b>' }));
    return;
  }
  const all = S.scan || [];
  const q = S.query.trim().toLowerCase();
  let items = all.filter((f) => (S.filter === 'all' || fileKind(f.name).group === S.filter) && (!q || f.name.toLowerCase().includes(q)));
  items.sort(S.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : S.sort === 'size' ? (a, b) => b.size - a.size : (a, b) => b.time - a.time);
  const search = h('input', { class: 'search-in', type: 'search', placeholder: 'Cari nama file…', value: S.query });
  search.addEventListener('input', () => { S.query = search.value; const pos = search.selectionStart; renderHome(); const s2 = $('.search-in', home); if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); } });
  const sortNames = { date: 'Terbaru', name: 'Nama', size: 'Ukuran' };
  body.appendChild(h('div', { class: 'tools' },
    h('div', { class: 'search-box', html: icon('search') }, search),
    h('button', { class: 'chip', html: icon('sort') + sortNames[S.sort], onclick: () => openSheet('Urutkan', Object.keys(sortNames).map((k) => ({ label: sortNames[k], icon: k === S.sort ? 'check' : 'sort', act: () => { S.sort = k; renderHome(); } }))) }),
    h('button', { class: 'ibtn sm', html: icon('refresh'), 'aria-label': 'Pindai ulang', onclick: () => { S.scan = null; ensureScan(true); } })));
  if (S.filter !== 'all') body.appendChild(h('div', { class: 'list-head' }, h('span', null, `${items.length} file`), h('button', { class: 'link', onclick: () => { S.filter = 'all'; renderHome(); } }, 'Tampilkan semua')));
  else body.appendChild(h('div', { class: 'list-head' }, h('span', null, `${items.length} file`)));
  if (!items.length) {
    body.appendChild(h('div', { class: 'empty', html: `${icon('search', 'big')}<b>Tidak ada file</b>` }));
    return;
  }
  const max = 400;
  const frag = document.createDocumentFragment();
  for (const f of items.slice(0, max)) {
    const row = h('div', { class: 'row' }, badge(f.name),
      h('div', { class: 'row-t' }, h('div', { class: 'row-n' }, f.name), h('div', { class: 'row-m' }, [fmtSize(f.size), fmtDate(f.time), f.folder].filter(Boolean).join(' · '))));
    row.onclick = () => { loadingSoon(f.name); bridge.openPath(f.path); };
    frag.appendChild(row);
  }
  body.appendChild(frag);
  if (items.length > max) body.appendChild(h('div', { class: 'more-note' }, `Menampilkan ${max} dari ${items.length} file. Pakai kolom cari untuk menemukan file lain.`));
}

function about() {
  const info = bridge.appInfo();
  dialog({
    title: 'DokuLite',
    body: `Versi ${info.version || '-'}<br><br>Pembuka dokumen ringan dan offline: PDF, Word (DOC, DOCX), Excel (XLS, XLSX, CSV), PowerPoint (PPT, PPTX), OpenDocument, RTF, EPUB, teks, gambar, dan lainnya.<br><br>Semua file dibuka langsung di HP, tidak diunggah ke internet.`,
    cancel: null,
  });
}

// ------------------------------------------------------------------ pembaca

const V = {};
function buildViewer() {
  viewerEl.innerHTML = '';
  V.title = h('div', { class: 'vt-name' });
  V.sub = h('div', { class: 'vt-sub' });
  V.badge = h('div', { class: 'badge sm' });
  V.btnSearch = h('button', { class: 'ibtn light', html: icon('search'), 'aria-label': 'Cari', onclick: () => toggleSearch(true) });
  V.btnMore = h('button', { class: 'ibtn light', html: icon('more'), 'aria-label': 'Menu', onclick: moreMenu });
  V.bar = h('div', { class: 'appbar vbar' },
    h('button', { class: 'ibtn light', html: icon('back'), 'aria-label': 'Kembali', onclick: () => goBack() }),
    V.badge, h('div', { class: 'vt' }, V.title, V.sub), V.btnSearch, V.btnMore);
  V.sIn = h('input', { class: 'sb-in', type: 'search', placeholder: 'Cari di dokumen…', enterkeyhint: 'search' });
  V.sCount = h('span', { class: 'sb-n' });
  V.sbar = h('div', { class: 'sbar hidden' }, V.sIn, V.sCount,
    h('button', { class: 'ibtn sm', html: icon('up'), onclick: () => searchStep(-1) }),
    h('button', { class: 'ibtn sm', html: icon('down'), onclick: () => searchStep(1) }),
    h('button', { class: 'ibtn sm', html: icon('close'), onclick: () => toggleSearch(false) }));
  let st = 0;
  V.sIn.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => runSearch(), 350); });
  V.sIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(st); if (V.lastQ === V.sIn.value) searchStep(e.shiftKey ? -1 : 1); else runSearch(); V.sIn.blur(); } });
  V.host = h('div', { class: 'vhost' });
  V.bottom = h('div', { class: 'vbottom' });
  V.overlay = h('div', { class: 'voverlay hidden' });
  viewerEl.append(V.bar, V.sbar, h('div', { class: 'vmain' }, V.host, V.overlay), V.bottom);
}
buildViewer();

function setLoading(text, p) {
  if (text == null) { V.overlay.classList.add('hidden'); return; }
  V.overlay.classList.remove('hidden');
  V.overlay.innerHTML = `<div class="load"><div class="spin"></div><b>${text}</b>${p != null ? `<div class="pbar"><i style="width:${Math.round(p * 100)}%"></i></div>` : ''}</div>`;
}

function loadingSoon(name) {
  // tampilkan pembaca segera agar terasa cepat (data menyusul dari Android)
  showViewer({ name, size: -1, pending: true });
  setLoading('Membuka file…');
}

function showViewer(info) {
  home.classList.add('hidden');
  viewerEl.classList.remove('hidden');
  V.title.textContent = info.name || 'Dokumen';
  const k = fileKind(info.name);
  V.badge.className = 'badge sm ' + k.cls;
  V.badge.textContent = k.label;
  V.sub.textContent = info.size >= 0 ? fmtSize(info.size) : '';
  viewerEl.classList.toggle('night', S.night);
}

function releaseChain(info) {
  for (let x = info; x; x = x.parent) if (x.token) bridge.release(x.token);
}

function closeViewer(keepTokens) {
  if (S.viewer && S.viewer.dispose) { try { S.viewer.dispose(); } catch (e) { /* abaikan */ } }
  S.viewer = null;
  toggleSearch(false);
  V.host.innerHTML = '';
  V.bottom.innerHTML = '';
  V.bottom.className = 'vbottom';
  setLoading(null);
  if (S.cur && !keepTokens) releaseChain(S.cur);
  revokeAll();
}

function goHome() {
  closeViewer();
  S.cur = null;
  viewerEl.classList.add('hidden');
  home.classList.remove('hidden');
  renderHome();
}

function goBack() {
  if (S.cur && S.cur.parent) { openDoc(S.cur.parent, true); return; }
  if (S.cur && S.cur.src === 'intent' && isAndroid) { bridge.exit(); return; }
  goHome();
}

function openChild(u8, name, mime) {
  const url = URL.createObjectURL(new Blob([u8]));
  openDoc({ token: null, name, size: u8.length, mime: mime || '', url, src: 'child', parent: S.cur }, true);
}

async function fetchBytes(url, size, onProgress) {
  const res = await fetch(url);
  if (!res.ok && res.status !== 0) throw new Error('Gagal membaca file (kode ' + res.status + ').');
  const total = size > 0 ? size : Number(res.headers.get('content-length')) || 0;
  if (!res.body || !res.body.getReader || !total) {
    const b = new Uint8Array(await res.arrayBuffer());
    return b;
  }
  const reader = res.body.getReader();
  let buf = new Uint8Array(total);
  let off = 0;
  let lastP = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (off + value.length > buf.length) {
      const nb = new Uint8Array(Math.max(buf.length * 2, off + value.length));
      nb.set(buf.subarray(0, off));
      buf = nb;
    }
    buf.set(value, off);
    off += value.length;
    const p = off / total;
    if (p - lastP > 0.03) { lastP = p; onProgress(Math.min(1, p)); }
  }
  return off === buf.length ? buf : buf.slice(0, off);
}

async function openDoc(info, keepTokens) {
  closeSheet();
  closeViewer(keepTokens);
  S.cur = info;
  S.reading = false;
  const seq = ++S.openSeq;
  showViewer(info);
  setLoading('Membuka file…');
  try {
    const ext = extOf(info.name);
    let u8 = null;
    let kind;
    const bigPdf = isAndroid && (ext === 'pdf' || /pdf/.test(info.mime || '')) && info.size > 25 * 1048576;
    if (bigPdf) {
      kind = { kind: 'pdf', ranged: true };
    } else {
      u8 = await fetchBytes(info.url, info.size, (p) => seq === S.openSeq && setLoading('Memuat file…', p));
      if (seq !== S.openSeq) return;
      if (info.size < 0) { info.size = u8.length; V.sub.textContent = fmtSize(u8.length); }
      kind = detect(u8, info.name, info.mime);
    }
    await runViewer(kind, u8, info, seq);
  } catch (e) {
    if (seq !== S.openSeq) return;
    console.error(e);
    showError(e, null, info);
  }
}

async function runViewer(kind, u8, info, seq) {
  S.kind = kind;
  const typeName = KIND_NAME[kind.kind] || '';
  V.sub.textContent = [typeName, fmtSize(info.size)].filter(Boolean).join(' · ');
  if (kind.kind === 'empty') return showMessage('File kosong', 'File ini tidak berisi apa pun (0 byte).', 'warn');
  if (kind.kind === 'encrypted') return showMessage('Dokumen dikunci kata sandi', 'File Office ini dienkripsi dengan kata sandi, sehingga isinya tidak bisa dibaca tanpa membuka kuncinya di Microsoft Office / WPS terlebih dulu. Simpan ulang tanpa kata sandi lalu buka lagi di sini.', 'lock', true);
  if (kind.kind === 'unknown') return showUnknown(u8, info, kind);
  const loader = LOADERS[kind.kind];
  if (!loader) return showUnknown(u8, info, kind);
  setLoading('Menyiapkan tampilan…');
  const mod = await loader();
  if (seq !== S.openSeq) return;
  V.host.innerHTML = '';
  V.bottom.innerHTML = '';
  const ctx = makeCtx(u8, info, kind, seq);
  try {
    const ctl = await mod.render(ctx);
    if (seq !== S.openSeq) { if (ctl && ctl.dispose) ctl.dispose(); return; }
    S.viewer = ctl || {};
    setLoading(null);
    V.btnSearch.style.display = S.viewer.search ? '' : 'none';
  } catch (e) {
    if (seq !== S.openSeq) return;
    console.error(e);
    if (e && e.cancelled) { goBack(); return; }
    showError(e, u8, info);
  }
}

function makeCtx(u8, info, kind, seq) {
  return {
    u8,
    info,
    kind: kind.kind,
    sub: kind.sub,
    det: kind,
    host: V.host,
    bottom: V.bottom,
    alive: () => seq === S.openSeq,
    setLoading,
    toast,
    dialog,
    setSubtitle: (t) => { V.sub.textContent = t; },
    searchCount: (r) => { if (seq === S.openSeq) showCount(r); },
    openChild,
    openSheet,
    night: S.night,
  };
}

function showMessage(title, text, ic = 'info', withOpenWith) {
  setLoading(null);
  V.btnSearch.style.display = 'none';
  V.host.innerHTML = '';
  const box = h('div', { class: 'msg' }, h('div', { class: 'msg-ic', html: icon(ic) }), h('b', null, title), h('p', null, text));
  if (withOpenWith && isAndroid && S.cur && S.cur.token) box.appendChild(h('button', { class: 'btn ghost', html: icon('external') + 'Buka dengan aplikasi lain', onclick: () => bridge.openWith(S.cur.token) }));
  V.host.appendChild(box);
}

function showUnknown(u8, info, kind) {
  showMessage('Format belum dikenali', `File “${info.name}” bukan format dokumen yang dikenal. Kamu bisa mencoba menampilkan isinya sebagai teks.`, 'warn', true);
  const box = V.host.querySelector('.msg');
  if (u8) box.appendChild(h('button', { class: 'btn primary', html: icon('text') + 'Tampilkan sebagai teks', onclick: () => runViewer({ kind: 'text', sub: 'raw' }, u8, info, S.openSeq) }));
}

function showError(e, u8, info) {
  const msg = (e && e.message) || String(e);
  setLoading(null);
  V.btnSearch.style.display = 'none';
  V.host.innerHTML = '';
  // pesan buatan kita sendiri (bahasa Indonesia) ditampilkan apa adanya; error teknis diberi penjelasan umum
  const friendly = (e && e.userFacing) || (/tidak|belum|dilindungi|sandi|terenkripsi/i.test(msg) && !/undefined|null|is not|of undefined/.test(msg));
  const locked = friendly && /sandi|dilindungi|terenkripsi/i.test(msg);
  const box = friendly
    ? h('div', { class: 'msg' }, h('div', { class: 'msg-ic', html: icon(locked ? 'lock' : 'warn') }), h('b', null, 'Dokumen tidak bisa ditampilkan'), h('p', null, msg.slice(0, 400)))
    : h('div', { class: 'msg' }, h('div', { class: 'msg-ic', html: icon('warn') }), h('b', null, 'Dokumen tidak bisa ditampilkan'), h('p', null, 'File mungkin rusak atau formatnya tidak biasa.'), h('code', null, msg.slice(0, 300)));
  if (u8 && S.kind && S.kind.kind !== 'text' && !locked) box.appendChild(h('button', { class: 'btn primary', html: icon('text') + 'Tampilkan teksnya saja', onclick: () => runViewer({ kind: 'text', sub: 'raw' }, u8, info, S.openSeq) }));
  if (isAndroid && info && info.token) box.appendChild(h('button', { class: 'btn ghost', html: icon('external') + 'Buka dengan aplikasi lain', onclick: () => bridge.openWith(info.token) }));
  V.host.appendChild(box);
}

// ------------------------------------------------------------------ cari & menu

function toggleSearch(on) {
  if (on && (!S.viewer || !S.viewer.search)) return;
  V.sbar.classList.toggle('hidden', !on);
  if (on) {
    setTimeout(() => V.sIn.focus(), 30);
  } else {
    V.sIn.value = '';
    V.sCount.textContent = '';
    V.lastQ = '';
    if (S.viewer && S.viewer.search) S.viewer.search.clear();
  }
}

async function runSearch() {
  const q = V.sIn.value.trim();
  V.lastQ = V.sIn.value;
  if (!S.viewer || !S.viewer.search) return;
  if (!q) { S.viewer.search.clear(); V.sCount.textContent = ''; return; }
  V.sCount.textContent = '…';
  const r = await S.viewer.search.run(q);
  showCount(r);
}
async function searchStep(d) {
  if (!S.viewer || !S.viewer.search) return;
  if (V.lastQ !== V.sIn.value) return runSearch();
  const r = await S.viewer.search.next(d);
  showCount(r);
}
function showCount(r) {
  if (!r) return;
  V.sCount.textContent = r.total ? `${r.index}/${r.total}` : (r.pending ? '…' : '0');
}

function moreMenu() {
  const v = S.viewer || {};
  const items = [];
  if (isAndroid && S.cur && S.cur.token) {
    items.push({ label: 'Bagikan', icon: 'share', act: () => bridge.share(S.cur.token) });
    items.push({ label: 'Buka dengan aplikasi lain', icon: 'external', act: () => bridge.openWith(S.cur.token) });
    items.push({ sep: true });
  }
  if (v.goto) items.push({ label: v.gotoLabel || 'Ke halaman…', icon: 'goto', act: () => v.goto() });
  if (v.toc) items.push({ label: 'Daftar isi', icon: 'list', act: () => v.toc() });
  if (v.zoomBy) {
    items.push({ label: 'Perbesar', icon: 'zoomin', act: () => v.zoomBy(1.25) });
    items.push({ label: 'Perkecil', icon: 'zoomout', act: () => v.zoomBy(0.8) });
  }
  if (v.fit) items.push({ label: 'Pas selebar layar', icon: 'fit', act: () => v.fit() });
  if (v.setReading) items.push({ label: 'Mode baca (teks mengikuti layar)', icon: 'book', on: S.reading, act: () => { S.reading = !S.reading; v.setReading(S.reading); } });
  items.push({ label: 'Mode malam', icon: 'moon', on: S.night, act: () => { S.night = !S.night; localStorage.setItem('dl_night', S.night ? '1' : '0'); viewerEl.classList.toggle('night', S.night); if (v.setNight) v.setNight(S.night); } });
  if (v.extra) for (const x of v.extra()) items.push(x);
  items.push({ label: 'Info file', icon: 'info', act: fileInfo });
  openSheet(S.cur ? S.cur.name : '', items);
}

function fileInfo() {
  const c = S.cur || {};
  const k = S.kind ? KIND_NAME[S.kind.kind] || S.kind.kind : '-';
  const extra = S.viewer && S.viewer.info ? S.viewer.info() : [];
  const rows = [['Nama', c.name], ['Jenis', k + (S.kind && S.kind.sub ? ` (${String(S.kind.sub).toUpperCase()})` : '')], ['Ukuran', fmtSize(c.size)], ...(c.path ? [['Lokasi', c.path]] : []), ...extra];
  dialog({ title: 'Info file', body: '<table class="info-t">' + rows.map(([a, b]) => `<tr><td>${a}</td><td>${String(b == null ? '-' : b).replace(/</g, '&lt;')}</td></tr>`).join('') + '</table>', cancel: null });
}

// ------------------------------------------------------------------ tombol kembali Android

function backHandler() {
  const dlg = document.querySelector('.dlg-back');
  if (dlg) { dlg._close && dlg._close(); return 'handled'; }
  if (!sheetEl.classList.contains('hidden')) { closeSheet(); return 'handled'; }
  if (!viewerEl.classList.contains('hidden')) {
    if (S.viewer && S.viewer.back && S.viewer.back()) return 'handled';
    if (!V.sbar.classList.contains('hidden')) { toggleSearch(false); return 'handled'; }
    if (S.cur && S.cur.parent) { goBack(); return 'handled'; }
    if (S.cur && S.cur.src === 'intent') return 'exit';
    goHome();
    return 'handled';
  }
  if (S.tab === 'all' && (S.filter !== 'all' || S.query)) { S.filter = 'all'; S.query = ''; renderHome(); return 'handled'; }
  return 'exit';
}

setHandlers({
  onFile: (info) => openDoc(info),
  onScan: (list) => {
    S.scanning = false;
    S.scan = Array.isArray(list) ? list : [];
    if (!home.classList.contains('hidden')) renderHome();
  },
  onError: (msg) => {
    if (!viewerEl.classList.contains('hidden') && V.overlay && !V.overlay.classList.contains('hidden') && !S.viewer) {
      goHome();
    }
    dialog({ title: 'Tidak bisa membuka', body: msg, cancel: null });
  },
  onCancel: () => {},
  onResume: () => {
    if (!home.classList.contains('hidden')) {
      if (S.tab === 'all' && bridge.hasAllFiles() && !S.scan) ensureScan();
      else renderHome();
    }
  },
  onRecentChanged: () => { if (!home.classList.contains('hidden') && S.tab === 'recent') renderHome(); },
  back: backHandler,
});

window.addEventListener('resize', () => { if (S.viewer && S.viewer.onResize) S.viewer.onResize(); });

// untuk pengujian otomatis di browser
window.__dlTest = {
  open: (url, name, mime, size) => openDoc({ token: null, name, size: size == null ? -1 : size, mime: mime || '', url, src: 'test' }),
  state: () => S,
  viewer: () => S.viewer,
  back: backHandler,
};

renderHome();
bridge.ready();

// cegah zoom halaman bawaan (dua jari) di luar area dokumen
document.addEventListener('gesturestart', (e) => e.preventDefault());
