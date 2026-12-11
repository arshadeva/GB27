// Karakter manusia low-poly yang dirender dengan instancing (sedikit draw call, ringan untuk HP kentang)
// + animasi prosedural yang halus (lari, tendang, sliding, diving kiper, selebrasi, duduk, gestur pelatih).
import * as THREE from 'three';
import { mergeGeometries as mg } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const ni = (g) => (g.index ? g.toNonIndexed() : g);
const mergeGeometries = (arr) => mg(arr.map(ni));
import { clamp, lerp, luminance, colorDist } from '../util.js';

const TAU = Math.PI * 2;

// beri warna per-vertex (dikalikan warna instance) – dipakai untuk bibir, mata, dsb.
function paint(g, r, gg, b) {
  g = ni(g);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gg; a[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
function deform(g, fn) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}
// bentuk kepala: rahang meruncing, dagu sedikit maju
const jaw = (v) => {
  if (v.y < 0) { const t = -v.y / 0.5; v.x *= 1 - 0.2 * t * t; v.z *= 1 - 0.06 * t * t; }
  if (v.y < -0.22 && v.z > 0) v.z += 0.035 * Math.min(1, (-v.y - 0.22) / 0.2);
  if (v.z < -0.2) v.z = -0.2 + (v.z + 0.2) * 0.9;
};

function makeGeos(lo) {
  const g = {};
  const S = lo ? 8 : 10, L = lo ? 6 : 7;
  g.torso = lathe([[0, -0.5], [0.4, -0.5], [0.42, -0.3], [0.46, 0], [0.5, 0.26], [0.5, 0.38], [0.44, 0.47], [0.28, 0.52], [0, 0.53]], S);
  g.pelvis = lathe([[0, -0.5], [0.38, -0.5], [0.46, -0.36], [0.5, 0], [0.48, 0.5], [0, 0.5]], lo ? 8 : 10);
  g.limb = lathe([[0, -0.6], [0.34, -0.55], [0.42, -0.42], [0.47, -0.05], [0.5, 0.3], [0.42, 0.53], [0, 0.62]], L);
  g.hand = new THREE.IcosahedronGeometry(0.5, lo ? 0 : 1);
  g.boot = deform(new THREE.SphereGeometry(0.5, 7, 5), (v) => {
    if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.3;
    if (v.z > 0) { v.x *= 1 - 0.28 * v.z; v.y -= Math.max(0, v.z - 0.15) * 0.25; }
  });
  g.neck = new THREE.CylinderGeometry(0.5, 0.56, 1, 8, 1, true);
  g.collar = new THREE.TorusGeometry(0.5, 0.13, 3, lo ? 8 : 11); g.collar.rotateX(Math.PI / 2);
  // kepala: bola + telinga + hidung + bibir (warna vertex dikalikan warna kulit)
  {
    const s = deform(new THREE.SphereGeometry(0.5, lo ? 10 : 12, lo ? 7 : 9), jaw);
    const parts = [paint(s, 1, 1, 1)];
    for (const sx of [-1, 1]) { const e = new THREE.SphereGeometry(0.5, 6, 4); e.scale(0.1, 0.26, 0.16); e.translate(sx * 0.5, -0.02, -0.02); parts.push(paint(e, 0.93, 0.88, 0.88)); }
    const n = new THREE.SphereGeometry(0.5, 6, 4); n.scale(0.12, 0.2, 0.16); n.translate(0, -0.04, 0.47); parts.push(paint(n, 0.97, 0.92, 0.92));
    const m = new THREE.BoxGeometry(0.2, 0.04, 0.05); m.translate(0, -0.235, 0.425); parts.push(paint(m, 0.62, 0.33, 0.33));
    g.head = mergeGeometries(parts);
  }
  // mata: putih + pupil
  {
    const parts = [];
    for (const sx of [-1, 1]) {
      const w = new THREE.SphereGeometry(0.5, lo ? 5 : 6, 4); w.scale(0.15, 0.09, 0.06); w.translate(sx * 0.18, 0.05, 0.445); parts.push(paint(w, 0.96, 0.96, 0.94));
      const p = new THREE.SphereGeometry(0.5, 5, 3); p.scale(0.075, 0.08, 0.04); p.translate(sx * 0.18, 0.05, 0.47); parts.push(paint(p, 0.12, 0.08, 0.06));
    }
    g.eyes = mergeGeometries(parts);
  }
  {
    const parts = [];
    for (const sx of [-1, 1]) { const b = new THREE.BoxGeometry(0.17, 0.035, 0.05); b.rotateZ(sx * -0.12); b.translate(sx * 0.18, 0.165, 0.432); parts.push(b); }
    g.brows = mergeGeometries(parts);
  }
  g.beard = deform(new THREE.SphereGeometry(0.53, 10, 4, 0.25, 2.64, Math.PI * 0.6, Math.PI * 0.36), jaw);
  // nomor punggung: bidang sedikit melengkung mengikuti badan
  g.num = deform(new THREE.PlaneGeometry(1, 1, 4, 1), (v) => { v.z = -0.08 * v.x * v.x; });
  // gaya rambut (koordinat relatif pusat kepala, kepala ~0.22 x 0.26 x 0.24)
  const cap = (sx, sy, sz, oy = 0.015, oz = -0.01, theta = 0.56) => {
    const c = new THREE.SphereGeometry(0.5, lo ? 8 : 12, 6, 0, TAU, 0, Math.PI * theta);
    c.scale(sx, sy, sz); c.translate(0, oy, oz); return c;
  };
  g.hair = [];
  g.hair[0] = cap(0.245, 0.29, 0.265);
  g.hair[1] = cap(0.232, 0.272, 0.252, 0.01, -0.005, 0.5);
  {
    const b = new THREE.BoxGeometry(0.06, 0.1, 0.27); b.translate(0, 0.13, -0.01);
    const s = cap(0.228, 0.268, 0.248, 0.005, -0.005, 0.42);
    g.hair[2] = mergeGeometries([b, s]);
  }
  {
    const c = cap(0.25, 0.3, 0.27);
    const back = new THREE.BoxGeometry(0.23, 0.26, 0.07); back.translate(0, -0.06, -0.12);
    const bun = new THREE.IcosahedronGeometry(0.06, 0); bun.translate(0, 0.08, -0.15);
    g.hair[3] = mergeGeometries([c, back, bun]);
  }
  {
    const a = new THREE.IcosahedronGeometry(0.5, 1); a.scale(0.31, 0.27, 0.31); a.translate(0, 0.06, -0.015);
    g.hair[4] = a;
  }
  g.hair[5] = new THREE.BoxGeometry(0.001, 0.001, 0.001);
  {
    const parts = [cap(0.235, 0.275, 0.255, 0.01, -0.005, 0.5)];
    for (let i = 0; i < 7; i++) {
      const k = new THREE.ConeGeometry(0.035, 0.09, 4);
      const ang = (i / 7) * TAU;
      k.rotateX(-0.25 * Math.cos(ang)); k.rotateZ(0.25 * Math.sin(ang));
      k.translate(Math.sin(ang) * 0.06, 0.15, Math.cos(ang) * 0.06 - 0.01);
      parts.push(k);
    }
    g.hair[6] = mergeGeometries(parts);
  }
  return g;
}

const GEOS = {};

// Atlas nomor punggung 0..99 (10x10 sel)
let NUMTEX = null;
function numAtlas() {
  if (NUMTEX) return NUMTEX;
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  const cs = 51.2;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineJoin = 'round';
  for (let n = 1; n < 100; n++) {
    const cx = (n % 10) * cs + cs / 2, cy = Math.floor(n / 10) * cs + cs / 2 + 2;
    x.save(); x.translate(cx, cy); x.scale(n > 9 ? 0.78 : 1, 1);
    x.font = 'bold 38px Arial, sans-serif';
    x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.strokeText(String(n), 0, 0);
    x.fillStyle = '#fff'; x.fillText(String(n), 0, 0);
    x.restore();
  }
  NUMTEX = new THREE.CanvasTexture(c);
  NUMTEX.colorSpace = THREE.SRGBColorSpace;
  return NUMTEX;
}

// Cahaya tepi (rim light) supaya karakter terlihat "pop" seperti game konsol – murah, dihitung di shader.
function addRim(mat, k, key) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      `{ float rimF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); outgoingLight += vec3(${k[0].toFixed(3)}, ${k[1].toFixed(3)}, ${k[2].toFixed(3)}) * rimF * rimF * rimF; }\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rim' + key + k.join(',');
}

// Definisi bagian tubuh: [kunciMesh, sendi induk, posisi, skala, kunciWarna, rotasi?]
const HEAD_P = [0, 0.15, 0.005], HEAD_S = [0.215, 0.255, 0.235];
const PARTS = [
  ['torso', 'spine', [0, 0.27, 0], [0.42, 0.52, 0.25], 'shirt'],
  ['collar', 'spine', [0, 0.515, 0.004], [0.19, 0.19, 0.15], 'trim'],
  ['num', 'spine', [0, 0.32, -0.126], [0.19, 0.19, 1], 'numc', [0, Math.PI, 0]],
  ['pelvis', 'pelvis', [0, -0.04, 0], [0.37, 0.24, 0.25], 'shorts'],
  ['neck', 'neck', [0, 0.02, 0], [0.09, 0.08, 0.09], 'skin'],
  ['head', 'neck', HEAD_P, HEAD_S, 'skin'],
  ['eyes', 'neck', HEAD_P, HEAD_S, 'white'],
  ['brows', 'neck', HEAD_P, HEAD_S, 'brow'],
  ['beard', 'neck', HEAD_P, HEAD_S, 'beard'],
  ['hair', 'neck', HEAD_P, [1, 1, 1], 'hair'],
  ['limb', 'shL', [0, -0.14, 0], [0.105, 0.29, 0.105], 'shirt'],
  ['limb', 'elL', [0, -0.13, 0], [0.085, 0.27, 0.085], 'arm'],
  ['hand', 'elL', [0, -0.29, 0.01], [0.085, 0.1, 0.07], 'hand'],
  ['limb', 'shR', [0, -0.14, 0], [0.105, 0.29, 0.105], 'shirt'],
  ['limb', 'elR', [0, -0.13, 0], [0.085, 0.27, 0.085], 'arm'],
  ['hand', 'elR', [0, -0.29, 0.01], [0.085, 0.1, 0.07], 'hand'],
  ['limb', 'hipL', [0, -0.1, 0], [0.17, 0.21, 0.17], 'shorts'],
  ['limb', 'hipL', [0, -0.21, 0], [0.155, 0.44, 0.155], 'thigh'],
  ['limb', 'knL', [0, -0.2, 0], [0.115, 0.4, 0.115], 'socks'],
  ['boot', 'knL', [0, -0.44, 0.045], [0.1, 0.08, 0.24], 'boots'],
  ['limb', 'hipR', [0, -0.1, 0], [0.17, 0.21, 0.17], 'shorts'],
  ['limb', 'hipR', [0, -0.21, 0], [0.155, 0.44, 0.155], 'thigh'],
  ['limb', 'knR', [0, -0.2, 0], [0.115, 0.4, 0.115], 'socks'],
  ['boot', 'knR', [0, -0.44, 0.045], [0.1, 0.08, 0.24], 'boots'],
];
const MESH_COUNTS = { torso: 1, collar: 1, num: 1, pelvis: 1, neck: 1, head: 1, eyes: 1, brows: 1, beard: 1, limb: 10, hand: 2, boot: 2 };
const HEAD_KEYS = new Set(['head', 'eyes', 'brows', 'beard', 'hair', 'neck']);
const FACE_KEYS = new Set(['head', 'eyes', 'brows', 'beard']);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export class Crowd {
  // opts: {noShadow, multiShadow (bayangan 4 arah lampu stadion malam), lo (geometri ringan), night}
  constructor(scene, max, opts = {}) {
    const lo = !!opts.lo;
    if (!GEOS[lo]) GEOS[lo] = makeGeos(lo);
    const GE = GEOS[lo];
    this.max = max;
    this.rigs = [];
    this.meshes = {};
    const rimK = opts.night ? [0.32, 0.36, 0.46] : [0.26, 0.27, 0.3];
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    addRim(mat, rimK, 'a');
    const vcMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    addRim(vcMat, rimK, 'b');
    const numMat = new THREE.MeshLambertMaterial({ map: numAtlas(), alphaTest: 0.45 });
    numMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * 0.1 + vec2(mod(aCell, 10.0), 9.0 - floor(aCell / 10.0 + 0.001)) * 0.1;\n#endif');
    };
    numMat.customProgramCacheKey = () => 'num1';
    this.mats = [mat, vcMat, numMat];
    this.mat = mat;
    for (const key in MESH_COUNTS) {
      let geo = GE[key];
      if (key === 'num') {
        geo = geo.clone();
        this.cells = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
        geo.setAttribute('aCell', this.cells);
      }
      const m = new THREE.InstancedMesh(geo, key === 'num' ? numMat : key === 'head' || key === 'eyes' ? vcMat : mat, max * MESH_COUNTS[key]);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < m.count; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, _c.set(0xffffff)); }
      m.count = 0; // hanya instance yang terpakai yang digambar
      scene.add(m);
      this.meshes[key] = m;
    }
    this.hairLists = GE.hair.map(() => []);
    this.hairMeshes = GE.hair.map((g) => {
      const m = new THREE.InstancedMesh(g, mat, max);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < max; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, _c.set(0x222222)); }
      m.count = 0;
      scene.add(m);
      return m;
    });
    // bayangan bulat
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d');
    const gr = cx.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const st = new THREE.CanvasTexture(cv);
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    this.multi = opts.multiShadow ? 4 : 1;
    this.shadow = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, opacity: opts.multiShadow ? 0.5 : 1 }), max * this.multi);
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 1;
    for (let i = 0; i < max * this.multi; i++) this.shadow.setMatrixAt(i, ZERO);
    this.shadow.count = 0;
    scene.add(this.shadow);
    this.noShadow = !!opts.noShadow;
    this.counters = {};
  }

  add(look) {
    const idx = this.rigs.length;
    if (idx >= this.max) throw new Error('crowd penuh');
    const R = new Rig(this, idx);
    this.rigs.push(R);
    const n = this.rigs.length;
    for (const k in this.meshes) this.meshes[k].count = n * MESH_COUNTS[k];
    this.shadow.count = n * this.multi;
    R.setLook(look);
    return R;
  }

  // rambut dipadatkan per gaya: hanya rambut yang benar-benar dipakai yang digambar
  hairAdd(R) {
    const list = this.hairLists[R.hairStyle], m = this.hairMeshes[R.hairStyle];
    R.hairSlot = list.length; list.push(R); m.count = list.length;
  }
  hairRemove(R) {
    const list = this.hairLists[R.hairStyle], m = this.hairMeshes[R.hairStyle];
    const last = list.pop();
    if (last !== R) {
      list[R.hairSlot] = last; last.hairSlot = R.hairSlot;
      m.setColorAt(last.hairSlot, _c.set(last.hairCol)); if (m.instanceColor) m.instanceColor.needsUpdate = true;
      last._written = false;
    }
    m.count = list.length; R.hairSlot = null;
  }

  update() {
    for (const R of this.rigs) if (!(R.frozen && R._written)) R.write();
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;
    for (const m of this.hairMeshes) m.instanceMatrix.needsUpdate = true;
    this.shadow.instanceMatrix.needsUpdate = true;
  }

  dispose(scene) {
    for (const k in this.meshes) { scene.remove(this.meshes[k]); this.meshes[k].dispose(); }
    for (const m of this.hairMeshes) { scene.remove(m); m.dispose(); }
    scene.remove(this.shadow); this.shadow.dispose();
    if (this.meshes.num) this.meshes.num.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}

export class Rig {
  constructor(crowd, idx) {
    this.crowd = crowd;
    this.idx = idx;
    const J = (this.j = {});
    const mk = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); if (parent) J[parent].add(o); J[name] = o; return o; };
    this.root = mk('root', null, 0, 0, 0);
    mk('pelvis', 'root', 0, 0.95, 0);
    mk('spine', 'pelvis', 0, 0.05, 0);
    mk('neck', 'spine', 0, 0.53, 0);
    mk('shL', 'spine', 0.245, 0.46, 0);
    mk('elL', 'shL', 0, -0.29, 0);
    mk('shR', 'spine', -0.245, 0.46, 0);
    mk('elR', 'shR', 0, -0.29, 0);
    mk('hipL', 'pelvis', 0.1, -0.03, 0);
    mk('knL', 'hipL', 0, -0.43, 0);
    mk('hipR', 'pelvis', -0.1, -0.03, 0);
    mk('knR', 'hipR', 0, -0.43, 0);
    // objek bagian tubuh
    this.parts = [];
    const slotCounter = {};
    for (const [key, joint, pos, scl, ck, rot] of PARTS) {
      const o = new THREE.Object3D();
      o.position.set(pos[0], pos[1], pos[2]);
      o.scale.set(scl[0], scl[1], scl[2]);
      if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
      J[joint].add(o);
      const n = (slotCounter[key] = (slotCounter[key] || 0) + 1) - 1;
      const per = MESH_COUNTS[key] || 1;
      this.parts.push({ key, o, ck, inst: key === 'hair' ? idx : idx * per + n, headPart: HEAD_KEYS.has(key) });
    }
    this.visible = true;
    this.hideHead = false;
    this.frozen = false; // rig statis (mis. pemain cadangan duduk) tidak dihitung ulang tiap frame
    this._written = false;
    this.phase = Math.random() * TAU;
    this.t = Math.random() * 10;
    this.speed = 0;
    this.yOff = 0;
    this.action = null;
    this.hairStyle = 0;
    this.hairSlot = null;
  }

  setLook(L) {
    this.look = L;
    const skin = L.skin || '#e0ac69';
    const shirt = L.shirt || '#ffffff';
    const hair = L.hairColor || '#1a1410';
    const cols = {
      shirt, shorts: L.shorts || '#ffffff', socks: L.socks || shirt, boots: L.boots || '#111111',
      skin, arm: L.longSleeve ? shirt : skin, hand: L.gloves || skin, thigh: L.thigh || skin, hair,
      white: '#ffffff', brow: L.hairStyle === 5 && !L.beard ? '#2a211b' : hair, beard: hair,
      trim: L.trim || (colorDist(L.shorts || '#ffffff', shirt) > 60 ? L.shorts || '#ffffff' : luminance(shirt) > 0.55 ? '#1a1a1a' : '#f2f2f2'),
      numc: L.numColor || (luminance(shirt) > 0.6 ? '#151515' : '#ffffff'),
    };
    const C = this.crowd;
    for (const p of this.parts) {
      if (p.key === 'hair') continue;
      C.meshes[p.key].setColorAt(p.inst, _c.set(cols[p.ck]));
      if (C.meshes[p.key].instanceColor) C.meshes[p.key].instanceColor.needsUpdate = true;
    }
    if (C.cells) { C.cells.setX(this.idx, clamp(L.num | 0, 0, 99)); C.cells.needsUpdate = true; }
    // rambut
    const ns = clamp(L.hairStyle | 0, 0, C.hairMeshes.length - 1);
    if (this.hairSlot == null || ns !== this.hairStyle) {
      if (this.hairSlot != null) C.hairRemove(this);
      this.hairStyle = ns; C.hairAdd(this);
    }
    this.hairCol = cols.hair;
    const hm = C.hairMeshes[this.hairStyle];
    hm.setColorAt(this.hairSlot, _c.set(cols.hair));
    if (hm.instanceColor) hm.instanceColor.needsUpdate = true;
    this.beard = !!L.beard;
    this.showNum = L.num > 0;
    const hScale = (L.height || 1.8) / 1.8;
    const bmi = L.build || 1;
    this.root.scale.set(hScale * bmi, hScale, hScale * bmi);
    const FS = [[1, 1], [1.08, 0.97], [0.94, 1.07]][L.face | 0] || [1, 1];
    for (const p of this.parts) {
      if (FACE_KEYS.has(p.key)) p.o.scale.set(HEAD_S[0] * FS[0], HEAD_S[1] * FS[1], HEAD_S[2] * FS[0]);
    }
    this._written = false;
  }

  setVisible(v) { if (this.visible !== v) this._written = false; this.visible = v; }
  freeze(v = true) { this.frozen = v; this._written = false; }

  write() {
    const C = this.crowd;
    this._written = true;
    const M = C.multi;
    if (!this.visible) {
      for (const p of this.parts) {
        if (p.key === 'hair') C.hairMeshes[this.hairStyle].setMatrixAt(this.hairSlot, ZERO);
        else C.meshes[p.key].setMatrixAt(p.inst, ZERO);
      }
      for (let k = 0; k < M; k++) C.shadow.setMatrixAt(this.idx * M + k, ZERO);
      return;
    }
    this.root.position.y = this.yOff;
    this.root.updateMatrixWorld(true);
    const hh = this.hideHead;
    for (const p of this.parts) {
      const mw = hh && p.headPart ? ZERO : p.o.matrixWorld;
      if (p.key === 'hair') C.hairMeshes[this.hairStyle].setMatrixAt(this.hairSlot, mw);
      else if ((p.key === 'beard' && !this.beard) || (p.key === 'num' && !this.showNum)) C.meshes[p.key].setMatrixAt(p.inst, ZERO);
      else C.meshes[p.key].setMatrixAt(p.inst, mw);
    }
    const x = this.root.position.x, z = this.root.position.z;
    if (C.noShadow) { for (let k = 0; k < M; k++) C.shadow.setMatrixAt(this.idx * M + k, ZERO); }
    else if (M === 1) {
      const s = 1.1 + Math.max(0, this.yOff) * -0.4;
      _m.makeScale(s, 1, s);
      _m.setPosition(x, 0.025, z);
      C.shadow.setMatrixAt(this.idx, _m);
    } else {
      // 4 bayangan memanjang menjauhi menara lampu di pojok stadion
      const h = Math.max(0.3, 1 - this.yOff * 0.6);
      for (let k = 0; k < 4; k++) {
        const dx = k & 1 ? 1 : -1, dz = k & 2 ? 1 : -1;
        const len = 1.9 * h;
        _q.setFromAxisAngle(UP, Math.atan2(dx, dz));
        _s.set(0.62, 1, len);
        _v.set(x + dx * 0.55 * h, 0.022 + k * 0.001, z + dz * 0.55 * h);
        _m.compose(_v, _q, _s);
        C.shadow.setMatrixAt(this.idx * 4 + k, _m);
      }
    }
  }

  place(x, z, face) {
    this.root.position.x = x;
    this.root.position.z = z;
    this.root.rotation.y = face;
  }

  play(type, dur, opt = {}) {
    this.action = { type, t: 0, dur, ...opt };
  }

  // st: {speed, turn, lean, headYaw, celebrate}
  animate(dt, st) {
    const J = this.j;
    this.t += dt;
    const sp = st.speed || 0;
    this.speed = lerp(this.speed, sp, clamp(dt * 8, 0, 1));
    const s = this.speed;
    const run = clamp((s - 1.5) / 6, 0, 1);
    const moving = clamp(s / 1.2, 0, 1);
    const freq = s < 0.2 ? 0 : 0.75 + s * 0.11;
    this.phase += dt * freq * TAU;
    const p = this.phase;
    const A = lerp(0.38, 0.95, run) * moving;
    const sinp = Math.sin(p), cosp = Math.cos(p);
    // dasar: lari / jalan / diam
    J.pelvis.position.set(0, 0.95 - 0.045 * run + Math.abs(cosp) * 0.05 * moving * (0.4 + run), 0);
    J.pelvis.rotation.set(0, sinp * 0.12 * moving, -(st.turn || 0) * 0.12);
    const breath = Math.sin(this.t * 2.1) * 0.02 * (1 - moving);
    J.spine.rotation.set(0.03 + run * 0.26 + (st.lean || 0) + breath, -sinp * 0.16 * moving, 0);
    J.neck.rotation.set(-run * 0.18, clamp(st.headYaw || 0, -0.9, 0.9), 0);
    J.hipL.rotation.set(-sinp * A, 0, 0.02);
    J.hipR.rotation.set(sinp * A, 0, -0.02);
    J.knL.rotation.set((0.06 + Math.max(0, cosp) * lerp(0.55, 1.7, run)) * moving + 0.04, 0, 0);
    J.knR.rotation.set((0.06 + Math.max(0, -cosp) * lerp(0.55, 1.7, run)) * moving + 0.04, 0, 0);
    const armA = A * 0.95;
    J.shL.rotation.set(sinp * armA + breath, 0, 0.1 + 0.06 * run);
    J.shR.rotation.set(-sinp * armA + breath, 0, -0.1 - 0.06 * run);
    const elb = -lerp(0.2, 1.45, Math.max(run, moving * 0.25));
    J.elL.rotation.set(elb, 0, 0);
    J.elR.rotation.set(elb, 0, 0);
    this.yOff = 0;
    if (st.idlePose === 'gk') {
      // kuda-kuda kiper
      const k = 1 - moving;
      J.knL.rotation.x += 0.45 * k; J.knR.rotation.x += 0.45 * k;
      J.hipL.rotation.x -= 0.25 * k; J.hipR.rotation.x -= 0.25 * k;
      J.pelvis.position.y -= 0.08 * k;
      J.spine.rotation.x += 0.22 * k;
      J.shL.rotation.set(-0.5 * k + J.shL.rotation.x * (1 - k), 0, 0.5 * k + 0.1);
      J.shR.rotation.set(-0.5 * k + J.shR.rotation.x * (1 - k), 0, -0.5 * k - 0.1);
      J.elL.rotation.x = -0.9; J.elR.rotation.x = -0.9;
    }
    if (st.idlePose === 'sit') {
      // duduk di bangku cadangan
      const v = this.idx % 3;
      J.pelvis.position.set(0, 0.53, 0); J.pelvis.rotation.set(0, 0, 0);
      J.spine.rotation.set(v === 1 ? -0.12 : 0.12 + breath, 0, 0);
      J.hipL.rotation.set(-1.52, 0, 0.12 + v * 0.04); J.hipR.rotation.set(-1.52, 0, -0.12 - v * 0.04);
      J.knL.rotation.set(1.45, 0, 0); J.knR.rotation.set(v === 2 ? 1.2 : 1.45, 0, 0);
      J.shL.rotation.set(-0.55 + breath, 0, 0.12); J.shR.rotation.set(-0.55 + breath, 0, -0.12);
      J.elL.rotation.set(-0.55, 0, 0); J.elR.rotation.set(-0.55, 0, 0);
    } else if (st.idlePose === 'coach' && moving < 0.5) {
      // pelatih: tangan bersedekap
      const k = 1 - moving * 2;
      J.shL.rotation.set(lerp(J.shL.rotation.x, -0.42, k), lerp(0, -1.05, k), lerp(J.shL.rotation.z, 0.12, k));
      J.shR.rotation.set(lerp(J.shR.rotation.x, -0.42, k), lerp(0, 1.05, k), lerp(J.shR.rotation.z, -0.12, k));
      J.elL.rotation.set(lerp(J.elL.rotation.x, -1.75, k), 0, 0); J.elR.rotation.set(lerp(J.elR.rotation.x, -1.65, k), 0, 0);
    }
    if (st.celebrate) this.celebrate(st.celebrate, st.celebT || 0);
    if (this.action) {
      const a = this.action;
      a.t += dt;
      const u = clamp(a.t / a.dur, 0, 1);
      this.applyAction(a, u);
      if (a.t >= a.dur) this.action = null;
    }
  }

  applyAction(a, u) {
    const J = this.j;
    const L = a.side === 'L';
    const hip = L ? J.hipL : J.hipR, kn = L ? J.knL : J.knR;
    const hipS = L ? J.hipR : J.hipL, knS = L ? J.knR : J.knL;
    const ease = (x) => x * x * (3 - 2 * x);
    switch (a.type) {
      case 'kick':
      case 'pass': {
        const pw = a.type === 'kick' ? 1 : 0.7;
        let h, k;
        if (u < 0.38) { h = lerp(0, 0.75 * pw, ease(u / 0.38)); k = lerp(0.2, 1.35, u / 0.38); }
        else if (u < 0.58) { const v = (u - 0.38) / 0.2; h = lerp(0.75 * pw, -1.25 * pw, v); k = lerp(1.35, 0.08, v); }
        else { const v = ease((u - 0.58) / 0.42); h = lerp(-1.25 * pw, -0.1, v); k = lerp(0.08, 0.25, v); }
        hip.rotation.x = h; kn.rotation.x = k;
        hipS.rotation.x = -0.08; knS.rotation.x = 0.3;
        J.shL.rotation.z = 0.75 * pw; J.shR.rotation.z = -0.75 * pw;
        J.shL.rotation.x = L ? 0.4 : -0.3; J.shR.rotation.x = L ? -0.3 : 0.4;
        J.spine.rotation.x = 0.12 - (u > 0.38 && u < 0.7 ? 0.15 * pw : 0);
        J.pelvis.position.y -= 0.04;
        break;
      }
      case 'slide': {
        const v = u < 0.2 ? ease(u / 0.2) : u > 0.8 ? 1 - ease((u - 0.8) / 0.2) : 1;
        J.pelvis.position.y = lerp(J.pelvis.position.y, 0.32, v);
        J.pelvis.rotation.x = -1.05 * v;
        hip.rotation.x = lerp(hip.rotation.x, -0.55, v); kn.rotation.x = lerp(kn.rotation.x, 0.05, v);
        hipS.rotation.x = lerp(hipS.rotation.x, 0.25, v); knS.rotation.x = lerp(knS.rotation.x, 1.6, v);
        J.spine.rotation.x = lerp(J.spine.rotation.x, 0.6, v);
        J.shL.rotation.set(-0.3 * v, 0, 0.9 * v); J.shR.rotation.set(-0.3 * v, 0, -0.9 * v);
        break;
      }
      case 'tackle': {
        const v = u < 0.4 ? ease(u / 0.4) : 1 - ease((u - 0.4) / 0.6);
        hip.rotation.x = lerp(hip.rotation.x, -1.0, v); kn.rotation.x = lerp(kn.rotation.x, 0.2, v);
        hipS.rotation.x = lerp(hipS.rotation.x, 0.3, v); knS.rotation.x = lerp(knS.rotation.x, 0.6, v);
        J.spine.rotation.x += 0.3 * v;
        J.pelvis.position.y -= 0.12 * v;
        J.shL.rotation.z = 0.6 * v + 0.1; J.shR.rotation.z = -0.6 * v - 0.1;
        break;
      }
      case 'stumble': {
        const v = Math.sin(u * Math.PI);
        J.spine.rotation.x += 0.45 * v;
        J.pelvis.position.y -= 0.1 * v;
        J.shL.rotation.z = 0.9 * v; J.shR.rotation.z = -0.9 * v;
        break;
      }
      case 'dive': {
        const s = a.dir || 1; // +1 ke kiri tubuh (x+), -1 kanan
        const up = u < 0.35 ? ease(u / 0.35) : 1;
        const fall = u > 0.7 ? ease((u - 0.7) / 0.3) : 0;
        J.pelvis.rotation.z = -s * 1.3 * up;
        J.pelvis.position.y = lerp(0.95, 0.75 + (a.high || 0) * 0.5, up) - fall * 0.45;
        J.spine.rotation.set(0.05, 0, s * 0.15 * up);
        J.shL.rotation.set(-2.9 * up, 0, 0.2); J.shR.rotation.set(-2.9 * up, 0, -0.2);
        J.elL.rotation.x = -0.15; J.elR.rotation.x = -0.15;
        J.hipL.rotation.set(-0.1, 0, s > 0 ? 0.15 : 0.35 * up); J.hipR.rotation.set(-0.1, 0, s > 0 ? -0.35 * up : -0.15);
        J.knL.rotation.x = 0.15; J.knR.rotation.x = 0.15;
        this.yOff = (a.high || 0) * 0.5 * Math.sin(clamp(u / 0.7, 0, 1) * Math.PI);
        break;
      }
      case 'hold': {
        J.shL.rotation.set(-1.25, 0, 0.25); J.shR.rotation.set(-1.25, 0, -0.25);
        J.elL.rotation.x = -1.1; J.elR.rotation.x = -1.1;
        break;
      }
      case 'header': {
        const v = Math.sin(u * Math.PI);
        this.yOff = v * 0.45;
        J.spine.rotation.x = lerp(-0.2, 0.45, u) * v + 0.05;
        J.neck.rotation.x = lerp(-0.4, 0.5, u);
        J.shL.rotation.set(-0.4, 0, 0.8 * v); J.shR.rotation.set(-0.4, 0, -0.8 * v);
        J.knL.rotation.x = 0.7 * v; J.knR.rotation.x = 0.7 * v;
        break;
      }
      case 'throw': {
        const v = u < 0.5 ? ease(u / 0.5) : 1 - ease((u - 0.5) / 0.5);
        J.shL.rotation.set(lerp(-3.0, -2.2, u), 0, 0.15); J.shR.rotation.set(lerp(-3.0, -2.2, u), 0, -0.15);
        J.elL.rotation.x = -1.6 * v; J.elR.rotation.x = -1.6 * v;
        J.spine.rotation.x = -0.25 * v + 0.15 * (1 - v);
        break;
      }
      // ---- gestur pelatih ----
      case 'point': { // tunjuk ke depan berulang
        const v = Math.min(1, u * 5) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        const pump = Math.sin(u * Math.PI * 4) * 0.18;
        J.shR.rotation.set(lerp(J.shR.rotation.x, -1.45 + pump, v), 0, lerp(J.shR.rotation.z, -0.15, v)); J.elR.rotation.set(-0.1 * v, 0, 0);
        J.spine.rotation.x += 0.08 * v;
        break;
      }
      case 'push': { // dua tangan mendorong ke depan (tekan!)
        const v = Math.min(1, u * 5) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        const pump = Math.abs(Math.sin(u * Math.PI * 3));
        for (const [sh, el, sg] of [[J.shL, J.elL, 1], [J.shR, J.elR, -1]]) { sh.rotation.set(lerp(sh.rotation.x, -1.3, v), 0, sg * 0.25 * v); el.rotation.set(lerp(el.rotation.x, -1.4 + pump * 1.2, v), 0, 0); }
        J.spine.rotation.x += 0.12 * v;
        break;
      }
      case 'calm': { // telapak ke bawah, turun pelan (tenang)
        const v = Math.min(1, u * 4) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        const w = Math.sin(u * Math.PI * 2.5) * 0.25;
        for (const [sh, el, sg] of [[J.shL, J.elL, 1], [J.shR, J.elR, -1]]) { sh.rotation.set(lerp(sh.rotation.x, -0.9 + w, v), 0, sg * 0.45 * v); el.rotation.set(lerp(el.rotation.x, -0.4, v), 0, 0); }
        break;
      }
      case 'spread': { // lebarkan permainan
        const v = Math.min(1, u * 4) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        const w = Math.sin(u * Math.PI * 3) * 0.2;
        J.shL.rotation.set(-0.3 * v, 0, lerp(J.shL.rotation.z, 1.35 + w, v)); J.shR.rotation.set(-0.3 * v, 0, lerp(J.shR.rotation.z, -1.35 - w, v));
        J.elL.rotation.set(-0.15 * v, 0, 0); J.elR.rotation.set(-0.15 * v, 0, 0);
        break;
      }
      case 'clap': { // tepuk tangan / semangat
        const v = Math.min(1, u * 5) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        const c = Math.abs(Math.sin(u * Math.PI * 6));
        J.shL.rotation.set(lerp(J.shL.rotation.x, -1.25, v), -0.5 * v, lerp(J.shL.rotation.z, 0.05 + c * 0.35, v)); J.shR.rotation.set(lerp(J.shR.rotation.x, -1.25, v), 0.5 * v, lerp(J.shR.rotation.z, -0.05 - c * 0.35, v));
        J.elL.rotation.set(-0.7 * v, 0, 0); J.elR.rotation.set(-0.7 * v, 0, 0);
        break;
      }
      case 'fist': { // kepalkan tangan ke atas
        const v = Math.min(1, u * 5) * (u > 0.8 ? (1 - u) / 0.2 : 1);
        const p2 = Math.sin(u * Math.PI * 4) * 0.2;
        J.shL.rotation.set(-2.6 * v + p2, 0, 0.35 * v); J.shR.rotation.set(-2.6 * v - p2, 0, -0.35 * v);
        J.elL.rotation.set(-0.5 * v, 0, 0); J.elR.rotation.set(-0.5 * v, 0, 0);
        J.neck.rotation.x -= 0.3 * v;
        break;
      }
      case 'flag': { // hakim garis angkat bendera
        const v = Math.min(1, u * 4) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        J.shR.rotation.set(-2.8 * v, 0, -0.2); J.elR.rotation.set(-0.1, 0, 0);
        break;
      }
      case 'wave': {
        J.shR.rotation.set(-2.6, 0, -0.4); J.elR.rotation.set(-0.4 + Math.sin(u * 18) * 0.35, 0, 0);
        break;
      }
    }
  }

  celebrate(name, t) {
    const J = this.j;
    const s = Math.sin(t * 6), c = Math.cos(t * 6);
    switch (name) {
      case 'run_arms': // lari dengan tangan terbuka
        J.shL.rotation.set(-0.2, 0, 1.35 + s * 0.08); J.shR.rotation.set(-0.2, 0, -1.35 - s * 0.08);
        J.elL.rotation.x = -0.1; J.elR.rotation.x = -0.1;
        J.spine.rotation.x = -0.15; J.neck.rotation.x = -0.4;
        break;
      case 'jump_spin': { // lompat berputar lalu mendarat (gaya "SIUU")
        const cyc = t % 2.2;
        if (cyc < 0.7) {
          const u = cyc / 0.7;
          this.yOff = Math.sin(u * Math.PI) * 0.75;
          J.knL.rotation.x = 0.4; J.knR.rotation.x = 0.4;
          J.shL.rotation.set(-0.4, 0, 0.5); J.shR.rotation.set(-0.4, 0, -0.5);
        } else {
          J.hipL.rotation.set(0.05, 0, 0.35); J.hipR.rotation.set(0.05, 0, -0.35);
          J.knL.rotation.x = 0.15; J.knR.rotation.x = 0.15;
          J.pelvis.position.y = 0.9;
          J.shL.rotation.set(0.35, 0, 0.6); J.shR.rotation.set(0.35, 0, -0.6);
          J.elL.rotation.x = -0.15; J.elR.rotation.x = -0.15;
          J.spine.rotation.x = -0.12; J.neck.rotation.x = -0.35;
        }
        break;
      }
      case 'knee_slide':
        J.pelvis.position.y = 0.5;
        J.hipL.rotation.set(-0.1, 0, 0.12); J.hipR.rotation.set(-0.1, 0, -0.12);
        J.knL.rotation.x = 1.75; J.knR.rotation.x = 1.75;
        J.spine.rotation.x = -0.45; J.neck.rotation.x = -0.6;
        J.shL.rotation.set(-2.6, 0, 0.5); J.shR.rotation.set(-2.6, 0, -0.5);
        J.elL.rotation.x = -0.2; J.elR.rotation.x = -0.2;
        break;
      case 'airplane':
        J.shL.rotation.set(0, 0, 1.55); J.shR.rotation.set(0, 0, -1.55);
        J.elL.rotation.x = 0; J.elR.rotation.x = 0;
        J.pelvis.rotation.z = s * 0.25;
        J.spine.rotation.z = s * 0.15;
        break;
      case 'point_sky':
        J.shL.rotation.set(-2.95, 0, 0.25); J.shR.rotation.set(-2.95, 0, -0.25);
        J.elL.rotation.x = -0.1; J.elR.rotation.x = -0.1;
        J.neck.rotation.x = -0.7; J.spine.rotation.x = -0.2;
        break;
      case 'dance':
        J.pelvis.rotation.z = s * 0.22; J.pelvis.position.x = s * 0.06;
        J.shL.rotation.set(-1.5 + c * 1.1, 0, 0.6); J.shR.rotation.set(-1.5 - c * 1.1, 0, -0.6);
        J.elL.rotation.x = -1.2; J.elR.rotation.x = -1.2;
        J.knL.rotation.x = 0.3 + Math.max(0, s) * 0.5; J.knR.rotation.x = 0.3 + Math.max(0, -s) * 0.5;
        break;
      case 'shush': // jari di bibir
        J.shR.rotation.set(-2.1, 0.3, -0.2); J.elR.rotation.x = -2.2;
        J.shL.rotation.set(0.1, 0, 0.3);
        J.neck.rotation.x = 0.1;
        break;
      case 'muscle': // pamer otot
        J.shL.rotation.set(-0.1, 0, 1.4); J.shR.rotation.set(-0.1, 0, -1.4);
        J.elL.rotation.set(-1.9, 0, 0); J.elR.rotation.set(-1.9, 0, 0);
        J.spine.rotation.x = -0.1 + Math.abs(s) * 0.05;
        J.knL.rotation.x = 0.25; J.knR.rotation.x = 0.25;
        break;
      case 'salute':
        J.shR.rotation.set(-2.3, 0, -0.9); J.elR.rotation.x = -2.0;
        J.shL.rotation.set(0, 0, 0.12);
        break;
      default:
        J.shL.rotation.set(-2.7, 0, 0.4); J.shR.rotation.set(-2.7, 0, -0.4);
    }
  }
}

export const CELEBRATIONS = [
  ['run_arms', 'Tangan Terbuka'], ['jump_spin', 'Lompat Putar'], ['knee_slide', 'Meluncur Lutut'], ['airplane', 'Pesawat Terbang'],
  ['point_sky', 'Tunjuk Langit'], ['dance', 'Joget'], ['shush', 'Diam!'], ['muscle', 'Pamer Otot'], ['salute', 'Hormat'],
];

export function lookFromPlayer(p, kit, isGK) {
  const SK = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
  const shirt = isGK ? kit.gk : kit.shirt;
  return {
    shirt, shorts: isGK ? kit.gkShorts : kit.shorts, socks: isGK ? kit.gk : kit.socks, boots: p.boots || (p.id % 3 === 0 ? '#ffffff' : p.id % 3 === 1 ? '#111111' : '#ff6b00'),
    skin: SK[p.skin] || SK[1], hairColor: p.hc, hairStyle: p.hair, beard: p.beard, height: (p.h || 180) / 100, build: clamp(0.92 + ((p.w || 75) - (p.h - 105)) * 0.012, 0.88, 1.15),
    gloves: isGK ? '#d6ff3b' : null, longSleeve: isGK, face: p.face || 0, num: p.num || 0, trim: isGK ? '#111111' : kit.trim,
  };
}
