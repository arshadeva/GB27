// Pembuatan database dunia (klub & pemain) secara deterministik + helper pemain.
import { LEAGUES } from './data/leagues.js';
import { STARS } from './data/stars.js';
import { genName, FOREIGN_POOL } from './data/names.js';
import { mulberry32, hashStr, clamp } from './util.js';

export const POS = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'ST'];
export const POS_NAME = {
  GK: 'Kiper', CB: 'Bek Tengah', LB: 'Bek Kiri', RB: 'Bek Kanan', CDM: 'Gelandang Bertahan', CM: 'Gelandang Tengah', CAM: 'Gelandang Serang',
  LM: 'Gelandang Kiri', RM: 'Gelandang Kanan', LW: 'Sayap Kiri', RW: 'Sayap Kanan', ST: 'Penyerang',
};
export const POS_GROUP = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID', LW: 'ATT', RW: 'ATT', ST: 'ATT' };
export const ATTR_FIELD = ['KEC', 'TEM', 'UMP', 'DRI', 'BER', 'FIS'];
export const ATTR_FIELD_LONG = ['Kecepatan', 'Tembakan', 'Umpan', 'Dribel', 'Bertahan', 'Fisik'];
export const ATTR_GK = ['DIV', 'TAN', 'TEN', 'REF', 'KEC', 'POS'];
export const ATTR_GK_LONG = ['Diving', 'Tangkapan', 'Tendangan', 'Refleks', 'Kecepatan', 'Posisi'];

const PROFILE = {
  ST: [4, 8, -6, 3, -30, 2], LW: [8, 0, 0, 6, -28, -6], RW: [8, 0, 0, 6, -28, -6], LM: [6, -2, 3, 4, -18, -4], RM: [6, -2, 3, 4, -18, -4],
  CAM: [0, 2, 6, 6, -25, -8], CM: [-4, -4, 6, 2, -6, 0], CDM: [-6, -12, 2, -4, 6, 6], LB: [6, -18, -2, -2, 2, 0], RB: [6, -18, -2, -2, 2, 0],
  CB: [-8, -30, -10, -14, 8, 8], GK: [2, 0, -10, 2, -30, 0],
};
const WEIGHTS = {
  ST: [0.18, 0.38, 0.08, 0.22, 0, 0.14], LW: [0.28, 0.16, 0.16, 0.32, 0, 0.08], RW: [0.28, 0.16, 0.16, 0.32, 0, 0.08],
  LM: [0.22, 0.1, 0.26, 0.28, 0.06, 0.08], RM: [0.22, 0.1, 0.26, 0.28, 0.06, 0.08], CAM: [0.1, 0.18, 0.32, 0.32, 0, 0.08],
  CM: [0.06, 0.1, 0.36, 0.22, 0.14, 0.12], CDM: [0.06, 0.04, 0.24, 0.12, 0.34, 0.2], LB: [0.24, 0.02, 0.18, 0.14, 0.3, 0.12],
  RB: [0.24, 0.02, 0.18, 0.14, 0.3, 0.12], CB: [0.1, 0, 0.08, 0.06, 0.5, 0.26], GK: [0.22, 0.2, 0.06, 0.24, 0.06, 0.22],
};
export function computeOvr(a, pos) {
  const w = WEIGHTS[pos] || WEIGHTS.CM;
  let s = 0;
  for (let i = 0; i < 6; i++) s += a[i] * w[i];
  return clamp(Math.round(s), 30, 99);
}
export function genAttrs(ovr, pos, r) {
  const prof = PROFILE[pos] || PROFILE.CM;
  const a = prof.map((o) => ovr + o + (r() - 0.5) * 8);
  const w = WEIGHTS[pos];
  let cur = 0; for (let i = 0; i < 6; i++) cur += a[i] * w[i];
  const d = ovr - cur;
  return a.map((v) => clamp(Math.round(v + d), 20, 99));
}

