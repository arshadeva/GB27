// Stadion & lapangan 3D bergaya game bola modern, tetap ringan:
// rumput bergaris potong + aus, tribun mangkuk 2 tingkat, atap + lampu sorot, LED berjalan,
// bendera sudut, bangku cadangan + area teknik. Geometri statis digabung agar draw call sedikit.
import * as THREE from 'three';
import { mergeGeometries as mg } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skyTexture } from './engine.js';

export const HL = 52.5, HW = 34, GOAL_W = 3.66, GOAL_H = 2.44;
// bangku cadangan: home di x=-12, away di x=+12 (sisi dekat kamera, z positif)
export const DUGOUT = { z: HW + 6.2, xs: [-12, 12], len: 9 };
// area teknik pelatih (relatif pusat bangku pada sumbu x)
export const TECH = { hw: 6, z0: HW + 1.3, z1: HW + 4.4 };

const ni = (g) => (g.index ? g.toNonIndexed() : g);
const merge = (arr) => mg(arr.map(ni));

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}
function scaleUV(g, su, sv, ou = 0, ov = 0) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
  return g;
}
const rnd = (a, b) => a + Math.random() * (b - a);

// titik keliling persegi panjang bersudut bulat (offset dari tepi dalam tribun)
function ring(off, cs = 6) {
  const a = HL + 9 + off, b = HW + 9 + off, r = 12 + off;
  const cx = a - 12, cz = b - 12; // pusat busur tetap -> semua cincin sejajar
  const pts = [];
  const corners = [[cx, cz, 0], [-cx, cz, Math.PI / 2], [-cx, -cz, Math.PI], [cx, -cz, Math.PI * 1.5]];
  for (const [x, z, a0] of corners) for (let k = 0; k <= cs; k++) { const t = a0 + (k / cs) * (Math.PI / 2); pts.push([x + Math.cos(t) * r, z + Math.sin(t) * r]); }
  pts.push(pts[0]);
  return pts;
}
// bidang yang mengelilingi stadion antara dua profil (off,y) -> (off,y)
function ringBand(p0, p1, uPerM, v0 = 0, v1 = 1) {
  const A = ring(p0[0]), B = ring(p1[0]);
  const base = ring(0);
  const pos = [], uv = [];
  let acc = 0;
  for (let i = 0; i < A.length - 1; i++) {
    const segL = Math.hypot(base[i + 1][0] - base[i][0], base[i + 1][1] - base[i][1]);
    const u0 = acc * uPerM, u1 = (acc + segL) * uPerM;
    acc += segL;
    const a0 = [A[i][0], p0[1], A[i][1]], a1 = [A[i + 1][0], p0[1], A[i + 1][1]];
    const b0 = [B[i][0], p1[1], B[i][1]], b1 = [B[i + 1][0], p1[1], B[i + 1][1]];
    // segitiga menghadap ke dalam (ke lapangan)
    pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
    uv.push(u0, v0, u0, v1, u1, v0, u1, v0, u0, v1, u1, v1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function buildStadium(scene, opts = {}) {
  const night = !!opts.night;
  const lo = (opts.quality ?? 1) === 0;
  const homeC = opts.homeColor || '#c8102e', awayC = opts.awayColor || '#0c4bb5';
  const group = new THREE.Group();
  scene.add(group);
  scene.background = night ? skyTexture('#01040e', '#16254a') : skyTexture('#3d86d6', '#cfeaff');
  scene.fog = new THREE.Fog(night ? 0x0a1226 : 0xb8dcf7, 170, 380);
  const hemi = new THREE.HemisphereLight(night ? 0xc4d6ff : 0xf4f8ff, night ? 0x26402a : 0x5a7048, night ? 1.35 : 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(night ? 0xf4f7ff : 0xfff6e8, night ? 1.9 : 1.75);
  sun.position.set(night ? 10 : -30, night ? 80 : 60, night ? 25 : 40);
  scene.add(sun);
  const disposables = [];

  // ---------- rumput: garis potong, kotak-kotak halus, bekas aus di mulut gawang ----------
  const GW = HL * 2 + 12, GHt = HW * 2 + 12;
  const TW = lo ? 512 : 1024, TH = lo ? 352 : 704;
  const grassTex = canvasTex(TW, TH, (x, w, h) => {
    const sx = w / GW, sz = h / GHt;
    const X = (m) => (m + GW / 2) * sx, Z = (m) => (m + GHt / 2) * sz;
    x.fillStyle = night ? '#2f8d3d' : '#3c9a45'; x.fillRect(0, 0, w, h);
    // garis potong melintang (tegak lurus garis samping)
    const n = 20, sw = (HL * 2) / n;
    for (let i = -2; i < n + 2; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.075)' : 'rgba(0,30,0,0.07)'; x.fillRect(X(-HL + i * sw), 0, sw * sx + 1, h); }
    // pola memanjang tipis -> efek kotak-kotak
    for (let i = 0; i < 12; i++) { if (i % 2) { x.fillStyle = 'rgba(255,255,255,0.03)'; x.fillRect(0, Z(-HW + (i * HW * 2) / 12), w, ((HW * 2) / 12) * sz); } }
    // butiran rumput
    const N = lo ? 4000 : 14000;
    for (let i = 0; i < N; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(10,50,10,0.16)' : 'rgba(150,210,120,0.12)'; x.fillRect(Math.random() * w, Math.random() * h, 1.5, 1); }
    // aus: mulut gawang, titik penalti, lingkaran tengah
    const wear = (mx, mz, r, a) => { const g = x.createRadialGradient(X(mx), Z(mz), 0, X(mx), Z(mz), r * sx); g.addColorStop(0, `rgba(150,140,80,${a})`); g.addColorStop(1, 'rgba(150,140,80,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(X(mx), Z(mz), r * sx, r * sz * 1.4, 0, 0, 7); x.fill(); };
    for (const s of [-1, 1]) { wear(s * (HL - 2.5), 0, 4.5, 0.32); wear(s * (HL - 11), 0, 2, 0.22); wear(s * (HL - 1), 0, 2.2, 0.28); }
    wear(0, 0, 3, 0.16);
    // tepi lapangan sedikit lebih gelap
    const vg = x.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,20,0,0.22)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
  });
  grassTex.anisotropy = lo ? 2 : 8;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(GW, GHt), new THREE.MeshLambertMaterial({ map: grassTex }));
  grass.rotation.x = -Math.PI / 2;
  group.add(grass);
  const apronTex = canvasTex(64, 64, (x) => { x.fillStyle = night ? '#256d31' : '#2c7a36'; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 220; i++) { x.fillStyle = 'rgba(0,0,0,0.09)'; x.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); } }, [30, 22]);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(240, 180), new THREE.MeshLambertMaterial({ map: apronTex }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02;
  group.add(apron);

  // ---------- garis lapangan ----------
  const pos = [];
  const quad = (x0, z0, x1, z1, w = 0.12) => {
    const dx = x1 - x0, dz = z1 - z0; const L = Math.hypot(dx, dz) || 1;
    const nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2;
    const y = 0.015;
    pos.push(x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz);
  };
  const rect = (x0, z0, x1, z1) => { quad(x0, z0, x1, z0); quad(x1, z0, x1, z1); quad(x1, z1, x0, z1); quad(x0, z1, x0, z0); };
  const arc = (cx, cz, r, a0, a1, seg = 28) => { for (let i = 0; i < seg; i++) { const t0 = a0 + ((a1 - a0) * i) / seg, t1 = a0 + ((a1 - a0) * (i + 1)) / seg; quad(cx + Math.cos(t0) * r, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, cz + Math.sin(t1) * r); } };
  const dashed = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(L / 1); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 0.6) / n; quad(x0 + (x1 - x0) * a, z0 + (z1 - z0) * a, x0 + (x1 - x0) * b, z0 + (z1 - z0) * b, 0.1); } };
  rect(-HL, -HW, HL, HW);
  quad(0, -HW, 0, HW);
  arc(0, 0, 9.15, 0, Math.PI * 2, 48);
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
  for (const xc of DUGOUT.xs) {
    dashed(xc - TECH.hw, TECH.z0, xc + TECH.hw, TECH.z0);
    dashed(xc - TECH.hw, TECH.z0, xc - TECH.hw, TECH.z1);
    dashed(xc + TECH.hw, TECH.z0, xc + TECH.hw, TECH.z1);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: night ? 0xf6f8ff : 0xf4f7f4, polygonOffset: true, polygonOffsetFactor: -2 }));
  group.add(lines);

  // ---------- gawang (tiang + jaring digabung) ----------
  const postGeos = [], netGeos = [];
  for (const s of [-1, 1]) {
    const gx = s * HL;
    for (const z of [-GOAL_W, GOAL_W]) { const g = new THREE.CylinderGeometry(0.06, 0.06, GOAL_H, 8); g.translate(gx, GOAL_H / 2, z); postGeos.push(g); }
    const cb = new THREE.CylinderGeometry(0.06, 0.06, GOAL_W * 2 + 0.12, 8); cb.rotateX(Math.PI / 2); cb.translate(gx, GOAL_H, 0); postGeos.push(cb);
    const depth = 2;
    // penyangga belakang
    for (const z of [-GOAL_W, GOAL_W]) { const g = new THREE.CylinderGeometry(0.03, 0.03, depth, 6); g.rotateZ(Math.PI / 2); g.translate(gx + s * depth / 2, GOAL_H, z); postGeos.push(g); }
    const mkNet = (w, h, px, py, pz, rx, ry, rep) => { const g = new THREE.PlaneGeometry(w, h); scaleUV(g, rep[0], rep[1]); g.rotateX(rx); g.rotateY(ry); g.translate(px, py, pz); netGeos.push(g); };
    mkNet(GOAL_W * 2, GOAL_H, gx + s * depth, GOAL_H / 2, 0, 0, Math.PI / 2, [7, 2.5]);
    mkNet(depth, GOAL_W * 2, gx + s * depth / 2, GOAL_H, 0, Math.PI / 2, 0, [2, 7]);
    mkNet(depth, GOAL_H, gx + s * depth / 2, GOAL_H / 2, -GOAL_W, 0, 0, [2, 2.5]);
    mkNet(depth, GOAL_H, gx + s * depth / 2, GOAL_H / 2, GOAL_W, 0, 0, [2, 2.5]);
  }
  group.add(new THREE.Mesh(merge(postGeos), new THREE.MeshLambertMaterial({ color: 0xffffff })));
  const netTex = canvasTex(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2; for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); } }, [1, 1]);
  group.add(new THREE.Mesh(merge(netGeos), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8 })));

  // ---------- papan LED berjalan (celah di depan bangku cadangan) ----------
  const ads = [['GB27', '#0c2d6b', '#c6ff00'], ['KOPI KENTANG', '#2a1608', '#ffb347'], ['INDO MIE-MIE', '#ffd200', '#d0021b'], ['BOLA MANIA', '#111111', '#ffffff'], ['SEPATU KILAT', '#ff6b00', '#ffffff'], ['ARENA TV', '#00a3ff', '#ffffff'], ['SUSU SAPI', '#ffffff', '#1a5fd0'], ['MOTOR KILAT', '#7d2cff', '#ffffff']];
  const adTex = canvasTex(2048, 64, (x, w, h) => {
    const seg = w / ads.length;
    ads.forEach(([t, bg, fg], i) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, bg); g.addColorStop(1, shade(bg, -0.35));
      x.fillStyle = g; x.fillRect(i * seg, 0, seg, h);
      x.fillStyle = fg; x.font = 'bold italic 34px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, i * seg + seg / 2, h / 2 + 2);
      x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(i * seg, 0, seg, 4);
    });
    // efek piksel LED
    x.fillStyle = 'rgba(0,0,0,0.18)'; for (let yy = 0; yy < h; yy += 3) x.fillRect(0, yy, w, 1);
  }, [1, 1]);
  adTex.wrapS = THREE.RepeatWrapping;
  const boardGeos = [];
  const BH = 0.95;
  const mkBoard = (x0, x1, z, ry) => { const w = Math.abs(x1 - x0); const g = new THREE.PlaneGeometry(w, BH); scaleUV(g, w / 70, 1, Math.random()); g.rotateY(ry); const cx = (x0 + x1) / 2; if (Math.abs(ry) === Math.PI / 2) g.translate(z, BH / 2, cx); else g.translate(cx, BH / 2, z); boardGeos.push(g); };
  mkBoard(-HL - 5, HL + 5, -HW - 4, 0);
  mkBoard(-HL - 5, -19, HW + 4, Math.PI);
  mkBoard(19, HL + 5, HW + 4, Math.PI);
  mkBoard(-HW - 4, HW + 4, -HL - 5, Math.PI / 2);
  mkBoard(-HW - 4, HW + 4, HL + 5, -Math.PI / 2);
  group.add(new THREE.Mesh(merge(boardGeos), new THREE.MeshBasicMaterial({ map: adTex })));

  // ---------- tribun mangkuk 2 tingkat ----------
  const cols = opts.crowdColors || [homeC, '#ffffff', homeC, awayC, '#111111', '#ffd23f'];
  const crowdTex = canvasTex(lo ? 256 : 512, lo ? 128 : 256, (x, w, h) => {
    const rows = 16, rh = h / rows, pw = lo ? 3 : 6;
    for (let r = 0; r < rows; r++) {
      x.fillStyle = r % 2 ? shade(homeC, -0.55) : shade(homeC, -0.45); x.fillRect(0, r * rh, w, rh);
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, r * rh + rh - 2, w, 2);
      for (let c = 0; c < w / pw; c++) {
        if (Math.random() < 0.1) continue;
        const px = c * pw + rnd(-0.6, 0.6), py = r * rh + rnd(0, 1.5);
        const cc = Math.random() < 0.55 ? cols[0] : cols[Math.floor(Math.random() * cols.length)];
        x.fillStyle = cc; x.fillRect(px, py + rh * 0.42, pw - 1, rh * 0.5);
        x.fillStyle = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69', '#3b2a1e'][Math.floor(Math.random() * 5)];
        x.beginPath(); x.arc(px + (pw - 1) / 2, py + rh * 0.3, pw * 0.36, 0, 7); x.fill();
        if (Math.random() < 0.07) { x.fillStyle = cols[0]; x.fillRect(px - 1, py - 2, pw + 1, 3); } // syal/bendera
      }
    }
  });
  crowdTex.wrapS = crowdTex.wrapT = THREE.RepeatWrapping;
  const crowdMat = new THREE.MeshLambertMaterial({ map: crowdTex, side: THREE.DoubleSide });
  const wallMat = new THREE.MeshLambertMaterial({ color: night ? 0x1b2233 : 0x3b4458, side: THREE.DoubleSide });
  const lowerTier = ringBand([0, 1.1], [15, 9.2], 1 / 46, 0, 1.15);
  const upperTier = ringBand([15.4, 10.8], [31, 24.5], 1 / 46, 0.37, 1.45);
  group.add(new THREE.Mesh(merge([lowerTier, upperTier]), crowdMat));
  group.add(new THREE.Mesh(merge([ringBand([-0.01, 0], [0, 1.1], 0.1), ringBand([15, 9.2], [15.4, 9.2], 0.1), ringBand([31, 24.5], [31.2, 28.2], 0.1), ringBand([15.4, 9.2], [15.4, 10.8], 0.1)]), wallMat));
  // pita LED klub di antara tingkat
  const name = (opts.homeName || 'GB27').toUpperCase();
  const ribbonTex = canvasTex(1024, 32, (x, w, h) => {
    x.fillStyle = shade(homeC, -0.6); x.fillRect(0, 0, w, h);
    x.font = 'bold italic 22px Arial, sans-serif'; x.textBaseline = 'middle';
    let px = 6;
    for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#ffffff' : shade(homeC, 0.45); x.fillText(name, px, h / 2 + 1); px += x.measureText(name).width + 22; x.fillStyle = shade(homeC, 0.2); x.fillRect(px - 14, 10, 6, 12); }
  });
  ribbonTex.wrapS = THREE.RepeatWrapping;
  const ribbon = new THREE.Mesh(ringBand([15.38, 9.25], [15.38, 10.75], 1 / 30), new THREE.MeshBasicMaterial({ map: ribbonTex, side: THREE.DoubleSide }));
  group.add(ribbon);
  // atap + strip lampu sorot
  const roofMat = new THREE.MeshLambertMaterial({ color: night ? 0x262d3d : 0xdfe4ec, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(ringBand([19.5, 29.4], [36, 28.2], 0.05), roofMat));
  const stripMat = new THREE.MeshBasicMaterial({ color: night ? 0xfffbe8 : 0xe8eef8, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(ringBand([19.4, 28.9], [19.5, 29.5], 0.05), stripMat));
  let glow = null;
  if (night) {
    const gt = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.25, 'rgba(255,250,220,0.55)'); g.addColorStop(1, 'rgba(255,250,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
    const gp = [];
    const R = ring(19.3, 3);
    for (let i = 0; i < R.length - 1; i++) {
      const [x0, z0] = R[i], [x1, z1] = R[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 9));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; gp.push(x0 + (x1 - x0) * t, 28.9, z0 + (z1 - z0) * t); }
    }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    glow = new THREE.Points(gg, new THREE.PointsMaterial({ map: gt, size: 11, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    group.add(glow);
  }

  // ---------- bendera sudut ----------
  {
    const poles = [], flags = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.CylinderGeometry(0.022, 0.022, 1.5, 5); p.translate(sx * HL, 0.75, sz * HW); poles.push(p);
      const f = new THREE.PlaneGeometry(0.42, 0.3); f.translate(0.21, 0, 0); f.rotateY(sz > 0 ? 0.6 : -0.6); f.translate(sx * HL, 1.32, sz * HW); flags.push(f);
    }
    group.add(new THREE.Mesh(merge(poles), new THREE.MeshLambertMaterial({ color: 0xffffff })));
    group.add(new THREE.Mesh(merge(flags), new THREE.MeshLambertMaterial({ color: night ? 0xffe14d : 0xffd400, side: THREE.DoubleSide })));
  }

  // ---------- bangku cadangan ----------
  {
    const shells = [], seats = [[], []], frames = [];
    DUGOUT.xs.forEach((xc, si) => {
      const sh = new THREE.CylinderGeometry(2, 2, DUGOUT.len, 12, 1, true, 0, 2.3);
      sh.rotateZ(Math.PI / 2); sh.translate(xc, 0, DUGOUT.z); shells.push(sh);
      const seat = new THREE.BoxGeometry(DUGOUT.len - 0.6, 0.08, 0.46); seat.translate(xc, 0.42, DUGOUT.z + 0.55); seats[si].push(seat);
      const back = new THREE.BoxGeometry(DUGOUT.len - 0.6, 0.55, 0.07); back.rotateX(-0.12); back.translate(xc, 0.78, DUGOUT.z + 0.86); seats[si].push(back);
      const floor = new THREE.BoxGeometry(DUGOUT.len, 0.06, 3.4); floor.translate(xc, 0.0, DUGOUT.z + 0.3); frames.push(floor);
      for (const ex of [-1, 1]) { const side = new THREE.CircleGeometry(2, 10, 0, Math.PI); side.rotateY(Math.PI / 2); side.rotateX(0); side.translate(xc + ex * DUGOUT.len / 2, 0, DUGOUT.z); frames.push(side); }
    });
    group.add(new THREE.Mesh(merge(frames), new THREE.MeshLambertMaterial({ color: 0x2a3140, side: THREE.DoubleSide })));
    group.add(new THREE.Mesh(merge(seats[0]), new THREE.MeshLambertMaterial({ color: new THREE.Color(homeC) })));
    group.add(new THREE.Mesh(merge(seats[1]), new THREE.MeshLambertMaterial({ color: new THREE.Color(awayC) })));
    const shell = new THREE.Mesh(merge(shells), new THREE.MeshLambertMaterial({ color: 0xb8d4ee, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
    shell.renderOrder = 3;
    group.add(shell);
  }

  let bounce = 0, adOff = 0, ribOff = 0;
  return {
    group,
    setCheer(v) { bounce = v; },
    update(dt, t) {
      adOff += dt * 0.035; adTex.offset.x = adOff;
      ribOff -= dt * 0.05; ribbonTex.offset.x = ribOff;
      crowdTex.offset.y = bounce > 0 ? Math.abs(Math.sin(t * 11)) * 0.012 * bounce : 0;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  if (amt >= 0) c.lerp(new THREE.Color(1, 1, 1), amt); else c.multiplyScalar(1 + amt);
  return '#' + c.getHexString();
}

export function ballTexture() {
  return canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    const pts = [[32, 32], [96, 20], [160, 36], [224, 24], [64, 88], [128, 80], [192, 92], [0, 96], [256, 96]];
    pts.forEach(([px, py], i) => {
      x.fillStyle = i % 3 === 0 ? '#e3122d' : '#111';
      x.beginPath(); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 - Math.PI / 2; x.lineTo(px + Math.cos(a) * 13, py + Math.sin(a) * 13); } x.closePath(); x.fill();
    });
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, (i * h) / 6 + 10); x.bezierCurveTo(w / 3, (i * h) / 6 - 10, (2 * w) / 3, (i * h) / 6 + 30, w, (i * h) / 6 + 10); x.stroke(); }
  });
}
