// Mesin pertandingan 3D: fisika bola, AI tim, kontrol pemain, kiper, bola mati, gol, HUD.
import * as THREE from 'three';
import { Crowd, lookFromPlayer } from '../gfx/rig.js';
import { buildStadium, ballTexture, HL, HW, GOAL_W, GOAL_H, DUGOUT, TECH } from '../gfx/stadium.js';
import { FORMATIONS, POS_GROUP, posPenalty } from '../db.js';
import { Controls } from '../input.js';
import { crestSVG } from '../crest.js';
import { icon } from '../icons.js';
import * as SFX from '../audio.js';
import { clamp, lerp, angDiff, colorDist, esc, gauss, luminance } from '../util.js';

const _v3 = new THREE.Vector3();
const SKINS = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
export const GESTURES = [
  ['attack', 'Serang', 'bolt'], ['defend', 'Bertahan', 'shield'], ['press', 'Tekan', 'run'],
  ['calm', 'Tenang', 'hand'], ['wide', 'Melebar', 'swap'], ['hype', 'Semangat', 'fire'],
];
const MENT_NAME = ['Bertahan', 'Seimbang', 'Menyerang'], PRESS_NAME = ['Rendah', 'Normal', 'Tinggi'];

const G = 9.81, BR = 0.11;
export const DIFF_NAMES = ['Easy', 'Regular', 'Profesional', 'Top Player', 'Expert'];
const DIFF = {
  react: [0.6, 0.45, 0.34, 0.26, 0.18],
  speed: [0.86, 0.93, 1.0, 1.03, 1.06],
  passErr: [1.7, 1.3, 1.0, 0.8, 0.62],
  shotErr: [1.6, 1.25, 1.0, 0.85, 0.7],
  tackle: [0.6, 0.85, 1.0, 1.12, 1.25],
  tackleRate: [0.6, 0.95, 1.4, 1.8, 2.3],
  pressers: [1, 1, 2, 2, 2],
  gkAI: [0.72, 0.85, 0.95, 1.02, 1.08],
  gkUser: [1.12, 1.02, 0.95, 0.9, 0.86],
  userAssist: [0.55, 0.75, 1.0, 1.05, 1.15],
  aiBonus: [-6, -3, 0, 2, 4],
};

function kitsFor(home, away) {
  const hk = { shirt: home.c1, shorts: colorDist(home.c1, home.c2) < 60 ? '#ffffff' : home.c2, socks: home.c1, gk: '#1fd17c', gkShorts: '#111111' };
  let ak = { shirt: away.c1, shorts: colorDist(away.c1, away.c2) < 60 ? '#111111' : away.c2, socks: away.c1, gk: '#ff9f1c', gkShorts: '#111111' };
  if (colorDist(home.c1, away.c1) < 140) {
    const alt = colorDist(away.c2, home.c1) > 160 ? away.c2 : colorDist('#ffffff', home.c1) > 160 ? '#ffffff' : '#1a1a2e';
    ak = { ...ak, shirt: alt, socks: alt, shorts: colorDist(alt, away.c1) < 60 ? '#ffffff' : away.c1 };
  }
  return { hk, ak };
}

export function createMatch(opts) {
  const M = new MatchScene(opts);
  return M;
}

