// Renderer bersama + loop utama dengan pembatas FPS.
import * as THREE from 'three';

export const engine = {
  renderer: null,
  canvas: null,
  scene: null, // objek scene aktif: {scene, camera, update(dt), resize?()}
  fps: 30,
  quality: 1,
  last: 0,
  acc: 0,
  running: false,
  onFrame: null,
  frameCount: 0,
  fpsMeasured: 0,
  _fpsT: 0,
  _fpsN: 0,
};

const QUALITY_RATIO = [0.7, 1.0, 1.5];

export function initEngine(canvas, settings) {
  engine.canvas = canvas;
  engine.fps = settings.fps;
  engine.quality = settings.quality;
  createRenderer();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 300));
  requestAnimationFrame(loop);
}

function createRenderer() {
  if (engine.renderer) engine.renderer.dispose();
  const r = new THREE.WebGLRenderer({ canvas: engine.canvas, antialias: engine.quality >= 2, powerPreference: 'high-performance', alpha: false, stencil: false });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_RATIO[engine.quality] || 1));
  r.outputColorSpace = THREE.SRGBColorSpace;
  engine.renderer = r;
  resize();
}

export function setQuality(q, fps) {
  const changedAA = (q >= 2) !== (engine.quality >= 2);
  engine.quality = q;
  engine.fps = fps;
  if (changedAA) {
    // antialias hanya bisa diubah dengan membuat ulang konteks; cukup ubah pixel ratio saja agar aman
  }
  engine.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_RATIO[q] || 1));
  resize();
}

export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!engine.renderer) return;
  engine.renderer.setSize(w, h, false);
  engine.canvas.style.width = w + 'px';
  engine.canvas.style.height = h + 'px';
  const s = engine.scene;
  if (s && s.camera) { s.camera.aspect = w / h; s.camera.updateProjectionMatrix(); }
  if (s && s.resize) s.resize(w, h);
}

export function setScene(s) {
  if (engine.scene && engine.scene !== s && engine.scene.dispose) engine.scene.dispose();
  engine.scene = s;
  engine.canvas.style.display = s ? 'block' : 'none';
  if (s) { resize(); engine.last = performance.now(); }
}

function loop(t) {
  requestAnimationFrame(loop);
  const s = engine.scene;
  if (!s) { engine.last = t; return; }
  let dt = (t - engine.last) / 1000;
  const minDt = 1 / engine.fps - 0.002;
  if (dt < minDt) return;
  engine.last = t;
  if (dt > 0.1) dt = 0.1;
  engine._fpsT += dt; engine._fpsN++;
  if (engine._fpsT >= 1) { engine.fpsMeasured = Math.round(engine._fpsN / engine._fpsT); engine._fpsT = 0; engine._fpsN = 0; }
  try {
    s.update(dt);
    engine.renderer.render(s.scene, s.camera);
  } catch (e) {
    console.error(e);
    if (window.__reportError) window.__reportError(e);
  }
  engine.frameCount++;
}

// Langit gradasi sederhana
export function skyTexture(top, bottom) {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  x.fillStyle = g; x.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
