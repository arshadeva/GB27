// Inti UI: router layar, modal, toast, komponen umum.
import { icon } from '../icons.js';
import { crestSVG, flagSVG, NATIONS } from '../crest.js';
import { esc, ratingColor, fmtMoney, matchRatingColor } from '../util.js';
import { POS_GROUP } from '../db.js';
import { click } from '../audio.js';

const root = () => document.getElementById('ui');
let handlers = {};
let current = null;
const backStack = [];
export const G = { settings: null, state: null, slot: -1 };

export function show(html, h = {}, opts = {}) {
  if (current && current.onLeave) current.onLeave();
  handlers = h;
  current = opts;
  root().innerHTML = html;
  root().style.pointerEvents = '';
  if (opts.mount) opts.mount(root());
}
export function setHandlers(h) { handlers = { ...handlers, ...h }; }
export function hideUI() { root().innerHTML = ''; current = null; handlers = {}; }
export function setBack(fn) { current = current || {}; current.back = fn; }
export function onBack() {
  const m = document.getElementById('modal');
  if (m.classList.contains('show')) { if (modalOnClose) modalOnClose(); closeModal(); return true; }
  if (window.__match && window.__match.phase !== 'end') { window.__match.togglePause(); return true; }
  if (current && current.back) { current.back(); return true; }
  return false;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const inModal = !!el.closest('#modal');
  const h = inModal ? modalHandlers : handlers;
  const fn = h[el.dataset.act];
  if (fn) { click(); fn(el.dataset, el, e); }
});

// ---- modal ----
let modalHandlers = {}, modalOnClose = null;
export function modal(title, body, buttons = [], h = {}, opts = {}) {
  const m = document.getElementById('modal');
  modalHandlers = { _close: () => { if (modalOnClose) modalOnClose(); closeModal(); }, ...h };
  modalOnClose = opts.onClose || null;
  const btns = buttons.map((b) => `<button class="btn ${b.cls || ''}" data-act="${b.act}" ${b.data || ''}>${b.icon ? icon(b.icon, 16) : ''}${b.label}</button>`).join('');
  m.innerHTML = `<div class="mbox ${opts.wide ? 'wide' : ''}"><div class="mhead">${opts.icon ? icon(opts.icon, 20) : ''}<h2>${title}</h2>${opts.noClose ? '' : `<div class="iconbtn" data-act="_close">${icon('close', 18)}</div>`}</div><div class="mbody">${body}</div>${btns ? `<div class="mfoot">${btns}</div>` : ''}</div>`;
  m.classList.add('show');
  if (opts.mount) opts.mount(m);
}
export function closeModal() { const m = document.getElementById('modal'); m.classList.remove('show'); m.innerHTML = ''; modalHandlers = {}; modalOnClose = null; }
export function confirmBox(title, text, okLabel, onOk, danger = false) {
  modal(title, `<p style="margin:0;line-height:1.5">${text}</p>`, [{ label: 'Batal', act: '_close' }, { label: okLabel, act: 'ok', cls: danger ? 'danger' : 'primary' }], { ok: () => { closeModal(); onOk(); } });
}

let toastT = 0;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ---- komponen ----
export const crest = (club, s = 28) => crestSVG(club, s);
export const flag = (nat, w = 20) => flagSVG(nat, w);
export const natName = (n) => NATIONS[n] || n;
export function ovrBadge(v) { return `<span class="ovr" style="background:${ratingColor(v)}">${v}</span>`; }
export function rtBadge(v) { return v ? `<span class="ovr" style="background:${matchRatingColor(v)}">${v.toFixed(1)}</span>` : `<span class="ovr" style="background:#3a4366;color:#aab">-</span>`; }
export function posBadge(p) { return `<span class="pos ${POS_GROUP[p] || ''}">${p}</span>`; }
export function topBar(title, opts = {}) {
  return `<div class="top">${opts.back !== false ? `<div class="iconbtn" data-act="${opts.backAct || 'back'}">${icon('back', 20)}</div>` : ''}
    ${opts.logo ? `<div class="logo">GB<span>27</span></div>` : `<div class="ttl" style="font-size:17px;white-space:nowrap">${title}</div>`}
    ${opts.tabs ? `<div class="tabs">${opts.tabs}</div>` : '<div class="grow"></div>'}
    ${opts.right || ''}</div>`;
}
export function tabsHTML(list, on, act = 'tab') {
  return list.map(([k, label, ic]) => `<button class="tab ${k === on ? 'on' : ''}" data-act="${act}" data-k="${k}">${ic ? icon(ic, 15) : ''}${label}</button>`).join('');
}
export function playerRow(p, club, extra = '', act = '', data = '') {
  return `<div class="li" ${act ? `data-act="${act}"` : ''} ${data}>${ovrBadge(p.ovr)}${posBadge(p.pos)}<div class="nm">${esc(p.n)}<div class="sub">${flag(p.nat, 14)} ${club ? esc(club.name) + ' · ' : ''}${p.age} th</div></div>${extra}</div>`;
}
export function tableHTML(state, rows, highlight, compact = false) {
  const C = state.clubs;
  return `<table class="tbl"><thead><tr><th>#</th><th class="l" style="text-align:left">Klub</th><th>M</th>${compact ? '' : '<th>M</th><th>S</th><th>K</th>'}<th>SG</th><th>Poin</th>${compact ? '' : '<th>Form</th>'}</tr></thead><tbody>` +
    rows.map((r, i) => `<tr class="${r.id === highlight ? 'me' : ''}"><td>${i + 1}</td><td class="l"><div class="cl">${crest(C[r.id], 18)}${esc(compact ? C[r.id].short : C[r.id].name)}</div></td><td>${r.p}</td>${compact ? '' : `<td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>`}<td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td><b>${r.pts}</b></td>${compact ? '' : `<td><span class="form">${r.form.slice(-5).map((f) => `<i class="${f}">${f}</i>`).join('')}</span></td>`}</tr>`).join('') +
    `</tbody></table>`;
}
export function newsHTML(state, items, max = 40) {
  if (!items.length) return `<div class="empty">Belum ada berita.</div>`;
  return items.slice(0, max).map((n) => `<div class="news ${n.k}">${n.c && state.clubs[n.c] ? crest(state.clubs[n.c], 30) : icon('news', 26)}<div><h4>${esc(n.t)}</h4><p>${esc(n.b)}</p><div class="nd">Pekan ${n.w + 1} · ${n.y}/${String((n.y + 1) % 100).padStart(2, '0')} · ${n.k}</div></div></div>`).join('');
}
export function money(v) { return fmtMoney(v); }
export function selector(id, label, value) {
  return `<div class="field"><label>${label}</label><div class="sel"><div class="iconbtn" data-act="sel" data-id="${id}" data-d="-1">${icon('arrowL', 16)}</div><div class="val">${value}</div><div class="iconbtn" data-act="sel" data-id="${id}" data-d="1">${icon('arrowR', 16)}</div></div></div>`;
}
