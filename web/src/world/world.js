// Kota open world untuk Karier Pemain: jalan kaki, naik mobil, makan, gym, barbershop, toko, dealer, latihan & stadion.
import * as THREE from 'three';
import { mergeGeometries as mg } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Crowd } from '../gfx/rig.js';
import { setScene, engine, skyTexture } from '../gfx/engine.js';
import { Controls } from '../input.js';
import { icon } from '../icons.js';
import { G, show, modal, closeModal, toast, crest } from '../ui/ui.js';
import { saveGame } from '../app.js';
import { SKIN, HAIR_COLORS, HAIR_STYLES, ATTR_FIELD_LONG, ATTR_GK_LONG, refreshPlayer } from '../db.js';
import { clamp, lerp, angDiff, esc, mulberry32, fmtMoney } from '../util.js';
import { playerHub, trainingModal, preMatch, curEvent, doEvent } from '../ui/career.js';
import { chime, unlockAudio } from '../audio.js';

const mergeGeometries = (arr) => mg(arr.map((g) => (g.index ? g.toNonIndexed() : g)));

const N = 5, CELL = 46, RW = 12, B = CELL - RW; // blok 34 m, jalan 12 m
const HALF = (N * CELL + RW) / 2; // 121
const rc = (i) => -HALF + RW / 2 + i * CELL; // pusat jalan
const bc = (j) => rc(j) + CELL / 2; // pusat blok

const PLACES = [
  { id: 'home', name: 'APARTEMEN', label: 'Apartemen (Rumah)', icon: 'home', b: [1, 2], q: [1, 1], w: 11, d: 10, h: 24, col: '#d9d2c3', sc: '#2b6cff' },
  { id: 'warung', name: 'WARUNG MAKAN', label: 'Warung Makan', icon: 'food', b: [2, 1], q: [-1, 1], w: 9, d: 8, h: 5, col: '#e8b86b', sc: '#ff6b00' },
  { id: 'resto', name: 'RESTO BINTANG', label: 'Resto Bintang', icon: 'star', b: [3, 2], q: [-1, 1], w: 11, d: 10, h: 8, col: '#cfc6e6', sc: '#7d2cff' },
  { id: 'gym', name: 'GYM OTOT', label: 'Gym Otot', icon: 'gym', b: [2, 3], q: [1, -1], w: 12, d: 10, h: 7, col: '#9aa4b5', sc: '#ff2d6f' },
  { id: 'barber', name: 'BARBERSHOP', label: 'Barbershop Kece', icon: 'scissors', b: [1, 1], q: [1, 1], w: 8, d: 8, h: 6, col: '#f0e0d0', sc: '#00a3b7' },
  { id: 'fashion', name: 'FASHION & SEPATU', label: 'Toko Fashion & Sepatu', icon: 'shirt', b: [3, 1], q: [-1, 1], w: 11, d: 9, h: 8, col: '#f2f2f2', sc: '#e0266a' },
  { id: 'dealer', name: 'DEALER MOBIL', label: 'Dealer Mobil', icon: 'car', b: [3, 3], q: [-1, -1], w: 13, d: 11, h: 7, col: '#cfd8e3', sc: '#13a463' },
  { id: 'cinema', name: 'BIOSKOP 27', label: 'Bioskop 27', icon: 'camera', b: [1, 3], q: [1, -1], w: 12, d: 11, h: 10, col: '#5a4f6f', sc: '#d9a400' },
  { id: 'train', name: 'LAPANGAN LATIHAN', label: 'Lapangan Latihan', icon: 'cone', b: [0, 4], special: true, sc: '#1a8f3c' },
  { id: 'stadium', name: 'STADION', label: 'Stadion', icon: 'stadium', b: [4, 0], special: true, sc: '#0a0f20' },
];
const PARK = [2, 2];

export const CARS = [
  ['Citi Hatch', 6000, '#ff7a1a', 16, 1], ['Sedan Turbo', 35000, '#2b6cff', 20, 1.05], ['SUV Gagah', 80000, '#2a2f3a', 19, 1.15],
  ['Sport GT', 250000, '#ff2d6f', 26, 1], ['Hyper X', 1200000, '#c6ff00', 32, 0.98],
];
const BOOTS = ['#111111', '#ffffff', '#ff6b00', '#c6ff00', '#00e0ff', '#ff2d6f', '#ffd23f', '#7d2cff'];
const SHIRTS = ['#2b6cff', '#ffffff', '#111111', '#ff2d6f', '#1fd17c', '#ffd23f', '#7d2cff', '#ff6b00'];
const PANTS = ['#1a1a2e', '#3b5b8c', '#d8c8a8', '#111111', '#6b6b6b'];

let W = null;
export function openWorld() {
  unlockAudio();
  W = new World();
  show('', {}, { back: () => W && W.exit() });
  setScene(W);
}

function canvasTex(cv, repeat) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = Math.min(4, engine.renderer.capabilities.getMaxAnisotropy());
  return t;
}

function boxGeo(x, y, z, w, h, d, color, win) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y + h / 2, z);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ny = Math.abs(n.getY(i));
    if (!win || ny > 0.5) { uv.setXY(i, 0.02, 0.02); continue; }
    const side = Math.abs(n.getX(i)) > 0.5 ? d : w;
    uv.setXY(i, uv.getX(i) * side / 6, uv.getY(i) * h / 6);
  }
  const c = new THREE.Color(color);
  const cols = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < cols.length; i += 3) { cols[i] = c.r; cols[i + 1] = c.g; cols[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}
function colorize(g, color) {
  const c = new THREE.Color(color);
  const cols = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < cols.length; i += 3) { cols[i] = c.r; cols[i + 1] = c.g; cols[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(0.02), 2));
  else { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02, 0.02); }
  return g;
}

function carGeo() {
  const parts = [
    boxGeo(0, 0.32, 0, 1.9, 0.62, 4.2, '#ffffff', false),
    boxGeo(0, 0.94, -0.25, 1.66, 0.58, 2.2, '#3a4250', false),
    boxGeo(0, 0.6, 2.1, 1.5, 0.18, 0.04, '#fff4b0', false),
    boxGeo(0, 0.6, -2.1, 1.5, 0.16, 0.04, '#ff3b3b', false),
  ];
  for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) parts.push(boxGeo(x, 0, z, 0.32, 0.66, 0.66, '#141414', false));
  return mergeGeometries(parts);
}

function signTex(text, bg) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const x = cv.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 96);
  x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 6; x.strokeRect(5, 5, 502, 86);
  x.fillStyle = '#ffffff'; x.font = 'bold 52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = 52; while (x.measureText(text).width > 470 && fs > 20) { fs -= 4; x.font = `bold ${fs}px sans-serif`; }
  x.fillText(text, 256, 50);
  return canvasTex(cv);
}

