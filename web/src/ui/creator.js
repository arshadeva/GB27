// Pembuat pemain (Karier Pemain) dengan pratinjau 3D.
import * as THREE from 'three';
import { show, G, toast, flag, natName, modal } from './ui.js';
import { icon } from '../icons.js';
import { NATIONS } from '../crest.js';
import { Crowd, CELEBRATIONS } from '../gfx/rig.js';
import { setScene } from '../gfx/engine.js';
import { SKIN, HAIR_COLORS, HAIR_STYLES, POS_NAME, makePlayer, genAttrs, playerValue, playerWage } from '../db.js';
import { LEAGUES } from '../data/leagues.js';
import { esc, clamp } from '../util.js';
import { newState, saveGame } from '../app.js';
import { addPlayer, addNews, seasonLabel } from '../season.js';

const NAT_LIST = Object.keys(NATIONS).sort((a, b) => NATIONS[a].localeCompare(NATIONS[b]));
const POS_LIST = ['ST', 'LW', 'RW', 'CAM', 'CM', 'CDM', 'LB', 'RB', 'CB', 'GK'];
const BOOTS = ['#111111', '#ffffff', '#ff6b00', '#c6ff00', '#00e0ff', '#ff2d6f', '#ffd23f', '#7d2cff'];
const FACES = [['Oval', 1], ['Bulat', 1.06], ['Lonjong', 0.95]];

let cr = null;
let preview = null;

class Preview {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1130);
    this.camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 50);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334466, 1.8));
    const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(2, 4, 3); this.scene.add(d);
    const rim = new THREE.DirectionalLight(0x00e0ff, 1.0); rim.position.set(-3, 2, -2); this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshBasicMaterial({ color: 0x1a2a6c }));
    floor.rotation.x = -Math.PI / 2; this.scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.16, 48), new THREE.MeshBasicMaterial({ color: 0xc6ff00 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005; this.scene.add(ring);
    this.crowd = new Crowd(this.scene, 1);
    this.rig = this.crowd.add({});
    this.rot = 0.5; this.t = 0; this.cel = null; this.celT = 0;
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const cx = w > h ? 0.75 : 0;
    this.camera.position.set(cx, 1.15, 4.2);
    this.camera.lookAt(cx, 0.98, 0);
  }
  setLook(L) { this.rig.setLook(L); }
  playCel(c) { this.cel = c; this.celT = 0; }
  update(dt) {
    this.t += dt;
    if (!this.drag) this.rot += dt * 0.35;
    this.rig.place(0, 0, this.rot);
    let cel = null;
    if (this.cel) { this.celT += dt; cel = this.cel; if (this.celT > 3.2) this.cel = null; }
    this.rig.animate(dt, { speed: 0, celebrate: cel, celebT: this.celT });
    this.crowd.update();
  }
  dispose() { this.crowd.dispose(this.scene); }
}

function lookOf(c) {
  return {
    shirt: '#c6ff00', shorts: '#111111', socks: '#c6ff00', boots: c.boots, skin: SKIN[c.skin], hairColor: c.hairColor, hairStyle: c.hairStyle,
    beard: c.beard, face: c.face, height: c.h / 100, build: clamp(0.92 + (c.w - (c.h - 105)) * 0.012, 0.88, 1.15), gloves: c.pos === 'GK' ? '#d6ff3b' : null,
  };
}

export function creatorScreen(slot) {
  cr = {
    slot, first: '', last: '', nat: 'IDN', lg: 4, pos: 'ST', foot: 'R', h: 178, w: 72, skin: 2, hairStyle: 0, hairColor: HAIR_COLORS[0], beard: 0,
    face: 0, boots: BOOTS[2], cel: 'run_arms', num: 10, tab: 'id',
  };
  preview = new Preview();
  setScene(preview);
  preview.setLook(lookOf(cr));
  render();
}