const FIT = {};
function setFit(a, b, v) { FIT[a + b] = v; FIT[b + a] = v; }
setFit('LB', 'RB', 3); setFit('LW', 'LM', 1); setFit('RW', 'RM', 1); setFit('LW', 'RW', 3); setFit('LM', 'RM', 4);
setFit('CM', 'CDM', 2); setFit('CM', 'CAM', 2); setFit('CDM', 'CAM', 6); setFit('CAM', 'ST', 6); setFit('LW', 'ST', 6); setFit('RW', 'ST', 6);
setFit('CAM', 'LW', 5); setFit('CAM', 'RW', 5); setFit('CB', 'CDM', 6); setFit('CB', 'LB', 6); setFit('CB', 'RB', 6); setFit('LB', 'LM', 6);
setFit('RB', 'RM', 6); setFit('LM', 'CM', 6); setFit('RM', 'CM', 6); setFit('LB', 'LW', 9); setFit('RB', 'RW', 9);
export function posPenalty(pp, slot) {
  if (pp === slot) return 0;
  if (pp === 'GK' || slot === 'GK') return 45;
  return FIT[pp + slot] ?? 18;
}

export const SKIN = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
export const HAIR_COLORS = ['#1a1410', '#3b2a1e', '#6b4a2b', '#b08a4f', '#e3c26f', '#a0522d', '#d9d9d9', '#2b6cff', '#ff4f9a', '#2ee59d'];
export const HAIR_STYLES = ['Pendek', 'Cepak', 'Mohawk', 'Gondrong', 'Keriting', 'Botak', 'Spike'];
const DARK_NAT = new Set(['NGA', 'GHA', 'SEN', 'CIV', 'CMR', 'MLI', 'GUI', 'COD', 'ZAM', 'BUR', 'GAB', 'ANG', 'JAM', 'GAM', 'TOG', 'GNB', 'EQG', 'CPV']);
const MID_NAT = new Set(['IDN', 'BRA', 'MAR', 'ALG', 'EGY', 'TUN', 'TUR', 'MEX', 'COL', 'ECU', 'VEN', 'PAR', 'PHI', 'THA', 'MAS', 'VIE', 'POR', 'ESP', 'ITA', 'ARG', 'URU', 'JPN', 'KOR', 'ARM', 'ALB', 'KOS', 'GEO', 'GRE', 'ISR']);
export function skinFor(nat, r) {
  if (DARK_NAT.has(nat)) return r() < 0.85 ? 4 + Math.floor(r() * 2) : 3;
  if (nat === 'FRA' || nat === 'BEL' || nat === 'ENG' || nat === 'NED' || nat === 'BRA' || nat === 'POR') { const x = r(); if (x < 0.3) return 4 + Math.floor(r() * 2); if (x < 0.5) return 3; }
  if (MID_NAT.has(nat)) return 1 + Math.floor(r() * 3);
  return Math.floor(r() * 3);
}

export function playerValue(ovr, age) {
  let v = 5e6 * Math.exp((ovr - 70) * 0.17);
  const af = age <= 21 ? 1.45 : age <= 24 ? 1.25 : age <= 28 ? 1 : age <= 30 ? 0.75 : age <= 32 ? 0.5 : 0.28;
  v *= af;
  if (v > 1e7) return Math.round(v / 5e5) * 5e5;
  if (v > 1e6) return Math.round(v / 5e4) * 5e4;
  return Math.max(1e4, Math.round(v / 5e3) * 5e3);
}
export function playerWage(ovr, age, leagueId) {
  let w = 400 * Math.exp((ovr - 55) * 0.13);
  if (leagueId === 'IDN') w *= 0.35;
  else if (leagueId === 'DEN') w *= 0.6;
  else if (leagueId === 'TUR') w *= 0.85;
  return Math.max(150, Math.round(w / 50) * 50);
}