class MP {
  constructor(m, team, p, idx, slot) {
    this.m = m; this.team = team; this.idx = idx; this.slot = slot; this.sp = slot[0];
    this.isGK = slot[0] === 'GK';
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0; this.face = 0;
    this.stun = 0; this.kickCD = 0; this.holdT = 0; this.decT = 0; this.tackleCD = 0; this.lunge = 0; this.lungeDir = [0, 0];
    this.runT = 0; this.noCatch = 0; this.turn = 0;
    this.rig = null;
    this.celebrate = null; this.celebT = 0;
    this.setPlayer(p);
  }
  setPlayer(p) {
    const team = this.team;
    this.p = p;
    const a = p.a;
    const bonus = team.aiBonus;
    if (this.isGK) {
      this.pac = a[4]; this.sho = 40; this.pas = a[2]; this.dri = 45; this.def = 40; this.phy = 70; this.gk = (a[0] + a[1] + a[3] + a[5]) / 4 + bonus;
    } else {
      this.pac = a[0] + bonus; this.sho = a[1] + bonus; this.pas = a[2] + bonus; this.dri = a[3] + bonus; this.def = a[4] + bonus; this.phy = a[5] + bonus;
    }
    this.maxSpeed = (6.6 + clamp(this.pac, 30, 99) * 0.028) * team.speedMul;
    if (this.isGK) this.maxSpeed *= 0.9;
    this.stamina = 100; this.fat = 0;
    this.st = { g: 0, a: 0, sh: 0, sot: 0, ps: 0, pc: 0, tk: 0, tkw: 0, sv: 0, int: 0, touch: 0 };
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
}

class MatchScene {
  constructor(o) {
    this.o = o;
    this.state = o.state;
    this.diff = clamp(o.difficulty ?? 1, 0, 4);
    this.halfMinutes = o.halfMinutes || 3;
    this.timeScale = 45 / this.halfMinutes; // detik game per detik nyata
    this.q = o.quality ?? 1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 450);
    this.scene.add(this.camera); // agar tangan POV pelatih (anak kamera) ikut dirender
    this.night = o.night ?? Math.random() < 0.5;
    const home = this.state.clubs[o.homeId], away = this.state.clubs[o.awayId];
    this.homeClub = home; this.awayClub = away;
    const { hk, ak } = kitsFor(home, away);
    this.stadium = buildStadium(this.scene, { night: this.night, quality: this.q, homeColor: home.c1, awayColor: away.c1, homeName: home.name, crowdColors: [home.c1, home.c2, home.c1, '#ffffff', away.c1, '#222222'] });
    this.coachSide = o.coachSide || null;
    const benchH = (o.homeBench || []).slice(0, 7), benchA = (o.awayBench || []).slice(0, 7);
    this.showBench = this.q > 0 || !!this.coachSide;
    const nRigs = 22 + 3 + 2 + (this.showBench ? benchH.length + benchA.length : 0);
    this.crowd = new Crowd(this.scene, nRigs, { multiShadow: this.night && this.q > 0, lo: this.q === 0, night: this.night });
    // bola
    const bm = new THREE.Mesh(new THREE.IcosahedronGeometry(BR, 2), new THREE.MeshLambertMaterial({ map: ballTexture() }));
    this.ballMesh = bm; this.scene.add(bm);
    // penanda pemain yang dikontrol
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 24), new THREE.MeshBasicMaterial({ color: 0xc6ff00, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.renderOrder = 2;
    this.ring = ring; this.scene.add(ring);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0xc6ff00 }));
    arrow.rotation.x = Math.PI; this.arrow = arrow; this.scene.add(arrow);
    const tgt = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
    tgt.rotation.x = -Math.PI / 2; tgt.position.y = 0.03; tgt.visible = false; this.passMark = tgt; this.scene.add(tgt);

    this.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, kickT: 0, shot: null, shotId: 0, target: null, spin: 0 };
    this.teams = [this.mkTeam('home', home, o.homeXI, o.homeFormation, hk), this.mkTeam('away', away, o.awayXI, o.awayFormation, ak)];
    this.teams[0].opp = this.teams[1]; this.teams[1].opp = this.teams[0];
    this.all = [...this.teams[0].mps, ...this.teams[1].mps];
    this.humanTeam = o.humanSide === 'home' ? this.teams[0] : o.humanSide === 'away' ? this.teams[1] : null;
    this.coachTeam = this.coachSide === 'home' ? this.teams[0] : this.coachSide === 'away' ? this.teams[1] : null;
    if (this.coachTeam) this.humanTeam = null;
    this.mode = o.controlMode || 'team';
    this.userMP = o.userPid != null ? this.all.find((m) => m.p.id === o.userPid) : null;
    if (this.mode === 'player' && !this.userMP) this.mode = 'team';
    if (this.humanTeam) this.controlled = this.mode === 'player' ? this.userMP : this.humanTeam.mps[9] || this.humanTeam.mps[1];
    // bangku cadangan, pelatih & perangkat pertandingan
    this.teams[0].bench = benchH.map((p) => ({ p, out: false })); this.teams[1].bench = benchA.map((p) => ({ p, out: false }));
    this.buildPeople(hk, ak);
    this.half = o.startHalf || 1;
    this.clock = this.half === 2 ? 45 * 60 : 0;
    this.score = [o.startScore ? o.startScore[0] : 0, o.startScore ? o.startScore[1] : 0];
    this.events = o.startEvents ? o.startEvents.slice() : [];
    this.poss = [1, 1];
    this.stats = [{ sh: 0, sot: 0, ps: 0, pc: 0, cor: 0 }, { sh: 0, sot: 0, ps: 0, pc: 0, cor: 0 }];
    this.time = 0;
    this.phase = 'kickoff';
    this.phaseT = 0;
    this.restart = null;
    this.paused = false;
    this.speedMul = 1;
    this.camModes = this.coachTeam ? ['coach', 'broadcast', 'close'] : this.mode === 'player' && this.userMP ? ['pov', 'broadcast', 'close'] : ['broadcast', 'close'];
    this.camMode = this.camModes.includes(o.camera) ? o.camera : this.coachTeam ? 'coach' : 'broadcast';
    this.camPos = new THREE.Vector3(0, 30, 40);
    this.camLook = new THREE.Vector3();
    this.povYaw = 0; this.povPitch = -0.1; this.basisYaw = null;
    this.zoom = 0; this.follow = true; this.dragT = 0;
    this.userRequest = 0;
    this.chargeB = 0;
    this.buildHUD();
    if (this.coachTeam) this.buildArms();
    this.applyCamMode();
    this.setDirs();
    this.setupKickoff(this.half === 1 ? this.teams[0] : this.teams[1]);
    SFX.startCrowd(0.18);
    this.cheer = 0;
    window.__match = this;
  }

  // ---------- pelatih, pemain cadangan, wasit ----------
  buildPeople(hk, ak) {
    const C = this.crowd;
    const mkLook = (o) => ({ boots: '#111111', skin: SKINS[o.skin ?? 2], hairColor: o.hc || '#1a1410', hairStyle: o.hair ?? 0, beard: !!o.beard, height: o.h || 1.8, build: o.build || 1, face: o.face || 0, ...o.kit });
    // pelatih kedua tim
    const r = (seed) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };
    this.coaches = this.teams.map((t, i) => {
      const seed = t.club.id + 7;
      const suit = i === 0 ? '#1a1f2e' : '#2b2b2b';
      const look = mkLook({ skin: Math.floor(r(seed) * 5), hc: ['#1a1410', '#3b2a1e', '#9a9a9a', '#d9d9d9'][Math.floor(r(seed + 1) * 4)], hair: [0, 1, 5][Math.floor(r(seed + 2) * 3)], beard: r(seed + 3) < 0.4, h: 1.74 + r(seed + 4) * 0.12, kit: { shirt: suit, shorts: suit, thigh: suit, socks: suit, longSleeve: true, trim: '#ffffff' } });
      const xc = DUGOUT.xs[i];
      const c = { team: t, xc, x: xc + (i ? -2 : 2), z: TECH.z0 + 1.4, vx: 0, vz: 0, face: Math.PI, tx: null, tz: null, wanderT: 2 + Math.random() * 4, gestT: 6 + Math.random() * 8, rig: C.add(look) };
      c.rig.place(c.x, c.z, c.face);
      t.coach = c;
      return c;
    });
    // pemain cadangan duduk di bangku
    this.teams.forEach((t, i) => {
      t.benchRigs = [];
      t.subs = 0; t.subbedOut = []; t.tac = { ment: 0, press: 1, width: 0, calm: 0, boost: 0 };
      if (!this.showBench) return;
      const xc = DUGOUT.xs[i];
      t.bench.forEach((b, k) => {
        const R = C.add(this.benchLook(b.p, t.kit));
        R.place(xc - 3.3 + k * 1.1, DUGOUT.z + 0.5, Math.PI);
        R.animate(0.016, { idlePose: 'sit' });
        R.freeze();
        t.benchRigs.push(R);
      });
    });
    // wasit + 2 hakim garis
    const yellowish = [hk.shirt, ak.shirt].some((c) => colorDist(c, '#ffd400') < 150);
    const refKit = { shirt: yellowish ? '#151515' : '#ffd400', shorts: '#111111', socks: '#111111', trim: '#111111', longSleeve: false };
    this.officials = [0, 1, 2].map((k) => {
      const o = { k, x: k === 0 ? -3 : k === 1 ? 10 : -10, z: k === 0 ? -8 : k === 1 ? -HW - 1 : HW + 1, vx: 0, vz: 0, face: k === 2 ? Math.PI : 0 };
      o.rig = C.add(mkLook({ skin: [1, 2, 3][k], hc: '#1a1410', hair: [5, 1, 0][k], h: 1.8, kit: refKit }));
      o.rig.place(o.x, o.z, o.face);
      return o;
    });
  }
  benchLook(p, kit) {
    const L = lookFromPlayer(p, kit, false);
    return { ...L, shirt: '#1d2438', longSleeve: true, trim: kit.shirt, num: 0 };
  }

  mkTeam(side, club, xi, formation, kit) {
    const team = { side, club, kit, formation: formation || '4-3-3', mps: [], dir: 1, opp: null, score: 0, pressExtra: 0 };
    const ref = this.o.humanSide || this.o.coachSide || null; // sisi pemain manusia / pelatih
    const opp = !!ref && ref !== side; // tim lawan AI -> terkena tingkat kesulitan
    const human = !!this.o.humanSide && this.o.humanSide === side;
    const d = this.diff;
    team.aiBonus = opp ? DIFF.aiBonus[d] : 0;
    team.speedMul = opp ? DIFF.speed[d] : 1;
    team.react = opp ? DIFF.react[d] : 0.34;
    team.passErr = opp ? DIFF.passErr[d] : human ? 1 / DIFF.userAssist[d] : 1;
    team.shotErr = opp ? DIFF.shotErr[d] : human ? 1 / DIFF.userAssist[d] : 1;
    team.tackle = opp ? DIFF.tackle[d] : 1;
    team.tackleRate = opp ? DIFF.tackleRate[d] : 1.3;
    team.pressers = opp ? DIFF.pressers[d] : this.o.coachSide === side ? 2 : 1;
    team.gkMul = ref ? (opp ? DIFF.gkAI[d] : human ? DIFF.gkUser[d] : 0.95) : 0.95;
    const slots = FORMATIONS[team.formation] || FORMATIONS['4-3-3'];
    xi.forEach((p, i) => {
      const mp = new MP(this, team, p, i, slots[i]);
      mp.rig = this.crowd.add(lookFromPlayer(p, kit, mp.isGK));
      team.mps.push(mp);
    });
    team.gk = team.mps.find((m) => m.isGK) || team.mps[0];
    return team;
  }

  setDirs() {
    const h = this.half === 1 ? 1 : -1;
    this.teams[0].dir = h; this.teams[1].dir = -h;
  }

  // ---------- util koordinat ----------
  fx(team, x) { return (x * team.dir + HL) / (2 * HL); }
  wx(team, f) { return team.dir * (f * 2 * HL - HL); }
  wz(team, sz) { return team.dir * sz; }

  // ---------- HUD ----------
  buildHUD() {
    const hud = document.createElement('div');
    hud.className = 'hud' + (this.coachTeam ? ' coachmode' : '');
    const H = this.homeClub, A = this.awayClub;
    hud.innerHTML = `
      ${this.coachTeam ? '<div class="look-zone" id="lookZone"></div>' : ''}
      <div class="sb"><span class="sb-c">${crestSVG(H, 22)}</span><b class="sb-n">${esc(H.short)}</b><span class="sb-s" id="sbS">0 - 0</span><b class="sb-n">${esc(A.short)}</b><span class="sb-c">${crestSVG(A, 22)}</span><span class="sb-t" id="sbT">00:00</span></div>
      <div class="hud-name" id="hudName"></div>
      <div class="hud-tac" id="hudTac"></div>
      <button class="hud-cam" id="hudCam"></button>
      <button class="hud-pause" id="hudPause">${icon('pause', 20)}</button>
      <div class="banner" id="banner"></div>
      <div class="power" id="power"><i></i></div>
      <canvas class="radar" id="radar" width="132" height="86"></canvas>
      <div class="ball-ind" id="ballInd"><i></i></div>
      <div class="pause-menu" id="pauseMenu"></div>`;
    document.getElementById('hud').appendChild(hud);
    this.hud = hud;
    this.$s = hud.querySelector('#sbS'); this.$t = hud.querySelector('#sbT'); this.$name = hud.querySelector('#hudName');
    this.$banner = hud.querySelector('#banner'); this.$power = hud.querySelector('#power'); this.$powerBar = this.$power.firstChild;
    this.$radar = hud.querySelector('#radar'); this.rctx = this.$radar.getContext('2d');
    this.$ind = hud.querySelector('#ballInd'); this.$tac = hud.querySelector('#hudTac');
    hud.querySelector('#hudPause').addEventListener('click', () => this.togglePause());
    this.$cam = hud.querySelector('#hudCam');
    this.$cam.addEventListener('click', () => { SFX.click(); this.cycleCam(); });
    this.$pm = hud.querySelector('#pauseMenu');
    if (this.coachTeam) this.buildCoachHUD(hud);
    else if (this.humanTeam) {
      this.ctl = new Controls(hud, [
        { id: 'a', label: 'Umpan', icon: 'swap', x: 108, y: 26, key: ['KeyJ', 'Space'] },
        { id: 'b', label: 'Tembak', icon: 'target', x: 20, y: 86, cls: 'big', key: ['KeyK'] },
        { id: 'c', label: 'Terobosan', icon: 'bolt', x: 108, y: 120, key: ['KeyL'] },
        { id: 's', label: 'Sprint', icon: 'run', x: 196, y: 20, cls: 'small', key: ['ShiftLeft', 'ShiftRight'] },
      ], { size: this.o.btnSize || 1 });
    } else {
      const sk = document.createElement('button');
      sk.className = 'btn ghost hud-skip'; sk.textContent = 'Percepat ×4';
      sk.onclick = () => { this.speedMul = this.speedMul > 1 ? 1 : 4; sk.textContent = this.speedMul > 1 ? 'Normal' : 'Percepat ×4'; };
      hud.appendChild(sk);
    }
    this.updateScore();
    this.updateTacHUD();
  }

  buildCoachHUD(hud) {
    this.ctl = new Controls(hud, [], { size: this.o.btnSize || 1 });
    const tools = document.createElement('div');
    tools.className = 'ctools';
    tools.innerHTML = `<button data-ct="subs">${icon('swap', 18)}<span>Ganti</span></button><button data-ct="tac">${icon('board', 18)}<span>Taktik</span></button>
      <button data-ct="follow" class="on">${icon('ball', 18)}<span>Ikuti Bola</span></button><button data-ct="zoom">${icon('eye', 18)}<span>Zoom</span></button><button data-ct="speed">${icon('play', 18)}<span>×1</span></button>`;
    hud.appendChild(tools);
    this.$tools = tools;
    tools.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ct]'); if (!b) return;
      SFX.click();
      const k = b.dataset.ct;
      if (k === 'subs') this.openSubs(this.coachTeam);
      else if (k === 'tac') this.openTactics(this.coachTeam);
      else if (k === 'follow') { this.follow = !this.follow; b.classList.toggle('on', this.follow); this.dragT = 0; }
      else if (k === 'zoom') { this.zoom = (this.zoom + 1) % 3; b.querySelector('span').textContent = ['Zoom', 'Zoom ×2', 'Zoom ×3'][this.zoom]; this.applyCamMode(); }
      else if (k === 'speed') { this.speedMul = this.speedMul === 1 ? 2 : this.speedMul === 2 ? 4 : 1; b.querySelector('span').textContent = '×' + this.speedMul; }
    });
    const g = document.createElement('div');
    g.className = 'gest';
    g.innerHTML = GESTURES.map(([k, l, ic]) => `<button data-g="${k}">${icon(ic, 18)}<span>${l}</span></button>`).join('');
    hud.appendChild(g);
    g.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; e.preventDefault(); this.gesture(this.coachTeam, b.dataset.g, true); });
    // geser layar kanan untuk melihat sekeliling
    const lz = hud.querySelector('#lookZone');
    let lp = null;
    lz.addEventListener('pointerdown', (e) => { lp = { id: e.pointerId, x: e.clientX, y: e.clientY }; lz.setPointerCapture?.(e.pointerId); });
    lz.addEventListener('pointermove', (e) => {
      if (!lp || e.pointerId !== lp.id) return;
      const dx = e.clientX - lp.x, dy = e.clientY - lp.y; lp.x = e.clientX; lp.y = e.clientY;
      const k = this.camera.fov / 62;
      this.povYaw -= dx * 0.0055 * k; this.povPitch = clamp(this.povPitch - dy * 0.0045 * k, -0.75, 0.6);
      this.dragT = 2.5;
    });
    const end = (e) => { if (lp && e.pointerId === lp.id) lp = null; };
    lz.addEventListener('pointerup', end); lz.addEventListener('pointercancel', end);
  }

  // tangan orang pertama untuk POV pelatih (menempel ke kamera)
  buildArms() {
    const g = new THREE.Group();
    const sleeve = new THREE.MeshLambertMaterial({ color: 0x1c2232 });
    const cuff = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
    const skin = new THREE.MeshLambertMaterial({ color: new THREE.Color(this.o.coachSkin || '#d19a66') });
    const mk = (s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.21, -0.3, 0.05);
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.34, 8), sleeve); up.rotation.x = Math.PI / 2; up.position.z = -0.17; sh.add(up);
      const el = new THREE.Group(); el.position.z = -0.34; sh.add(el);
      const fo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.044, 0.28, 8), sleeve); fo.rotation.x = Math.PI / 2; fo.position.z = -0.14; el.add(fo);
      const cf = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.03, 8), cuff); cf.rotation.x = Math.PI / 2; cf.position.z = -0.285; el.add(cf);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), skin); hand.scale.set(0.95, 0.65, 1.35); hand.position.z = -0.34; el.add(hand);
      const th = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), skin); th.scale.set(1, 1, 2); th.position.set(-s * 0.045, 0.01, -0.32); el.add(th);
      g.add(sh);
      return { sh, el };
    };
    this.arms = { g, L: mk(-1), R: mk(1), kind: null, t: 0, dur: 1.4, walk: 0 };
    this.camera.add(g);
  }

  // pose tangan POV: [bahuX, bahuY(ke dalam), sikuX] per tangan
  armPose(kind, u) {
    const rest = [-1.35, 0.1, 0.2];
    const w = Math.sin(u * Math.PI * 6), w2 = Math.sin(u * Math.PI * 3);
    switch (kind) {
      case 'attack': return { R: [0.12 + Math.abs(w2) * 0.12, 0.18, -0.05 + Math.abs(w2) * 0.15], L: [-0.9, 0.2, 0.5] };
      case 'defend': return { R: [-0.25 - Math.abs(w2) * 0.35, 0.3, 0.55], L: [-0.25 - Math.abs(w2) * 0.35, 0.3, 0.55] };
      case 'press': { const p = Math.abs(w); return { R: [-0.05 + p * 0.1, 0.15, 1.1 - p * 1.0], L: [-0.05 + p * 0.1, 0.15, 1.1 - p * 1.0] }; }
      case 'calm': { const d = -0.05 - u * 0.5; return { R: [d, 0.35, 0.15], L: [d, 0.35, 0.15] }; }
      case 'wide': { const o = 0.2 + Math.abs(w2) * 0.9; return { R: [0.0, -o, 0.15], L: [0.0, -o, 0.15] }; }
      case 'hype': {
        if (u < 0.6) { const c = Math.abs(w); return { R: [-0.15, 0.25 + c * 0.35, 0.55], L: [-0.15, 0.25 + c * 0.35, 0.55] }; }
        const v = (u - 0.6) / 0.4; return { R: [0.4 + v * 0.9, 0.05, 1.3], L: [0.4 + v * 0.9, 0.05, 1.3] };
      }
    }
    return { R: rest, L: rest };
  }

  updateArms(dt) {
    const A = this.arms; if (!A) return;
    A.g.visible = this.camMode === 'coach';
    if (!A.g.visible) return;
    let pose;
    if (A.kind) {
      A.t += dt;
      const u = clamp(A.t / A.dur, 0, 1);
      const P = this.armPose(A.kind, u), R = this.armPose(null, 0);
      const bl = Math.min(1, u * 6, (1 - u) * 6);
      pose = { R: P.R.map((v, i) => lerp(R.R[i], v, bl)), L: P.L.map((v, i) => lerp(R.L[i], v, bl)) };
      if (A.t >= A.dur) A.kind = null;
    } else pose = this.armPose(null, 0);
    const sw = Math.sin(this.time * 7) * 0.08 * A.walk;
    for (const [k, s] of [['R', 1], ['L', -1]]) {
      const a = A[k], p = pose[k];
      a.sh.rotation.x += (p[0] + (k === 'R' ? sw : -sw) - a.sh.rotation.x) * clamp(dt * 16, 0, 1);
      a.sh.rotation.y += (s * p[1] - a.sh.rotation.y) * clamp(dt * 16, 0, 1);
      a.el.rotation.x += (p[2] - a.el.rotation.x) * clamp(dt * 16, 0, 1);
    }
  }

  updateScore() {
    this.$s.textContent = `${this.score[0]} - ${this.score[1]}`;
  }

  updateTacHUD() {
    const t = this.coachTeam || (this.humanTeam && this.mode === 'team' ? this.humanTeam : null);
    if (!t) { this.$tac.style.display = 'none'; return; }
    const tc = t.tac;
    this.$tac.innerHTML = `<b>${t.formation}</b> · ${MENT_NAME[tc.ment + 1]} · Pressing ${PRESS_NAME[tc.press]}${tc.width ? ' · Lebar' : ''}${tc.calm ? ' · Tenang' : ''}${tc.boost > 0 ? ' · <i>Semangat!</i>' : ''} · Ganti ${t.subs}/5`;
  }

  camLabel() { return { broadcast: 'Siaran', close: 'Dekat', pov: 'POV', coach: 'POV Pelatih' }[this.camMode]; }
  cycleCam() {
    const i = this.camModes.indexOf(this.camMode);
    this.camMode = this.camModes[(i + 1) % this.camModes.length];
    this.applyCamMode();
  }
  applyCamMode() {
    const cm = this.camMode;
    const fov = cm === 'pov' ? 72 : cm === 'coach' ? [62, 40, 26][this.zoom] : 38;
    const near = cm === 'pov' ? 0.07 : cm === 'coach' ? 0.05 : 0.5;
    if (this.camera.fov !== fov || this.camera.near !== near) { this.camera.fov = fov; this.camera.near = near; this.camera.updateProjectionMatrix(); }
    if (this.userMP) { this.userMP.rig.hideHead = cm === 'pov'; }
    if (this.coachTeam) this.coachTeam.coach.rig.setVisible(cm !== 'coach');
    if (this.$cam) this.$cam.innerHTML = `${icon('camera', 16)}<span>${this.camLabel()}</span>`;
    if (cm === 'pov' && this.userMP) { this.povYaw = this.userMP.face; this.povEye = null; }
    if (cm === 'coach' && this.coachTeam) { const c = this.coachTeam.coach, b = this.ball; this.povYaw = Math.atan2(b.x - c.x, b.z - c.z); }
    this.hud && this.hud.classList.toggle('povmode', cm === 'pov' || cm === 'coach');
  }

  banner(html, dur = 2.2, cls = '') {
    this.$banner.innerHTML = html;
    this.$banner.className = 'banner show ' + cls;
    clearTimeout(this._bt);
    this._bt = setTimeout(() => { this.$banner.className = 'banner'; }, dur * 1000);
  }

  togglePause(force) {
    if (this.$cp && this.$cp.classList.contains('show')) { this.closePanel(); if (force !== true) return; }
    this.paused = force ?? !this.paused;
    if (this.paused) {
      const s = this.stats;
      const tp = this.poss[0] + this.poss[1];
      const mgrT = this.coachTeam || (this.humanTeam && this.mode === 'team' ? this.humanTeam : null);
      this.$pm.innerHTML = `<div class="pm-box">
        <h2>Jeda</h2>
        <div class="pm-stats">
          <div><b>${s[0].sh}</b><span>Tembakan</span><b>${s[1].sh}</b></div>
          <div><b>${s[0].sot}</b><span>Tepat Sasaran</span><b>${s[1].sot}</b></div>
          <div><b>${Math.round((this.poss[0] / tp) * 100)}%</b><span>Penguasaan</span><b>${Math.round((this.poss[1] / tp) * 100)}%</b></div>
          <div><b>${s[0].pc}/${s[0].ps}</b><span>Umpan Sukses</span><b>${s[1].pc}/${s[1].ps}</b></div>
        </div>
        <div class="pm-btns">
          <button class="btn primary" data-pm="resume">${icon('play', 18)} Lanjut</button>
          ${mgrT ? `<div style="display:flex;gap:8px"><button class="btn grow" data-pm="subs">${icon('swap', 18)} Ganti Pemain</button><button class="btn grow" data-pm="tac">${icon('board', 18)} Taktik</button></div>` : ''}
          <button class="btn" data-pm="cam">${icon('camera', 18)} Kamera: ${this.camLabel()}</button>
          <button class="btn danger" data-pm="quit">${icon('exit', 18)} ${this.o.quitLabel || 'Keluar'}</button>
        </div></div>`;
      this.$pm.classList.add('show');
      this.$pm.onclick = (e) => {
        const b = e.target.closest('[data-pm]'); if (!b) return;
        SFX.click();
        const k = b.dataset.pm;
        if (k === 'resume') this.togglePause(false);
        else if (k === 'cam') { this.cycleCam(); this.togglePause(true); }
        else if (k === 'subs') { this.$pm.classList.remove('show'); this.openSubs(mgrT); }
        else if (k === 'tac') { this.$pm.classList.remove('show'); this.openTactics(mgrT); }
        else if (k === 'quit') { this.togglePause(false); this.finish(true); }
      };
    } else this.$pm.classList.remove('show');
  }

  // ---------- panel pergantian pemain & taktik ----------
  ensurePanel() {
    if (this.$cp) return this.$cp;
    const d = document.createElement('div');
    d.className = 'cpanel';
    this.hud.appendChild(d);
    this.$cp = d;
    return d;
  }
  closePanel() {
    if (!this.$cp) return;
    this.$cp.classList.remove('show');
    this.paused = false;
    this.$pm.classList.remove('show');
    this.updateTacHUD();
  }
  rateOf(m) {
    const t = m.team, i = t === this.teams[0] ? 0 : 1;
    const my = this.score[i], their = this.score[1 - i];
    const s = m.st;
    let r = 6.0 + s.g * 1.0 + s.a * 0.7 + s.pc * 0.035 - (s.ps - s.pc) * 0.05 + s.sot * 0.15 + s.tkw * 0.18 + s.int * 0.08 + s.sv * 0.35 + (my > their ? 0.35 : my < their ? -0.25 : 0);
    if (m.isGK || POS_GROUP[m.sp] === 'DEF') r += their === 0 ? 0.6 : -0.22 * their;
    return clamp(Math.round(r * 10) / 10, 3, 10);
  }
  openSubs(team, sel = {}) {
    const d = this.ensurePanel();
    this.paused = true;
    const left = 5 - team.subs;
    const outM = sel.out != null ? team.mps[sel.out] : null;
    const rows = team.mps.map((m, i) => {
      const st = Math.round(m.stamina);
      const col = st > 70 ? '#1fd17c' : st > 50 ? '#ffd23f' : '#ff5e57';
      return `<button class="cp-row ${sel.out === i ? 'on' : ''}" data-out="${i}"><b>${m.p.num}</b><span class="nm">${esc(m.p.n)}</span><i>${m.sp}</i><span class="stam"><em style="width:${st}%;background:${col}"></em></span><span class="rt">${this.rateOf(m).toFixed(1)}</span></button>`;
    }).join('');
    const brows = team.bench.map((b, i) => {
      const can = !b.out && (!outM || (outM.isGK === (b.p.pos === 'GK')));
      return `<button class="cp-row ${sel.in === i ? 'on' : ''} ${can ? '' : 'off'}" data-in="${i}" ${can ? '' : 'disabled'}><b>${b.p.num}</b><span class="nm">${esc(b.p.n)}</span><i>${b.p.pos}</i><span class="rt">${b.out ? 'Keluar' : b.p.ovr}</span></button>`;
    }).join('') || '<div class="small mut">Tidak ada pemain cadangan.</div>';
    d.innerHTML = `<div class="cp-box"><h2>${icon('swap', 18)} Pergantian Pemain <small>Sisa ${left}</small></h2>
      <div class="cp-cols"><div><div class="cp-h">Di Lapangan (stamina · rating)</div><div class="cp-list">${rows}</div></div>
      <div><div class="cp-h">Cadangan</div><div class="cp-list">${brows}</div></div></div>
      <div class="cp-btns"><button class="btn primary" data-cp="do" ${sel.out != null && sel.in != null && left > 0 ? '' : 'disabled'}>${icon('swap', 16)} Ganti</button><button class="btn" data-cp="close">${icon('play', 16)} Lanjut Main</button></div></div>`;
    d.classList.add('show');
    d.onclick = (e) => {
      const b = e.target.closest('[data-out],[data-in],[data-cp]'); if (!b || b.disabled) return;
      SFX.click();
      if (b.dataset.out != null) this.openSubs(team, { ...sel, out: +b.dataset.out, in: sel.in != null && (team.mps[+b.dataset.out].isGK === (team.bench[sel.in].p.pos === 'GK')) ? sel.in : null });
      else if (b.dataset.in != null) this.openSubs(team, { ...sel, in: +b.dataset.in });
      else if (b.dataset.cp === 'do') { this.doSub(team, team.mps[sel.out], sel.in); this.openSubs(team, {}); }
      else this.closePanel();
    };
  }
  doSub(team, mp, bi) {
    const b = team.bench[bi];
    if (!b || b.out || team.subs >= 5) return;
    const pin = b.p, pout = mp.p;
    team.subbedOut.push({ p: pout, st: mp.st, sp: mp.sp, isGK: mp.isGK, team });
    if (this.ball.owner === mp) { this.ball.owner = null; this.ball.last = mp; }
    mp.setPlayer(pin);
    mp.rig.setLook(lookFromPlayer(pin, team.kit, mp.isGK));
    mp.rig.action = null;
    team.bench[bi] = { p: pout, out: true };
    if (team.benchRigs[bi]) team.benchRigs[bi].setLook(this.benchLook(pout, team.kit));
    // pemain masuk dari pinggir lapangan dekat bangku
    const xc = DUGOUT.xs[team === this.teams[0] ? 0 : 1];
    mp.x = xc * 0.4; mp.z = HW + 0.6; mp.vx = mp.vz = 0; mp.stun = 0.3;
    team.subs++;
    if (mp === this.userMP) this.userMP = null;
    this.banner(`<small>PERGANTIAN · ${esc(team.club.short)}</small><div class="sub-l"><span class="in">▲ ${esc(pin.n)}</span> <span class="out">▼ ${esc(pout.n)}</span></div>`, 2.6, 'small');
    this.updateTacHUD();
  }
  openTactics(team) {
    const d = this.ensurePanel();
    this.paused = true;
    const tc = team.tac;
    const opt = (k, v, l, cur) => `<button class="opt ${cur === v ? 'on' : ''}" data-tk="${k}" data-tv="${v}">${l}</button>`;
    d.innerHTML = `<div class="cp-box"><h2>${icon('board', 18)} Taktik ${esc(team.club.short)}</h2>
      <div class="field"><label>Formasi</label><div class="opts">${Object.keys(FORMATIONS).map((f) => opt('f', f, f, team.formation)).join('')}</div></div>
      <div class="field"><label>Mentalitas</label><div class="opts">${[-1, 0, 1].map((v) => opt('m', String(v), MENT_NAME[v + 1], String(tc.ment))).join('')}</div></div>
      <div class="field"><label>Pressing</label><div class="opts">${[0, 1, 2].map((v) => opt('p', String(v), PRESS_NAME[v], String(tc.press))).join('')}</div></div>
      <div class="field"><label>Lebar Serangan</label><div class="opts">${opt('w', '0', 'Normal', String(tc.width))}${opt('w', '1', 'Lebar', String(tc.width))}</div></div>
      <div class="field"><label>Tempo</label><div class="opts">${opt('c', '0', 'Normal', String(tc.calm))}${opt('c', '1', 'Tenang (kuasai bola)', String(tc.calm))}</div></div>
      <div class="cp-btns"><button class="btn primary" data-cp="close">${icon('play', 16)} Lanjut Main</button></div></div>`;
    d.classList.add('show');
    d.onclick = (e) => {
      const b = e.target.closest('[data-tk],[data-cp]'); if (!b) return;
      SFX.click();
      if (b.dataset.cp) { this.closePanel(); return; }
      const k = b.dataset.tk, v = b.dataset.tv;
      if (k === 'f') this.setFormation(team, v);
      else if (k === 'm') tc.ment = +v;
      else if (k === 'p') tc.press = +v;
      else if (k === 'w') tc.width = +v;
      else if (k === 'c') tc.calm = +v;
      this.openTactics(team);
    };
  }
  setFormation(team, f) {
    const slots = FORMATIONS[f];
    if (!slots || f === team.formation) return;
    const gi = slots.findIndex((s) => s[0] === 'GK');
    const gk = team.gk;
    const rest = team.mps.filter((m) => m !== gk);
    const out = new Array(slots.length).fill(null);
    out[gi] = gk;
    const open = slots.map((_, i) => i).filter((i) => i !== gi);
    const cost = (m, i) => posPenalty(m.p.pos, slots[i][0]) + Math.hypot(m.slot[1] - slots[i][1], (m.slot[2] - slots[i][2]) * 0.6) * 40;
    while (rest.length) {
      let best = null;
      for (const m of rest) for (const i of open) { const c = cost(m, i); if (!best || c < best.c) best = { m, i, c }; }
      out[best.i] = best.m; rest.splice(rest.indexOf(best.m), 1); open.splice(open.indexOf(best.i), 1);
    }
    out.forEach((m, i) => { m.slot = slots[i]; m.sp = slots[i][0]; m.idx = i; });
    team.mps = out; team.formation = f;
    this.all = [...this.teams[0].mps, ...this.teams[1].mps];
  }

  // gestur pelatih: mengubah instruksi tim
  gesture(team, k, user) {
    const tc = team.tac;
    const now = this.time;
    if (user && this.arms) { if (this.arms.kind) return; this.arms.kind = k; this.arms.t = 0; this.arms.dur = k === 'hype' ? 1.6 : 1.3; }
    const rigAct = { attack: 'point', defend: 'calm', press: 'push', calm: 'calm', wide: 'spread', hype: 'clap' }[k];
    team.coach.rig.play(rigAct, 1.6);
    let msg = '';
    if (k === 'attack') { tc.ment = 1; tc.calm = 0; msg = 'MAJU, SERANG!'; }
    else if (k === 'defend') { tc.ment = -1; msg = 'TURUN, BERTAHAN!'; }
    else if (k === 'press') { tc.press = 2; team.pressExtra = 8; msg = 'TEKAN TERUS!'; }
    else if (k === 'calm') { tc.calm = 1; tc.press = Math.min(tc.press, 1); msg = 'TENANG, KUASAI BOLA'; }
    else if (k === 'wide') { tc.width = tc.width ? 0 : 1; msg = tc.width ? 'MELEBAR KE SAYAP!' : 'MAIN DI TENGAH'; }
    else if (k === 'hype') {
      if (now - (team.hypeT ?? -99) < 30) msg = 'Pemain masih semangat';
      else { tc.boost = 1; team.hypeT = now; msg = 'AYO SEMANGAT!'; this.cheer = Math.max(this.cheer, 1); }
    }
    if (user) {
      this.banner(`<small>INSTRUKSI PELATIH</small><div>${msg}</div>`, 1.5, 'small');
      // pemain terdekat merespon dengan lambaian
      const c = team.coach;
      const near = team.mps.filter((m) => !m.isGK && m !== this.ball.owner).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
      if (near && !near.rig.action) near.rig.play('wave', 0.6);
    }
    this.updateTacHUD();
  }

  // ---------- setup ----------
  setupKickoff(kickTeam) {
    this.phase = 'kickoff'; this.phaseT = 0;
    this.kickTeam = kickTeam;
    const b = this.ball;
    b.x = 0; b.z = 0; b.y = BR; b.vx = b.vy = b.vz = 0; b.owner = null; b.shot = null; b.target = null;
    for (const t of this.teams) {
      for (const m of t.mps) {
        let f = Math.min(m.slot[1] * 0.9, 0.44);
        let z = m.slot[2] * HW * 0.8;
        if (m.isGK) f = 0.02;
        m.x = this.wx(t, f); m.z = this.wz(t, z);
        m.vx = m.vz = 0; m.face = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        m.stun = 0; m.lunge = 0; m.celebrate = null; m.rig.action = null;
      }
    }
    const st = kickTeam.mps.filter((m) => !m.isGK).sort((a, b) => b.slot[1] - a.slot[1]);
    this.kicker = st[0];
    this.kicker.x = -kickTeam.dir * 0.4; this.kicker.z = 0;
    this.kickMate = st[1];
    this.kickMate.x = -kickTeam.dir * 3; this.kickMate.z = 2;
    // pemain lawan keluar lingkaran tengah
    for (const m of kickTeam.opp.mps) { const d = Math.hypot(m.x, m.z); if (d < 9.5) { const k = 9.6 / (d || 1); m.x *= k; m.z *= k; } }
    for (const m of this.all) m.rig.place(m.x, m.z, m.face);
    const [rf, l1, l2] = this.officials;
    rf.x = -kickTeam.dir * 3; rf.z = -8; rf.vx = rf.vz = 0;
    l1.x = HL * 0.3; l2.x = -HL * 0.3;
  }

  // ---------- loop ----------
  update(dt) {
    if (this.coachTeam && this.ctl) this.ctl.poll(dt);
    if (this.paused) { this.crowd.update(); if (this.ctl) this.ctl.endFrame(); return; }
    if (this.coachTeam) this.updateCoachUser(dt);
    const sdt = dt * this.speedMul;
    const steps = Math.min(8, Math.max(1, Math.ceil(sdt / 0.034)));
    const h = sdt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    this.render(sdt, dt);
    if (this.ctl) this.ctl.endFrame();
  }

  // arah gerak joystick -> dunia. Di kamera POV, relatif terhadap arah pandang.
  moveVec(x, y) {
    const cm = this.camMode;
    if (cm !== 'pov' && cm !== 'coach') { this.basisYaw = null; return [x, y]; }
    if (Math.hypot(x, y) > 0.12) { if (this.basisYaw == null) this.basisYaw = this.povYaw; } else this.basisYaw = null;
    const f = this.basisYaw ?? this.povYaw;
    const Fx = Math.sin(f), Fz = Math.cos(f), Rx = -Math.cos(f), Rz = Math.sin(f);
    return [Rx * x - Fx * y, Rz * x - Fz * y];
  }

  updateCoachUser(dt) {
    const c = this.coachTeam.coach, b = this.ball;
    const [mx, mz] = this.moveVec(this.ctl.move.x, this.ctl.move.y);
    const k = clamp(dt * 8, 0, 1);
    c.vx += (mx * 1.9 - c.vx) * k; c.vz += (mz * 1.9 - c.vz) * k;
    c.x = clamp(c.x + c.vx * dt, c.xc - TECH.hw + 0.3, c.xc + TECH.hw - 0.3);
    c.z = clamp(c.z + c.vz * dt, TECH.z0 + 0.2, TECH.z1 + 0.8);
    const sp = Math.hypot(c.vx, c.vz);
    const tf = sp > 0.4 ? Math.atan2(c.vx, c.vz) : this.camMode === 'coach' ? this.povYaw : Math.atan2(b.x - c.x, b.z - c.z);
    c.face += clamp(angDiff(c.face, tf), -4 * dt, 4 * dt);
    if (this.arms) this.arms.walk = clamp(sp / 1.9, 0, 1);
  }

  updateCoaches(dt) {
    const b = this.ball;
    for (const c of this.coaches) {
      if (c.team === this.coachTeam) continue;
      c.wanderT -= dt;
      if (c.wanderT <= 0) {
        c.wanderT = 4 + Math.random() * 7;
        if (Math.random() < 0.7) { c.tx = c.xc + (Math.random() * 2 - 1) * (TECH.hw - 1); c.tz = TECH.z0 + 0.4 + Math.random() * (TECH.z1 - TECH.z0 - 0.2); }
      }
      let tvx = 0, tvz = 0;
      if (c.tx != null) { const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz); if (d > 0.25) { tvx = (dx / d) * 1.15; tvz = (dz / d) * 1.15; } else c.tx = null; }
      const k = clamp(dt * 6, 0, 1);
      c.vx += (tvx - c.vx) * k; c.vz += (tvz - c.vz) * k;
      c.x += c.vx * dt; c.z += c.vz * dt;
      const sp = Math.hypot(c.vx, c.vz);
      const tf = sp > 0.4 ? Math.atan2(c.vx, c.vz) : Math.atan2(b.x - c.x, b.z - c.z);
      c.face += clamp(angDiff(c.face, tf), -3 * dt, 3 * dt);
      c.gestT -= dt;
      if (c.gestT <= 0 && this.phase === 'play') { c.gestT = 9 + Math.random() * 14; c.rig.play(['point', 'push', 'calm', 'spread', 'clap'][Math.floor(Math.random() * 5)], 1.6); }
    }
  }

  moveOfficial(o, tx, tz, dt, vmax, faceIdle) {
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    const s = d > 0.5 ? Math.min(vmax, d * 1.3) : 0;
    const k = clamp(dt * 5, 0, 1);
    o.vx += ((d > 0.01 ? dx / d : 0) * s - o.vx) * k; o.vz += ((d > 0.01 ? dz / d : 0) * s - o.vz) * k;
    o.x += o.vx * dt; o.z += o.vz * dt;
    const sp = Math.hypot(o.vx, o.vz), b = this.ball;
    const tf = sp > 2.4 ? Math.atan2(o.vx, o.vz) : faceIdle ?? Math.atan2(b.x - o.x, b.z - o.z);
    o.face += clamp(angDiff(o.face, tf), -6 * dt, 6 * dt);
  }

  updateOfficials(dt) {
    const b = this.ball;
    const [ref, l1, l2] = this.officials;
    let tx, tz;
    if (this.phase === 'goal' || this.phase === 'half' || this.phase === 'kickoff') { tx = ref.x; tz = ref.z; if (this.phase === 'goal' && this.phaseT > 1.5) { tx = -3; tz = -8; } }
    else {
      tx = clamp(b.x * 0.85 - Math.sign(b.x || 1) * 3, -HL + 8, HL - 8);
      tz = clamp(b.z * 0.45 + (b.z > 1 ? -8.5 : 8.5), -HW + 3, HW - 3);
      // jangan menghalangi bola
      if (Math.hypot(tx - b.x, tz - b.z) < 6) tz += b.z > 0 ? -3 : 3;
    }
    this.moveOfficial(ref, tx, tz, dt, 6.8);
    const lineFor = (sg) => {
      let v = 0;
      for (const t of this.teams) if (t.dir === -sg) for (const m of t.mps) if (!m.isGK) v = sg > 0 ? Math.max(v, m.x) : Math.min(v, m.x);
      v = sg > 0 ? Math.max(v, b.x) : Math.min(v, b.x);
      return clamp(v, sg > 0 ? 0 : -HL + 1, sg > 0 ? HL - 1 : 0);
    };
    this.moveOfficial(l1, lineFor(1), -HW - 0.9, dt, 6.6, 0);
    this.moveOfficial(l2, lineFor(-1), HW + 0.9, dt, 6.6, Math.PI);
  }

  // dipanggil setiap pergantian menit permainan: manajer AI (mentalitas & pergantian)
  minuteTick(min) {
    for (const t of this.teams) {
      t.tac.boost = Math.max(0, t.tac.boost - 0.12);
      if (t === this.coachTeam || (t === this.humanTeam && this.mode === 'team')) continue;
      const i = t === this.teams[0] ? 0 : 1;
      const diff = this.score[i] - this.score[1 - i];
      if (min >= 68 && diff < 0) t.tac.ment = 1;
      else if (min >= 80 && diff > 0) t.tac.ment = -1;
      else if (min < 68) t.tac.ment = 0;
      if (min >= 56 && min % 7 === 0 && t.subs < 4 && t.bench.some((b) => !b.out && b.p.pos !== 'GK') && this.phase === 'play') {
        const m = t.mps.filter((x) => !x.isGK && x !== this.userMP && x !== this.ball.owner).sort((a, c) => a.stamina - c.stamina)[0];
        if (m && (m.stamina < 78 || min >= 70)) {
          let bi = -1, bs = -1e9;
          t.bench.forEach((b, k) => { if (b.out || b.p.pos === 'GK') return; const sc = b.p.ovr - posPenalty(b.p.pos, m.sp); if (sc > bs) { bs = sc; bi = k; } });
          if (bi >= 0) this.doSub(t, m, bi);
        }
      }
    }
    this.updateTacHUD();
  }

  step(dt) {
    this.time += dt;
    if (this.ctl && !this.coachTeam) this.ctl.poll(dt);
    const b = this.ball;
    this.phaseT += dt;
    this.updateOfficials(dt);
    this.updateCoaches(dt);
    const gm = Math.floor(this.clock / 60);
    if (gm !== this._lastMin) { this._lastMin = gm; if (this.phase === 'play' || this.phase === 'restart') this.minuteTick(gm); }
    // fase
    if (this.phase === 'kickoff') {
      for (const m of this.all) this.idleTowards(m, m.x, m.z, dt, 0);
      if (this.phaseT > 1.0 && !b.owner) { b.owner = this.kicker; this.kicker.holdT = 0; this.kicker.decT = 0.6; }
      if (b.owner && this.phaseT > 1.0) {
        const human = this.humanTeam === this.kickTeam && (this.mode === 'team' || this.kicker === this.userMP);
        if (human) {
          this.controlled = this.mode === 'team' ? this.kicker : this.controlled;
          if (this.ctl.btn.a.pressed || this.ctl.btn.b.pressed || this.ctl.btn.c.pressed || this.phaseT > 6) this.kickOffPass();
        } else if (this.phaseT > 1.7) this.kickOffPass();
      }
      this.updateClockless(dt);
      return;
    }
    if (this.phase === 'goal') {
      this.ballPhysics(dt);
      for (const m of this.all) {
        if (m.celebrate) {
          m.celebT += dt;
          const runPhase = m.celebT < 1.6 && m.celebrate !== 'knee_slide';
          if (m.celebrate === 'knee_slide' && m.celebT < 1.2) { this.moveMP(m, m.vx, m.vz, dt, 1); }
          else if (runPhase) { const d = this.celebDir; this.moveMP(m, d[0] * m.maxSpeed * 0.8, d[1] * m.maxSpeed * 0.8, dt, 2); }
          else this.moveMP(m, 0, 0, dt, 6);
        } else if (m.team === this.scorer?.team && !m.isGK) {
          this.idleTowards(m, this.scorer.x - m.team.dir * 2 + (m.idx % 3 - 1) * 1.5, this.scorer.z + (m.idx % 2 ? 2 : -2), dt, 0.7);
        } else this.idleTowards(m, m.x, m.z, dt, 0);
      }
      if (this.phaseT > 4.2) {
        const conceding = this.scorer.team.opp;
        this.setupKickoff(conceding);
      }
      return;
    }
    if (this.phase === 'half') {
      for (const m of this.all) this.idleTowards(m, m.x, m.z, dt, 0);
      if (this.phaseT > 2.8) { this.half = 2; this.setDirs(); this.setupKickoff(this.teams[1]); this.banner('<b>BABAK KEDUA</b>', 1.6); SFX.whistle(0.4); if (this.o.onHalfTime) this.o.onHalfTime(this); }
      return;
    }
    if (this.phase === 'end') return;

    // jam
    this.clock += dt * this.timeScale;
    if (this.half === 1 && this.clock >= 45 * 60 && this.phase === 'play') {
      this.clock = 45 * 60; this.phase = 'half'; this.phaseT = 0; b.owner = null; b.vx *= 0.2; b.vz *= 0.2;
      SFX.whistle(0.35, 2); this.banner('<b>BABAK PERTAMA SELESAI</b>', 2.6);
      return;
    }
    if (this.half === 2 && this.clock >= 90 * 60 && this.phase === 'play') { this.finish(false); return; }

    if (this.phase === 'restart') this.restartLogic(dt);

    // AI & kontrol
    for (const t of this.teams) this.teamAI(t, dt);
    this.humanControl(dt);
    this.ballPhysics(dt);
    if (this.phase === 'play') { this.possession(dt); this.goalkeepers(dt); this.checkOut(); }
    this.separate();
    if (b.owner) this.poss[b.owner.team === this.teams[0] ? 0 : 1] += dt;
    else if (b.last) this.poss[b.last.team === this.teams[0] ? 0 : 1] += dt * 0.5;
  }

  updateClockless() { /* jam berhenti saat kick-off */ }

  kickOffPass() {
    const k = this.kicker, m = this.kickMate;
    this.passTo(k, m, 'ground');
    this.phase = 'play'; this.phaseT = 0;
    if (this.clock === 0 || this.clock === 45 * 60) SFX.whistle(0.45);
  }

  // ---------- gerak ----------
  moveMP(m, tvx, tvz, dt, accel = 14) {
    if (m.stun > 0) { m.stun -= dt; tvx *= 0.2; tvz *= 0.2; }
    if (m.lunge > 0) {
      m.lunge -= dt;
      m.vx = m.lungeDir[0] * 8.5; m.vz = m.lungeDir[1] * 8.5;
    } else {
      const k = clamp(accel * dt, 0, 1);
      m.vx += (tvx - m.vx) * k; m.vz += (tvz - m.vz) * k;
    }
    m.x += m.vx * dt; m.z += m.vz * dt;
    m.x = clamp(m.x, -HL - 3, HL + 3); m.z = clamp(m.z, -HW - 3, HW + 3);
    const sp = Math.hypot(m.vx, m.vz);
    if (sp > 0.4 && m.lunge <= 0) {
      const tf = Math.atan2(m.vx, m.vz);
      const d = angDiff(m.face, tf);
      const rate = m === this.ball.owner ? 7 : 9;
      const turn = clamp(d, -rate * dt, rate * dt);
      m.face += turn;
      m.turn = lerp(m.turn, turn / Math.max(dt, 0.001) / 6, 0.2);
    } else m.turn *= 0.9;
    // stamina: lelah bertahap sepanjang laga (pressing tinggi lebih menguras) + sprint
    const tc = m.team.tac;
    const fat = ((dt * this.timeScale) / 60) * 0.3 * (1.35 - clamp(m.phy, 30, 99) / 140) * (m.isGK ? 0.35 : 1) * (1 + (tc.press - 1) * 0.25 + tc.boost * 0.2);
    m.fat = Math.min(55, m.fat + fat);
    if (sp > m.maxSpeed * 0.85) m.stamina -= dt * 1.5; else if (sp < m.maxSpeed * 0.55) m.stamina += dt * 0.6;
    m.stamina = clamp(m.stamina, 25, 100 - m.fat);
  }
  idleTowards(m, tx, tz, dt, urgency) {
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    let s = 0;
    if (d > 0.4) s = Math.min(d * 1.2, urgency > 0.8 ? m.maxSpeed : m.maxSpeed * lerp(0.45, 0.8, urgency));
    const stam = (0.85 + 0.15 * (m.stamina / 100)) * (1 + m.team.tac.boost * 0.06);
    if (d > 0.01) this.moveMP(m, (dx / d) * s * stam, (dz / d) * s * stam, dt);
    else this.moveMP(m, 0, 0, dt);
    if (s < 0.3 && d < 0.5) { const tf = Math.atan2(this.ball.x - m.x, this.ball.z - m.z); m.face += clamp(angDiff(m.face, tf), -3 * dt, 3 * dt); }
  }

  // ---------- AI tim ----------
  teamAI(t, dt) {
    const b = this.ball;
    const owner = b.owner;
    const attacking = owner ? owner.team === t : b.last ? b.last.team === t : false;
    const bfx = this.fx(t, b.x);
    // pengejar bola
    let chasers = [];
    const hctl = this.humanTeam === t ? this.controlled : null;
    if (this.phase === 'play') {
      if (!owner) {
        const cands = t.mps.filter((m) => !m.isGK || this.inOwnBox(m.team, b.x, b.z));
        const tgt = this.predictBall(0.5);
        cands.sort((a, c) => Math.hypot(a.x - tgt.x, a.z - tgt.z) / a.maxSpeed - Math.hypot(c.x - tgt.x, c.z - tgt.z) / c.maxSpeed);
        if (b.target && b.target.team === t && b.target !== hctl) chasers = [b.target];
        else if (cands[0] && cands[0] !== hctl) chasers = [cands[0]];
        // auto ganti pemain untuk manusia
        if (hctl && this.mode === 'team' && cands[0] && cands[0] !== hctl) {
          const dh = Math.hypot(hctl.x - b.x, hctl.z - b.z), dc = Math.hypot(cands[0].x - b.x, cands[0].z - b.z);
          if (dh > 12 && dc < dh * 0.5) { this.controlled = cands[0]; chasers = []; }
        }
      } else if (owner.team !== t) {
        const cands = t.mps.filter((m) => !m.isGK && m !== hctl).sort((a, c) => this.d2(a, owner) - this.d2(c, owner));
        let n = (hctl && this.mode === 'team' ? Math.max(0, t.pressers - 1) : t.pressers) + (t.pressExtra > 0 ? 1 : 0);
        n = Math.max(hctl && this.mode === 'team' ? 0 : 1, n + (t.tac.press === 2 ? 1 : t.tac.press === 0 ? -1 : 0));
        chasers = cands.slice(0, n);
      }
    }
    t.pressExtra = Math.max(0, t.pressExtra - dt);
    const lastDefFx = this.lastDefenderFx(t.opp, t);
    for (const m of t.mps) {
      if (m === owner) { if (m !== hctl) this.aiOwner(m, dt); continue; }
      if (m === hctl) continue;
      if (m.isGK && this.phase !== 'restart') continue; // kiper diatur terpisah
      let tx, tz, urg = 0.3;
      if (this.phase === 'restart') {
        const rp = this.restartTarget(m);
        tx = rp[0]; tz = rp[1]; urg = 0.95;
      } else if (chasers.includes(m)) {
        if (!owner) { const p = this.predictBall(Math.min(1.2, Math.hypot(m.x - b.x, m.z - b.z) / m.maxSpeed)); tx = p.x; tz = p.z; urg = 1; }
        else {
          // tekan dari sisi gawang sendiri
          const gx = -t.dir * HL;
          const dx = gx - owner.x, dz = -owner.z, d = Math.hypot(dx, dz) || 1;
          const off = chasers.indexOf(m) === 0 ? 0.9 : 3.5;
          tx = owner.x + (dx / d) * off; tz = owner.z + (dz / d) * off;
          urg = 1;
          if (chasers.indexOf(m) === 0) this.aiTackle(m, owner, dt);
        }
      } else {
        [tx, tz, urg] = this.shapeTarget(m, attacking, bfx, lastDefFx);
      }
      this.idleTowards(m, tx, tz, dt, urg);
    }
  }

  d2(a, b) { return (a.x - b.x) ** 2 + (a.z - b.z) ** 2; }
  inOwnBox(t, x, z) { return x * t.dir < -HL + 16.5 && Math.abs(z) < 20.2; }

  lastDefenderFx(defTeam, attTeam) {
    // posisi bek terakhir lawan dalam kerangka tim penyerang
    let mx = 0;
    for (const m of defTeam.mps) { if (m.isGK) continue; const f = this.fx(attTeam, m.x); if (f > mx) mx = f; }
    return mx;
  }

  shapeTarget(m, attacking, bfx, lastDefFx) {
    const t = m.team, s = m.slot, b = this.ball, tc = t.tac;
    const grp = POS_GROUP[s[0]];
    let f, z, urg = 0.35;
    if (attacking) {
      f = 0.1 + s[1] * 0.6 + bfx * 0.36 + tc.ment * 0.05 - tc.calm * 0.02;
      if (grp === 'DEF') f = Math.min(f, bfx + 0.02 + tc.ment * 0.04, 0.62 + tc.ment * 0.06);
      z = s[2] * HW * (0.88 + tc.width * 0.1) + b.z * t.dir * 0.15;
      // lari ke belakang garis pertahanan
      if (grp === 'ATT' || s[0] === 'CAM') {
        m.runT -= 1 / 60;
        if (m.runT <= 0 && Math.random() < 0.004 && bfx > 0.35) m.runT = 2.5;
        const off = Math.min(lastDefFx, 0.9) + (m.runT > 0 ? 0.05 : -0.015);
        f = m.runT > 0 ? Math.max(f, off) : Math.min(f, off);
        if (m.runT > 0) urg = 0.9;
      }
      // pemain tengah menawarkan opsi pendek
      if (grp === 'MID' && b.owner && b.owner !== m && Math.abs(this.fx(t, b.owner.x) - f) < 0.2) urg = 0.55;
    } else {
      f = 0.04 + s[1] * 0.68 + (bfx - 0.5) * 0.4 + tc.ment * 0.045 + (tc.press - 1) * 0.035;
      if (grp === 'DEF') f = Math.min(f, Math.max(bfx - 0.03, 0.06));
      z = s[2] * HW * (0.6 + tc.width * 0.04) + b.z * t.dir * 0.4;
      urg = bfx < 0.4 ? 0.75 : 0.5;
      // jaga lawan terdekat di zona
      if (grp === 'DEF') {
        let best = null, bd = 64;
        const wx = this.wx(t, f), wz = this.wz(t, z);
        for (const o of t.opp.mps) { const d = (o.x - wx) ** 2 + (o.z - wz) ** 2; if (d < bd) { bd = d; best = o; } }
        if (best) {
          const ogx = -t.dir * HL;
          const tx = lerp(best.x, ogx, 0.12), tz = lerp(best.z, 0, 0.12);
          return [lerp(wx, tx, 0.55), lerp(wz, tz, 0.55), urg];
        }
      }
    }
    f = clamp(f, 0.04, 0.95);
    z = clamp(z, -HW + 1.5, HW - 1.5);
    return [this.wx(t, f), this.wz(t, z), urg];
  }

  predictBall(tt) {
    const b = this.ball;
    if (b.owner) return { x: b.owner.x, z: b.owner.z };
    const sp = Math.hypot(b.vx, b.vz);
    if (sp < 0.1) return { x: b.x, z: b.z };
    // jarak tempuh dengan perlambatan ~4 m/s^2
    const dist = Math.min(sp * tt - 2 * tt * tt, (sp * sp) / 8);
    return { x: b.x + (b.vx / sp) * Math.max(0, dist), z: b.z + (b.vz / sp) * Math.max(0, dist) };
  }

  // ---------- AI pembawa bola ----------
  aiOwner(m, dt) {
    const t = m.team, b = this.ball;
    m.holdT += dt;
    if (this.phase === 'restart') return;
    if (m.isGK) { this.gkDistribute(m, dt); return; }
    m.decT -= dt;
    const gx = t.dir * HL;
    const dGoal = Math.hypot(gx - m.x, m.z);
    let press = 99, presser = null;
    for (const o of t.opp.mps) { const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < press) { press = d; presser = o; } }
    const tc = t.tac;
    if (m.decT <= 0 && m.holdT > 0.2) {
      m.decT = t.react * (0.6 + Math.random() * 0.8) * (1 + tc.calm * 0.35);
      // tembak?
      if (dGoal < 30) {
        const angF = clamp(1 - Math.abs(m.z) / (Math.abs(gx - m.x) + 2) * 0.7, 0.15, 1);
        let ps = (dGoal < 10 ? 0.85 : dGoal < 17 ? 0.42 : dGoal < 23 ? 0.15 : 0.05) * angF * (0.6 + m.sho / 220);
        if (this.blocked(m, gx, 0)) ps *= 0.45;
        ps *= (1 + tc.ment * 0.25) * (1 - tc.calm * 0.3);
        if (Math.random() < ps) { this.shoot(m, clamp(0.5 + dGoal / 55, 0.5, 1), null); return; }
      }
      // umpan?
      const best = this.bestPass(m);
      const fwdSpace = this.spaceAhead(m);
      let dv = clamp(fwdSpace / 12, 0, 1) * 0.65 + m.dri / 300 - (press < 1.8 ? 0.45 : 0) - (m.holdT > 3 ? 0.3 : 0) + tc.ment * 0.08 - tc.calm * 0.3;
      if (best && (best.score > dv || (press < 1.5 && best.score > 0.05))) {
        this.passTo(m, best.mp, best.type);
        return;
      }
      // dribel: arah ke gawang dengan menghindar
      let dx = gx - m.x, dz = -m.z * 0.6;
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      if (presser && press < 6) {
        const ax = presser.x - m.x, az = presser.z - m.z;
        const ahead = ax * dx + az * dz;
        if (ahead > -0.5) {
          const side = (ax * dz - az * dx) > 0 ? -1 : 1;
          const ndx = dx - dz * side * 0.9, ndz = dz + dx * side * 0.9;
          const n = Math.hypot(ndx, ndz) || 1; dx = ndx / n; dz = ndz / n;
        }
      }
      if (Math.abs(m.z) > HW - 4) dz -= Math.sign(m.z) * 0.6;
      m.dribDir = [dx, dz];
      m.dribSprint = fwdSpace > 6 && m.stamina > 45;
    }
    const d = m.dribDir || [t.dir, 0];
    const sp = m.maxSpeed * (m.dribSprint ? 0.92 : 0.68) * (0.85 + 0.15 * m.stamina / 100) * (1 + tc.boost * 0.05);
    this.moveMP(m, d[0] * sp, d[1] * sp, dt, 9);
  }

  spaceAhead(m) {
    const t = m.team;
    let best = 40;
    for (const o of t.opp.mps) {
      const ax = (o.x - m.x) * t.dir, az = o.z - m.z;
      if (ax > -1 && Math.abs(az) < ax * 0.9 + 2.5) { const d = Math.hypot(ax, az); if (d < best) best = d; }
    }
    return best;
  }

  blocked(m, tx, tz) {
    const dx = tx - m.x, dz = tz - m.z, L = Math.hypot(dx, dz) || 1;
    for (const o of m.team.opp.mps) {
      if (o.isGK) continue;
      const px = o.x - m.x, pz = o.z - m.z;
      const proj = (px * dx + pz * dz) / L;
      if (proj < 0.5 || proj > L) continue;
      const perp = Math.abs(px * dz - pz * dx) / L;
      if (perp < 1.1) return true;
    }
    return false;
  }

  laneClear(fx_, fz_, tx, tz, opp) {
    const dx = tx - fx_, dz = tz - fz_, L = Math.hypot(dx, dz) || 1;
    let mn = 99;
    for (const o of opp.mps) {
      const px = o.x - fx_, pz = o.z - fz_;
      let proj = (px * dx + pz * dz) / L;
      proj = clamp(proj, 0, L);
      const cx = fx_ + (dx / L) * proj, cz = fz_ + (dz / L) * proj;
      const d = Math.hypot(o.x - cx, o.z - cz) - proj * 0.04;
      if (d < mn) mn = d;
    }
    return mn;
  }

  bestPass(m, dirBias = null) {
    const t = m.team;
    let best = null;
    for (const r of t.mps) {
      if (r === m) continue;
      const dx = r.x - m.x, dz = r.z - m.z, d = Math.hypot(dx, dz);
      if (d < 4 || d > 48) continue;
      if (r.isGK && !(this.fx(t, m.x) < 0.3 && d < 30)) continue;
      const fwd = ((dx * t.dir) / 25) * (1 + t.tac.ment * 0.25 - t.tac.calm * 0.35);
      let recv = 99;
      for (const o of t.opp.mps) { const od = Math.hypot(o.x - r.x, o.z - r.z); if (od < recv) recv = od; }
      const lane = this.laneClear(m.x, m.z, r.x, r.z, t.opp);
      let type = d > 30 && lane < 2.5 ? 'lob' : 'ground';
      let score = fwd * 0.9 + clamp(recv / 6, 0, 1) * 0.7 + clamp((type === 'lob' ? 3 : lane) / 3.5, 0, 1) * 0.9 - d / 70 - (r.isGK ? 0.8 : 0) + Math.random() * 0.25 - 0.55;
      if (lane < 1.2 && type === 'ground') score -= 0.9;
      if (r.runT > 0 && (r.x - m.x) * t.dir > 2) { type = 'through'; score += 0.35; }
      if (this.mode === 'player' && r === this.userMP && this.userRequest > 0) score += this.userRequestThrough ? 1.6 : 1.3;
      if (dirBias) {
        const al = (dx * dirBias[0] + dz * dirBias[1]) / (d || 1);
        score = al * 2.2 + clamp(lane / 3, 0, 1) * 0.4 - d / 90;
        if (al < 0.3) continue;
      }
      if (!best || score > best.score) best = { mp: r, score, type };
    }
    return best;
  }

  aiTackle(m, owner, dt) {
    m.tackleCD -= dt;
    if (m.tackleCD > 0 || m.stun > 0) return;
    const d = Math.hypot(owner.x - m.x, owner.z - m.z);
    if (d < 1.7 && Math.random() < m.team.tackleRate * dt * 2) this.tackle(m, false);
  }

  // ---------- aksi ----------
  kickBall(m, vx, vy, vz, anim = 'pass') {
    const b = this.ball;
    b.owner = null; b.last = m; b.kickT = this.time;
    b.vx = vx; b.vy = vy; b.vz = vz;
    b.y = Math.max(b.y, BR);
    m.kickCD = 0.3; m.holdT = 0;
    const foot = m.p.foot === 'L' ? 'L' : 'R';
    m.rig.play(anim, anim === 'kick' ? 0.42 : 0.34, { side: foot });
    m.face = Math.atan2(vx, vz) * 0.7 + m.face * 0.3;
    SFX.kick(clamp(Math.hypot(vx, vz) / 30, 0.2, 1));
    m.st.touch++;
  }

  passTo(m, r, type = 'ground', point = null) {
    const t = m.team, b = this.ball;
    let tx, tz;
    if (point) { tx = point[0]; tz = point[1]; }
    else if (type === 'through') {
      const lead = 7 + Math.random() * 3;
      tx = r.x + t.dir * lead; tz = r.z + r.vz * 0.6;
      tx = clamp(tx, -HL + 2, HL - 2);
    } else {
      const dd = Math.hypot(r.x - m.x, r.z - m.z);
      const tt = dd / 15;
      tx = r.x + r.vx * tt * 0.8; tz = r.z + r.vz * tt * 0.8;
    }
    tz = clamp(tz, -HW + 0.8, HW - 0.8);
    let dx = tx - b.x, dz = tz - b.z;
    const d = Math.hypot(dx, dz) || 1;
    const press = this.nearestOppDist(m);
    const err = (1 - clamp(m.pas, 20, 99) / 100) * 0.17 * t.passErr * (press < 2 ? 1.35 : 1) + 0.01;
    const ang = Math.atan2(dz, dx) + gauss() * err;
    const dist = d * (1 + gauss() * err * 0.6);
    dx = Math.cos(ang); dz = Math.sin(ang);
    let vh, vy = 0;
    if (type === 'lob' || (type === 'through' && dist > 28)) {
      vh = clamp(11 + dist * 0.33, 13, 25);
      const tt = dist / vh;
      vy = clamp(0.5 * G * tt * 0.92, 3, 14);
    } else {
      const vend = type === 'through' ? 5.5 : 4;
      vh = clamp(Math.sqrt(vend * vend + 2 * 4.2 * dist), 7, 27);
      vy = 0.3;
    }
    this.kickBall(m, dx * vh, vy, dz * vh, 'pass');
    b.target = r;
    b.shot = null;
    m.st.ps++; this.stats[t === this.teams[0] ? 0 : 1].ps++;
    b.passer = m;
    if (this.humanTeam === t && this.mode === 'team') { this.controlledNext = r; }
    this.passMark.visible = false;
    this.userRequest = 0;
  }

  shoot(m, power, aimZ, aimHigh = 0) {
    const t = m.team, b = this.ball;
    const gx = t.dir * HL;
    const gk = t.opp.gk;
    let tz;
    if (aimZ == null) {
      const side = gk.z > 0.3 ? -1 : gk.z < -0.3 ? 1 : Math.random() < 0.5 ? -1 : 1;
      tz = side * (GOAL_W - 0.5 - Math.random() * 1.2);
    } else tz = clamp(aimZ, -1, 1) * (GOAL_W - 0.45);
    let ty = 0.25 + Math.random() * 1.2 + aimHigh * 0.6;
    const dist = Math.hypot(gx - b.x, tz - b.z);
    const err = ((1 - clamp(m.sho, 20, 99) / 100) * 0.11 + 0.012) * t.shotErr * (1 + dist / 40);
    const over = power > 0.88 ? (power - 0.88) * 9 : 0;
    ty += gauss() * err * dist * 0.5 + over;
    let ang = Math.atan2(tz - b.z, gx - b.x) + gauss() * err;
    const speed = clamp(15 + power * 14 + m.sho * 0.05, 14, 35);
    const vx = Math.cos(ang) * speed, vz = Math.sin(ang) * speed;
    const tt = dist / speed;
    let vy = (ty - b.y) / tt + 0.5 * G * tt;
    vy = clamp(vy, 0.5, 14);
    this.kickBall(m, vx, vy, vz, 'kick');
    b.target = null;
    b.shot = { by: m, team: t, t: this.time };
    b.shotId++;
    m.st.sh++; this.stats[t === this.teams[0] ? 0 : 1].sh++;
    // tepat sasaran?
    const tl = (gx - b.x) / vx;
    if (tl > 0) {
      const zc = b.z + vz * tl, yc = b.y + vy * tl - 0.5 * G * tl * tl;
      if (Math.abs(zc) < GOAL_W && yc < GOAL_H && yc > -0.5) { m.st.sot++; this.stats[t === this.teams[0] ? 0 : 1].sot++; b.shot.onTarget = true; }
    }
    this.cheer = 1;
  }

  nearestOppDist(m) { let mn = 99; for (const o of m.team.opp.mps) { const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < mn) mn = d; } return mn; }

  tackle(m, slide) {
    const b = this.ball, o = b.owner;
    m.tackleCD = 0.9;
    m.st.tk++;
    if (slide) {
      m.lunge = 0.45;
      const dx = (o ? o.x : b.x) - m.x, dz = (o ? o.z : b.z) - m.z, d = Math.hypot(dx, dz) || 1;
      m.lungeDir = d > 0.1 ? [dx / d, dz / d] : [Math.sin(m.face), Math.cos(m.face)];
      m.face = Math.atan2(m.lungeDir[0], m.lungeDir[1]);
      m.rig.play('slide', 0.9, { side: m.p.foot === 'L' ? 'L' : 'R' });
      m.slideCheck = 0.45;
      return;
    }
    m.rig.play('tackle', 0.45, { side: m.p.foot === 'L' ? 'L' : 'R' });
    if (!o || o.team === m.team) return;
    const d = Math.hypot(o.x - m.x, o.z - m.z);
    if (d > 1.9) { m.stun = 0.35; return; }
    this.resolveTackle(m, o, false);
  }

  resolveTackle(m, o, slide) {
    const b = this.ball;
    let p = 0.45 + (m.def - o.dri) / 110 + (slide ? 0.08 : 0);
    p *= m.team.tackle * (1 + m.team.tac.boost * 0.1);
    // dari belakang lebih sulit
    const bx = Math.sin(o.face), bz = Math.cos(o.face);
    if ((m.x - o.x) * bx + (m.z - o.z) * bz < -0.3) p -= 0.15;
    p = clamp(p, 0.08, 0.9);
    if (Math.random() < p) {
      m.st.tkw++;
      if (Math.random() < (slide ? 0.3 : 0.6)) { b.owner = m; b.last = m; m.holdT = 0; m.decT = 0.15; m.kickCD = 0; }
      else {
        b.owner = null; b.last = m;
        const a = Math.atan2(b.z - m.z, b.x - m.x) + (Math.random() - 0.5);
        b.vx = Math.cos(a) * 5; b.vz = Math.sin(a) * 5; b.vy = 0.5;
        m.kickCD = 0.15;
      }
      o.stun = 0.55; o.rig.play('stumble', 0.6);
      o.kickCD = 0.4;
      if (this.humanTeam === m.team && this.mode === 'team') this.controlled = m;
    } else {
      m.stun = slide ? 0.9 : 0.5;
      m.rig.play('stumble', 0.5);
    }
  }

  // ---------- kontrol manusia ----------
  humanControl(dt) {
    if (!this.ctl || !this.humanTeam) return;
    const C = this.ctl, b = this.ball;
    if (this.controlledNext && this.mode === 'team') {
      if (!b.owner && b.target === this.controlledNext) { this.controlled = this.controlledNext; }
      if (b.owner) this.controlledNext = null;
    }
    if (this.mode === 'team' && b.owner && b.owner.team === this.humanTeam && !b.owner.isGK) this.controlled = b.owner;
    const m = this.controlled;
    if (!m) return;
    if (this.phase === 'restart' && this.restart && this.restart.taker !== m) {
      // saat bola mati biarkan AI posisikan
    }
    const own = b.owner === m;
    const mates = b.owner && b.owner.team === m.team && !own;
    const oppBall = b.owner && b.owner.team !== m.team;
    // label tombol
    if (own) { C.setLabel('a', 'Umpan', 'swap'); C.setLabel('b', 'Tembak', 'target'); C.setLabel('c', 'Terobosan', 'bolt'); }
    else if (this.mode === 'player' && mates) { C.setLabel('a', 'Minta Bola', 'hand'); C.setLabel('b', 'Minta Terobosan', 'bolt'); C.setLabel('c', 'Lari!', 'run'); }
    else if (oppBall || !b.owner) { C.setLabel('a', this.mode === 'team' ? 'Ganti' : 'Jaga', this.mode === 'team' ? 'user' : 'shield'); C.setLabel('b', 'Tekel', 'boot'); C.setLabel('c', this.mode === 'team' ? 'Tekan' : 'Sliding', 'shield'); }
    // gerak
    let [mx, mz] = this.moveVec(C.move.x, C.move.y);
    const mag = Math.hypot(mx, mz);
    const sprint = C.btn.s.down || (this.mode === 'player' && mates && C.btn.c.down);
    let sp = m.maxSpeed * (sprint ? 1 : 0.7) * (0.85 + 0.15 * m.stamina / 100) * (own ? 0.94 : 1);
    if (this.phase === 'restart' && this.restart && this.restart.taker === m && this.restart.wait) { mx = 0; mz = 0; }
    if (m.lunge <= 0) this.moveMP(m, mx * sp, mz * sp, dt, own ? 10 : 13);
    else this.moveMP(m, 0, 0, dt);
    const dirBias = mag > 0.3 ? [mx / mag, mz / mag] : null;
    if (this.phase === 'restart' && this.restart) {
      if (this.restart.taker === m && this.restart.ready) {
        if (C.btn.a.pressed) this.takeRestart(dirBias, 'a');
        else if (C.btn.b.pressed || C.btn.c.pressed) this.takeRestart(dirBias, 'c');
      }
      return;
    }
    if (own) {
      m.holdT += dt;
      if (C.btn.a.pressed) {
        const best = this.bestPass(m, dirBias || [Math.sin(m.face), Math.cos(m.face)]) || this.bestPass(m);
        if (best) this.passTo(m, best.mp, best.type === 'lob' ? 'lob' : 'ground');
        else this.passFree(m, dirBias, 16);
      }
      if (C.btn.c.pressed) {
        const best = this.bestPass(m, dirBias || [m.team.dir, 0]);
        if (best) this.passTo(m, best.mp, 'through'); else this.passFree(m, dirBias, 24);
      }
      if (C.btn.b.down) { this.chargeB = Math.min(1, C.btn.b.held / 0.85); this.$power.classList.add('show'); this.$powerBar.style.width = this.chargeB * 100 + '%'; }
      if (C.btn.b.released) {
        const pw = clamp(C.btn.b.held / 0.85, 0.2, 1);
        const aimZ = dirBias ? clamp(dirBias[1] * 1.3, -1, 1) : null;
        this.shoot(m, pw, aimZ !== null && Math.abs(dirBias[1]) > 0.25 ? aimZ : null, dirBias && dirBias[0] * m.team.dir < -0.5 ? 0.6 : 0);
        this.$power.classList.remove('show');
      }
    } else {
      this.$power.classList.remove('show');
      if (this.mode === 'player' && mates) {
        if (C.btn.a.pressed) { this.userRequest = 2.5; this.userRequestThrough = false; m.rig.play('wave', 0.6); }
        if (C.btn.b.pressed) { this.userRequest = 2.5; this.userRequestThrough = true; m.runT = 2.5; m.rig.play('wave', 0.6); }
      } else {
        if (C.btn.a.pressed && this.mode === 'team') this.switchPlayer(dirBias);
        if (C.btn.b.pressed && m.tackleCD <= 0 && m.stun <= 0) {
          const o = b.owner;
          const d = o ? Math.hypot(o.x - m.x, o.z - m.z) : Math.hypot(b.x - m.x, b.z - m.z);
          this.tackle(m, sprint && d > 1.9 && d < 4.5);
        }
        if (C.btn.c.pressed) {
          if (this.mode === 'team') this.humanTeam.pressExtra = 3;
          else if (m.tackleCD <= 0 && m.stun <= 0) this.tackle(m, true);
        }
      }
    }
    this.userRequest = Math.max(0, this.userRequest - dt);
    if (m.tackleCD > 0) m.tackleCD -= dt;
    // cek sliding
    if (m.slideCheck > 0) this.slideCheck(m, dt);
  }

  slideCheck(m, dt) {
    m.slideCheck -= dt;
    const b = this.ball;
    const o = b.owner;
    if (o && o.team !== m.team) {
      if (Math.hypot(o.x - m.x, o.z - m.z) < 1.3) { this.resolveTackle(m, o, true); m.slideCheck = 0; }
    } else if (!o && Math.hypot(b.x - m.x, b.z - m.z) < 1.2 && b.y < 0.6) {
      b.vx = m.lungeDir[0] * 7; b.vz = m.lungeDir[1] * 7; b.last = m; m.slideCheck = 0; m.kickCD = 0.3;
    }
    if (m.slideCheck <= 0 && !(b.owner === m)) m.stun = Math.max(m.stun, 0.6);
  }

  switchPlayer(dirBias) {
    const b = this.ball;
    const cands = this.humanTeam.mps.filter((x) => x !== this.controlled && !x.isGK);
    cands.sort((a, c) => this.d2(a, b) - this.d2(c, b));
    if (cands[0]) this.controlled = cands[0];
  }

  passFree(m, dir, power) {
    const d = dir || [Math.sin(m.face), Math.cos(m.face)];
    this.kickBall(m, d[0] * power, 0.4, d[1] * power, 'pass');
    this.ball.target = null;
    m.st.ps++; this.stats[m.team === this.teams[0] ? 0 : 1].ps++;
  }

  // ---------- bola ----------
  ballPhysics(dt) {
    const b = this.ball;
    if (b.owner) {
      const m = b.owner;
      const sp = m.speed;
      const fx = Math.sin(m.face), fz = Math.cos(m.face);
      const off = 0.5 + sp * 0.05 + Math.sin(this.time * (5 + sp)) * 0.08 * Math.min(1, sp / 3);
      const tx = m.x + fx * off, tz = m.z + fz * off;
      const k = clamp(dt * 14, 0, 1);
      const px = b.x, pz = b.z;
      b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.y = BR;
      b.vx = (b.x - px) / dt; b.vz = (b.z - pz) / dt; b.vy = 0;
      if (m.rig.action && m.rig.action.type === 'hold') b.y = 1.1;
      return;
    }
    b.vy -= G * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y <= BR) {
      b.y = BR;
      if (b.vy < -1.2) { b.vy = -b.vy * 0.5; b.vx *= 0.88; b.vz *= 0.88; }
      else b.vy = 0;
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0) {
        const ns = Math.max(0, sp - (2.4 + sp * 0.22) * dt);
        b.vx *= ns / sp; b.vz *= ns / sp;
      }
    } else {
      const k = 1 - 0.1 * dt;
      b.vx *= k; b.vz *= k;
    }
    // tiang & mistar
    for (const s of [-1, 1]) {
      const gx = s * HL;
      if (Math.abs(b.x - gx) < 0.25) {
        const az = Math.abs(b.z);
        if (Math.abs(az - GOAL_W) < 0.18 && b.y < GOAL_H + 0.1 && b.vx * s > 0) { b.vx = -b.vx * 0.55; b.vz += (Math.random() - 0.5) * 4; b.x = gx - s * 0.26; SFX.kick(0.9); }
        else if (az < GOAL_W && Math.abs(b.y - GOAL_H) < 0.17 && b.vx * s > 0) { b.vx = -b.vx * 0.5; b.vy = -Math.abs(b.vy) * 0.6 - 1; b.x = gx - s * 0.26; SFX.kick(0.9); }
      }
      // di dalam jaring
      if (this.phase === 'goal' && b.x * s > HL) {
        if (b.x * s > HL + 1.9) { b.x = s * (HL + 1.9); b.vx *= -0.2; }
        if (Math.abs(b.z) > GOAL_W - 0.1) { b.z = Math.sign(b.z) * (GOAL_W - 0.1); b.vz *= -0.2; }
        if (b.y > GOAL_H - 0.1) { b.y = GOAL_H - 0.1; b.vy *= -0.2; }
      }
    }
  }

  possession(dt) {
    const b = this.ball;
    if (b.owner) {
      b.owner.kickCD = Math.max(0, b.owner.kickCD - dt);
      return;
    }
    let best = null, bd = 99;
    const sp = Math.hypot(b.vx, b.vz);
    for (const m of this.all) {
      if (m.kickCD > 0) { m.kickCD -= dt; continue; }
      if (m.stun > 0.2 && m.lunge <= 0) continue;
      if (m.isGK) continue;
      const dx = b.x - m.x, dz = b.z - m.z;
      const d = Math.hypot(dx, dz);
      const r = b.target === m ? 1.15 : 0.95;
      if (d < r && d < bd) {
        if (b.y < 1.0) { best = m; bd = d; }
        else if (b.y < 2.4 && d < 0.75) { best = m; bd = d; }
      }
    }
    if (!best) return;
    const m = best;
    if (b.y >= 1.0) { this.header(m); return; }
    // sentuhan pertama
    if (sp > 16 && Math.random() > m.dri / 105 + 0.15) {
      b.vx *= 0.3; b.vz *= 0.3; b.vy = 0.8; b.last = m; m.kickCD = 0.15; b.target = null;
      return;
    }
    this.gainBall(m);
  }

  gainBall(m) {
    const b = this.ball;
    const prev = b.last;
    if (b.passer && b.passer !== m && b.passer.team === m.team && b.target) { b.passer.st.pc++; this.stats[m.team === this.teams[0] ? 0 : 1].pc++; }
    else if (prev && prev.team !== m.team) m.st.int++;
    b.owner = m; b.last = m; b.target = null; b.shot = null; b.passer = null;
    m.holdT = 0; m.decT = m.team.react * 0.5; m.st.touch++;
    if (this.humanTeam === m.team && this.mode === 'team' && !m.isGK) this.controlled = m;
    this.lastToucher = m;
    // pengumpan sebelumnya = calon assist
    m.assistFrom = prev && prev.team === m.team && prev !== m ? prev : null;
  }

  header(m) {
    const b = this.ball, t = m.team;
    m.rig.play('header', 0.5);
    b.last = m; m.kickCD = 0.3; b.target = null;
    const gx = t.dir * HL;
    const dGoal = Math.hypot(gx - m.x, m.z);
    m.assistFrom = b.passer && b.passer.team === t ? b.passer : null;
    if (dGoal < 16 && Math.abs(m.z) < 14) {
      const tz = (Math.random() - 0.5) * 2 * (GOAL_W - 0.6);
      const dx = gx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      const s = 12 + m.phy * 0.06;
      const err = (1 - m.sho / 100) * 0.25;
      const a = Math.atan2(dz, dx) + gauss() * err;
      b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s; b.vy = -1 + Math.random() * 2.5;
      b.shot = { by: m, team: t, t: this.time }; b.shotId++;
      m.st.sh++; this.stats[t === this.teams[0] ? 0 : 1].sh++;
      const tl = d / s, zc = b.z + b.vz * tl;
      if (Math.abs(zc) < GOAL_W) { m.st.sot++; this.stats[t === this.teams[0] ? 0 : 1].sot++; b.shot.onTarget = true; }
      this.lastToucher = m;
    } else {
      // sundulan ke depan / sapuan
      const a = Math.atan2(-m.z * 0.2, t.dir) + (Math.random() - 0.5) * 0.8;
      const s = 9 + Math.random() * 5;
      b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s; b.vy = 3 + Math.random() * 3;
      b.shot = null;
    }
    SFX.kick(0.5);
  }

  // ---------- kiper ----------
  goalkeepers(dt) {
    const b = this.ball;
    for (const t of this.teams) {
      const k = t.gk;
      if (b.owner === k) continue;
      const gx = -t.dir * HL;
      k.noCatch = Math.max(0, k.noCatch - dt);
      // ancaman tembakan
      const toward = b.vx * -t.dir > 2 && !b.owner;
      let handled = false;
      if (toward) {
        const tl = (gx - b.x) / b.vx;
        if (tl > 0 && tl < 1.6) {
          const zc = b.z + b.vz * tl, yc = b.y + b.vy * tl - 0.5 * G * tl * tl;
          if (Math.abs(zc) < GOAL_W + 1 && yc < GOAL_H + 0.6) {
            if (k.saveId !== b.shotId) {
              k.saveId = b.shotId;
              const reach = 1.3 + k.maxSpeed * tl * 0.9;
              const need = Math.abs(zc - k.z);
              const spd = Math.hypot(b.vx, b.vz, b.vy);
              let p = 0.3 + (k.gk - 60) / 55 + clamp((reach - need) / reach, -1, 1) * 0.35 - clamp((spd - 18) / 40, 0, 0.4) - (Math.abs(zc) > GOAL_W - 0.8 ? 0.12 : 0) - (yc > 1.8 ? 0.08 : 0);
              p *= t.gkMul;
              if (!b.shot || Math.abs(zc) > GOAL_W) p = 0.97;
              k.saveDecision = Math.random() < clamp(p, 0.04, 0.95);
              k.diveZ = zc; k.diveY = yc;
              const dz = zc - k.z;
              if (Math.abs(dz) > 1.0 || yc > 1.9) {
                const leftLocal = Math.sin(k.face + Math.PI / 2) * 0 + 1;
                // arah diving relatif badan: badan menghadap +x*dir
                const sideWorld = Math.sign(dz) || 1;
                const dirLocal = (t.dir > 0 ? -sideWorld : sideWorld) * leftLocal;
                k.rig.play('dive', 1.1, { dir: dirLocal, high: clamp((yc - 0.8) / 1.6, 0, 1) });
                k.diving = 0.9;
                if (!k.saveDecision) k.noCatch = 1.2;
              }
            }
            const tz = k.saveDecision ? k.diveZ : k.diveZ - Math.sign(k.diveZ - k.z || 1) * 0.9;
            const dz = tz - k.z;
            const sp = k.diving > 0 ? 7.5 : k.maxSpeed;
            this.moveMP(k, (gx + t.dir * 0.6 - k.x) * 3, clamp(dz * 6, -sp, sp), dt, 20);
            handled = true;
          }
        }
      }
      if (k.diving > 0) k.diving -= dt;
      // tangkap/tepis
      if (k.noCatch <= 0 && !b.owner && k.stun <= 0) {
        const hy = k.diving > 0 ? clamp(k.diveY || 1, 0.3, 2.4) : 1.0;
        const d = Math.hypot(b.x - k.x, b.z - k.z);
        const dy = Math.abs(b.y - hy);
        const inBox = this.inOwnBox(t, b.x, b.z);
        if (inBox && d < (k.diving > 0 ? 1.6 : 1.1) && dy < 1.4 && b.last !== k) {
          const spd = Math.hypot(b.vx, b.vz);
          const wasShot = b.shot && b.shot.team !== t;
          if (wasShot && !k.saveDecision) { /* lolos */ }
          else if (spd < 19 || Math.random() < 0.35 + (k.gk - 70) / 100) {
            if (wasShot) { k.st.sv++; }
            b.owner = k; b.last = k; b.vx = b.vy = b.vz = 0; b.shot = null; b.target = null; k.holdT = 0;
            k.rig.play('hold', 2.4);
            k.decT = 1.2 + Math.random() * 0.8;
            this.lastToucher = k;
            if (wasShot && Math.random() < 0.5) this.banner('<b>PENYELAMATAN!</b>', 1.1, 'small');
          } else {
            // tepis
            k.st.sv++;
            const s = clamp(spd * 0.35, 4, 9);
            b.vx = t.dir * s * (0.6 + Math.random() * 0.5); b.vz = (b.z >= k.z ? 1 : -1) * s * (0.6 + Math.random()); b.vy = 2 + Math.random() * 4;
            b.last = k; b.shot = null; k.noCatch = 0.5;
            SFX.kick(0.6);
            this.banner('<b>DITEPIS!</b>', 1.0, 'small');
          }
        }
      }
      if (handled || k.diving > 0) continue;
      // posisi kiper
      let tx = gx + t.dir * (0.8 + clamp(Math.hypot(b.x - gx, b.z) * 0.06, 0, 4.5));
      let tz = clamp(b.z * 0.16, -2.6, 2.6);
      // keluar menyambar bola liar di kotak
      if (!b.owner && this.inOwnBox(t, b.x, b.z) && Math.hypot(b.vx, b.vz) < 12) {
        const nearestOpp = Math.min(...t.opp.mps.map((o) => Math.hypot(o.x - b.x, o.z - b.z)));
        const dk = Math.hypot(k.x - b.x, k.z - b.z);
        if (dk < nearestOpp + 1.5) { tx = b.x; tz = b.z; }
      }
      this.idleTowards(k, tx, tz, dt, 0.8);
    }
  }

  gkDistribute(k, dt) {
    k.decT -= dt;
    this.moveMP(k, 0, 0, dt);
    if (this.humanTeam === k.team && this.mode === 'team' && this.ctl && this.controlled === k) {
      // pemain bisa umpan manual
      if (this.ctl.btn.a.pressed) { const best = this.bestPass(k); if (best) { this.passTo(k, best.mp, 'ground'); return; } }
      if (this.ctl.btn.c.pressed || this.ctl.btn.b.pressed) { this.gkLong(k); return; }
    }
    if (k.decT > 0) return;
    k.rig.action = null;
    const t = k.team;
    const opts = t.mps.filter((m) => !m.isGK && POS_GROUP[m.sp] !== 'ATT' && this.nearestOppDist(m) > 5 && Math.hypot(m.x - k.x, m.z - k.z) < 35);
    if (opts.length && Math.random() < 0.65) { const r = opts[Math.floor(Math.random() * opts.length)]; this.passTo(k, r, 'ground'); }
    else this.gkLong(k);
  }
  gkLong(k) {
    const t = k.team;
    const fw = t.mps.filter((m) => POS_GROUP[m.sp] !== 'DEF' && !m.isGK).sort((a, b) => (b.x - a.x) * t.dir - (a.x - b.x) * t.dir);
    const r = fw[Math.floor(Math.random() * Math.min(4, fw.length))];
    if (r) this.passTo(k, r, 'lob');
  }

  // ---------- keluar lapangan & bola mati ----------
  checkOut() {
    const b = this.ball;
    if (b.owner) {
      const m = b.owner;
      if (Math.abs(b.z) > HW + 0.3 || Math.abs(b.x) > HL + 0.3) {
        // pembawa bola keluar lapangan
        this.out(b.x, b.z, m);
      }
      return;
    }
    if (Math.abs(b.x) > HL + BR) {
      const s = Math.sign(b.x);
      if (Math.abs(b.z) < GOAL_W - BR && b.y < GOAL_H - BR) { this.goal(s); return; }
      this.out(b.x, b.z, b.last);
      return;
    }
    if (Math.abs(b.z) > HW + BR) this.out(b.x, b.z, b.last);
  }

  out(x, z, last) {
    const b = this.ball;
    const lastTeam = last ? last.team : this.teams[0];
    const other = lastTeam.opp;
    let type, team, px, pz;
    if (Math.abs(z) > HW) {
      type = 'throw'; team = other; px = clamp(x, -HL + 1, HL - 1); pz = Math.sign(z) * (HW + 0.3);
    } else {
      const s = Math.sign(x); // gawang di sisi s
      const defending = this.teams.find((t) => -t.dir === s);
      if (lastTeam === defending) { type = 'corner'; team = defending.opp; px = s * (HL - 0.3); pz = Math.sign(z || 1) * (HW - 0.3); this.stats[team === this.teams[0] ? 0 : 1].cor++; }
      else { type = 'goalkick'; team = defending; px = s * (HL - 5.5); pz = Math.sign(z || 1) * 4; }
    }
    b.owner = null; b.vx = b.vy = b.vz = 0; b.x = px; b.z = pz; b.y = BR; b.shot = null; b.target = null;
    const takers = type === 'goalkick' ? [team.gk] : team.mps.filter((m) => !m.isGK).sort((a, c) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(c.x - px, c.z - pz));
    let taker = takers[0];
    if (this.mode === 'player' && this.userMP && this.userMP.team === team && type !== 'goalkick' && type !== 'corner') {
      // biarkan AI
    }
    this.restart = { type, team, x: px, z: pz, taker, t: 0, ready: false, wait: false };
    const ln = this.officials[px > 0 ? 1 : 2];
    if (ln && Math.abs(ln.x - px) < 30) ln.rig.play('flag', 1.4);
    this.phase = 'restart'; this.phaseT = 0;
    if (this.humanTeam === team && this.mode === 'team' && !taker.isGK) this.controlled = taker;
    const label = { throw: 'LEMPARAN KE DALAM', corner: 'TENDANGAN SUDUT', goalkick: 'TENDANGAN GAWANG' }[type];
    this.banner(`<small>${label}</small>`, 1.2, 'small');
  }

  restartTarget(m) {
    const r = this.restart, t = m.team;
    if (m === r.taker) {
      const off = r.type === 'throw' ? [0, -Math.sign(r.z) * 0.5] : [-Math.sign(r.x) * 0.6, -Math.sign(r.z) * 0.6];
      return [r.x + (r.type === 'goalkick' ? -Math.sign(r.x) * 0.8 : off[0]), r.z + off[1]];
    }
    if (r.type === 'corner') {
      const s = Math.sign(r.x);
      const att = t === r.team;
      const box = [[-4, -3], [-6, 2], [-9, 0], [-5, 5], [-11, -5], [-14, 3]];
      const grpRank = t.mps.filter((x) => !x.isGK && x !== r.taker).sort((a, c) => (c.p.h - a.p.h)).indexOf(m);
      if (grpRank >= 0 && grpRank < (att ? 5 : 7)) {
        const bp = box[grpRank % box.length];
        return [s * (HL + bp[0] + (att ? 0 : 1.2)), bp[1] + (att ? 0 : 0.8)];
      }
    }
    const [tx, tz] = this.shapeTarget(m, t === r.team, this.fx(t, r.x), this.lastDefenderFx(t.opp, t));
    // jaga jarak dari pengambil
    const d = Math.hypot(tx - r.x, tz - r.z);
    if (t !== r.team && d < 6) { const k = 6 / (d || 1); return [r.x + (tx - r.x) * k, r.z + (tz - r.z) * k]; }
    return [tx, tz];
  }

  restartLogic(dt) {
    const r = this.restart, b = this.ball;
    r.t += dt;
    const tk = r.taker;
    if (!r.ready && r.t > 1.4) {
      tk.x = r.x - (r.type === 'throw' ? 0 : Math.sign(r.x) * 0.5); tk.z = r.z - (r.type === 'throw' ? Math.sign(r.z) * 0.4 : 0);
      tk.vx = tk.vz = 0;
      b.owner = tk; b.last = tk; tk.holdT = 0;
      tk.face = r.type === 'throw' ? (Math.sign(r.z) > 0 ? Math.PI : 0) : Math.atan2(-r.x, -r.z * 0.3);
      r.ready = true; r.readyT = r.t;
      if (r.type === 'throw') tk.rig.play('hold', 5);
      const humanTaker = this.humanTeam === r.team && !tk.isGK && (this.mode === 'team' || tk === this.userMP);
      r.wait = humanTaker;
    }
    if (r.ready) {
      tk.x = r.x - (r.type === 'throw' ? 0 : Math.sign(r.x) * 0.5); tk.z = r.z - (r.type === 'throw' ? Math.sign(r.z) * 0.4 : 0);
      if (!r.wait && r.t - r.readyT > 0.9) this.takeRestart(null, r.type === 'corner' ? 'c' : 'a');
      else if (r.wait && r.t - r.readyT > 6) this.takeRestart(null, r.type === 'corner' ? 'c' : 'a');
    }
  }

  takeRestart(dirBias, btn) {
    const r = this.restart, tk = r.taker, t = tk.team;
    tk.rig.action = null;
    if (r.type === 'corner' && btn === 'c') {
      const s = Math.sign(r.x);
      const tx = s * (HL - 7 - Math.random() * 5), tz = (Math.random() - 0.5) * 10;
      const att = t.mps.filter((m) => !m.isGK && m !== tk).sort((a, c) => Math.hypot(a.x - tx, a.z - tz) - Math.hypot(c.x - tx, c.z - tz))[0];
      this.ball.owner = null;
      const dx = tx - this.ball.x, dz = tz - this.ball.z, d = Math.hypot(dx, dz);
      const vh = 17, tt = d / vh;
      this.kickBall(tk, (dx / d) * vh, 0.5 * G * tt * 1.05, (dz / d) * vh, 'kick');
      this.ball.target = att; this.ball.passer = tk;
    } else if (r.type === 'goalkick' && btn !== 'a') {
      this.gkLong(tk);
    } else {
      const best = this.bestPass(tk, dirBias) || this.bestPass(tk);
      if (best) this.passTo(tk, best.mp, best.type === 'through' ? 'ground' : best.type);
      else this.passFree(tk, dirBias || [t.dir, 0], 14);
      if (r.type === 'throw') { tk.rig.play('throw', 0.5); const b = this.ball; b.vy = 2.5; b.y = 2; }
    }
    this.phase = 'play'; this.phaseT = 0; this.restart = null;
  }

  // ---------- gol ----------
  goal(s) {
    const scoringTeam = this.teams.find((t) => t.dir === s);
    const idx = scoringTeam === this.teams[0] ? 0 : 1;
    this.score[idx]++;
    this.updateScore();
    const b = this.ball;
    let scorer = b.last && b.last.team === scoringTeam ? b.last : null;
    const og = !scorer;
    if (og) scorer = b.last || scoringTeam.mps[10];
    const assist = !og && scorer.assistFrom && scorer.assistFrom !== scorer ? scorer.assistFrom : null;
    if (!og) scorer.st.g++;
    if (assist) assist.st.a++;
    const min = Math.min(this.half === 1 ? 45 : 90, Math.floor(this.clock / 60) + 1);
    this.events.push({ side: idx === 0 ? 'h' : 'a', pid: og ? -1 : scorer.p.id, name: scorer.p.n + (og ? ' (bd)' : ''), ast: assist ? assist.p.id : -1, min });
    this.phase = 'goal'; this.phaseT = 0;
    this.scorer = og ? scoringTeam.mps.slice().sort((a, c) => c.slot[1] - a.slot[1])[0] : scorer;
    const sc = this.scorer;
    const isUser = sc === this.userMP;
    const pool = ['run_arms', 'jump_spin', 'knee_slide', 'airplane', 'point_sky', 'dance', 'muscle'];
    sc.celebrate = isUser && this.o.celebration ? this.o.celebration : pool[Math.floor(Math.random() * pool.length)];
    sc.celebT = 0;
    // lari ke pojok
    const cx = s * (HL - 6), cz = Math.sign(sc.z || 1) * (HW - 4);
    const dx = cx - sc.x, dz = cz - sc.z, d = Math.hypot(dx, dz) || 1;
    this.celebDir = [dx / d, dz / d];
    if (sc.celebrate === 'knee_slide') { sc.vx = (dx / d) * 6; sc.vz = (dz / d) * 6; }
    const club = scoringTeam.club;
    this.banner(`<div class="goal-t">GOL!</div><div class="goal-n">${esc(scorer.p.n)}${og ? ' (bunuh diri)' : ''} ${min}'</div><div class="goal-c">${crestSVG(club, 28)} ${esc(club.name)}</div>`, 3.6, 'goal');
    SFX.roar(); SFX.whistle(0.3);
    this.cheer = 3;
    scoringTeam.coach.rig.play('fist', 2.2);
    scoringTeam.opp.coach.rig.play('calm', 1.6);
    if (this.o.onGoal) this.o.onGoal(this, scorer, idx);
  }

  // ---------- render ----------
  separate() {
    const A = this.all;
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], c = A[j];
      const dx = c.x - a.x, dz = c.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.49 && d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (0.7 - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        const wa = a === this.ball.owner ? 0.3 : 1, wc = c === this.ball.owner ? 0.3 : 1;
        a.x -= nx * push * wa; a.z -= nz * push * wa; c.x += nx * push * wc; c.z += nz * push * wc;
      }
    }
  }

  render(dt, rdt = dt) {
    const b = this.ball;
    // animasi pemain
    for (const m of this.all) {
      const sp = m.speed;
      const tf = Math.atan2(b.x - m.x, b.z - m.z);
      const head = angDiff(m.face, tf);
      m.rig.place(m.x, m.z, m.face);
      m.rig.animate(dt, { speed: sp, turn: m.turn, headYaw: head, idlePose: m.isGK ? 'gk' : null, celebrate: m.celebrate, celebT: m.celebT });
    }
    // pelatih & perangkat pertandingan
    for (const c of this.coaches) {
      c.rig.place(c.x, c.z, c.face);
      c.rig.animate(dt, { speed: Math.hypot(c.vx, c.vz), idlePose: 'coach', headYaw: clamp(angDiff(c.face, Math.atan2(b.x - c.x, b.z - c.z)), -0.9, 0.9) });
    }
    for (const o of this.officials) {
      o.rig.place(o.x, o.z, o.face);
      o.rig.animate(dt, { speed: Math.hypot(o.vx, o.vz), headYaw: clamp(angDiff(o.face, Math.atan2(b.x - o.x, b.z - o.z)), -0.9, 0.9) });
    }
    this.crowd.update();
    // bola
    this.ballMesh.position.set(b.x, b.y, b.z);
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0.05) {
      this.ballMesh.rotation.x += (b.vz / BR) * dt * 0.5;
      this.ballMesh.rotation.z -= (b.vx / BR) * dt * 0.5;
    }
    // penanda
    const c = this.controlled;
    const hideMark = this.camMode === 'coach' || (this.camMode === 'pov' && c === this.userMP);
    if (c && this.phase !== 'goal' && !hideMark) {
      this.ring.visible = true; this.arrow.visible = true;
      this.ring.position.x = c.x; this.ring.position.z = c.z;
      this.arrow.position.set(c.x, 2.35 * (c.p.h / 180) + Math.sin(this.time * 5) * 0.06, c.z);
    } else { this.ring.visible = false; this.arrow.visible = false; }
    if (c) { const nm = `<b>${c.p.num}</b> ${esc(c.p.n)} <i>${c.sp}</i>`; if (nm !== this._nm) { this._nm = nm; this.$name.innerHTML = nm; } }
    // kamera
    this.updateCamera(dt, rdt);
    this.updateArms(rdt);
    this.updateBallInd();
    // jam
    const mm = Math.floor(this.clock / 60), ss = Math.floor(this.clock % 60);
    this.$t.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    // penonton
    this.cheer = Math.max(0, this.cheer - dt);
    const nearGoal = Math.max(0, 1 - Math.min(Math.abs(HL - Math.abs(b.x)), 40) / 40);
    SFX.crowdLevel(0.12 + nearGoal * 0.15 + this.cheer * 0.15);
    this.stadium.update(rdt, this.time);
    this.stadium.setCheer(this.cheer > 0 ? 1 : 0);
    if (((this._rf = (this._rf || 0) + 1) % 3) === 0) this.drawRadar();
  }

  setLens(fov, near) {
    if (this.camera.fov !== fov || this.camera.near !== near) { this.camera.fov = fov; this.camera.near = near; this.camera.updateProjectionMatrix(); }
  }

  updateCamera(dt, rdt = dt) {
    const b = this.ball;
    const cm = this.camMode;
    if (this.phase === 'goal' && this.scorer && this.phaseT > 0.6 && cm !== 'coach') {
      this.setLens(40, 0.3);
      if (this.userMP) this.userMP.rig.hideHead = false;
      const s = this.scorer;
      const k = clamp(dt * 2, 0, 1);
      this.camLook.lerp(_v3.set(s.x, 1.2, s.z), k);
      this.camPos.lerp(_v3.set(s.x + 4, 3.2, s.z + 7.5), k * 0.8);
      this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
      this._cine = true;
      return;
    }
    if (this._cine) { this._cine = false; this.applyCamMode(); }
    if (cm === 'pov' && this.userMP) { this.updatePOV(rdt); return; }
    if (cm === 'coach' && this.coachTeam) { this.updateCoachCam(rdt); return; }
    let tx = b.x, tz = b.z;
    if (this.mode === 'player' && this.userMP) { tx = lerp(b.x, this.userMP.x, 0.35); tz = lerp(b.z, this.userMP.z, 0.35); }
    let off;
    if (cm === 'close') off = [0, 11, 15.5];
    else off = [0, 15, 21.5];
    const lx = clamp(tx, -HL + 8, HL - 8) * 0.96, lz = clamp(tz, -HW, HW) * 0.55;
    const k = clamp(dt * 3, 0, 1);
    this.camLook.x += (lx - this.camLook.x) * k; this.camLook.z += (lz - 2 - this.camLook.z) * k; this.camLook.y = 0;
    const px = this.camLook.x + off[0], py = off[1], pz = this.camLook.z + off[2] + 2;
    this.camPos.x += (px - this.camPos.x) * k; this.camPos.y += (py - this.camPos.y) * k; this.camPos.z += (pz - this.camPos.z) * k;
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  lookDir(eye, yaw, pitch) {
    const cp = Math.cos(pitch);
    this.camera.position.copy(eye);
    this.camera.lookAt(eye.x + Math.sin(yaw) * cp, eye.y + Math.sin(pitch), eye.z + Math.cos(yaw) * cp);
  }

  // kamera orang pertama dari mata pemain kita
  updatePOV(dt) {
    const m = this.userMP, b = this.ball;
    m.rig.j.neck.localToWorld(_v3.set(0, 0.17, 0.09));
    if (!this.povEye) this.povEye = _v3.clone();
    const e = this.povEye;
    e.x = _v3.x; e.z = _v3.z;
    e.y += (_v3.y - e.y) * clamp(dt * 9, 0, 1); // redam guncangan vertikal
    const toBall = Math.atan2(b.x - m.x, b.z - m.z);
    const dBall = Math.hypot(b.x - m.x, b.z - m.z);
    const own = b.owner === m;
    const stick = this.ctl ? Math.hypot(this.ctl.move.x, this.ctl.move.y) > 0.3 : false;
    let target, rate;
    if (own) { target = m.face; rate = 3.2; }
    else if (stick && m.speed > 2) {
      target = Math.atan2(m.vx, m.vz);
      const d = angDiff(target, toBall);
      if (Math.abs(d) < 1.7) target += d * 0.45;
      rate = 2.4;
    } else if (this.phase === 'restart' && this.restart && this.restart.taker === m) { target = Math.atan2(-m.x * 0.5, -m.z); rate = 2; }
    else { target = toBall; rate = 3.4; }
    this.povYaw += angDiff(this.povYaw, target) * clamp(dt * rate, 0, 1);
    let pitch = own ? -0.3 - clamp(m.speed / 7, 0, 1) * 0.12 : clamp(Math.atan2(b.y - e.y, Math.max(dBall, 1.2)) * 0.8 - 0.07, -0.6, 0.35);
    this.povPitch += (pitch - this.povPitch) * clamp(dt * 4, 0, 1);
    this.setLens(72, 0.07);
    m.rig.hideHead = true;
    this.lookDir(e, this.povYaw, this.povPitch);
  }

  // kamera orang pertama pelatih di area teknik
  updateCoachCam(dt) {
    const c = this.coachTeam.coach, b = this.ball;
    const sp = Math.hypot(c.vx, c.vz);
    c.bob = (c.bob || 0) + dt * sp * 5.5;
    const eyeY = 1.68 * c.rig.root.scale.y + Math.sin(c.bob) * 0.03 * clamp(sp, 0, 1);
    if (this.dragT > 0) this.dragT -= dt;
    else if (this.follow) {
      const ty = Math.atan2(b.x - c.x, b.z - c.z);
      const dist = Math.hypot(b.x - c.x, b.z - c.z);
      const tp = clamp(Math.atan2(b.y - eyeY, dist), -0.6, 0.3) + 0.03;
      const k = clamp(dt * 2.4, 0, 1);
      this.povYaw += angDiff(this.povYaw, ty) * k;
      this.povPitch += (tp - this.povPitch) * k;
    }
    this.setLens([62, 40, 26][this.zoom], 0.05);
    this.lookDir(_v3.set(c.x, eyeY, c.z), this.povYaw, this.povPitch);
  }

  // panah penunjuk bola saat bola di luar layar (mode POV)
  updateBallInd() {
    const pov = (this.camMode === 'pov' || this.camMode === 'coach') && !this._cine;
    const hide = () => { if (this._indOn) { this.$ind.style.display = 'none'; this._indOn = false; } };
    if (!pov || this.phase === 'end') return hide();
    const b = this.ball;
    _v3.set(b.x, b.y, b.z).project(this.camera);
    const behind = _v3.z > 1;
    let x = _v3.x, y = _v3.y;
    if (!behind && Math.abs(x) < 0.94 && Math.abs(y) < 0.92) return hide();
    if (behind) { x = -x; y = -y; if (Math.abs(x) + Math.abs(y) < 0.05) y = -1; }
    const k = 1 / Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.74, 1e-3);
    const W = window.innerWidth, H = window.innerHeight;
    const px = (x * k * 0.5 + 0.5) * W, py = (-Math.max(y * k, -0.42) * 0.5 + 0.5) * H; // tidak menutupi radar di bawah
    if (!this._indOn) { this.$ind.style.display = 'block'; this._indOn = true; }
    this.$ind.style.transform = `translate(${(px - 20).toFixed(1)}px, ${(py - 20).toFixed(1)}px)`;
    this.$ind.firstChild.style.transform = `rotate(${(-Math.atan2(y, x)).toFixed(3)}rad)`;
  }

  drawRadar() {
    const c = this.rctx, W = 132, H = 86;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(10,30,20,0.55)'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1;
    c.strokeRect(2, 2, W - 4, H - 4); c.beginPath(); c.moveTo(W / 2, 2); c.lineTo(W / 2, H - 2); c.stroke();
    const sx = (x) => W / 2 + (x / HL) * (W / 2 - 3), sz = (z) => H / 2 + (z / HW) * (H / 2 - 3);
    for (const t of this.teams) {
      c.fillStyle = t.kit.shirt;
      for (const m of t.mps) { c.beginPath(); c.arc(sx(m.x), sz(m.z), m === this.controlled ? 3.4 : 2.4, 0, 6.3); c.fill(); }
    }
    if (this.controlled) { c.strokeStyle = '#c6ff00'; c.beginPath(); c.arc(sx(this.controlled.x), sz(this.controlled.z), 4.5, 0, 6.3); c.stroke(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(sx(this.ball.x), sz(this.ball.z), 2, 0, 6.3); c.fill();
  }

  // ---------- akhir ----------
  finish(quit) {
    if (this.phase === 'end') return;
    this.phase = 'end';
    SFX.whistle(0.4, 3);
    SFX.stopCrowd();
    const res = this.result(quit);
    if (this.o.onEnd) setTimeout(() => this.o.onEnd(res), quit ? 50 : 1200);
    if (!quit) this.banner('<b>PERTANDINGAN SELESAI</b>', 1.2);
  }

  result(quit) {
    const hg = this.score[0], ag = this.score[1];
    const players = [];
    for (const t of this.teams) {
      const my = t === this.teams[0] ? hg : ag, their = t === this.teams[0] ? ag : hg;
      for (const m of [...t.mps, ...t.subbedOut]) {
        const s = m.st;
        let r = 6.0 + s.g * 1.0 + s.a * 0.7 + s.pc * 0.035 - (s.ps - s.pc) * 0.05 + s.sot * 0.15 + s.tkw * 0.18 + s.int * 0.08 + s.sv * 0.35 + (my > their ? 0.35 : my < their ? -0.25 : 0);
        if (m.isGK || POS_GROUP[m.sp] === 'DEF') r += their === 0 ? 0.6 : -0.22 * their;
        if (s.touch < 3 && !m.isGK) r -= 0.3;
        players.push({ pid: m.p.id, side: t.side, rt: clamp(Math.round(r * 10) / 10, 3, 10), g: s.g, a: s.a, cs: their === 0 && (m.isGK || POS_GROUP[m.sp] === 'DEF'), st: { ...s } });
      }
    }
    const tp = this.poss[0] + this.poss[1];
    return {
      hg, ag, events: this.events, quit, minute: Math.floor(this.clock / 60), players,
      stats: this.stats, poss: [Math.round((this.poss[0] / tp) * 100), Math.round((this.poss[1] / tp) * 100)],
      homeId: this.o.homeId, awayId: this.o.awayId,
    };
  }

  dispose() {
    SFX.stopCrowd();
    if (this.ctl) this.ctl.destroy();
    this.hud.remove();
    this.crowd.dispose(this.scene);
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const mm of ms) { if (mm.map) mm.map.dispose(); mm.dispose(); } } });
    if (this.scene.background && this.scene.background.dispose) this.scene.background.dispose();
    if (window.__match === this) window.__match = null;
  }
}
