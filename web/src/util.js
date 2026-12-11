// Kumpulan fungsi kecil yang dipakai di banyak tempat.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/** Membuat elemen DOM: h('div', {class: 'x', onclick: fn}, 'teks', anak...) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function extOf(name) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function fmtSize(n) {
  if (n == null || n < 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' MB';
  return (n / 1073741824).toFixed(2) + ' GB';
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return 'Hari ini ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const y = new Date(now.getTime() - 86400000);
  if (d.toDateString() === y.toDateString()) return 'Kemarin ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  return d.getDate() + ' ' + BULAN[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Dekode teks dengan deteksi BOM, UTF-8, UTF-16, lalu jatuh ke Windows-1252. */
export function decodeText(u8, hint) {
  if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), enc: 'UTF-8' };
  if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(u8.subarray(2)), enc: 'UTF-16' };
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(u8.subarray(2)), enc: 'UTF-16BE' };
  if (hint) {
    try { return { text: new TextDecoder(hint).decode(u8), enc: hint }; } catch (e) { /* lanjut */ }
  }
  // UTF-16 tanpa BOM: banyak byte nol di posisi ganjil
  if (u8.length > 8) {
    let z1 = 0, z0 = 0;
    const n = Math.min(u8.length, 2000);
    for (let i = 0; i < n; i += 2) { if (u8[i] === 0) z0++; if (u8[i + 1] === 0) z1++; }
    if (z1 > n / 2 * 0.6 && z0 < n / 2 * 0.1) return { text: new TextDecoder('utf-16le').decode(u8), enc: 'UTF-16' };
    if (z0 > n / 2 * 0.6 && z1 < n / 2 * 0.1) return { text: new TextDecoder('utf-16be').decode(u8), enc: 'UTF-16BE' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), enc: 'UTF-8' };
  } catch (e) {
    return { text: new TextDecoder('windows-1252').decode(u8), enc: 'Windows-1252' };
  }
}

export function asciiAt(u8, off, len) {
  let s = '';
  for (let i = off; i < off + len && i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return s;
}

// ---------------------------------------------------------------- XML

export function parseXml(str) {
  const doc = new DOMParser().parseFromString(str, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    // XML rusak: bersihkan karakter kontrol dan & yang tidak di-escape, lalu ulangi
    const clean = str
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
    const d2 = new DOMParser().parseFromString(clean, 'application/xml');
    if (!d2.getElementsByTagName('parsererror').length) return d2;
  }
  return doc;
}

/** Anak langsung dengan localName tertentu (abaikan prefix namespace). */
export function kids(el, name) {
  const out = [];
  if (!el) return out;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
  return out;
}
export function kid(el, name) {
  if (!el) return null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
  return null;
}
/** Jalur anak: path(el, 'spPr', 'xfrm', 'off') */
export function path(el, ...names) {
  let e = el;
  for (const n of names) { e = kid(e, n); if (!e) return null; }
  return e;
}
export function desc(el, name) {
  if (!el) return [];
  return Array.from(el.getElementsByTagNameNS('*', name));
}
/** Atribut berdasarkan localName (abaikan prefix). */
export function at(el, name) {
  if (!el || !el.attributes) return null;
  const v = el.getAttribute(name);
  if (v != null) return v;
  const a = el.attributes;
  for (let i = 0; i < a.length; i++) if (a[i].localName === name && !a[i].prefix) return a[i].value;
  return null;
}
export const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** Atribut r:id / r:embed / r:link */
export function rid(el, name) {
  if (!el) return null;
  let v = el.getAttributeNS(NS_R, name);
  if (v) return v;
  const a = el.attributes;
  for (let i = 0; i < a.length; i++) if (a[i].localName === name && a[i].prefix) return a[i].value;
  return null;
}

export function num(v, d = 0) {
  const n = parseFloat(v);
  return isFinite(n) ? n : d;
}

export function resolvePath(base, target) {
  // base: 'ppt/slides/slide1.xml', target: '../media/image1.png'
  if (!target) return '';
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/');
  parts.pop();
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}

export function mimeOfImage(name, u8) {
  if (u8 && u8.length > 4) {
    if (u8[0] === 0x89 && u8[1] === 0x50) return 'image/png';
    if (u8[0] === 0xff && u8[1] === 0xd8) return 'image/jpeg';
    if (u8[0] === 0x47 && u8[1] === 0x49) return 'image/gif';
    if (u8[0] === 0x42 && u8[1] === 0x4d) return 'image/bmp';
    if (u8[0] === 0x52 && u8[1] === 0x49 && u8[8] === 0x57) return 'image/webp';
    if (u8[0] === 0x3c) return 'image/svg+xml';
  }
  const e = extOf(name);
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/emf', wmf: 'image/wmf' }[e] || 'application/octet-stream';
}

/** Gambar yang tidak bisa ditampilkan browser (EMF/WMF/TIFF). */
export function isUnrenderableImage(mime) {
  return /emf|wmf|tiff|x-pict/.test(mime);
}

const urls = new Set();
export function blobUrl(u8, mime) {
  const u = URL.createObjectURL(new Blob([u8], { type: mime }));
  urls.add(u);
  return u;
}
export function revokeAll() {
  for (const u of urls) URL.revokeObjectURL(u);
  urls.clear();
}

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