// Plesetan nama ala game bola jadul
const VSWAP = { a: 'e', e: 'a', i: 'y', o: 'u', u: 'o', y: 'i' };
function mangle(w, h) {
  if (w.length <= 2) return w;
  const lower = w.toLowerCase();
  const rule = h % 4;
  let out = w;
  if (rule === 0) {
    for (let i = w.length - 1; i > 0; i--) { const c = lower[i]; if (VSWAP[c]) { const rep = VSWAP[c]; out = w.slice(0, i) + rep + w.slice(i + 1); break; } }
  } else if (rule === 1) {
    for (let i = Math.floor(w.length / 2); i < w.length - 1; i++) { const c = lower[i]; if (!'aeiouy'.includes(c) && /[a-z]/.test(c) && lower[i + 1] !== c && lower[i - 1] !== c) { out = w.slice(0, i + 1) + c + w.slice(i + 1); break; } }
  } else if (rule === 2) {
    if (/c/.test(w.slice(1))) out = w[0] + w.slice(1).replace('c', 'k');
    else if (/k/.test(w.slice(1))) out = w[0] + w.slice(1).replace('k', 'c');
    else if (/s/.test(w.slice(1))) out = w[0] + w.slice(1).replace('s', 'z');
    else if (/z/.test(w.slice(1))) out = w[0] + w.slice(1).replace('z', 's');
    else if (/v/.test(w.slice(1))) out = w[0] + w.slice(1).replace('v', 'w');
    else if (/w/.test(w.slice(1))) out = w[0] + w.slice(1).replace('w', 'v');
  } else {
    const last = lower[lower.length - 1];
    if ('aeiou'.includes(last)) out = w.slice(0, -1) + (VSWAP[last] || last) + (h & 16 ? 'h' : '');
    else if (last === 'n') out = w + 'e';
    else out = w + (h & 8 ? 'o' : 'e');
  }
  if (out === w) {
    for (let i = 1; i < w.length; i++) { const c = lower[i]; if (VSWAP[c]) return w.slice(0, i) + VSWAP[c] + w.slice(i + 1); }
    return w + 'o';
  }
  return out;
}
const PREFIX = new Set(['van', 'de', 'di', 'da', 'dos', 'del', 'der', 'den', 'la', 'le', 'von', 'el', 'mac', 'ten', 'ter']);
export function parodyName(full) {
  const parts = full.split(' ').filter(Boolean);
  const h = hashStr(full);
  if (parts.length === 1) return mangle(parts[0], h);
  let i = parts.length - 1;
  while (i > 1 && PREFIX.has(parts[i - 1].toLowerCase())) i--;
  const sur = parts.slice(i);
  sur[sur.length - 1] = mangle(sur[sur.length - 1], h);
  return parts[0][0] + '. ' + sur.join(' ');
}
export function shortGenName(full) {
  const parts = full.split(' ');
  if (parts.length === 1) return full;
  return parts[0][0] + '. ' + parts.slice(1).join(' ');
}

const TEMPLATE = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST'];
const STARTERS = { GK: 1, CB: 2, LB: 1, RB: 1, CDM: 1, CM: 2, CAM: 1, LW: 1, RW: 1, ST: 1 };
const NUMS = { GK: [1, 13, 31, 25], CB: [4, 5, 3, 15, 24, 33, 44], LB: [3, 12, 21, 26], RB: [2, 22, 27, 32], CDM: [6, 16, 28, 36], CM: [8, 14, 18, 20, 23], CAM: [10, 19, 34], LW: [11, 7, 17, 29], RW: [7, 17, 11, 30], ST: [9, 19, 39, 35, 40] };

export function makePlayer(o) {
  const p = {
    id: o.id, n: o.n, nat: o.nat, pos: o.pos, age: o.age, a: o.a, ovr: 0, pot: o.pot, club: o.club, num: o.num || 0,
    foot: o.foot || 'R', h: o.h || 180, w: o.w || 75, skin: o.skin ?? 1, hair: o.hair ?? 0, hc: o.hc || HAIR_COLORS[0], beard: o.beard || 0,
    val: 0, wage: 0, ss: { ap: 0, g: 0, as: 0, rt: 0, cs: 0 }, star: !!o.star,
  };
  p.ovr = computeOvr(p.a, p.pos);
  if (!p.pot || p.pot < p.ovr) p.pot = p.ovr;
  return p;
}

export function buildWorld(seed = 2026) {
  const clubs = {};
  const leagues = [];
  const players = [];
  for (const L of LEAGUES) {
    const ids = [];
    for (const c of L.clubs) {
      const id = L.id + '-' + c[1];
      ids.push(id);
      const rating = c[4];
      clubs[id] = {
        id, lg: L.id, name: c[0], short: c[1], c1: c[2], c2: c[3], rating, stadium: c[5] || c[0] + ' Stadium',
        budget: Math.round(2e6 * Math.exp((rating - 65) * 0.15) / 1e5) * 1e5, rep: rating, formation: ['4-3-3', '4-2-3-1', '4-4-2', '4-3-3', '3-5-2'][hashStr(id) % 5],
      };
    }
    leagues.push({ id: L.id, name: L.name, country: L.country, nat: L.nat, rounds: L.rounds, clubIds: ids });
    for (const id of ids) genSquad(clubs[id], L, players, seed);
  }
  return { clubs, leagues, players };
}

