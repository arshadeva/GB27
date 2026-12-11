// Utilitas umum
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const rint = (a, b, r = Math.random) => a + Math.floor(r() * (b - a + 1));
export const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
export function shuffle(arr, r = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
export function weighted(items, wfn, r = Math.random) {
  let tot = 0; for (const it of items) tot += Math.max(0, wfn(it));
  if (tot <= 0) return items[Math.floor(r() * items.length)];
  let x = r() * tot;
  for (const it of items) { x -= Math.max(0, wfn(it)); if (x <= 0) return it; }
  return items[items.length - 1];
}
export function poisson(l) {
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L && k < 12);
  return k - 1;
}
export function gauss() {
  let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function fmtMoney(v) {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e6) return s + '€' + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return s + '€' + Math.round(a / 1e3) + 'K';
  return s + '€' + Math.round(a);
}
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export function fmtDate(d) { return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; }
export function fmtDateShort(d) { return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; }
export function ratingColor(r) {
  if (r >= 85) return '#19e38b';
  if (r >= 75) return '#9be15d';
  if (r >= 65) return '#ffd23f';
  if (r >= 55) return '#ff9f43';
  return '#ff5e57';
}
export function matchRatingColor(r) {
  if (r >= 8) return '#19e38b';
  if (r >= 7) return '#9be15d';
  if (r >= 6) return '#ffd23f';
  return '#ff5e57';
}
export function hexToInt(h) { return parseInt(h.replace('#', ''), 16); }
export function lighten(hex, amt) {
  const n = hexToInt(hex);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = clamp(Math.round(r + (255 - r) * amt), 0, 255); g = clamp(Math.round(g + (255 - g) * amt), 0, 255); b = clamp(Math.round(b + (255 - b) * amt), 0, 255);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
export function darken(hex, amt) {
  const n = hexToInt(hex);
  const f = 1 - amt;
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
export function luminance(hex) {
  const n = hexToInt(hex);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
export function colorDist(a, b) {
  const x = hexToInt(a), y = hexToInt(b);
  const dr = ((x >> 16) & 255) - ((y >> 16) & 255), dg = ((x >> 8) & 255) - ((y >> 8) & 255), db = (x & 255) - (y & 255);
  return Math.sqrt(dr * dr + dg * dg + db * db);
}
export function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
