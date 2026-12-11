// Stadion & lapangan 3D yang ringan (geometri digabung, tekstur kanvas kecil).
import * as THREE from 'three';
import { skyTexture } from './engine.js';

export const HL = 52.5, HW = 34, GOAL_W = 3.66, GOAL_H = 2.44;

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 2;
  return t;
}

export function buildStadium(scene, opts = {}) {
  const night = !!opts.night;
  const group = new THREE.Group();
  scene.add(group);
  scene.background = night ? skyTexture('#020818', '#1b2a4a') : skyTexture('#4a90d9', '#bfe3ff');
  scene.fog = new THREE.Fog(night ? 0x0b1428 : 0xaad4f5, 120, 260);
  const hemi = new THREE.HemisphereLight(night ? 0xbfd4ff : 0xffffff, night ? 0x223322 : 0x556644, night ? 1.6 : 1.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, night ? 1.2 : 1.6);
  sun.position.set(-30, 60, 40);
  scene.add(sun);

  // rumput bergaris
  const grassTex = canvasTex(512, 32, (x, w, h) => {
    const n = 18;
    for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? '#3d9a46' : '#348a3d'; x.fillRect((i * w) / n, 0, w / n + 1, h); }
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '20,60,20' : '120,190,110'},0.12)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  });
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(HL * 2 + 6, HW * 2 + 6), new THREE.MeshLambertMaterial({ map: grassTex }));
  grass.rotation.x = -Math.PI / 2;
  group.add(grass);
  const apronTex = canvasTex(64, 64, (x) => { x.fillStyle = '#2b7434'; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 200; i++) { x.fillStyle = 'rgba(0,0,0,0.08)'; x.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); } }, [20, 14]);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), new THREE.MeshLambertMaterial({ map: apronTex }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02;
  group.add(apron);

  // garis lapangan
  const pos = [];
  const quad = (x0, z0, x1, z1, w = 0.12) => {
    const dx = x1 - x0, dz = z1 - z0; const L = Math.hypot(dx, dz) || 1;
    const nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2;
    const y = 0.015;
    pos.push(x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz);
  };
  const rect = (x0, z0, x1, z1) => { quad(x0, z0, x1, z0); quad(x1, z0, x1, z1); quad(x1, z1, x0, z1); quad(x0, z1, x0, z0); };
  const arc = (cx, cz, r, a0, a1, seg = 28) => { for (let i = 0; i < seg; i++) { const t0 = a0 + ((a1 - a0) * i) / seg, t1 = a0 + ((a1 - a0) * (i + 1)) / seg; quad(cx + Math.cos(t0) * r, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, cz + Math.sin(t1) * r); } };
  rect(-HL, -HW, HL, HW);
  quad(0, -HW, 0, HW);
  arc(0, 0, 9.15, 0, Math.PI * 2, 40);
  arc(0, 0, 0.25, 0, Math.PI * 2, 8);
  for (const s of [-1, 1]) {
    const gx = s * HL;
    rect(gx - s * 16.5, -20.16, gx, 20.16);
    rect(gx - s * 5.5, -9.16, gx, 9.16);
    arc(gx - s * 11, 0, 0.2, 0, Math.PI * 2, 8);
    const a = Math.acos(5.5 / 9.15);
    if (s > 0) arc(gx - 11, 0, 9.15, Math.PI - a, Math.PI + a, 16); else arc(gx + 11, 0, 9.15, -a, a, 16);
  }
  for (const [cx, cz, a0] of [[-HL, -HW, 0], [HL, -HW, Math.PI / 2], [HL, HW, Math.PI], [-HL, HW, -Math.PI / 2]]) arc(cx, cz, 1, a0, a0 + Math.PI / 2, 6);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xf4f7f4, polygonOffset: true, polygonOffsetFactor: -2 }));
  group.add(lines);

  // gawang
  const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const netTex = canvasTex(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 2; for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); } }, [1, 1]);
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.75 });
  for (const s of [-1, 1]) {
    const gx = s * HL;
    const g = new THREE.Group();
    const pg = new THREE.CylinderGeometry(0.06, 0.06, GOAL_H, 8);
    for (const z of [-GOAL_W, GOAL_W]) { const m = new THREE.Mesh(pg, postMat); m.position.set(gx, GOAL_H / 2, z); g.add(m); }
    const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, GOAL_W * 2 + 0.12, 8), postMat);
    cb.rotation.x = Math.PI / 2; cb.position.set(gx, GOAL_H, 0); g.add(cb);
    const depth = 2;
    const mkNet = (w, h, px, py, pz, rx, ry, rep) => { const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(rep[0], rep[1]); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat.clone()); m.material.map = t; m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); g.add(m); };
    mkNet(GOAL_W * 2, GOAL_H, gx + s * depth, GOAL_H / 2, 0, 0, Math.PI / 2, [7, 2.5]);
    mkNet(depth, GOAL_W * 2, gx + s * depth / 2, GOAL_H, 0, Math.PI / 2, 0, [2, 7]);
    mkNet(depth, GOAL_H, gx + s * depth / 2, GOAL_H / 2, -GOAL_W, 0, 0, [2, 2.5]);
    mkNet(depth, GOAL_H, gx + s * depth / 2, GOAL_H / 2, GOAL_W, 0, 0, [2, 2.5]);
    group.add(g);
  }

  // papan iklan
  const ads = ['GB27', 'GAME BOLA', 'KOPI KENTANG', 'INDO MIE-MIE', 'BOLA MANIA', 'SEPATU KILAT', 'GB27'];
  const adTex = canvasTex(1024, 64, (x, w, h) => {
    const cols = ['#0c2d6b', '#c6ff00', '#e3122d', '#111111', '#ff6b00', '#00a3ff', '#7d2cff'];
    const seg = w / ads.length;
    ads.forEach((a, i) => { x.fillStyle = cols[i % cols.length]; x.fillRect(i * seg, 0, seg, h); x.fillStyle = i % cols.length === 1 ? '#111' : '#fff'; x.font = 'bold italic 24px Arial'; x.textAlign = 'center'; x.fillText(a, i * seg + seg / 2, 44); });
  }, [1, 1]);
  const adMat = new THREE.MeshBasicMaterial({ map: adTex });
  const boards = [[0, -HW - 4, HL * 2 + 8, 0], [0, HW + 4, HL * 2 + 8, Math.PI], [-HL - 5, 0, HW * 2 + 6, Math.PI / 2], [HL + 5, 0, HW * 2 + 6, -Math.PI / 2]];
  for (const [x, z, w, ry] of boards) {
    const t = adTex.clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping; t.repeat.set(w / 60, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(x, 0.45, z); m.rotation.y = ry; group.add(m);
  }

  // tribun penonton
  const crowdTex = canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = night ? '#1a1f2e' : '#3a3f4e'; x.fillRect(0, 0, w, h);
    const cols = opts.crowdColors || ['#e3122d', '#ffffff', '#0c4bb5', '#ffd23f', '#111111', '#2ee59d', '#ff6b00'];
    for (let r = 0; r < 16; r++) for (let c = 0; c < 64; c++) {
      if (Math.random() < 0.12) continue;
      x.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      x.fillRect(c * 4 + Math.random(), r * 8 + 2, 3, 3);
      x.fillStyle = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69'][Math.floor(Math.random() * 4)];
      x.fillRect(c * 4 + 0.5 + Math.random(), r * 8, 2, 2);
    }
  });
  crowdTex.wrapS = crowdTex.wrapT = THREE.RepeatWrapping;
  const standMat = new THREE.MeshLambertMaterial({ map: crowdTex });
  const roofMat = new THREE.MeshLambertMaterial({ color: night ? 0x2a3140 : 0xd8dde6, side: THREE.DoubleSide });
  const stands = [];
  const mkStand = (len, x, z, ry, rep) => {
    const sg = new THREE.Group();
    const depth = 22, h = 16;
    const t = crowdTex.clone(); t.needsUpdate = true; t.repeat.set(rep, 3);
    const slope = new THREE.Mesh(new THREE.PlaneGeometry(len, Math.hypot(depth, h)), new THREE.MeshLambertMaterial({ map: t }));
    slope.rotation.x = -Math.atan2(h, depth);
    slope.position.set(0, h / 2 + 1, -depth / 2);
    sg.add(slope);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(len, 8), roofMat);
    back.position.set(0, h + 5, -depth); sg.add(back);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(len, 14), roofMat);
    roof.rotation.x = Math.PI / 2 - 0.12; roof.position.set(0, h + 9, -depth + 6); sg.add(roof);
    sg.position.set(x, 0, z); sg.rotation.y = ry;
    group.add(sg);
    stands.push(slope);
  };
  mkStand(HL * 2 + 20, 0, -HW - 7, 0, 10);
  mkStand(HL * 2 + 20, 0, HW + 7, Math.PI, 10);
  mkStand(HW * 2 + 14, -HL - 8, 0, Math.PI / 2, 6);
  mkStand(HW * 2 + 14, HL + 8, 0, -Math.PI / 2, 6);

  // menara lampu
  const towerMat = new THREE.MeshLambertMaterial({ color: 0x9aa3b2 });
  const lampMat = new THREE.MeshBasicMaterial({ color: night ? 0xffffff : 0xeef3ff });
  for (const [x, z] of [[-HL - 14, -HW - 14], [HL + 14, -HW - 14], [-HL - 14, HW + 14], [HL + 14, HW + 14]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 38, 6), towerMat); t.position.set(x, 19, z); group.add(t);
    const l = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 1), lampMat); l.position.set(x * 0.97, 39, z * 0.97); l.lookAt(0, 0, 0); group.add(l);
  }
  let bounce = 0;
  return {
    group,
    setCheer(v) { bounce = v; },
    update(dt, t) {
      if (bounce > 0) for (const s of stands) s.material.map.offset.y = Math.abs(Math.sin(t * 12)) * 0.01 * bounce;
    },
  };
}

export function ballTexture() {
  return canvasTex(128, 64, (x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#111';
    const pts = [[16, 16], [48, 10], [80, 18], [112, 12], [32, 44], [64, 40], [96, 46], [0, 48], [128, 48]];
    for (const [px, py] of pts) { x.beginPath(); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; x.lineTo(px + Math.cos(a) * 7, py + Math.sin(a) * 7); } x.closePath(); x.fill(); }
  });
}