function genSquad(club, L, players, seed) {
  const r = mulberry32((seed * 7919) ^ hashStr(club.id));
  const R = club.rating;
  const used = new Set();
  const nextNum = (pos) => {
    for (const n of NUMS[pos] || []) if (!used.has(n)) { used.add(n); return n; }
    let n = 2; while (used.has(n)) n++; used.add(n); return n;
  };
  const posCount = {};
  const squad = TEMPLATE.map((pos) => {
    const k = posCount[pos] = (posCount[pos] || 0) + 1;
    const tier = k <= (STARTERS[pos] || 1) ? 0 : k === (STARTERS[pos] || 1) + 1 ? 1 : 2;
    return { pos, tier };
  });
  // pemain bintang
  const starStr = STARS[club.id];
  const stars = starStr ? starStr.split(';').map((s) => { const [n, pos, ovr, nat, age] = s.split('|'); return { n, pos, ovr: +ovr, nat, age: +age }; }) : [];
  const filled = new Array(squad.length).fill(null);
  for (const s of stars) {
    let idx = squad.findIndex((q, i) => !filled[i] && q.pos === s.pos);
    if (idx < 0) idx = squad.findIndex((q, i) => !filled[i] && POS_GROUP[q.pos] === POS_GROUP[s.pos] && q.tier > 0);
    if (idx < 0) { squad.push({ pos: s.pos, tier: 0 }); filled.push(null); idx = squad.length - 1; }
    filled[idx] = s;
  }
  squad.forEach((q, i) => {
    const s = filled[i];
    const id = players.length;
    if (s) {
      const pos = s.pos === 'LM' || s.pos === 'RM' ? s.pos : s.pos;
      const nat = s.nat;
      players.push(makePlayer({
        id, n: parodyName(s.n), nat, pos, age: s.age, a: genAttrs(s.ovr, pos, r), pot: s.age <= 23 ? s.ovr + 2 + Math.floor(r() * 6) : s.ovr,
        club: club.id, num: nextNum(pos), foot: r() < 0.22 ? 'L' : 'R', h: pos === 'GK' ? 188 + Math.floor(r() * 8) : pos === 'CB' ? 184 + Math.floor(r() * 9) : 170 + Math.floor(r() * 16),
        skin: skinFor(nat, r), hair: Math.floor(r() * 7), hc: HAIR_COLORS[Math.floor(r() * (r() < 0.9 ? 4 : 7))], beard: r() < 0.35 ? 1 : 0, star: true,
      }));
    } else {
      const foreign = r() < L.foreign;
      const pool = FOREIGN_POOL[L.id];
      const nat = foreign ? pool[Math.floor(r() * pool.length)] : L.nat;
      let ovr, age;
      if (q.tier === 0) { ovr = (stars.length >= 8 ? R - 7 : R - 3) + Math.floor(r() * 5); age = 22 + Math.floor(r() * 10); }
      else if (q.tier === 1) { ovr = R - 6 + Math.floor(r() * 4); age = 20 + Math.floor(r() * 13); }
      else { ovr = R - 14 + Math.floor(r() * 6); age = 17 + Math.floor(r() * 6); }
      ovr = clamp(ovr, 42, 90);
      const pot = age <= 21 ? ovr + 5 + Math.floor(r() * 14) : age <= 25 ? ovr + 1 + Math.floor(r() * 7) : ovr;
      players.push(makePlayer({
        id, n: shortGenName(genName(nat, r)), nat, pos: q.pos, age, a: genAttrs(ovr, q.pos, r), pot: clamp(pot, ovr, 94),
        club: club.id, num: nextNum(q.pos), foot: q.pos === 'LB' || q.pos === 'LW' ? (r() < 0.6 ? 'L' : 'R') : r() < 0.18 ? 'L' : 'R',
        h: q.pos === 'GK' ? 186 + Math.floor(r() * 9) : q.pos === 'CB' ? 183 + Math.floor(r() * 10) : 168 + Math.floor(r() * 17),
        skin: skinFor(nat, r), hair: Math.floor(r() * 7), hc: HAIR_COLORS[Math.floor(r() * (r() < 0.92 ? 4 : 7))], beard: r() < 0.3 ? 1 : 0,
      }));
    }
    const p = players[players.length - 1];
    p.w = Math.round(p.h - 105 + (r() - 0.5) * 10);
    p.val = playerValue(p.ovr, p.age);
    p.wage = playerWage(p.ovr, p.age, L.id);
  });
}