function render() {
  const c = cr;
  const tabs = [['id', 'Identitas'], ['pos', 'Posisi'], ['fis', 'Fisik'], ['look', 'Penampilan'], ['cel', 'Selebrasi']];
  const sw = (key, cols) => `<div class="swatches">${cols.map((col, i) => `<div class="sw ${(key === 'skin' ? c.skin === i : c[key] === col) ? 'on' : ''}" style="background:${col}" data-act="sw" data-k="${key}" data-v="${key === 'skin' ? i : col}"></div>`).join('')}</div>`;
  const opts = (key, list) => `<div class="opts">${list.map(([v, l]) => `<button class="opt ${String(c[key]) === String(v) ? 'on' : ''}" data-act="opt" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
  let body = '';
  if (c.tab === 'id') {
    body = `<div class="grid2"><div class="field"><label>Nama Depan</label><input class="txt" id="fn" maxlength="14" value="${esc(c.first)}" placeholder="mis. Oscar"></div>
      <div class="field"><label>Nama Belakang</label><input class="txt" id="ln" maxlength="16" value="${esc(c.last)}" placeholder="mis. Mandala"></div></div>
      <div class="field"><label>Negara</label><div class="sel"><div class="iconbtn" data-act="nat" data-d="-1">${icon('arrowL', 16)}</div><div class="val">${flag(c.nat, 18)} ${natName(c.nat)}</div><div class="iconbtn" data-act="nat" data-d="1">${icon('arrowR', 16)}</div></div></div>
      <div class="field"><label>Liga Awal (mulai dari klub terkecil)</label><div class="opts">${LEAGUES.map((L, i) => `<button class="opt ${c.lg === i ? 'on' : ''}" data-act="opt" data-k="lg" data-v="${i}">${flag(L.nat, 14)} ${esc(L.name)}</button>`).join('')}</div></div>
      <div class="field"><label>Nomor Punggung</label><div class="sel" style="max-width:200px"><div class="iconbtn" data-act="num" data-d="-1">${icon('minus', 16)}</div><div class="val">${c.num}</div><div class="iconbtn" data-act="num" data-d="1">${icon('plus', 16)}</div></div></div>`;
  } else if (c.tab === 'pos') {
    body = `<div class="field"><label>Posisi</label>${opts('pos', POS_LIST.map((p) => [p, `${p} · ${POS_NAME[p]}`]))}</div>
      <div class="field"><label>Kaki Dominan</label>${opts('foot', [['R', 'Kanan'], ['L', 'Kiri']])}</div>
      <div class="panel small mut">Kamu mulai di usia 17 tahun dari klub dengan rating terendah di liga pilihanmu. Kembangkan kemampuan lewat latihan, pertandingan, dan gym.</div>`;
  } else if (c.tab === 'fis') {
    body = `<div class="grid2"><div class="field"><label>Tinggi Badan (TB)</label><div class="sel"><div class="iconbtn" data-act="h" data-d="-1">${icon('minus', 16)}</div><div class="val">${c.h} cm</div><div class="iconbtn" data-act="h" data-d="1">${icon('plus', 16)}</div></div></div>
      <div class="field"><label>Berat Badan (BB)</label><div class="sel"><div class="iconbtn" data-act="w" data-d="-1">${icon('minus', 16)}</div><div class="val">${c.w} kg</div><div class="iconbtn" data-act="w" data-d="1">${icon('plus', 16)}</div></div></div></div>
      <div class="field"><label>Warna Kulit</label>${sw('skin', SKIN)}</div>
      <div class="panel small mut">Pemain tinggi unggul duel udara & fisik. Pemain ringan lebih lincah dan cepat.</div>`;
  } else if (c.tab === 'look') {
    body = `<div class="field"><label>Gaya Rambut</label>${opts('hairStyle', HAIR_STYLES.map((n, i) => [i, n]))}</div>
      <div class="field"><label>Warna Rambut</label>${sw('hairColor', HAIR_COLORS)}</div>
      <div class="grid2"><div class="field"><label>Bentuk Wajah</label>${opts('face', FACES.map((f, i) => [i, f[0]]))}</div>
      <div class="field"><label>Jenggot</label>${opts('beard', [[0, 'Tidak'], [1, 'Ada']])}</div></div>
      <div class="field"><label>Warna Sepatu</label>${sw('boots', BOOTS)}</div>`;
  } else {
    body = `<div class="field"><label>Selebrasi Gol</label><div class="opts">${CELEBRATIONS.map(([k, n]) => `<button class="opt ${c.cel === k ? 'on' : ''}" data-act="cel" data-v="${k}">${n}</button>`).join('')}</div></div>
      <button class="btn cyan" data-act="trycel">${icon('play', 16)} Coba Selebrasi</button>`;
  }
  show(`<div class="scr clear"><div class="creator">
    <div class="left" id="cleft" style="pointer-events:auto;touch-action:none"><div class="tag"><div class="ttl" style="font-size:22px">${esc((c.first + ' ' + c.last).trim() || 'Pemain Baru')}</div><div class="small mut">${flag(c.nat, 16)} ${natName(c.nat)} · ${c.pos} · ${c.h} cm · #${c.num}</div><div class="small mut" style="margin-top:4px">Geser untuk memutar</div></div></div>
    <div class="right">
      <div class="top" style="background:none;border:0"><div class="iconbtn" data-act="back">${icon('back', 20)}</div><div class="ttl" style="font-size:17px">Buat Pemain</div><div class="grow"></div><button class="btn primary" data-act="start">${icon('check', 16)} Mulai Karier</button></div>
      <div class="ctabs">${tabs.map(([k, l]) => `<button class="tab ${c.tab === k ? 'on' : ''}" data-act="tab" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="cbody">${body}</div>
    </div></div></div>`, {
    back: () => { setScene(null); window.__nav.home(); },
    tab: (d) => { readInputs(); c.tab = d.k; render(); },
    opt: (d) => { readInputs(); c[d.k] = isNaN(+d.v) ? d.v : +d.v; if (d.k === 'pos') c.num = { GK: 1, CB: 4, LB: 3, RB: 2, CDM: 6, CM: 8, CAM: 10, LW: 11, RW: 7, ST: 9 }[c.pos]; upd(); },
    sw: (d) => { c[d.k] = d.k === 'skin' ? +d.v : d.v; upd(); },
    nat: (d) => { readInputs(); const i = NAT_LIST.indexOf(c.nat); c.nat = NAT_LIST[(i + +d.d + NAT_LIST.length) % NAT_LIST.length]; render(); },
    num: (d) => { c.num = clamp(c.num + +d.d, 1, 99); upd(); },
    h: (d) => { c.h = clamp(c.h + +d.d * 2, 160, 204); upd(); },
    w: (d) => { c.w = clamp(c.w + +d.d * 2, 55, 100); upd(); },
    cel: (d) => { c.cel = d.v; preview.playCel(c.cel); render(); },
    trycel: () => preview.playCel(c.cel),
    start: () => { readInputs(); startCareer(); },
  }, { back: () => { setScene(null); window.__nav.home(); }, mount: mountDrag });
  function upd() { preview.setLook(lookOf(c)); render(); }
}

function mountDrag(root) {
  const el = root.querySelector('#cleft');
  if (!el) return;
  let lx = null;
  el.addEventListener('pointerdown', (e) => { lx = e.clientX; preview.drag = true; el.setPointerCapture?.(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (lx === null) return; preview.rot += (e.clientX - lx) * 0.012; lx = e.clientX; });
  const up = () => { lx = null; preview.drag = false; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}

function readInputs() {
  const fn = document.getElementById('fn'), ln = document.getElementById('ln');
  if (fn) cr.first = fn.value.replace(/[<>]/g, '').trim();
  if (ln) cr.last = ln.value.replace(/[<>]/g, '').trim();
}

function startCareer() {
  const c = cr;
  if (!c.first && !c.last) { toast('Isi nama pemain dulu'); c.tab = 'id'; render(); return; }
  const state = newState('player');
  const L = state.leagues[c.lg];
  const smallest = L.clubIds.map((id) => state.clubs[id]).sort((a, b) => a.rating - b.rating)[0];
  const ovr = clamp(smallest.rating - 7, 48, 64);
  const r = Math.random;
  const name = (c.first + ' ' + c.last).trim();
  // nomor punggung bebas
  const used = new Set(state.players.filter((p) => p.club === smallest.id).map((p) => p.num));
  let num = c.num; while (used.has(num)) num = num >= 99 ? 2 : num + 1;
  const p = makePlayer({
    id: -1, n: name, nat: c.nat, pos: c.pos, age: 17, a: genAttrs(ovr, c.pos, r), pot: 86 + Math.floor(r() * 8), club: smallest.id, num,
    foot: c.foot, h: c.h, w: c.w, skin: c.skin, hair: c.hairStyle, hc: c.hairColor, beard: c.beard,
  });
  // tinggi/berat memengaruhi atribut
  const tall = (c.h - 178) / 10, heavy = (c.w - (c.h - 105)) / 10;
  p.a[5] = clamp(p.a[5] + tall * 2 + heavy * 2, 25, 99);
  p.a[0] = clamp(p.a[0] - tall * 1.5 - Math.max(0, heavy) * 2, 25, 99);
  p.a[3] = clamp(p.a[3] - tall * 1.2, 25, 99);
  p.boots = c.boots; p.face = c.face; p.user = true;
  p.val = playerValue(p.ovr, p.age); p.wage = Math.round(playerWage(p.ovr, p.age, smallest.lg) * 0.6);
  addPlayer(state, p);
  p.ovr = Math.round(p.ovr);
  state.career = {
    pid: p.id, clubId: smallest.id, money: 500, energy: 100, morale: 70, fame: 0, trust: 35, cel: c.cel, ev: 0, role: 'bench',
    car: null, history: [], trophies: [], offers: [], wage: p.wage, years: 3, totals: { ap: 0, g: 0, as: 0 }, casual: { shirt: '#2b6cff', pants: '#1a1a2e' }, face: c.face, boots: c.boots,
    log: [],
  };
  addNews(state, `${name} resmi debut profesional di ${smallest.name}`, `Pemain muda asal ${natName(c.nat)} berusia 17 tahun menandatangani kontrak pertamanya bersama ${smallest.name} untuk musim ${seasonLabel(state)}.`, 'karier', smallest.id);
  G.state = state; G.slot = c.slot;
  saveGame();
  setScene(null);
  window.__nav.openCareer(true);
}
