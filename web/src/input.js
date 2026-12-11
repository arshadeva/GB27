// Kontrol sentuh: joystick mengambang di kiri + tombol aksi di kanan. Juga keyboard untuk uji di PC.
import { icon } from './icons.js';

export class Controls {
  constructor(container, buttons, opts = {}) {
    this.el = document.createElement('div');
    this.el.className = 'controls';
    this.el.style.setProperty('--bs', opts.size || 1);
    this.move = { x: 0, y: 0 };
    this.btn = {};
    this.defs = buttons;
    this.joy = { id: null, ox: 0, oy: 0 };
    const R = 52;
    this.R = R;
    this.el.innerHTML = `<div class="joy-zone"><div class="joy-base"><div class="joy-knob"></div></div></div><div class="btn-zone"></div>`;
    container.appendChild(this.el);
    this.zone = this.el.querySelector('.joy-zone');
    this.base = this.el.querySelector('.joy-base');
    this.knob = this.el.querySelector('.joy-knob');
    const bz = this.el.querySelector('.btn-zone');
    for (const b of buttons) {
      this.btn[b.id] = { down: false, pressed: false, released: false, t: 0, held: 0 };
      const e = document.createElement('div');
      e.className = 'abtn ' + (b.cls || '');
      e.dataset.id = b.id;
      e.style.right = b.x + 'px';
      e.style.bottom = b.y + 'px';
      if (b.size) { e.style.width = e.style.height = b.size + 'px'; }
      e.innerHTML = `${b.icon ? icon(b.icon, 22) : ''}<span>${b.label}</span>`;
      bz.appendChild(e);
      b.el = e;
      const down = (ev) => { ev.preventDefault(); e.setPointerCapture?.(ev.pointerId); this.press(b.id); };
      const up = (ev) => { ev.preventDefault(); this.release(b.id); };
      e.addEventListener('pointerdown', down);
      e.addEventListener('pointerup', up);
      e.addEventListener('pointercancel', up);
      e.addEventListener('lostpointercapture', up);
    }
    // joystick
    const z = this.zone;
    z.addEventListener('pointerdown', (ev) => {
      if (this.joy.id !== null) return;
      ev.preventDefault();
      z.setPointerCapture?.(ev.pointerId);
      this.joy.id = ev.pointerId;
      const r = z.getBoundingClientRect();
      this.joy.ox = ev.clientX; this.joy.oy = ev.clientY;
      this.base.style.left = ev.clientX - r.left + 'px';
      this.base.style.top = ev.clientY - r.top + 'px';
      this.base.classList.add('on');
      this.setJoy(0, 0);
    });
    z.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.joy.id) return;
      ev.preventDefault();
      this.setJoy(ev.clientX - this.joy.ox, ev.clientY - this.joy.oy);
    });
    const end = (ev) => {
      if (ev.pointerId !== this.joy.id) return;
      this.joy.id = null; this.setJoy(0, 0);
      this.base.classList.remove('on');
      this.base.style.left = ''; this.base.style.top = '';
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    // keyboard
    this.keys = new Set();
    this.kd = (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const b of buttons) if (b.key && b.key.includes(e.code)) this.press(b.id);
    };
    this.ku = (e) => {
      this.keys.delete(e.code);
      for (const b of buttons) if (b.key && b.key.includes(e.code)) this.release(b.id);
    };
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
  }

  setJoy(dx, dy) {
    const R = this.R;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.hypot(dx, dy) / R;
    if (m < 0.12) { this.move.x = 0; this.move.y = 0; return; }
    const k = Math.min(1, (m - 0.12) / 0.8) / m;
    this.move.x = (dx / R) * k; this.move.y = (dy / R) * k;
  }

  press(id) { const b = this.btn[id]; if (!b || b.down) return; b.down = true; b.pressed = true; b.held = 0; const d = this.defs.find((x) => x.id === id); d && d.el && d.el.classList.add('down'); }
  release(id) { const b = this.btn[id]; if (!b || !b.down) return; b.down = false; b.released = true; const d = this.defs.find((x) => x.id === id); d && d.el && d.el.classList.remove('down'); }

  // dipanggil tiap frame sebelum logika
  poll(dt) {
    if (this.joy.id === null) {
      let x = 0, y = 0;
      const K = this.keys;
      if (K.has('KeyA') || K.has('ArrowLeft')) x -= 1;
      if (K.has('KeyD') || K.has('ArrowRight')) x += 1;
      if (K.has('KeyW') || K.has('ArrowUp')) y -= 1;
      if (K.has('KeyS') || K.has('ArrowDown')) y += 1;
      if (x || y) { const d = Math.hypot(x, y); this.move.x = x / d; this.move.y = y / d; this.kbMove = true; }
      else if (this.kbMove) { this.move.x = 0; this.move.y = 0; this.kbMove = false; }
    }
    for (const id in this.btn) { const b = this.btn[id]; if (b.down) b.held += dt; }
  }
  endFrame() { for (const id in this.btn) { const b = this.btn[id]; b.pressed = false; b.released = false; } }

  setLabel(id, label, ic) {
    const d = this.defs.find((x) => x.id === id);
    if (!d || !d.el) return;
    if (d._label === label + ic) return;
    d._label = label + ic;
    d.el.innerHTML = `${ic ? icon(ic, 22) : ''}<span>${label}</span>`;
  }
  show(id, v) { const d = this.defs.find((x) => x.id === id); if (d && d.el) d.el.style.display = v ? '' : 'none'; }

  destroy() {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    this.el.remove();
  }
}
