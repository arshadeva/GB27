// Pembaca spreadsheet (XLSX, XLSM, XLSB, XLS, ODS, CSV, TSV, tabel HTML, XML 2003) dengan grid virtual.
import * as XLSX from 'xlsx';
import * as cptable from 'xlsx/dist/cpexcel.full.mjs';
import { h, esc, decodeText, nextFrame, clamp } from '../util.js';
import { icon } from '../icons.js';
import { attachPinch } from '../ui/pinch.js';
import { bridge } from '../bridge.js';
import { readXlsxStyles } from './xlsx-styles.js';

XLSX.set_cptable(cptable);

const COLN = [];
function colName(c) {
  if (COLN[c]) return COLN[c];
  let s = '';
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = ((n - m - 1) / 26) | 0;
  }
  return (COLN[c] = s);
}
const addr = (r, c) => colName(c) + (r + 1);

function guessSep(text) {
  const lines = text.slice(0, 20000).split(/\r?\n/).slice(0, 20).filter((l) => l.trim());
  const cands = [',', ';', '\t', '|'];
  let best = ',';
  let bestScore = -1;
  for (const sep of cands) {
    const counts = lines.map((l) => {
      let n = 0, q = false;
      for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) n++; }
      return n;
    });
    if (!counts.length) continue;
    const min = Math.min(...counts);
    const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
    const score = min > 0 ? avg + 100 : avg;
    if (score > bestScore) { bestScore = score; best = sep; }
  }
  return best;
}

function readWorkbook(ctx) {
  const base = { cellStyles: true, cellDates: true, cellNF: true, cellText: true, sheetStubs: false, dense: false, WTF: false };
  const sub = ctx.sub;
  if (sub === 'csv' || sub === 'tsv' || sub === 'html' || sub === 'xml2003') {
    const { text } = decodeText(ctx.u8);
    if (sub === 'csv' || sub === 'tsv') {
      const FS = sub === 'tsv' ? '\t' : guessSep(text);
      return XLSX.read(text.replace(/^﻿/, ''), Object.assign({}, base, { type: 'string', FS, raw: true }));
    }
    return XLSX.read(text, Object.assign({}, base, { type: 'string' }));
  }
  return XLSX.read(ctx.u8, Object.assign({}, base, { type: 'array' }));
}

function lowerBound(arr, n, v) {
  // indeks terakhir i dengan arr[i] <= v
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}

function fontFamily(name) {
  if (!name) return '';
  const n = name.toLowerCase();
  if (/calibri|arial|helvetica|verdana|tahoma|segoe|roboto|aptos/.test(n)) return '';
  if (/times|cambria|georgia|garamond|serif/.test(n)) return "font-family:'Noto Serif',serif;";
  if (/courier|consol|mono/.test(n)) return 'font-family:monospace;';
  return '';
}

