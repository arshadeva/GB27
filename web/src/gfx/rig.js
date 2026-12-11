// Karakter manusia low-poly yang dirender dengan instancing (sedikit draw call, ringan untuk HP kentang)
// + animasi prosedural yang halus (lari, tendang, sliding, diving kiper, selebrasi).
import * as THREE from 'three';
import { mergeGeometries as mg } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeGeometries = (arr) => mg(arr.map((g) => (g.index ? g.toNonIndexed() : g)));
import { clamp, lerp } from '../util.js';

const TAU = Math.PI * 2;

function makeGeos() {
  const g = {};
  g.torso = new THREE.CylinderGeometry(0.5, 0.4, 1, 8, 1);
  g.pelvis = new THREE.CylinderGeometry(0.5, 0.46, 1, 8, 1);
  g.head = new THREE.IcosahedronGeometry(0.5, 1);
  g.limb = new THREE.CylinderGeometry(0.5, 0.4, 1, 6, 1);
  g.hand = new THREE.IcosahedronGeometry(0.5, 0);
  g.boot = new THREE.BoxGeometry(1, 1, 1);
  g.eye = new THREE.BoxGeometry(1, 1, 1);
  g.beard = new THREE.BoxGeometry(1, 1, 1);
  g.neck = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
  // gaya rambut (koordinat relatif pusat kepala, kepala ~0.22 x 0.26 x 0.24)
  const cap = (sx, sy, sz, oy = 0.015, oz = -0.01, theta = 0.56) => {
    const c = new THREE.SphereGeometry(0.5, 10, 6, 0, TAU, 0, Math.PI * theta);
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

let GEOS = null;

// Definisi bagian tubuh: [kunciMesh, sendi induk, posisi, skala, kunciWarna]
const PARTS = [
  ['torso', 'spine', [0, 0.27, 0], [0.42, 0.52, 0.25], 'shirt'],
  ['pelvis', 'pelvis', [0, -0.04, 0], [0.37, 0.24, 0.25], 'shorts'],
  ['neck', 'neck', [0, 0.02, 0], [0.09, 0.08, 0.09], 'skin'],
  ['head', 'neck', [0, 0.15, 0.005], [0.215, 0.255, 0.235], 'skin'],
  ['eye', 'neck', [0.048, 0.165, 0.112], [0.035, 0.026, 0.02], 'eyes'],
  ['eye', 'neck', [-0.048, 0.165, 0.112], [0.035, 0.026, 0.02], 'eyes'],
  ['beard', 'neck', [0, 0.075, 0.07], [0.17, 0.09, 0.09], 'beard'],
  ['hair', 'neck', [0, 0.15, 0.005], [1, 1, 1], 'hair'],
  ['limb', 'shL', [0, -0.14, 0], [0.105, 0.29, 0.105], 'shirt'],
  ['limb', 'elL', [0, -0.13, 0], [0.085, 0.27, 0.085], 'arm'],
  ['hand', 'elL', [0, -0.29, 0.01], [0.085, 0.1, 0.07], 'hand'],
  ['limb', 'shR', [0, -0.14, 0], [0.105, 0.29, 0.105], 'shirt'],
  ['limb', 'elR', [0, -0.13, 0], [0.085, 0.27, 0.085], 'arm'],
  ['hand', 'elR', [0, -0.29, 0.01], [0.085, 0.1, 0.07], 'hand'],
  ['limb', 'hipL', [0, -0.21, 0], [0.155, 0.44, 0.155], 'thigh'],
  ['limb', 'knL', [0, -0.2, 0], [0.115, 0.4, 0.115], 'socks'],
  ['boot', 'knL', [0, -0.44, 0.045], [0.1, 0.08, 0.24], 'boots'],
  ['limb', 'hipR', [0, -0.21, 0], [0.155, 0.44, 0.155], 'thigh'],
  ['limb', 'knR', [0, -0.2, 0], [0.115, 0.4, 0.115], 'socks'],
  ['boot', 'knR', [0, -0.44, 0.045], [0.1, 0.08, 0.24], 'boots'],
];
const MESH_COUNTS = { torso: 1, pelvis: 1, neck: 1, head: 1, eye: 2, beard: 1, limb: 8, hand: 2, boot: 2 };

const _m = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();

export class Crowd {
  constructor(scene, max, opts = {}) {
    if (!GEOS) GEOS = makeGeos();
    this.max = max;
    this.rigs = [];
    this.meshes = {};
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mat = mat;
    for (const key in MESH_COUNTS) {
      const m = new THREE.InstancedMesh(GEOS[key], mat, max * MESH_COUNTS[key]);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < m.count; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, _c.set(0xffffff)); }
      scene.add(m);
      this.meshes[key] = m;
    }
    this.hairMeshes = GEOS.hair.map((g) => {
      const m = new THREE.InstancedMesh(g, mat, max);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < max; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, _c.set(0x222222)); }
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
    this.shadow = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false }), max);
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 1;
    for (let i = 0; i < max; i++) this.shadow.setMatrixAt(i, ZERO);
    scene.add(this.shadow);
    this.noShadow = !!opts.noShadow;
    this.counters = {};
  }

  add(look) {
    const idx = this.rigs.length;
    if (idx >= this.max) throw new Error('crowd penuh');
    const R = new Rig(this, idx);
    this.rigs.push(R);
    R.setLook(look);
    return R;
  }

  update() {
    for (const R of this.rigs) R.write();
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;
    for (const m of this.hairMeshes) m.instanceMatrix.needsUpdate = true;
    this.shadow.instanceMatrix.needsUpdate = true;
  }

  dispose(scene) {
    for (const k in this.meshes) { scene.remove(this.meshes[k]); this.meshes[k].dispose(); }
    for (const m of this.hairMeshes) { scene.remove(m); m.dispose(); }
    scene.remove(this.shadow); this.shadow.dispose();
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
    for (const [key, joint, pos, scl, ck] of PARTS) {
      const o = new THREE.Object3D();
      o.position.set(pos[0], pos[1], pos[2]);
      o.scale.set(scl[0], scl[1], scl[2]);
      J[joint].add(o);
      const n = (slotCounter[key] = (slotCounter[key] || 0) + 1) - 1;
      const per = MESH_COUNTS[key] || 1;
      this.parts.push({ key, o, ck, inst: key === 'hair' ? idx : idx * per + n });
    }
    this.visible = true;
    this.phase = Math.random() * TAU;
    this.t = Math.random() * 10;
    this.speed = 0;
    this.yOff = 0;
    this.action = null;
    this.hairStyle = 0;
  }

  setLook(L) {
    this.look = L;
    const skin = L.skin || '#e0ac69';
    const cols = {
      shirt: L.shirt || '#ffffff', shorts: L.shorts || '#ffffff', socks: L.socks || L.shirt || '#ffffff', boots: L.boots || '#111111',
      skin, arm: L.longSleeve ? (L.shirt || '#ffffff') : skin, hand: L.gloves || skin, thigh: L.thigh || skin, hair: L.hairColor || '#1a1410',
      eyes: '#1a1a1a', beard: L.beard ? L.hairColor || '#1a1410' : skin,
    };
    const C = this.crowd;
    for (const p of this.parts) {
      if (p.key === 'hair') continue;
      C.meshes[p.key].setColorAt(p.inst, _c.set(cols[p.ck]));
      if (C.meshes[p.key].instanceColor) C.meshes[p.key].instanceColor.needsUpdate = true;
    }
    // rambut
    const old = this.hairStyle;
    C.hairMeshes[old].setMatrixAt(this.idx, ZERO);
    this.hairStyle = clamp(L.hairStyle | 0, 0, C.hairMeshes.length - 1);
    const hm = C.hairMeshes[this.hairStyle];
    hm.setColorAt(this.idx, _c.set(cols.hair));
    if (hm.instanceColor) hm.instanceColor.needsUpdate = true;
    this.beard = !!L.beard;
    const hScale = (L.height || 1.8) / 1.8;
    const bmi = L.build || 1;
    this.root.scale.set(hScale * bmi, hScale, hScale * bmi);
    const FS = [[1, 1], [1.08, 0.97], [0.94, 1.07]][L.face | 0] || [1, 1];
    for (const p of this.parts) {
      if (p.key === 'head') p.o.scale.set(0.215 * FS[0], 0.255 * FS[1], 0.235 * FS[0]);
    }
  }

  setVisible(v) { this.visible = v; }

  write() {
    const C = this.crowd;
    if (!this.visible) {
      for (const p of this.parts) {
        if (p.key === 'hair') C.hairMeshes[this.hairStyle].setMatrixAt(this.idx, ZERO);
        else C.meshes[p.key].setMatrixAt(p.inst, ZERO);
      }
      C.shadow.setMatrixAt(this.idx, ZERO);
      return;
    }
    this.root.position.y = this.yOff;
    this.root.updateMatrixWorld(true);
    for (const p of this.parts) {
      if (p.key === 'hair') C.hairMeshes[this.hairStyle].setMatrixAt(this.idx, p.o.matrixWorld);
      else if (p.key === 'beard' && !this.beard) C.meshes.beard.setMatrixAt(p.inst, ZERO);
      else C.meshes[p.key].setMatrixAt(p.inst, p.o.matrixWorld);
    }
    if (C.noShadow) C.shadow.setMatrixAt(this.idx, ZERO);
    else {
      const s = 1.1 + Math.max(0, this.yOff) * -0.4;
      _m.makeScale(s, 1, s);
      _m.setPosition(this.root.position.x, 0.025, this.root.position.z);
      C.shadow.setMatrixAt(this.idx, _m);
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
  return {
    shirt: isGK ? kit.gk : kit.shirt, shorts: isGK ? kit.gkShorts : kit.shorts, socks: isGK ? kit.gk : kit.socks, boots: p.boots || (p.id % 3 === 0 ? '#ffffff' : p.id % 3 === 1 ? '#111111' : '#ff6b00'),
    skin: SK[p.skin] || SK[1], hairColor: p.hc, hairStyle: p.hair, beard: p.beard, height: (p.h || 180) / 100, build: clamp(0.92 + ((p.w || 75) - (p.h - 105)) * 0.012, 0.88, 1.15),
    gloves: isGK ? '#d6ff3b' : null, longSleeve: isGK, face: p.face || 0,
  };
}