export function refreshPlayer(p, lgId) {
  p.ovr = computeOvr(p.a, p.pos);
  p.val = playerValue(p.ovr, p.age);
  if (lgId) p.wage = Math.max(p.wage || 0, playerWage(p.ovr, p.age, lgId));
}

// Formasi: x = 0 (gawang sendiri) .. 1 (gawang lawan), z = -1 (kiri) .. 1 (kanan)
export const FORMATIONS = {
  '4-3-3': [['GK', 0.02, 0], ['LB', 0.22, -0.75], ['CB', 0.17, -0.27], ['CB', 0.17, 0.27], ['RB', 0.22, 0.75], ['CM', 0.43, -0.42], ['CDM', 0.35, 0], ['CM', 0.43, 0.42], ['LW', 0.68, -0.72], ['ST', 0.76, 0], ['RW', 0.68, 0.72]],
  '4-4-2': [['GK', 0.02, 0], ['LB', 0.22, -0.75], ['CB', 0.17, -0.27], ['CB', 0.17, 0.27], ['RB', 0.22, 0.75], ['LM', 0.48, -0.75], ['CM', 0.42, -0.22], ['CM', 0.42, 0.22], ['RM', 0.48, 0.75], ['ST', 0.72, -0.2], ['ST', 0.72, 0.2]],
  '4-2-3-1': [['GK', 0.02, 0], ['LB', 0.22, -0.75], ['CB', 0.17, -0.27], ['CB', 0.17, 0.27], ['RB', 0.22, 0.75], ['CDM', 0.36, -0.25], ['CDM', 0.36, 0.25], ['LW', 0.6, -0.72], ['CAM', 0.58, 0], ['RW', 0.6, 0.72], ['ST', 0.76, 0]],
  '3-5-2': [['GK', 0.02, 0], ['CB', 0.18, -0.45], ['CB', 0.16, 0], ['CB', 0.18, 0.45], ['LM', 0.46, -0.85], ['CM', 0.42, -0.32], ['CDM', 0.35, 0], ['CM', 0.42, 0.32], ['RM', 0.46, 0.85], ['ST', 0.72, -0.2], ['ST', 0.72, 0.2]],
  '5-3-2': [['GK', 0.02, 0], ['LB', 0.24, -0.85], ['CB', 0.17, -0.4], ['CB', 0.15, 0], ['CB', 0.17, 0.4], ['RB', 0.24, 0.85], ['CM', 0.42, -0.38], ['CDM', 0.36, 0], ['CM', 0.42, 0.38], ['ST', 0.7, -0.2], ['ST', 0.7, 0.2]],
};

// Pilih 11 terbaik untuk formasi (greedy, posisi paling sulit diisi dulu)
export function bestXI(squad, formation = '4-3-3', exclude = null) {
  const slots = FORMATIONS[formation] || FORMATIONS['4-3-3'];
  const avail = squad.filter((p) => !exclude || !exclude.has(p.id));
  const used = new Set();
  const res = new Array(slots.length).fill(null);
  const order = slots.map((s, i) => i).sort((a, b) => (slots[a][0] === 'GK' ? -1 : 0) - (slots[b][0] === 'GK' ? -1 : 0));
  for (const i of order) {
    const sp = slots[i][0];
    let best = null, bs = -1e9;
    for (const p of avail) {
      if (used.has(p.id)) continue;
      const sc = p.ovr - posPenalty(p.pos, sp);
      if (sc > bs) { bs = sc; best = p; }
    }
    if (best) { used.add(best.id); res[i] = best; }
  }
  return res;
}
export function effOvr(p, slotPos) { return p ? p.ovr - posPenalty(p.pos, slotPos) * 0.6 : 40; }

export function teamRatings(xi, formation = '4-3-3') {
  const slots = FORMATIONS[formation] || FORMATIONS['4-3-3'];
  let att = 0, na = 0, mid = 0, nm = 0, def = 0, nd = 0, all = 0;
  xi.forEach((p, i) => {
    const sp = slots[i][0];
    const e = effOvr(p, sp);
    all += e;
    const g = POS_GROUP[sp];
    if (g === 'ATT') { att += e; na++; } else if (g === 'MID') { mid += e; nm++; att += e * 0.4; na += 0.4; def += e * 0.3; nd += 0.3; } else { def += e; nd++; }
  });
  return { att: att / Math.max(1, na), mid: mid / Math.max(1, nm), def: def / Math.max(1, nd), ovr: Math.round(all / 11) };
}