export async function render(ctx) {
  ctx.setLoading('Membaca tabel…');
  await nextFrame();
  let wb;
  try {
    wb = readWorkbook(ctx);
  } catch (e) {
    const m = String(e && e.message || e);
    if (/password|encrypt/i.test(m)) throw new Error('File Excel ini dikunci kata sandi, jadi isinya tidak bisa dibaca.');
    throw e;
  }
  if (!ctx.alive()) return {};
  let styleInfo = null;
  if ((ctx.sub === 'xlsx') && ctx.u8.length < 40 * 1048576) {
    ctx.setLoading('Membaca format sel…');
    try { styleInfo = await readXlsxStyles(ctx.u8); } catch (e) { console.warn('gaya xlsx gagal', e); }
  }
  const names = wb.SheetNames || [];
  if (!names.length) throw new Error('Tidak ada lembar kerja di file ini.');
  const wbSheets = (wb.Workbook && wb.Workbook.Sheets) || [];
  let tabs = names.map((n, i) => ({ name: n, i, hidden: wbSheets[i] && wbSheets[i].Hidden })).filter((s) => !s.hidden);
  if (!tabs.length) tabs = names.map((n, i) => ({ name: n, i }));

  // ------------------------------------------------ DOM
  const root = h('div', { class: 'grid-root' });
  const fRef = h('div', { class: 'fb-ref' }, 'A1');
  const fVal = h('div', { class: 'fb-val' });
  const fBtns = h('div', { class: 'fb-btns' });
  const fbar = h('div', { class: 'fbar' }, fRef, fVal, fBtns);
  const corner = h('div', { class: 'g-corner' });
  const colIn = h('div', { class: 'g-hin' });
  const rowIn = h('div', { class: 'g-hin' });
  const colH = h('div', { class: 'g-colh' }, colIn);
  const rowH = h('div', { class: 'g-rowh' }, rowIn);
  const space = h('div', { class: 'g-space' });
  const cellsEl = h('div', { class: 'g-cells' });
  space.appendChild(cellsEl);
  const body = h('div', { class: 'g-body' }, space);
  const msg = h('div', { class: 'g-msg hidden' });
  const grid = h('div', { class: 'grid' }, corner, colH, rowH, body, msg);
  const gridHost = h('div', { class: 'grid-host' }, grid);
  root.append(fbar, gridHost);
  ctx.host.appendChild(root);
  const tabBar = h('div', { class: 'sheet-tabs' });
  ctx.bottom.appendChild(tabBar);
  ctx.bottom.classList.add('has-tabs');

  const HW = 44; // lebar kepala baris
  const HH = 24; // tinggi kepala kolom
  let zoom = 1;
  let cur = null; // keadaan lembar aktif
  const layouts = new Map();
  let sel = { r: 0, c: 0 };
  let hits = [];
  let hitIdx = -1;
  let hitSet = new Set();

  function layoutFor(tab) {
    if (layouts.has(tab.i)) return layouts.get(tab.i);
    const ws = wb.Sheets[tab.name] || {};
    const sInfo = styleInfo && styleInfo.sheets[tab.i] ? styleInfo.sheets[tab.i].info : null;
    let maxR = 0, maxC = 0;
    let ref = null;
    try { ref = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null; } catch (e) { ref = null; }
    if (ref && (ref.e.r + 1) * (ref.e.c + 1) < 4e6 && ref.e.r < 300000 && ref.e.c < 3000) {
      maxR = ref.e.r; maxC = ref.e.c;
    } else {
      for (const k in ws) {
        if (k.charCodeAt(0) === 33) continue;
        const p = XLSX.utils.decode_cell(k);
        if (p.r > maxR) maxR = p.r;
        if (p.c > maxC) maxC = p.c;
      }
    }
    const merges = ws['!merges'] || [];
    for (const m of merges) { if (m.e.r > maxR && m.e.r < maxR + 500) maxR = m.e.r; if (m.e.c > maxC && m.e.c < maxC + 100) maxC = m.e.c; }
    const nR = Math.min(1048576, Math.max(maxR + 1 + 30, 60));
    const nC = Math.min(16384, Math.max(maxC + 1 + 5, 15));
    const colW = new Float32Array(nC);
    const rowHt = new Float32Array(nR);
    const cols = ws['!cols'] || [];
    const rows = ws['!rows'] || [];
    for (let c = 0; c < nC; c++) {
      const ci = cols[c];
      let w = 64;
      if (ci) {
        if (ci.hidden) w = 0;
        else if (ci.width != null) w = Math.trunc(((256 * ci.width + 18) / 256) * 7);
        else if (ci.wch != null) w = Math.round(ci.wch * 7 + 5);
        else if (ci.wpx) w = ci.wpx;
      }
      colW[c] = Math.max(0, Math.min(w, 1500));
    }
    for (let r = 0; r < nR; r++) {
      const ri = rows[r];
      let hh = 20;
      if (ri) {
        if (ri.hidden) hh = 0;
        else if (ri.hpx) hh = ri.hpx;
        else if (ri.hpt) hh = ri.hpt * 4 / 3;
      }
      rowHt[r] = Math.max(0, Math.min(hh, 800));
    }
    const colX = new Float64Array(nC + 1);
    for (let c = 0; c < nC; c++) colX[c + 1] = colX[c] + colW[c];
    const rowY = new Float64Array(nR + 1);
    for (let r = 0; r < nR; r++) rowY[r + 1] = rowY[r] + rowHt[r];
    // sel gabungan
    const mergeAt = new Map();
    const covered = new Set();
    let coverBudget = 200000;
    for (const m of merges) {
      mergeAt.set(m.s.r + ',' + m.s.c, m);
      for (let r = m.s.r; r <= m.e.r && coverBudget > 0; r++) {
        for (let c = m.s.c; c <= m.e.c && coverBudget > 0; c++) {
          if (r !== m.s.r || c !== m.s.c) { covered.add(r + ',' + c); coverBudget--; }
        }
      }
    }
    const L = { tab, ws, sInfo, nR, nC, colW, rowHt, colX, rowY, merges, mergeAt, covered, isChart: ws['!type'] === 'chart', empty: !ws['!ref'] };
    layouts.set(tab.i, L);
    return L;
  }

  // ------------------------------------------------ gaya sel
  const xfCache = new Map();
  const defFont = styleInfo ? styleInfo.styles.defFont : {};
  const baseFontPt = defFont.sz || 11;
  function xfCss(xfi) {
    if (xfCache.has(xfi)) return xfCache.get(xfi);
    const xf = styleInfo && styleInfo.styles.xfs[xfi];
    let o = null;
    if (xf) {
      const f = xf.font || {};
      let css = '';
      if (xf.fill) css += 'background:' + xf.fill + ';';
      if (f.b) css += 'font-weight:700;';
      if (f.i) css += 'font-style:italic;';
      if (f.u || f.s) css += 'text-decoration:' + (f.u ? 'underline ' : '') + (f.s ? 'line-through' : '') + ';';
      if (f.color) css += 'color:' + f.color + ';';
      css += fontFamily(f.name);
      const b = xf.border || {};
      if (b.right) css += 'border-right:' + b.right + ';';
      if (b.bottom) css += 'border-bottom:' + b.bottom + ';';
      if (b.left) css += 'border-left:' + b.left + ';';
      if (b.top) css += 'border-top:' + b.top + ';';
      o = { css, sz: f.sz || baseFontPt, h: xf.h, v: xf.v, wrap: xf.wrap, indent: xf.indent, fill: !!xf.fill };
    }
    xfCache.set(xfi, o);
    return o;
  }
  function styleOf(L, r, c, cell) {
    const si = L.sInfo;
    if (si) {
      let x = si.cells.get(r + ',' + c);
      if (x == null) x = si.rowXf.get(r);
      if (x == null) for (const cc of si.cols) if (c >= cc.min && c <= cc.max) { x = cc.xf; break; }
      if (x != null) return xfCss(x);
      return null;
    }
    // XLS: SheetJS memberi warna isi sederhana
    if (cell && cell.s && cell.s.patternType && cell.s.patternType !== 'none' && cell.s.fgColor && cell.s.fgColor.rgb) {
      const rgb = String(cell.s.fgColor.rgb).slice(-6);
      if (/^[0-9A-Fa-f]{6}$/.test(rgb) && rgb.toUpperCase() !== 'FFFFFF') return { css: 'background:#' + rgb + ';', sz: baseFontPt, fill: true };
    }
    return null;
  }

  function cellText(cell) {
    if (!cell) return '';
    if (cell.w != null && cell.w !== '') return String(cell.w);
    if (cell.v == null) return '';
    if (cell.v instanceof Date) return cell.v.toLocaleDateString('id-ID');
    if (cell.t === 'b') return cell.v ? 'TRUE' : 'FALSE';
    return String(cell.v);
  }

  // ------------------------------------------------ gambar grid
  let win = null; // jendela yang sedang dirender
  let raf = 0;

  function sizeSpace() {
    const L = cur;
    space.style.width = L.colX[L.nC] * zoom + 'px';
    space.style.height = L.rowY[L.nR] * zoom + 'px';
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; draw(false); });
  }

  function draw(force) {
    const L = cur;
    if (!L || L.isChart || L.empty) return;
    const sl = body.scrollLeft, stp = body.scrollTop;
    const vw = body.clientWidth || 360, vh = body.clientHeight || 600;
    colIn.style.transform = `translateX(${-sl}px)`;
    rowIn.style.transform = `translateY(${-stp}px)`;
    const x0 = sl / zoom, x1 = (sl + vw) / zoom, y0 = stp / zoom, y1 = (stp + vh) / zoom;
    if (!force && win && x0 >= win.x0 && x1 <= win.x1 && y0 >= win.y0 && y1 <= win.y1) return;
    const padX = (x1 - x0) * 0.6, padY = (y1 - y0) * 0.8;
    const c0 = lowerBound(L.colX, L.nC, Math.max(0, x0 - padX));
    const c1 = Math.min(L.nC - 1, lowerBound(L.colX, L.nC, x1 + padX));
    const r0 = lowerBound(L.rowY, L.nR, Math.max(0, y0 - padY));
    const r1 = Math.min(L.nR - 1, lowerBound(L.rowY, L.nR, y1 + padY));
    win = { x0: L.colX[c0], x1: L.colX[c1 + 1], y0: L.rowY[r0], y1: L.rowY[r1 + 1] };
    if (c0 === 0) win.x0 = 0;
    if (r0 === 0) win.y0 = 0;
    if (c1 >= L.nC - 1) win.x1 = Infinity;
    if (r1 >= L.nR - 1) win.y1 = Infinity;
    renderWindow(L, r0, r1, c0, c1);
  }

  function renderWindow(L, r0, r1, c0, c1) {
    const z = zoom;
    const ws = L.ws;
    const grid = !(L.sInfo && L.sInfo.showGrid === false);
    const parts = [];
    const tparts = [];
    const fz = (pt) => (pt * 4 / 3 * z).toFixed(1);
    const drawn = new Set();

    const cellDiv = (r, c, m) => {
      const key = r + ',' + c;
      const a = addr(r, c);
      const cell = ws[a];
      const x = L.colX[c] * z, y = L.rowY[r] * z;
      let w = L.colW[c] * z, hh = L.rowHt[r] * z;
      if (m) { w = (L.colX[m.e.c + 1] - L.colX[m.s.c]) * z; hh = (L.rowY[m.e.r + 1] - L.rowY[m.s.r]) * z; }
      if (w <= 0 || hh <= 0) return;
      const st = styleOf(L, r, c, cell);
      const text = cellText(cell);
      let css = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;`;
      let cls = 'gc' + (grid ? ' gl' : '');
      if (st) css += st.css;
      if (!text) {
        if (st || grid || m) parts.push(`<div class="${cls}" style="${css}"></div>`);
        return;
      }
      const sz = st ? st.sz : baseFontPt;
      css += `font-size:${fz(sz)}px;`;
      const isNum = cell && (cell.t === 'n' || cell.t === 'd');
      const isCenter = cell && (cell.t === 'b' || cell.t === 'e');
      let ha = st && st.h && st.h !== 'general' ? st.h : (isNum ? 'right' : isCenter ? 'center' : 'left');
      if (ha === 'centerContinuous' || ha === 'distributed') ha = 'center';
      if (ha === 'fill' || ha === 'justify') ha = 'left';
      const va = st && st.v ? st.v : 'bottom';
      const wrap = st && st.wrap;
      css += `justify-content:${ha === 'right' ? 'flex-end' : ha === 'center' ? 'center' : 'flex-start'};align-items:${va === 'top' ? 'flex-start' : va === 'center' ? 'center' : 'flex-end'};`;
      if (st && st.indent) css += `padding-left:${(st.indent * 9 * z + 2).toFixed(1)}px;`;
      if (cell && cell.l) cls += ' lnk';
      if (cell && cell.c && cell.c.length) cls += ' cmt';
      const hk = cur.tab.i + ':' + key;
      if (hitSet.has(hk)) cls += hits[hitIdx] && hits[hitIdx].k === hk ? ' hitcur' : ' hit';
      let spanStyle = '';
      if (wrap) {
        cls += ' wrap';
        spanStyle = `text-align:${ha};`;
      } else if (ha === 'left' && !m) {
        // teks meluber ke sel kosong di kanannya
        let ext = 0;
        for (let cc = c + 1; cc < Math.min(L.nC, c + 12); cc++) {
          const k2 = r + ',' + cc;
          if (ws[addr(r, cc)] || L.mergeAt.has(k2) || L.covered.has(k2)) break;
          ext += L.colW[cc] * z;
        }
        if (ext > 0) { cls += ' ovf'; spanStyle = `max-width:${(w + ext - 4).toFixed(1)}px;`; }
      }
      tparts.push(`<div class="${cls}" style="${css}" data-k="${key}"><span${spanStyle ? ` style="${spanStyle}"` : ''}>${esc(text)}</span></div>`);
    };

    // sel gabungan yang mulai di luar jendela tetapi tampak di dalamnya
    for (const m of L.merges) {
      if (m.e.r < r0 || m.s.r > r1 || m.e.c < c0 || m.s.c > c1) continue;
      if (m.s.r >= r0 && m.s.c >= c0) continue;
      drawn.add(m.s.r + ',' + m.s.c);
      cellDiv(m.s.r, m.s.c, m);
    }
    for (let r = r0; r <= r1; r++) {
      if (L.rowHt[r] <= 0) continue;
      for (let c = c0; c <= c1; c++) {
        if (L.colW[c] <= 0) continue;
        const key = r + ',' + c;
        if (L.covered.has(key) || drawn.has(key)) continue;
        cellDiv(r, c, L.mergeAt.get(key));
      }
    }
    cellsEl.innerHTML = parts.join('') + tparts.join('') + selHtml();

    // kepala kolom & baris
    let ch = '';
    for (let c = c0; c <= c1; c++) {
      const w = L.colW[c] * z;
      if (w <= 0) continue;
      ch += `<div class="hc${c === sel.c ? ' on' : ''}" style="left:${(L.colX[c] * z).toFixed(1)}px;width:${w.toFixed(1)}px">${colName(c)}</div>`;
    }
    colIn.innerHTML = ch;
    let rh = '';
    for (let r = r0; r <= r1; r++) {
      const hh = L.rowHt[r] * z;
      if (hh <= 0) continue;
      rh += `<div class="hr${r === sel.r ? ' on' : ''}" style="top:${(L.rowY[r] * z).toFixed(1)}px;height:${hh.toFixed(1)}px;line-height:${Math.min(hh, 22).toFixed(1)}px">${r + 1}</div>`;
    }
    rowIn.innerHTML = rh;
  }

  function selRect() {
    const L = cur;
    const m = L.mergeAt.get(sel.r + ',' + sel.c);
    const er = m ? m.e.r : sel.r, ec = m ? m.e.c : sel.c;
    return { x: L.colX[sel.c] * zoom, y: L.rowY[sel.r] * zoom, w: (L.colX[ec + 1] - L.colX[sel.c]) * zoom, h: (L.rowY[er + 1] - L.rowY[sel.r]) * zoom };
  }
  function selHtml() {
    if (!cur) return '';
    const s = selRect();
    return `<div class="g-sel" style="left:${s.x - 1}px;top:${s.y - 1}px;width:${s.w + 1}px;height:${s.h + 1}px"></div>`;
  }

  function updateFbar() {
    const L = cur;
    const cell = L.ws[addr(sel.r, sel.c)];
    fRef.textContent = addr(sel.r, sel.c);
    let v = '';
    if (cell) v = cell.f ? '=' + cell.f : cellText(cell);
    fVal.textContent = v;
    fVal.title = v;
    fBtns.innerHTML = '';
    if (v) fBtns.appendChild(h('button', { class: 'ibtn sm', html: icon('copy'), 'aria-label': 'Salin', onclick: () => { bridge.copyText(cell.f ? cellText(cell) : v); ctx.toast('Isi sel disalin'); } }));
    if (cell && cell.l && cell.l.Target) {
      const t = cell.l.Target;
      fBtns.appendChild(h('button', { class: 'ibtn sm', html: icon('external'), 'aria-label': 'Buka tautan', onclick: () => { if (/^(https?:|mailto:)/i.test(t)) window.open(t, '_blank'); else if (t.startsWith('#')) gotoRef(t.slice(1)); } }));
    }
    if (cell && cell.c && cell.c.length) {
      const txt = cell.c.map((x) => (x.a ? x.a + ': ' : '') + (x.t || '')).join('\n');
      fBtns.appendChild(h('button', { class: 'ibtn sm', html: icon('info'), 'aria-label': 'Komentar', onclick: () => ctx.dialog({ title: 'Komentar ' + addr(sel.r, sel.c), body: esc(txt).replace(/\n/g, '<br>'), cancel: null }) }));
    }
  }

  function gotoRef(ref) {
    const m = /^(?:'?([^'!]+)'?!)?\$?([A-Z]+)\$?(\d+)/i.exec(ref);
    if (!m) return;
    if (m[1]) {
      const t = tabs.find((x) => x.name === m[1]);
      if (t && t !== cur.tab) showTab(t);
    }
    const p = XLSX.utils.decode_cell(m[2].toUpperCase() + m[3]);
    select(p.r, p.c, true);
  }

  function select(r, c, scroll) {
    const L = cur;
    r = clamp(r, 0, L.nR - 1);
    c = clamp(c, 0, L.nC - 1);
    // sel tertutup gabungan -> pilih sel kiri-atasnya
    for (const m of L.merges) {
      if (r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c) { r = m.s.r; c = m.s.c; break; }
    }
    sel = { r, c };
    if (scroll) {
      const s = selRect();
      const vw = body.clientWidth, vh = body.clientHeight;
      if (s.x < body.scrollLeft || s.x + Math.min(s.w, vw) > body.scrollLeft + vw) body.scrollLeft = Math.max(0, s.x - vw / 3);
      if (s.y < body.scrollTop || s.y + Math.min(s.h, vh) > body.scrollTop + vh) body.scrollTop = Math.max(0, s.y - vh / 3);
    }
    draw(true);
    updateFbar();
  }

  body.addEventListener('scroll', schedule, { passive: true });
  body.addEventListener('click', (e) => {
    const L = cur;
    if (!L || L.isChart || L.empty) return;
    const rect = body.getBoundingClientRect();
    const x = (e.clientX - rect.left + body.scrollLeft) / zoom;
    const y = (e.clientY - rect.top + body.scrollTop) / zoom;
    select(lowerBound(L.rowY, L.nR, y), lowerBound(L.colX, L.nC, x), false);
  });

  function setZoom(z, cx, cy) {
    z = clamp(z, 0.3, 4);
    if (cx == null) { cx = body.clientWidth / 2; cy = body.clientHeight / 2; }
    const px = (body.scrollLeft + cx) / zoom, py = (body.scrollTop + cy) / zoom;
    zoom = z;
    sizeSpace();
    body.scrollLeft = px * z - cx;
    body.scrollTop = py * z - cy;
    draw(true);
  }

  attachPinch(body, {
    preview(ratio, cx, cy) {
      if (ratio === 1) { space.style.transform = ''; return; }
      const r = clamp(zoom * ratio, 0.3, 4) / zoom;
      space.style.transformOrigin = `${body.scrollLeft + cx}px ${body.scrollTop + cy}px`;
      space.style.transform = `scale(${r})`;
    },
    commit(ratio, cx, cy) {
      space.style.transform = '';
      setZoom(zoom * ratio, cx, cy);
    },
    doubleTap(cx, cy) {
      setZoom(zoom < 1.4 ? zoom * 1.6 : 1, cx, cy);
    },
  });

  function showTab(tab) {
    const L = layoutFor(tab);
    cur = L;
    win = null;
    sel = { r: 0, c: 0 };
    tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.i === tab.i));
    const on = tabBar.querySelector('button.on');
    if (on) on.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    msg.classList.add('hidden');
    if (L.isChart || L.empty) {
      cellsEl.innerHTML = '';
      colIn.innerHTML = '';
      rowIn.innerHTML = '';
      space.style.width = space.style.height = '0px';
      msg.textContent = L.isChart ? 'Lembar ini berisi grafik. Grafik belum bisa ditampilkan.' : 'Lembar ini kosong.';
      msg.classList.remove('hidden');
      fRef.textContent = '';
      fVal.textContent = '';
      fBtns.innerHTML = '';
      return;
    }
    sizeSpace();
    body.scrollLeft = 0;
    body.scrollTop = 0;
    draw(true);
    updateFbar();
  }

  for (const t of tabs) {
    tabBar.appendChild(h('button', { 'data-i': t.i, onclick: () => showTab(t) }, t.name));
  }
  if (tabs.length === 1 && ['csv', 'tsv', 'html'].includes(ctx.sub)) tabBar.classList.add('single');

  // zoom awal: tampilkan lebih banyak kolom di layar sempit
  const first = layoutFor(tabs[0]);
  const vwid = ctx.host.clientWidth || 360;
  let usedW = 0;
  try {
    const ref = first.ws['!ref'] ? XLSX.utils.decode_range(first.ws['!ref']) : null;
    usedW = ref ? first.colX[Math.min(first.nC, ref.e.c + 1)] : 0;
  } catch (e) { usedW = 0; }
  zoom = usedW ? clamp((vwid - HW) / usedW, 0.75, 1) : 1;
  const activeIdx = wb.Workbook && wb.Workbook.WBView && wb.Workbook.WBView[0] ? wb.Workbook.WBView[0].activeTab : 0;
  showTab(tabs.find((t) => t.i === activeIdx) || tabs[0]);
  await nextFrame();
  draw(true);

  // ------------------------------------------------ cari
  function runSearch(q) {
    hits = [];
    hitSet = new Set();
    hitIdx = -1;
    const ql = q.toLowerCase();
    for (const t of tabs) {
      const ws = wb.Sheets[t.name];
      if (!ws) continue;
      const list = [];
      for (const k in ws) {
        if (k.charCodeAt(0) === 33) continue;
        const cell = ws[k];
        const txt = cellText(cell).toLowerCase();
        if (txt.includes(ql)) {
          const p = XLSX.utils.decode_cell(k);
          list.push({ t, r: p.r, c: p.c, k: t.i + ':' + p.r + ',' + p.c });
        }
        if (hits.length + list.length > 50000) break;
      }
      list.sort((a, b) => a.r - b.r || a.c - b.c);
      hits.push(...list);
    }
    hits.forEach((x) => hitSet.add(x.k));
    if (hits.length) {
      // mulai dari lembar aktif
      const startI = hits.findIndex((x) => x.t === cur.tab);
      hitIdx = startI >= 0 ? startI : 0;
      focusHit();
    } else draw(true);
    return { index: hits.length ? hitIdx + 1 : 0, total: hits.length };
  }
  function focusHit() {
    const x = hits[hitIdx];
    if (!x) return;
    if (x.t !== cur.tab) showTab(x.t);
    select(x.r, x.c, true);
  }

  return {
    search: {
      run: runSearch,
      next(d) {
        if (!hits.length) return { index: 0, total: 0 };
        hitIdx = (hitIdx + d + hits.length) % hits.length;
        focusHit();
        return { index: hitIdx + 1, total: hits.length };
      },
      clear() { hits = []; hitSet = new Set(); hitIdx = -1; if (cur) draw(true); },
    },
    zoomBy: (f) => setZoom(zoom * f),
    fit: () => setZoom(1),
    gotoLabel: 'Ke sel…',
    async goto() {
      const v = await ctx.dialog({ title: 'Ke sel', body: 'Tulis alamat sel, misalnya B12', input: { value: addr(sel.r, sel.c) }, ok: 'Buka' });
      if (v) gotoRef(v.trim());
    },
    info() {
      const out = [['Jumlah lembar', names.length]];
      if (cur && cur.ws['!ref']) out.push(['Rentang data (lembar ini)', cur.ws['!ref']]);
      return out;
    },
    onResize: () => draw(true),
    dispose() { if (raf) cancelAnimationFrame(raf); },
  };
}