class World {
  constructor() {
    const s = G.state, c = s.career;
    this.s = s; this.c = c; this.p = s.players[c.pid];
    this.club = s.clubs[c.clubId];
    this.scene = new THREE.Scene();
    this.scene.background = skyTexture('#5aa7ff', '#cfe6ff');
    this.scene.fog = new THREE.Fog(0xcfe6ff, 70, 175);
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 240);
    this.scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x56604a, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.5); sun.position.set(60, 100, 30); this.scene.add(sun);
    this.cols = []; // AABB {x0,x1,z0,z1,h}
    this.buildCity();
    this.buildPeople();
    this.buildTraffic();
    this.buildHUD();
    this.yaw = 0.3; this.pitch = 0.32; this.camDist = 5.6;
    this.t = 0; this.mmT = 0;
    this.inCar = false;
    const home = this.places.home;
    this.px = home.mx + home.nx * 2.5; this.pz = home.mz + home.nz * 2.5; this.face = Math.atan2(home.nx, home.nz);
    this.yaw = this.face;
    this.speed = 0;
    this.spawnCar(home);
    this.refreshHUD();
    window.__world = this;
  }

  // ---------- kota ----------
  buildCity() {
    const r = mulberry32(2727);
    // tanah + jalan (satu tekstur kanvas)
    const S = 1024, k = S / (HALF * 2);
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x = cv.getContext('2d');
    const X = (v) => (v + HALF) * k;
    x.fillStyle = '#3c4047'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cx = bc(i), cz = bc(j);
      x.fillStyle = '#a3a7ad'; x.fillRect(X(cx - B / 2), X(cz - B / 2), B * k, B * k);
      const special = (i === PARK[0] && j === PARK[1]) || (i === 0 && j === 4) || (i === 4 && j === 0);
      x.fillStyle = special ? '#4f9a3c' : '#bdb6a8';
      x.fillRect(X(cx - B / 2 + 2.5), X(cz - B / 2 + 2.5), (B - 5) * k, (B - 5) * k);
      if (i === 0 && j === 4) { // lapangan latihan
        x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2;
        x.strokeRect(X(cx - 12), X(cz - 9), 24 * k, 18 * k);
        x.beginPath(); x.moveTo(X(cx), X(cz - 9)); x.lineTo(X(cx), X(cz + 9)); x.stroke();
        x.beginPath(); x.arc(X(cx), X(cz), 3 * k, 0, Math.PI * 2); x.stroke();
      }
    }
    // marka jalan
    x.strokeStyle = '#e9e3c9'; x.lineWidth = 2; x.setLineDash([3 * k, 3 * k]);
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < N; j++) {
        const a = bc(j) - B / 2 - 0.5, b2 = bc(j) + B / 2 + 0.5;
        x.beginPath(); x.moveTo(X(rc(i)), X(a)); x.lineTo(X(rc(i)), X(b2)); x.stroke();
        x.beginPath(); x.moveTo(X(a), X(rc(i))); x.lineTo(X(b2), X(rc(i))); x.stroke();
      }
    }
    x.setLineDash([]);
    // zebra cross
    x.fillStyle = 'rgba(240,240,240,.85)';
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const cx = rc(i), cz = rc(j);
      for (let s = -4.5; s <= 4.5; s += 1.5) {
        x.fillRect(X(cx + s - 0.4), X(cz - RW / 2 - 2.2), 0.8 * k, 1.8 * k);
        x.fillRect(X(cx + s - 0.4), X(cz + RW / 2 + 0.4), 0.8 * k, 1.8 * k);
        x.fillRect(X(cx - RW / 2 - 2.2), X(cz + s - 0.4), 1.8 * k, 0.8 * k);
        x.fillRect(X(cx + RW / 2 + 0.4), X(cz + s - 0.4), 1.8 * k, 0.8 * k);
      }
    }
    this.mapCanvas = document.createElement('canvas'); this.mapCanvas.width = this.mapCanvas.height = 256;
    this.mapCanvas.getContext('2d').drawImage(cv, 0, 0, 256, 256);
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.MeshLambertMaterial({ map: canvasTex(cv) }));
    gm.rotation.x = -Math.PI / 2; this.scene.add(gm);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x5c8f45 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.03; this.scene.add(outer);

    // tekstur jendela
    const wc = document.createElement('canvas'); wc.width = wc.height = 64;
    const wx = wc.getContext('2d');
    wx.fillStyle = '#ffffff'; wx.fillRect(0, 0, 64, 64);
    wx.fillStyle = '#5b6f8a';
    for (const a of [6, 38]) for (const b2 of [8, 40]) wx.fillRect(a, b2, 20, 16);
    wx.fillStyle = 'rgba(255,255,255,.35)'; for (const a of [6, 38]) for (const b2 of [8, 40]) wx.fillRect(a, b2, 20, 4);
    const winTex = canvasTex(wc, true);

    const geos = [];
    const PAL = ['#e6dccb', '#c9d3dd', '#d9c2a7', '#b8c4b0', '#e8e8e8', '#c7b8d6', '#d6b8b0', '#a9b8c9', '#efe2c2'];
    const addB = (cx, cz, w, d, h, col, win = true) => {
      geos.push(boxGeo(cx, 0, cz, w, h, d, col, win));
      if (h > 5 && win) geos.push(boxGeo(cx, h, cz, w * 0.6, 1.2, d * 0.6, '#8a8f98', false)); // ruang mesin atap
      this.cols.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h });
    };
    // tempat
    this.places = {};
    const signs = [];
    for (const P of PLACES) {
      if (P.special) continue;
      const cx = bc(P.b[0]) + P.q[0] * 7.25, cz = bc(P.b[1]) + P.q[1] * 7.25;
      addB(cx, cz, P.w, P.d, P.h, P.col, true);
      const nz = P.q[1];
      geos.push(boxGeo(cx, 0, cz + nz * (P.d / 2 + 0.05), 2.4, 2.7, 0.3, '#2a2f3a', false)); // pintu
      geos.push(boxGeo(cx, 2.9, cz + nz * (P.d / 2 + 0.8), Math.min(P.w - 1, 8), 0.2, 1.6, P.sc, false)); // kanopi
      const sh = Math.min(P.h - 0.9, 4.3);
      signs.push({ text: P.name, bg: P.sc, x: cx, y: sh, z: cz + nz * (P.d / 2 + 0.08), w: Math.min(P.w - 1, 8), ry: nz > 0 ? 0 : Math.PI });
      this.places[P.id] = { ...P, mx: cx, mz: cz + nz * (P.d / 2 + 2.2), nx: 0, nz };
    }
    // lapangan latihan
    {
      const cx = bc(0), cz = bc(4);
      for (const s of [-1, 1]) {
        geos.push(boxGeo(cx + s * 12, 0, cz - 1.5, 0.15, 2.2, 0.15, '#ffffff', false), boxGeo(cx + s * 12, 0, cz + 1.5, 0.15, 2.2, 0.15, '#ffffff', false), boxGeo(cx + s * 12, 2.1, cz, 0.15, 0.15, 3.15, '#ffffff', false));
      }
      addB(cx - 9, cz - 13, 9, 4, 4, '#e8eef5', true);
      geos.push(boxGeo(cx - 4, 0, cz - 15.2, 0.4, 3.2, 0.4, this.club.c1, false), boxGeo(cx + 4, 0, cz - 15.2, 0.4, 3.2, 0.4, this.club.c1, false));
      signs.push({ text: 'LAPANGAN LATIHAN', bg: '#1a8f3c', x: cx, y: 3.2, z: cz - 15.2, w: 8, ry: Math.PI });
      this.places.train = { ...PLACES.find((q) => q.id === 'train'), mx: cx, mz: cz - 16.6, nx: 0, nz: -1 };
    }
    // stadion klub
    {
      const cx = bc(4), cz = bc(0), c1 = this.club.c1, c2 = this.club.c2;
      addB(cx, cz - 13, 30, 5, 10, c1, false); addB(cx, cz + 13, 30, 5, 10, c1, false);
      addB(cx - 13.5, cz, 4, 21, 8, c2, false); addB(cx + 13.5, cz, 4, 21, 8, c2, false);
      geos.push(boxGeo(cx, 10, cz - 13, 31, 0.5, 7, '#dfe4ea', false), boxGeo(cx, 10, cz + 13, 31, 0.5, 7, '#dfe4ea', false));
      for (const [a, b2] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) geos.push(boxGeo(cx + a, 0, cz + b2, 0.6, 18, 0.6, '#9aa3ad', false), boxGeo(cx + a, 18, cz + b2, 2.4, 1.2, 0.6, '#ffffee', false));
      const pitch = new THREE.Mesh(new THREE.PlaneGeometry(23, 21), new THREE.MeshLambertMaterial({ color: 0x3f9a40 }));
      pitch.rotation.x = -Math.PI / 2; pitch.position.set(cx, 0.02, cz); this.scene.add(pitch);
      signs.push({ text: this.club.stadium.toUpperCase(), bg: '#0a0f20', x: cx - 15.6, y: 6.2, z: cz, w: 14, ry: -Math.PI / 2 });
      this.places.stadium = { ...PLACES.find((q) => q.id === 'stadium'), label: this.club.stadium, mx: cx - 17.6, mz: cz, nx: -1, nz: 0 };
    }
    // gedung umum
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if ((i === PARK[0] && j === PARK[1]) || (i === 0 && j === 4) || (i === 4 && j === 0)) continue;
      const center = Math.hypot(i - 2, j - 2);
      for (const qx of [-1, 1]) for (const qz of [-1, 1]) {
        if (PLACES.some((P) => !P.special && P.b[0] === i && P.b[1] === j && P.q[0] === qx && P.q[1] === qz)) continue;
        const w = 8 + r() * 4.5, d = 8 + r() * 4.5;
        const h = Math.round(6 + r() * 10 + (3 - center) * 5 * r() + (r() < 0.12 ? 18 : 0));
        addB(bc(i) + qx * 7.25, bc(j) + qz * 7.25, w, d, Math.max(5, h), PAL[Math.floor(r() * PAL.length)]);
      }
    }
    const city = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: winTex, vertexColors: true }));
    this.scene.add(city);
    // papan nama
    for (const sg of signs) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sg.w, sg.w * 96 / 512 * 1.25), new THREE.MeshBasicMaterial({ map: signTex(sg.text, sg.bg) }));
      m.position.set(sg.x, sg.y, sg.z); m.rotation.y = sg.ry; this.scene.add(m);
    }
    // pohon & taman
    const tg = [];
    const tree = (tx, tz, s = 1) => {
      tg.push(colorize(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 1.8 * s, 5).translate(tx, 0.9 * s, tz), '#6b4a2b'));
      tg.push(colorize(new THREE.IcosahedronGeometry(1.25 * s, 0).translate(tx, 2.4 * s, tz), r() < 0.5 ? '#3f8f3a' : '#4fa244'));
      this.cols.push({ x0: tx - 0.3, x1: tx + 0.3, z0: tz - 0.3, z1: tz + 0.3, h: 3 });
    };
    const doors = Object.values(this.places);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      for (const t of [-12, 0, 12]) for (const [ax, az] of [[t, -16.3], [t, 16.3], [-16.3, t], [16.3, t]]) {
        const tx = bc(i) + ax, tz = bc(j) + az;
        if (doors.some((d) => Math.hypot(d.mx - tx, d.mz - tz) < 5)) continue;
        if (r() < 0.75) tree(tx, tz, 0.9 + r() * 0.3);
      }
    }
    {
      const cx = bc(PARK[0]), cz = bc(PARK[1]);
      for (let n = 0; n < 9; n++) { const a = (n / 9) * Math.PI * 2; tree(cx + Math.cos(a) * 9.5, cz + Math.sin(a) * 9.5, 1.2); }
      tg.push(colorize(new THREE.CylinderGeometry(3, 3.2, 0.7, 14).translate(cx, 0.35, cz), '#b7bec8'));
      tg.push(colorize(new THREE.CylinderGeometry(2.6, 2.6, 0.1, 14).translate(cx, 0.68, cz), '#4aa8ff'));
      tg.push(colorize(new THREE.CylinderGeometry(0.3, 0.4, 1.8, 8).translate(cx, 1.2, cz), '#b7bec8'));
      this.cols.push({ x0: cx - 3, x1: cx + 3, z0: cz - 3, z1: cz + 3, h: 1 });
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(tg), new THREE.MeshLambertMaterial({ vertexColors: true })));
    // penanda pintu
    const rg = new THREE.RingGeometry(0.9, 1.25, 24); rg.rotateX(-Math.PI / 2);
    this.markers = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ color: 0xc6ff00, transparent: true, opacity: 0.85, depthWrite: false }), doors.length);
    this.markerList = doors;
    this.scene.add(this.markers);
    const bg = new THREE.CylinderGeometry(0.9, 0.9, 40, 12, 1, true); bg.translate(0, 20, 0);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xc6ff00, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    this.scene.add(this.beam);
  }

  // ---------- orang ----------
  buildPeople() {
    const r = mulberry32(99 + this.s.week);
    this.npcs = [];
    const NPC = 14;
    this.crowd = new Crowd(this.scene, 1 + NPC);
    this.rig = this.crowd.add(this.look());
    for (let n = 0; n < NPC; n++) {
      const look = {
        shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], shorts: PANTS[Math.floor(r() * PANTS.length)], socks: '#dddddd', boots: '#333333', skin: SKIN[Math.floor(r() * 6)],
        hairColor: HAIR_COLORS[Math.floor(r() * 6)], hairStyle: Math.floor(r() * 7), beard: r() < 0.2, height: 1.6 + r() * 0.3, build: 0.92 + r() * 0.2, longSleeve: r() < 0.3, thigh: PANTS[Math.floor(r() * PANTS.length)],
      };
      const R = this.crowd.add(look);
      this.npcs.push({ R, bx: Math.floor(r() * N), bz: Math.floor(r() * N), s: r() * 120, dir: r() < 0.5 ? 1 : -1, v: 1.1 + r() * 0.6, x: 0, z: 0, f: 0, stop: 0 });
    }
  }
  look() {
    const p = this.p, c = this.c;
    const cs = c.casual || { shirt: '#2b6cff', pants: '#1a1a2e' };
    return {
      shirt: cs.shirt, shorts: cs.pants, thigh: cs.pants, socks: cs.pants, boots: p.boots || '#ff6b00', skin: SKIN[p.skin] || SKIN[2], hairColor: p.hc, hairStyle: p.hair, beard: p.beard,
      height: p.h / 100, build: clamp(0.92 + (p.w - (p.h - 105)) * 0.012, 0.88, 1.15), face: p.face || 0,
    };
  }
  static perim(cx, cz, H, s) {
    const L = H * 2, P = L * 4;
    s = ((s % P) + P) % P;
    if (s < L) return [cx - H + s, cz - H, 1, 0];
    if (s < 2 * L) return [cx + H, cz - H + (s - L), 0, 1];
    if (s < 3 * L) return [cx + H - (s - 2 * L), cz + H, -1, 0];
    return [cx - H, cz + H - (s - 3 * L), 0, -1];
  }

  buildTraffic() {
    const r = mulberry32(7 + this.s.week);
    this.carGeo = carGeo();
    const n = 9;
    this.traffic = new THREE.InstancedMesh(this.carGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    this.traffic.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cars = [];
    const used = new Set();
    const tc = ['#e8e8e8', '#202020', '#c0392b', '#2b6cff', '#f1c40f', '#7f8c8d', '#16a085', '#8e44ad', '#d35400'];
    for (let i = 0; i < n; i++) {
      let bx, bz; do { bx = Math.floor(r() * N); bz = Math.floor(r() * N); } while (used.has(bx + ',' + bz));
      used.add(bx + ',' + bz);
      this.cars.push({ bx, bz, s: r() * 160, v: 7 + r() * 4, h: 0, x: 0, z: 0, slow: 1 });
      this.traffic.setColorAt(i, new THREE.Color(tc[i % tc.length]));
    }
    this.traffic.frustumCulled = false;
    this.scene.add(this.traffic);
    this._o = new THREE.Object3D();
  }

  spawnCar(home) {
    if (this.myCar) { this.scene.remove(this.myCar); this.myCar.material.dispose(); this.myCar = null; }
    if (this.c.car == null) { this.carState = null; return; }
    const def = CARS[this.c.car];
    this.myCar = new THREE.Mesh(this.carGeo, new THREE.MeshLambertMaterial({ vertexColors: true, color: def[2] }));
    this.myCar.scale.setScalar(def[4]);
    this.scene.add(this.myCar);
    let x, z, h;
    if (home.nz) { x = home.mx + 4.5; z = bc(home.b[1]) + home.nz * (B / 2 + 1.8); h = Math.PI / 2; }
    else { z = home.mz + 4.5; x = bc(home.b[0]) + home.nx * (B / 2 + 1.8); h = 0; }
    this.carState = { x, z, h, v: 0, max: def[3] };
  }

  // ---------- HUD ----------
  buildHUD() {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `<div class="whud-top" id="wTop"></div><canvas class="minimap" id="wMap" width="116" height="116" style="width:96px;height:96px"></canvas>
      <div class="hud-pause" id="wExit">${icon('home', 20)}</div><div class="wprompt" id="wPrompt"></div>
      <div id="wDrag" style="position:absolute;right:0;top:60px;bottom:0;width:58%;touch-action:none"></div>`;
    document.getElementById('hud').appendChild(hud);
    this.hud = hud;
    this.$top = hud.querySelector('#wTop'); this.$prompt = hud.querySelector('#wPrompt');
    this.$map = hud.querySelector('#wMap'); this.mctx = this.$map.getContext('2d');
    hud.querySelector('#wExit').addEventListener('click', () => this.exit());
    const drag = hud.querySelector('#wDrag');
    let id = null, lx = 0, ly = 0;
    drag.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; ly = e.clientY; drag.setPointerCapture?.(id); this.dragT = 0; });
    drag.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      this.yaw -= (e.clientX - lx) * 0.0065; this.pitch = clamp(this.pitch + (e.clientY - ly) * 0.004, 0.08, 1.0);
      lx = e.clientX; ly = e.clientY; this.dragT = 0;
    });
    const up = (e) => { if (e.pointerId === id) id = null; };
    drag.addEventListener('pointerup', up); drag.addEventListener('pointercancel', up);
    this.ctl = new Controls(hud, [
      { id: 'act', label: 'Aksi', icon: 'hand', x: 20, y: 86, cls: 'big', key: ['KeyE', 'Space'] },
      { id: 'run', label: 'Lari', icon: 'run', x: 108, y: 22, key: ['ShiftLeft', 'ShiftRight'] },
      { id: 'car', label: 'Mobil', icon: 'car', x: 112, y: 120, key: ['KeyF'] },
    ], { size: G.settings.btnSize || 1 });
  }

  target() {
    const ev = curEvent();
    if (ev.type === 'train') return ['train', 'Latihan · pergi ke Lapangan Latihan'];
    if (ev.type === 'match') return ['stadium', 'Pertandingan · pergi ke Stadion'];
    if (ev.type === 'rest') return ['stadium', 'Pekan kosong · ke Stadion untuk lanjut'];
    return ['stadium', 'Liga selesai · ke Stadion'];
  }

  refreshHUD() {
    const c = this.c;
    const [tid, txt] = this.target();
    this.targetId = tid;
    this.$top.innerHTML = `<span class="chip">${icon('money', 14)} ${fmtMoney(c.money)}</span><span class="chip" style="color:${c.energy < 30 ? '#ff5e57' : 'inherit'}">${icon('bolt', 14)} ${Math.round(c.energy)}%</span><span class="chip">${icon('heart', 14)} ${Math.round(c.morale)}%</span><span class="chip acc">${icon('calendar', 14)} ${txt}</span>`;
    const t = this.places[tid];
    this.beam.position.set(t.mx, 0, t.mz);
  }

  // ---------- loop ----------
  update(dt) {
    this.t += dt;
    const ctl = this.ctl;
    const modalOpen = document.getElementById('modal').classList.contains('show');
    ctl.poll(dt);
    let mx = ctl.move.x, my = ctl.move.y;
    if (modalOpen) { mx = 0; my = 0; }
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const dx = cy * mx + sy * my, dz = -sy * mx + cy * my;
    const mag = Math.min(1, Math.hypot(mx, my));
    this.dragT = (this.dragT || 0) + dt;

    if (this.inCar) this.driveCar(dt, dx, dz, mag, ctl.btn.run.down);
    else {
      const target = mag > 0.05 ? mag * (ctl.btn.run.down ? 7.2 : 4.0) : 0;
      this.speed = lerp(this.speed, target, clamp(dt * 7, 0, 1));
      if (mag > 0.05) {
        const tf = Math.atan2(dx, dz);
        this.face += angDiff(this.face, tf) * clamp(dt * 12, 0, 1);
      }
      this.px += Math.sin(this.face) * this.speed * dt;
      this.pz += Math.cos(this.face) * this.speed * dt;
      [this.px, this.pz] = this.collide(this.px, this.pz, 0.4);
      for (const car of this.cars) { const ddx = this.px - car.x, ddz = this.pz - car.z, d = Math.hypot(ddx, ddz); if (d < 2.2 && d > 0.01) { this.px = car.x + (ddx / d) * 2.2; this.pz = car.z + (ddz / d) * 2.2; } }
      if (this.carState) { const cs = this.carState, ddx = this.px - cs.x, ddz = this.pz - cs.z, d = Math.hypot(ddx, ddz); if (d < 2.1 && d > 0.01) { this.px = cs.x + (ddx / d) * 2.1; this.pz = cs.z + (ddz / d) * 2.1; } }
      this.rig.place(this.px, this.pz, this.face);
      this.rig.animate(dt, { speed: this.speed });
    }
    // NPC
    for (const n of this.npcs) {
      if (n.stop > 0) { n.stop -= dt; n.R.animate(dt, { speed: 0 }); n.R.place(n.x, n.z, n.f); continue; }
      n.s += n.v * n.dir * dt;
      const [x, z, ux, uz] = World.perim(bc(n.bx), bc(n.bz), 15.0, n.s);
      n.x = x; n.z = z;
      const tf = Math.atan2(ux * n.dir, uz * n.dir);
      n.f += angDiff(n.f, tf) * clamp(dt * 6, 0, 1);
      n.R.place(x, z, n.f);
      n.R.animate(dt, { speed: n.v });
    }
    // lalu lintas
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      let block = 1;
      const ppx = this.inCar ? this.carState.x : this.px, ppz = this.inCar ? this.carState.z : this.pz;
      const fx = car.x + Math.sin(car.h) * 4, fz = car.z + Math.cos(car.h) * 4;
      if (Math.hypot(fx - ppx, fz - ppz) < 3.2) block = 0;
      car.slow = lerp(car.slow, block, clamp(dt * 4, 0, 1));
      car.s += car.v * car.slow * dt;
      const [x, z, ux, uz] = World.perim(bc(car.bx), bc(car.bz), B / 2 + 4, car.s);
      car.x = x; car.z = z;
      car.h += angDiff(car.h, Math.atan2(ux, uz)) * clamp(dt * 5, 0, 1);
      this._o.position.set(x, 0, z); this._o.rotation.set(0, car.h, 0); this._o.updateMatrix();
      this.traffic.setMatrixAt(i, this._o.matrix);
    }
    this.traffic.instanceMatrix.needsUpdate = true;
    if (this.myCar) { const cs = this.carState; this.myCar.position.set(cs.x, 0, cs.z); this.myCar.rotation.y = cs.h; }
    this.crowd.update();
    // penanda
    const pulse = 1 + Math.sin(this.t * 4) * 0.12;
    this.markerList.forEach((d, i) => {
      const s = d.id === this.targetId ? pulse * 1.3 : pulse;
      this._o.position.set(d.mx, 0.06, d.mz); this._o.rotation.set(0, 0, 0); this._o.scale.set(s, 1, s); this._o.updateMatrix();
      this.markers.setMatrixAt(i, this._o.matrix);
    });
    this._o.scale.set(1, 1, 1);
    this.markers.instanceMatrix.needsUpdate = true;
    this.beam.material.opacity = 0.16 + Math.sin(this.t * 3) * 0.06;
    // interaksi
    this.interact(ctl, modalOpen);
    this.cameraUpdate(dt);
    this.mmT -= dt;
    if (this.mmT <= 0) { this.mmT = 0.1; this.drawMinimap(); }
    ctl.endFrame();
  }

  collide(x, z, rad) {
    for (const b of this.cols) {
      if (x < b.x0 - rad || x > b.x1 + rad || z < b.z0 - rad || z > b.z1 + rad) continue;
      const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1);
      let ddx = x - cx, ddz = z - cz;
      const d = Math.hypot(ddx, ddz);
      if (d >= rad) continue;
      if (d < 1e-4) { // di dalam kotak: dorong ke sisi terdekat
        const l = x - b.x0, rr = b.x1 - x, t = z - b.z0, bb = b.z1 - z, m = Math.min(l, rr, t, bb);
        if (m === l) x = b.x0 - rad; else if (m === rr) x = b.x1 + rad; else if (m === t) z = b.z0 - rad; else z = b.z1 + rad;
        this.hit = true;
        continue;
      }
      x = cx + (ddx / d) * rad; z = cz + (ddz / d) * rad;
      this.hit = true;
    }
    const lim = HALF + 25;
    return [clamp(x, -lim, lim), clamp(z, -lim, lim)];
  }

  driveCar(dt, dx, dz, mag, nitro) {
    const cs = this.carState;
    const max = cs.max * (nitro ? 1.35 : 1);
    if (mag > 0.08) {
      const th = Math.atan2(dx, dz);
      const diff = angDiff(cs.h, th);
      if (Math.abs(diff) > 2.5 && cs.v < 3) cs.v = lerp(cs.v, -5 * mag, clamp(dt * 2, 0, 1)); // mundur
      else {
        const turn = 2.2 * clamp(Math.abs(cs.v) / 6, 0.25, 1) * dt;
        cs.h += clamp(diff, -turn, turn) * Math.sign(cs.v >= 0 ? 1 : -1);
        cs.v = lerp(cs.v, max * mag * (Math.abs(diff) > 1.4 ? 0.45 : 1), clamp(dt * 1.6, 0, 1));
      }
    } else cs.v = lerp(cs.v, 0, clamp(dt * 2.2, 0, 1));
    let x = cs.x + Math.sin(cs.h) * cs.v * dt, z = cs.z + Math.cos(cs.h) * cs.v * dt;
    this.hit = false;
    [x, z] = this.collide(x, z, 1.6);
    for (const car of this.cars) { const ddx = x - car.x, ddz = z - car.z, d = Math.hypot(ddx, ddz); if (d < 3.2 && d > 0.01) { x = car.x + (ddx / d) * 3.2; z = car.z + (ddz / d) * 3.2; this.hit = true; } }
    if (this.hit) cs.v *= 0.5;
    cs.x = x; cs.z = z;
    this.px = x; this.pz = z; this.face = cs.h;
    if (this.dragT > 1.2 && Math.abs(cs.v) > 2) this.yaw += angDiff(this.yaw, cs.h + Math.PI) * clamp(dt * 1.8, 0, 1);
  }

  cameraUpdate(dt) {
    const dist = this.inCar ? 9.5 : this.camDist;
    const tx = this.px, tz = this.pz, ty = this.inCar ? 1.4 : 1.55;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let ox = Math.sin(this.yaw) * cp, oz = Math.cos(this.yaw) * cp;
    // kamera jangan masuk gedung: perpendek jarak, naikkan kamera bila terlalu dekat
    let d = dist;
    for (const b of this.cols) {
      if (b.h < 2.5) continue;
      if (tx > b.x0 - 0.2 && tx < b.x1 + 0.2 && tz > b.z0 - 0.2 && tz < b.z1 + 0.2) continue;
      const t = rayBox(tx, tz, ox, oz, b, 0.2);
      if (t !== null && t < d) { const hy = ty + sp * t + 0.4; if (hy < b.h + 0.5) d = Math.max(0.35, t - 0.25); }
    }
    const cur = this.camCur || d;
    this.camCur = d < cur ? d : lerp(cur, d, clamp(dt * 3, 0, 1));
    const cd = this.camCur;
    const lift = cd < 2.8 ? (2.8 - cd) * 0.9 : 0;
    this.camera.position.set(tx + ox * cd, ty + sp * cd + 0.4 + lift, tz + oz * cd);
    this.camera.lookAt(tx, ty + 0.25, tz);
  }

  nearPlace() {
    let best = null, bd = 2.6;
    for (const d of this.markerList) { const dd = Math.hypot(d.mx - this.px, d.mz - this.pz); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }

  interact(ctl, modalOpen) {
    if (modalOpen) { this.$prompt.classList.remove('show'); return; }
    const place = this.nearPlace();
    let label = null, act = null;
    if (this.inCar) {
      if (place) label = `${icon(place.icon, 14)} ${place.label} · keluar mobil untuk masuk`;
    } else if (place) { label = `${icon(place.icon, 14)} ${place.label}`; act = () => this.openPlace(place.id); }
    else {
      const npc = this.npcs.find((n) => Math.hypot(n.x - this.px, n.z - this.pz) < 2.2);
      if (npc) { label = `${icon('user', 14)} Fans · sapa & foto bareng`; act = () => this.greet(npc); }
    }
    if (label) { this.$prompt.innerHTML = label; this.$prompt.classList.add('show'); } else this.$prompt.classList.remove('show');
    ctl.setLabel('act', place && !this.inCar ? 'Masuk' : 'Aksi', place && !this.inCar ? 'door' : 'hand');
    ctl.show('act', !!act);
    if (act && ctl.btn.act.pressed) act();
    // mobil
    const cs = this.carState;
    const nearCar = cs && !this.inCar && Math.hypot(cs.x - this.px, cs.z - this.pz) < 3.4;
    ctl.show('car', !!(nearCar || this.inCar));
    ctl.setLabel('car', this.inCar ? 'Keluar' : 'Masuk Mobil', 'car');
    ctl.setLabel('run', this.inCar ? 'Nitro' : 'Lari', this.inCar ? 'fire' : 'run');
    if (ctl.btn.car.pressed) {
      if (this.inCar && Math.abs(cs.v) < 6) {
        this.inCar = false; this.rig.setVisible(true);
        const sx = Math.cos(cs.h) * 2.1, sz = -Math.sin(cs.h) * 2.1;
        let nx = cs.x + sx, nz = cs.z + sz;
        [nx, nz] = this.collide(nx, nz, 0.4);
        this.px = nx; this.pz = nz; this.speed = 0;
      } else if (nearCar) { this.inCar = true; this.rig.setVisible(false); this.speed = 0; }
    }
  }

  greet(npc) {
    const c = this.c, k = this.slotKey();
    c.used = c.used && c.used.k === k ? c.used : { k };
    npc.stop = 2.5; npc.f = Math.atan2(this.px - npc.x, this.pz - npc.z);
    npc.R.play('wave', 1.6);
    this.rig.play('wave', 1.4);
    this.face = Math.atan2(npc.x - this.px, npc.z - this.pz);
    if ((c.used.fans || 0) < 3) { c.used.fans = (c.used.fans || 0) + 1; c.morale = clamp(c.morale + 1.5, 0, 100); c.fame = (c.fame || 0) + 0.5; toast('Fans senang! Moral +1.5'); this.refreshHUD(); }
    else toast('Fans: "Semangat ya, bang!"');
  }

  drawMinimap() {
    const x = this.mctx, S = 116, k = 0.9;
    x.save();
    x.clearRect(0, 0, S, S);
    x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#5c8f45'; x.fillRect(0, 0, S, S);
    x.translate(S / 2, S / 2); x.rotate(this.yaw); x.scale(k, k); x.translate(-this.px, -this.pz);
    x.drawImage(this.mapCanvas, -HALF, -HALF, HALF * 2, HALF * 2);
    for (const d of this.markerList) {
      const tgt = d.id === this.targetId;
      x.fillStyle = tgt ? '#c6ff00' : '#ffffff'; x.strokeStyle = '#0a0f20'; x.lineWidth = 2 / k;
      x.beginPath(); x.arc(d.mx, d.mz, (tgt ? 6 : 4) / k, 0, Math.PI * 2); x.fill(); x.stroke();
    }
    if (this.carState && !this.inCar) { x.fillStyle = CARS[this.c.car][2]; x.fillRect(this.carState.x - 3 / k, this.carState.z - 3 / k, 6 / k, 6 / k); }
    x.translate(this.px, this.pz); x.rotate(Math.atan2(Math.cos(this.face), Math.sin(this.face))); x.scale(1 / k, 1 / k);
    x.fillStyle = '#ff2d6f'; x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(8, 0); x.lineTo(-5, -5.5); x.lineTo(-2, 0); x.lineTo(-5, 5.5); x.closePath(); x.fill(); x.stroke();
    x.restore();
    // arah target di tepi peta
    const t = this.places[this.targetId];
    const ddx = t.mx - this.px, ddz = t.mz - this.pz;
    if (Math.hypot(ddx, ddz) * k > S / 2 - 8) {
      const ang = Math.atan2(ddz, ddx) + this.yaw;
      x.fillStyle = '#c6ff00';
      x.beginPath(); x.arc(S / 2 + Math.cos(ang) * (S / 2 - 7), S / 2 + Math.sin(ang) * (S / 2 - 7), 5, 0, Math.PI * 2); x.fill();
    }
  }

  // ---------- tempat ----------
  slotKey() { return `${this.s.year}-${this.s.week}-${this.c.ev}`; }
  used() { const k = this.slotKey(); if (!this.c.used || this.c.used.k !== k) this.c.used = { k }; return this.c.used; }
  spend(cost) {
    if (this.c.money < cost) { toast('Uang tidak cukup!'); return false; }
    this.c.money -= cost; return true;
  }
  after(msg, up = true) { if (msg) toast(msg); if (up) chime(true); this.refreshHUD(); saveGame(); }

  shopList(items) {
    return items.map((it, i) => `<div class="shop-item" data-act="buy" data-i="${i}" style="cursor:pointer;${it.off ? 'opacity:.5' : ''}"><div class="si">${icon(it.icon || 'plus', 20)}</div><div class="nm"><b>${it.name}</b><small>${it.desc}</small></div><b style="color:var(--acc)">${it.price ? fmtMoney(it.price) : it.tag || 'Gratis'}</b></div>`).join('');
  }
  shopModal(title, ic, items, intro = '') {
    const render = () => modal(title, `${intro}<div class="small mut" style="margin-bottom:6px">Uangmu: <b style="color:var(--acc)">${fmtMoney(this.c.money)}</b> · Energi ${Math.round(this.c.energy)}% · Moral ${Math.round(this.c.morale)}%</div><div class="grid2">${this.shopList(items)}</div>`, [{ label: 'Keluar', act: '_close' }], {
      buy: (d) => { const it = items[+d.i]; if (it.off) { toast(it.offMsg || 'Tidak tersedia'); return; } if (it.price && !this.spend(it.price)) return; const keep = it.fn(); this.after(it.msg); if (keep !== false) render(); },
    }, { wide: true, icon: ic });
    render();
  }

  openPlace(id) {
    const c = this.c, p = this.p;
    const gk = p.pos === 'GK';
    const AN = gk ? ATTR_GK_LONG : ATTR_FIELD_LONG;
    const used = this.used();
    const eat = (e, m) => () => { c.energy = clamp(c.energy + e, 0, 100); c.morale = clamp(c.morale + m, 0, 100); };
    const train = (k, v) => { p.a[k] = Math.min(99, p.a[k] + v); refreshPlayer(p); };
    switch (id) {
      case 'home':
        return this.shopModal('Apartemen', 'home', [
          { name: 'Tidur Siang', desc: '+45 energi, +3 moral (1× per sesi)', icon: 'bed', off: used.sleep, offMsg: 'Kamu sudah istirahat', fn: () => { used.sleep = 1; eat(45, 3)(); }, msg: 'Segar kembali!' },
          { name: 'Simpan Game', desc: 'Simpan progres karier', icon: 'save', fn: () => { saveGame(); }, msg: 'Tersimpan' },
          { name: 'Ganti Baju Santai', desc: 'Pilih warna baju dari lemari', icon: 'shirt', fn: () => { this.wardrobe(); return false; } },
          { name: 'Menu Karier', desc: 'Keluar dari kota ke menu karier', icon: 'exit', fn: () => { closeModal(); this.exit(); return false; } },
        ], `<div class="small mut" style="margin-bottom:6px">Rumah sederhanamu. Istirahat cukup = performa maksimal.</div>`);
      case 'warung':
        return this.shopModal('Warung Makan', 'food', [
          { name: 'Nasi Goreng Spesial', desc: '+12 energi', price: 4, icon: 'food', fn: eat(12, 1), msg: 'Kenyang! +12 energi' },
          { name: 'Bakso Urat', desc: '+9 energi, +2 moral', price: 3, icon: 'food', fn: eat(9, 2), msg: 'Mantap! +9 energi' },
          { name: 'Sate Ayam 10 Tusuk', desc: '+16 energi', price: 6, icon: 'fire', fn: eat(16, 1), msg: '+16 energi' },
          { name: 'Es Teh Manis', desc: '+3 energi, +2 moral', price: 1, icon: 'sparkle', fn: eat(3, 2), msg: 'Seger!' },
        ]);
      case 'resto':
        return this.shopModal('Resto Bintang', 'star', [
          { name: 'Steak Wagyu', desc: '+30 energi, +6 moral', price: 55, icon: 'fire', fn: eat(30, 6), msg: 'Lezat! +30 energi' },
          { name: 'Salad Atlet', desc: '+20 energi, nutrisi atlet', price: 18, icon: 'heart', fn: () => { eat(20, 2)(); train(gk ? 3 : 5, 0.05); }, msg: '+20 energi' },
          { name: 'Pasta Karbo', desc: '+24 energi', price: 22, icon: 'food', fn: eat(24, 3), msg: '+24 energi' },
          { name: 'Jus Buah Segar', desc: '+6 energi, +3 moral', price: 6, icon: 'sparkle', fn: eat(6, 3), msg: 'Segar!' },
        ]);
      case 'gym': {
        const off = !!used.gym;
        const msgOff = 'Otot butuh istirahat. Datang lagi setelah agenda berikutnya.';
        const g = (k, v, en) => () => { used.gym = 1; train(k, v); c.energy = clamp(c.energy - en, 0, 100); c.trust = clamp(c.trust + 0.5, 0, 100); };
        const weak = p.a.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map((x) => x[1]);
        return this.shopModal('Gym Otot', 'gym', [
          { name: 'Latihan Beban', desc: `+0.3 ${AN[gk ? 0 : 5]}, -12 energi`, price: 15, icon: 'gym', off, offMsg: msgOff, fn: g(gk ? 0 : 5, 0.3, 12), msg: `${AN[gk ? 0 : 5]} naik!` },
          { name: 'Kardio & Sprint', desc: `+0.3 ${AN[gk ? 4 : 0]}, -12 energi`, price: 12, icon: 'run', off, offMsg: msgOff, fn: g(gk ? 4 : 0, 0.3, 12), msg: `${AN[gk ? 4 : 0]} naik!` },
          { name: 'Personal Trainer', desc: `+0.4 ${AN[weak[0]]} & ${AN[weak[1]]}, -15 energi`, price: 150, icon: 'whistle', off, offMsg: msgOff, fn: () => { used.gym = 1; train(weak[0], 0.4); train(weak[1], 0.4); c.energy = clamp(c.energy - 15, 0, 100); }, msg: 'Latihan intensif selesai!' },
          { name: 'Yoga & Peregangan', desc: '+6 energi, +5 moral', price: 10, icon: 'heart', fn: eat(6, 5), msg: 'Rileks!' },
        ], `<div class="small mut" style="margin-bottom:6px">Latihan tambahan menaikkan atribut (1× per sesi).</div>`);
      }
      case 'barber': return this.barber();
      case 'fashion': return this.fashion();
      case 'dealer': return this.dealer();
      case 'cinema':
        return this.shopModal('Bioskop 27', 'camera', [
          { name: 'Nonton Film Laga', desc: '+8 moral, +3 energi (1× per sesi)', price: 8, icon: 'camera', off: used.cin, offMsg: 'Sudah nonton', fn: () => { used.cin = 1; eat(3, 8)(); }, msg: 'Seru! +8 moral' },
          { name: 'Premiere VIP', desc: '+14 moral (1× per sesi)', price: 25, icon: 'star', off: used.cin, offMsg: 'Sudah nonton', fn: () => { used.cin = 1; eat(0, 14)(); }, msg: 'Keren! +14 moral' },
          { name: 'Popcorn Jumbo', desc: '+5 energi, +2 moral', price: 3, icon: 'food', fn: eat(5, 2), msg: 'Kriuk!' },
        ]);
      case 'train': return this.trainPlace();
      case 'stadium': return this.stadiumPlace();
    }
  }

  wardrobe() {
    const c = this.c;
    c.casual = c.casual || { shirt: '#2b6cff', pants: '#1a1a2e' };
    const sw = (key, cols) => `<div class="swatches">${cols.map((col) => `<div class="sw ${c.casual[key] === col ? 'on' : ''}" style="background:${col}" data-act="sw" data-k="${key}" data-v="${col}"></div>`).join('')}</div>`;
    const owned = c.wardrobe || { shirt: ['#2b6cff'], pants: ['#1a1a2e'] };
    modal('Lemari Baju', `<div class="field"><label>Baju (koleksimu)</label>${sw('shirt', owned.shirt)}</div><div class="field"><label>Celana (koleksimu)</label>${sw('pants', owned.pants)}</div><div class="small mut">Beli baju & celana baru di Toko Fashion.</div>`, [{ label: 'Selesai', act: '_close', cls: 'primary' }], {
      sw: (d) => { c.casual[d.k] = d.v; this.rig.setLook(this.look()); saveGame(); this.wardrobe(); },
    }, { icon: 'shirt' });
  }

  barber() {
    const p = this.p;
    const price = 15;
    const body = `<div class="small mut" style="margin-bottom:6px">Setiap perubahan ${fmtMoney(price)} · Uangmu <b style="color:var(--acc)">${fmtMoney(this.c.money)}</b></div>
      <div class="field"><label>Gaya Rambut</label><div class="opts">${HAIR_STYLES.map((h, i) => `<button class="opt ${p.hair === i ? 'on' : ''}" data-act="hs" data-i="${i}">${h}</button>`).join('')}</div></div>
      <div class="field"><label>Warna Rambut</label><div class="swatches">${HAIR_COLORS.map((col) => `<div class="sw ${p.hc === col ? 'on' : ''}" style="background:${col}" data-act="hc" data-v="${col}"></div>`).join('')}</div></div>
      <div class="field"><label>Jenggot</label><div class="opts"><button class="opt ${!p.beard ? 'on' : ''}" data-act="bd" data-v="0">Bersih</button><button class="opt ${p.beard ? 'on' : ''}" data-act="bd" data-v="1">Jenggot</button></div></div>`;
    const apply = (fn) => { if (!this.spend(price)) return; fn(); this.rig.setLook(this.look()); this.after('Gaya baru, makin ganteng!', false); this.barber(); };
    modal('Barbershop Kece', body, [{ label: 'Selesai', act: '_close', cls: 'primary' }], {
      hs: (d) => { if (p.hair !== +d.i) apply(() => { p.hair = +d.i; }); },
      hc: (d) => { if (p.hc !== d.v) apply(() => { p.hc = d.v; }); },
      bd: (d) => { if (!!p.beard !== (d.v === '1')) apply(() => { p.beard = d.v === '1'; }); },
    }, { wide: true, icon: 'scissors' });
  }

  fashion() {
    const c = this.c, p = this.p;
    c.wardrobe = c.wardrobe || { shirt: [(c.casual && c.casual.shirt) || '#2b6cff'], pants: [(c.casual && c.casual.pants) || '#1a1a2e'] };
    const W2 = c.wardrobe;
    const bootPrice = [80, 90, 120, 150, 150, 180, 220, 300];
    const body = `<div class="small mut" style="margin-bottom:6px">Uangmu <b style="color:var(--acc)">${fmtMoney(c.money)}</b></div>
      <div class="field"><label>Sepatu Bola (dipakai saat bertanding)</label><div class="opts">${BOOTS.map((col, i) => `<button class="opt ${p.boots === col ? 'on' : ''}" data-act="boot" data-i="${i}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${col};vertical-align:middle;border:1px solid #fff"></span> ${p.boots === col ? 'Dipakai' : fmtMoney(bootPrice[i])}</button>`).join('')}</div></div>
      <div class="field"><label>Baju Santai · ${fmtMoney(25)}</label><div class="opts">${SHIRTS.map((col) => `<button class="opt ${c.casual.shirt === col ? 'on' : ''}" data-act="shirt" data-v="${col}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${col};vertical-align:middle;border:1px solid #fff"></span> ${W2.shirt.includes(col) ? 'Punya' : 'Beli'}</button>`).join('')}</div></div>
      <div class="field"><label>Celana · ${fmtMoney(20)}</label><div class="opts">${PANTS.map((col) => `<button class="opt ${c.casual.pants === col ? 'on' : ''}" data-act="pants" data-v="${col}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${col};vertical-align:middle;border:1px solid #fff"></span> ${W2.pants.includes(col) ? 'Punya' : 'Beli'}</button>`).join('')}</div></div>`;
    modal('Toko Fashion & Sepatu', body, [{ label: 'Selesai', act: '_close', cls: 'primary' }], {
      boot: (d) => { const i = +d.i; if (p.boots === BOOTS[i]) return; if (!this.spend(bootPrice[i])) return; p.boots = BOOTS[i]; this.c.boots = p.boots; this.rig.setLook(this.look()); this.after('Sepatu baru!'); this.fashion(); },
      shirt: (d) => { if (!W2.shirt.includes(d.v)) { if (!this.spend(25)) return; W2.shirt.push(d.v); } c.casual.shirt = d.v; this.rig.setLook(this.look()); this.after(null, false); this.fashion(); },
      pants: (d) => { if (!W2.pants.includes(d.v)) { if (!this.spend(20)) return; W2.pants.push(d.v); } c.casual.pants = d.v; this.rig.setLook(this.look()); this.after(null, false); this.fashion(); },
    }, { wide: true, icon: 'shirt' });
  }

  dealer() {
    const c = this.c;
    const items = CARS.map((cd, i) => ({
      name: cd[0], desc: `Kecepatan maks ${Math.round(cd[3] * 3.6)} km/j${c.car === i ? ' · MILIKMU' : ''}`, price: c.car === i ? 0 : cd[1], tag: c.car === i ? 'Dimiliki' : '', icon: 'car', off: c.car === i, offMsg: 'Sudah kamu miliki',
      fn: () => { const old = c.car; c.car = i; if (old != null) { c.money += Math.round(CARS[old][1] * 0.5); toast(`Mobil lama dijual ${fmtMoney(Math.round(CARS[old][1] * 0.5))}`); } this.spawnCar(this.places.dealer); this.s && addCarNews(this.s, this.p, cd[0]); closeModal(); return false; },
      msg: `${cd[0]} jadi milikmu! Mobil diparkir di depan dealer.`,
    }));
    this.shopModal('Dealer Mobil', 'car', items, `<div class="small mut" style="margin-bottom:6px">Beli mobil untuk keliling kota lebih cepat. Mobil lama otomatis dijual 50%.</div>`);
  }

  trainPlace() {
    const ev = curEvent();
    if (ev.type === 'train') {
      trainingModal(() => { this.refreshHUD(); });
      return;
    }
    const txt = ev.type === 'match' ? 'Latihan pekan ini sudah selesai. Jadwal berikutnya: <b>pertandingan</b> di stadion.' : 'Tidak ada sesi latihan saat ini.';
    modal('Lapangan Latihan', `<div class="small" style="line-height:1.6">${txt}</div>`, [{ label: 'Oke', act: '_close', cls: 'primary' }], {}, { icon: 'cone' });
  }

  stadiumPlace() {
    const ev = curEvent();
    const s = this.s;
    if (ev.type === 'match') {
      const opp = s.clubs[ev.fx.opp];
      modal('Hari Pertandingan', `<div style="display:flex;align-items:center;gap:12px">${crest(this.club, 48)}<b class="ttl">VS</b>${crest(opp, 48)}<div><b>${esc(opp.name)}</b><div class="small mut">${ev.fx.home ? 'Kandang' : 'Tandang'} · Pekan ${s.week + 1}</div></div></div>`, [{ label: 'Nanti', act: '_close' }, { label: 'Ke Pertandingan', act: 'go', cls: 'primary', icon: 'play' }], {
        go: () => { closeModal(); this.exit(() => preMatch(ev.fx)); },
      }, { icon: 'stadium' });
    } else if (ev.type === 'train') {
      modal('Stadion', `<div class="small">Belum ada pertandingan. Selesaikan dulu <b>latihan</b> di Lapangan Latihan.</div>`, [{ label: 'Oke', act: '_close', cls: 'primary' }], {}, { icon: 'stadium' });
    } else if (ev.type === 'rest') {
      modal('Stadion', `<div class="small">Tidak ada laga liga pekan ini.</div>`, [{ label: 'Nanti', act: '_close' }, { label: 'Lanjut Pekan', act: 'go', cls: 'primary' }], { go: () => { closeModal(); this.exit(() => doEvent()); } }, { icon: 'stadium' });
    } else {
      modal('Stadion', `<div class="small">Liga sudah selesai. Kembali ke menu karier untuk menutup musim.</div>`, [{ label: 'Ke Menu Karier', act: 'go', cls: 'primary' }], { go: () => { closeModal(); this.exit(); } }, { icon: 'stadium' });
    }
  }

  exit(next) {
    if (this.closed) return;
    saveGame();
    setScene(null);
    W = null;
    if (next) next(); else playerHub('home');
  }

  dispose() {
    this.closed = true;
    this.ctl.destroy();
    this.hud.remove();
    this.crowd.dispose(this.scene);
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const mm of ms) { if (mm.map) mm.map.dispose(); mm.dispose(); } } });
    if (this.scene.background && this.scene.background.dispose) this.scene.background.dispose();
    if (window.__world === this) window.__world = null;
  }
}

function addCarNews(s, p, name) {
  if (Math.random() < 0.6) s.news.unshift({ t: `${p.n} pamer mobil baru`, b: `${p.n} terlihat mengendarai ${name} keliling kota. Fans heboh di media sosial.`, k: 'karier', c: p.club, w: s.week, y: s.year });
}

// sinar 2D dari (x,z) arah (dx,dz) terhadap kotak; kembalikan jarak (dalam satuan arah) atau null
function rayBox(x, z, dx, dz, b, pad) {
  let t0 = 0, t1 = 1e9;
  const x0 = b.x0 - pad, x1 = b.x1 + pad, z0 = b.z0 - pad, z1 = b.z1 + pad;
  if (Math.abs(dx) < 1e-6) { if (x < x0 || x > x1) return null; } else {
    let a = (x0 - x) / dx, c = (x1 - x) / dx; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  if (Math.abs(dz) < 1e-6) { if (z < z0 || z > z1) return null; } else {
    let a = (z0 - z) / dz, c = (z1 - z) / dz; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  if (t0 > t1 || t1 < 0) return null;
  return t0;
}
