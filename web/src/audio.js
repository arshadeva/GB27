// Suara prosedural (tanpa file audio): peluit, tendangan, sorakan penonton, klik.
let ctx = null, master = null, crowdGain = null, crowdSrc = null, enabled = true;

function ac() {
  if (!enabled) return null;
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    } catch (e) { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setSound(on) { enabled = on; if (!on) stopCrowd(); }
export function unlockAudio() { ac(); }

let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  const c = ctx; const len = c.sampleRate * 2;
  noiseBuf = c.createBuffer(1, len, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  return noiseBuf;
}

export function whistle(len = 0.35, times = 1) {
  const c = ac(); if (!c) return;
  for (let k = 0; k < times; k++) {
    const t0 = c.currentTime + k * (len + 0.12);
    const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'sine'; o.frequency.value = 2650;
    lfo.frequency.value = 38; lg.gain.value = 90; lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.18, t0 + 0.02); g.gain.setValueAtTime(0.18, t0 + len - 0.05); g.gain.linearRampToValueAtTime(0, t0 + len);
    o.connect(g); g.connect(master);
    o.start(t0); lfo.start(t0); o.stop(t0 + len + 0.05); lfo.stop(t0 + len + 0.05);
  }
}

export function kick(power = 0.6) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(150 + power * 60, t0); o.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
  g.gain.setValueAtTime(0.25 + power * 0.35, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.16);
  const n = c.createBufferSource(); n.buffer = noise();
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
  const ng = c.createGain(); ng.gain.setValueAtTime(0.15 * power, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
  n.connect(f); f.connect(ng); ng.connect(master); n.start(t0, Math.random()); n.stop(t0 + 0.06);
}

export function startCrowd(level = 0.2) {
  const c = ac(); if (!c) return;
  if (crowdSrc) return;
  crowdSrc = c.createBufferSource(); crowdSrc.buffer = noise(); crowdSrc.loop = true;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
  crowdGain = c.createGain(); crowdGain.gain.value = level;
  crowdSrc.connect(f); f.connect(crowdGain); crowdGain.connect(master);
  crowdSrc.start();
}
export function crowdLevel(v) {
  if (!crowdGain || !ctx) return;
  crowdGain.gain.setTargetAtTime(v, ctx.currentTime, 0.4);
}
export function stopCrowd() {
  if (crowdSrc) { try { crowdSrc.stop(); } catch (e) { /* */ } crowdSrc = null; crowdGain = null; }
}
export function roar() {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime;
  const n = c.createBufferSource(); n.buffer = noise();
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.4;
  const g = c.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.9, t0 + 0.4); g.gain.exponentialRampToValueAtTime(0.01, t0 + 4);
  n.connect(f); f.connect(g); g.connect(master); n.start(t0); n.stop(t0 + 4);
}
export function click() {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(880, t0); o.frequency.exponentialRampToValueAtTime(1500, t0 + 0.05);
  g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.09);
}
export function chime(up = true) {
  const c = ac(); if (!c) return;
  const t0 = c.currentTime;
  [0, 0.09, 0.18].forEach((d, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = (up ? [660, 880, 1320] : [520, 440, 330])[i];
    g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.12, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.35);
    o.connect(g); g.connect(master); o.start(t0 + d); o.stop(t0 + d + 0.4);
  });
}
