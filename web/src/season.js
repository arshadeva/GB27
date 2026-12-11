// Musim: jadwal, simulasi pertandingan, klasemen, berita, pergantian musim.
import { bestXI, teamRatings, FORMATIONS, POS_GROUP, posPenalty, refreshPlayer, makePlayer, genAttrs, skinFor, HAIR_COLORS, playerWage, playerValue, shortGenName } from './db.js';
import { genName, FOREIGN_POOL } from './data/names.js';
import { poisson, clamp, pick, weighted, shuffle, rint } from './util.js';

export const MID_BREAK_WEEK = 19;

export function makeRR(ids, rounds) {
  const n = ids.length;
  const arr = ids.slice();
  const one = [];
  for (let r = 0; r < n - 1; r++) {
    const md = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      md.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    one.push(md);
    arr.splice(1, 0, arr.pop());
  }
  const out = [];
  for (let k = 0; k < rounds; k++) {
    for (const md of one) out.push(md.map(([a, b]) => (k % 2 === 0 ? [a, b, -1, -1] : [b, a, -1, -1])));
  }
  return out;
}

export function startSeason(state) {
  for (const L of state.leagues) {
    L.fx = makeRR(shuffle(L.clubIds.slice()), L.rounds);
  }
  for (const p of state.players) p.ss = { ap: 0, g: 0, as: 0, rt: 0, cs: 0 };
  state.week = 0;
  state.phase = 'season';
  state.totalWeeks = Math.max(...state.leagues.map((L) => L.fx.length));
}

export function seasonLabel(state) { return `${state.year}/${String((state.year + 1) % 100).padStart(2, '0')}`; }

export function weekDate(state, week, dayOffset = 0) {
  const d = new Date(state.year, 7, 15);
  d.setDate(d.getDate() + week * 7 + (week >= MID_BREAK_WEEK ? 14 : 0) + dayOffset);
  return d;
}

export function squadMap(state) {
  const m = {};
  for (const id in state.clubs) m[id] = [];
  for (const p of state.players) if (p.club && m[p.club]) m[p.club].push(p);
  return m;
}
export function squadOf(state, clubId) { return state.players.filter((p) => p.club === clubId); }

export function lineupFor(state, clubId, sq) {
  const club = state.clubs[clubId];
  const squad = sq || squadOf(state, clubId);
  if (state.mgr && state.mgr.clubId === clubId && state.mgr.lineup) {
    const byId = new Map(squad.map((p) => [p.id, p]));
    const xi = state.mgr.lineup.map((id) => byId.get(id) || null);
    if (xi.every(Boolean) && xi.length === 11) return { xi, formation: state.mgr.formation };
  }
  const formation = club.formation || '4-3-3';
  // karier pemain: pemain user diturunkan sesuai status (inti / cadangan)
  if (state.career && state.career.clubId === clubId) {
    const uid = state.career.pid;
    const xi = bestXI(squad, formation, new Set([uid]));
    if (state.career.role === 'starter') {
      const user = squad.find((p) => p.id === uid);
      const slots = FORMATIONS[formation];
      let bi = -1, bs = 1e9;
      xi.forEach((p, i) => { if (slots[i][0] === 'GK' && user.pos !== 'GK') return; const pen = posPenalty(user.pos, slots[i][0]) * 10 + (p ? p.ovr : 0) * 0.1; if (pen < bs) { bs = pen; bi = i; } });
      if (bi >= 0) xi[bi] = user;
    }
    return { xi, formation };
  }
  return { xi: bestXI(squad, formation), formation };
}

// Terapkan hasil pertandingan yang dimainkan langsung (3D) ke statistik musim
export function applyPlayedResult(state, res, week = state.week) {
  const f = fixtureOf(state, res.homeId, week);
  if (f) { f.m[2] = res.hg; f.m[3] = res.ag; }
  for (const r of res.players) {
    const p = state.players[r.pid];
    if (!p) continue;
    p.ss.ap++; p.ss.g += r.g; p.ss.as += r.a; p.ss.rt += r.rt; if (r.cs) p.ss.cs++;
  }
}

function scorerPick(xi, formation, kind) {
  const slots = FORMATIONS[formation];
  return weighted(xi.map((p, i) => ({ p, sp: slots[i][0] })), ({ p, sp }) => {
    const g = POS_GROUP[sp];
    let w = kind === 'g' ? (sp === 'ST' ? 4.2 : g === 'ATT' ? 3.2 : sp === 'CAM' ? 3 : g === 'MID' ? 1.3 : sp === 'GK' ? 0 : 0.45)
      : (sp === 'CAM' ? 4 : g === 'ATT' ? 3.2 : sp === 'ST' ? 2.4 : g === 'MID' ? 2.2 : sp === 'GK' ? 0.05 : 1.1);
    return w * Math.pow(p.ovr / 70, 2.5);
  }).p;
}

// Simulasi satu pertandingan. Mengembalikan skor + daftar gol.
export function simMatch(state, hId, aId, sqm, opts = {}) {
  const h = opts.h || lineupFor(state, hId, sqm ? sqm[hId] : null);
  const a = opts.a || lineupFor(state, aId, sqm ? sqm[aId] : null);
  const rh = teamRatings(h.xi, h.formation), ra = teamRatings(a.xi, a.formation);
  const homeAdv = 0.18;
  const lh = clamp(1.2 * Math.exp((rh.att - ra.def) * 0.058 + (rh.mid - ra.mid) * 0.025 + homeAdv), 0.15, 4.2);
  const la = clamp(1.0 * Math.exp((ra.att - rh.def) * 0.058 + (ra.mid - rh.mid) * 0.025), 0.12, 4.0);
  let hg = opts.hg ?? poisson(lh), ag = opts.ag ?? poisson(la);
  const goals = [];
  const mk = (side, n) => {
    const t = side === 'h' ? h : a;
    for (let i = 0; i < n; i++) {
      const sc = scorerPick(t.xi, t.formation, 'g');
      let as = Math.random() < 0.75 ? scorerPick(t.xi, t.formation, 'a') : null;
      if (as === sc) as = null;
      goals.push({ side, pid: sc.id, ast: as ? as.id : -1, min: rint(1, 90) });
    }
  };
  if (!opts.noGoals) { mk('h', hg); mk('a', ag); }
  goals.sort((x, y) => x.min - y.min);
  if (!opts.noStats) applyStats(state, h, a, hg, ag, goals, opts.skipPid);
  return { hg, ag, goals, h, a };
}

function applyStats(state, h, a, hg, ag, goals, skipPid) {
  const P = state.players;
  const gc = { h: 0, a: 0 }, ac = { h: 0, a: 0 };
  const perG = {}, perA = {};
  for (const g of goals) { perG[g.pid] = (perG[g.pid] || 0) + 1; if (g.ast >= 0) perA[g.ast] = (perA[g.ast] || 0) + 1; }
  const doSide = (t, my, their) => {
    t.xi.forEach((p, i) => {
      if (!p || p.id === skipPid) return;
      const sp = FORMATIONS[t.formation][i][0];
      const ss = p.ss;
      ss.ap++;
      const g = perG[p.id] || 0, as = perA[p.id] || 0;
      ss.g += g; ss.as += as;
      if (their === 0 && (sp === 'GK' || POS_GROUP[sp] === 'DEF')) ss.cs++;
      let rt = 6.3 + (my > their ? 0.5 : my < their ? -0.4 : 0) + g * 1.0 + as * 0.6 + (Math.random() - 0.5) * 1.2;
      if (sp === 'GK' || POS_GROUP[sp] === 'DEF') rt += their === 0 ? 0.6 : -0.15 * their;
      ss.rt += clamp(rt, 4, 10);
    });
  };
  doSide(h, hg, ag); doSide(a, ag, hg);
}

export function fixtureOf(state, clubId, week = state.week) {
  const L = state.leagues.find((l) => l.clubIds.includes(clubId));
  if (!L || week >= L.fx.length) return null;
  const md = L.fx[week];
  const i = md.findIndex((m) => m[0] === clubId || m[1] === clubId);
  if (i < 0) return null;
  return { L, md, i, m: md[i], home: md[i][0] === clubId, opp: md[i][0] === clubId ? md[i][1] : md[i][0] };
}

export function setResult(state, clubId, hg, ag, week = state.week) {
  const f = fixtureOf(state, clubId, week);
  if (!f) return;
  f.m[2] = hg; f.m[3] = ag;
}

// Mainkan semua pertandingan minggu ini yang belum dimainkan, lalu maju 1 minggu.
export function playWeek(state) {
  const sqm = squadMap(state);
  const results = [];
  for (const L of state.leagues) {
    if (state.week >= L.fx.length) continue;
    for (const m of L.fx[state.week]) {
      if (m[2] >= 0) { results.push({ L, m }); continue; }
      const r = simMatch(state, m[0], m[1], sqm);
      m[2] = r.hg; m[3] = r.ag;
      results.push({ L, m, r });
    }
  }
  weeklyNews(state, results);
  state.week++;
  return results;
}

export function table(state, lgId) {
  const L = state.leagues.find((l) => l.id === lgId);
  const rows = {};
  for (const id of L.clubIds) rows[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  for (const md of L.fx || []) for (const [h, a, hg, ag] of md) {
    if (hg < 0) continue;
    const H = rows[h], A = rows[a];
    H.p++; A.p++; H.gf += hg; H.ga += ag; A.gf += ag; A.ga += hg;
    if (hg > ag) { H.w++; A.l++; H.pts += 3; H.form.push('M'); A.form.push('K'); }
    else if (hg < ag) { A.w++; H.l++; A.pts += 3; A.form.push('M'); H.form.push('K'); }
    else { H.d++; A.d++; H.pts++; A.pts++; H.form.push('S'); A.form.push('S'); }
  }
  return Object.values(rows).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.id.localeCompare(y.id));
}
export function positionOf(state, clubId) {
  const L = state.leagues.find((l) => l.clubIds.includes(clubId));
  const t = table(state, L.id);
  return t.findIndex((r) => r.id === clubId) + 1;
}

export function topScorers(state, lgId, n = 10) {
  const L = state.leagues.find((l) => l.id === lgId);
  const set = new Set(L.clubIds);
  return state.players.filter((p) => set.has(p.club) && p.ss.g > 0).sort((a, b) => b.ss.g - a.ss.g || b.ss.as - a.ss.as).slice(0, n);
}

export function addNews(state, t, b, k = 'umum', c = null) {
  state.news.unshift({ t, b, k, c, w: state.week, y: state.year });
  if (state.news.length > 90) state.news.length = 90;
}

const BIGWIN = ['{w} pesta gol! {s} atas {l}', '{w} hancurkan {l} {s}', 'Mimpi buruk {l}: dibantai {w} {s}'];
const UPSET = ['KEJUTAN! {w} tumbangkan {l} {s}', '{l} dipermalukan {w} {s}', 'Tim kecil {w} bikin geger, kalahkan {l}'];
function fill(t, o) { return t.replace(/\{(\w+)\}/g, (m, k) => o[k] ?? m); }

function weeklyNews(state, results) {
  const C = state.clubs;
  const userClub = state.career ? state.career.clubId : state.mgr ? state.mgr.clubId : null;
  const userLg = userClub ? C[userClub].lg : null;
  let big = null, upset = null;
  for (const { L, m } of results) {
    if (userLg && L.id !== userLg) continue;
    const [h, a, hg, ag] = m;
    const diff = Math.abs(hg - ag);
    if (diff >= 4 && (!big || diff > big.diff)) big = { h, a, hg, ag, diff };
    const w = hg > ag ? h : a, l = hg > ag ? a : h;
    if (hg !== ag && C[l].rating - C[w].rating >= 8 && (!upset || C[l].rating - C[w].rating > upset.gap)) upset = { w, l, s: `${Math.max(hg, ag)}-${Math.min(hg, ag)}`, gap: C[l].rating - C[w].rating };
  }
  if (big && Math.random() < 0.7) {
    const w = big.hg > big.ag ? big.h : big.a, l = big.hg > big.ag ? big.a : big.h;
    addNews(state, fill(pick(BIGWIN), { w: C[w].name, l: C[l].name, s: `${Math.max(big.hg, big.ag)}-${Math.min(big.hg, big.ag)}` }), `Laga pekan ${state.week + 1} berakhir dengan skor telak. Suporter ${C[w].name} berpesta, sementara ${C[l].name} harus segera berbenah.`, 'hasil', w);
  }
  if (upset && Math.random() < 0.8) {
    addNews(state, fill(pick(UPSET), { w: C[upset.w].name, l: C[upset.l].name, s: upset.s }), `Tak ada yang menyangka ${C[upset.w].name} bisa meraih kemenangan ini. Pelatih ${C[upset.l].name} mendapat sorotan tajam.`, 'hasil', upset.w);
  }
  if (userLg && state.week > 3 && state.week % 4 === 0) {
    const ts = topScorers(state, userLg, 1)[0];
    if (ts) addNews(state, `${ts.n} memimpin daftar top skor`, `${ts.n} (${C[ts.club].name}) sudah mencetak ${ts.ss.g} gol musim ini dan jadi incaran banyak klub besar.`, 'statistik', ts.club);
    const t = table(state, userLg);
    addNews(state, `${C[t[0].id].name} kokoh di puncak klasemen`, `Setelah ${t[0].p} laga, ${C[t[0].id].name} mengoleksi ${t[0].pts} poin, unggul ${t[0].pts - t[1].pts} poin dari ${C[t[1].id].name}.`, 'klasemen', t[0].id);
  }
}

// Transfer antar klub AI (bursa transfer)
export function aiTransfers(state, count = 10) {
  const sqm = squadMap(state);
  const clubs = Object.values(state.clubs);
  const userClub = state.mgr ? state.mgr.clubId : null;
  const userPid = state.career ? state.career.pid : -1;
  let done = 0, tries = 0;
  while (done < count && tries < count * 20) {
    tries++;
    const buyer = pick(clubs);
    if (buyer.id === userClub) continue;
    const cands = state.players.filter((p) => p.club && p.club !== buyer.id && p.id !== userPid && p.club !== userClub && p.ovr >= buyer.rating - 2 && p.ovr <= buyer.rating + 4 && state.clubs[p.club].rating < buyer.rating + 2 && p.val <= buyer.budget * 1.2);
    if (!cands.length) continue;
    const p = pick(cands);
    const from = state.clubs[p.club];
    if ((sqm[from.id] || []).length <= 18 || (sqm[buyer.id] || []).length >= 30) continue;
    const fee = Math.round(p.val * (0.9 + Math.random() * 0.4) / 1e5) * 1e5;
    buyer.budget = Math.max(0, buyer.budget - fee);
    from.budget += fee;
    sqm[from.id] = sqm[from.id].filter((x) => x !== p);
    p.club = buyer.id;
    sqm[buyer.id].push(p);
    p.wage = Math.max(p.wage, playerWage(p.ovr, p.age, buyer.lg));
    done++;
    if (p.ovr >= 74 || Math.random() < 0.3) addNews(state, `RESMI: ${p.n} pindah ke ${buyer.name}`, `${buyer.name} menebus ${p.n} (${p.pos}, OVR ${p.ovr}) dari ${from.name} dengan mahar sekitar €${(fee / 1e6).toFixed(1)}M.`, 'transfer', buyer.id);
  }
}

// Akhir musim: penuaan, perkembangan, pensiun, regenerasi, anggaran.
export function endSeasonProcess(state) {
  const summary = { champions: {}, topScorer: {} };
  for (const L of state.leagues) {
    const t = table(state, L.id);
    summary.champions[L.id] = t[0].id;
    const ts = topScorers(state, L.id, 1)[0];
    if (ts) summary.topScorer[L.id] = { id: ts.id, n: ts.n, g: ts.ss.g, club: ts.club };
    t.forEach((row, i) => {
      const c = state.clubs[row.id];
      const prize = Math.round((c.rating >= 80 ? 3e7 : c.rating >= 70 ? 8e6 : 1.5e6) * (1 - i / t.length * 0.6) / 1e5) * 1e5;
      c.budget += prize;
      c.rep = clamp(c.rep + (i < 3 ? 1 : i > t.length - 4 ? -1 : 0), 50, 95);
    });
    const champ = state.clubs[t[0].id];
    addNews(state, `${champ.name} JUARA ${L.name.toUpperCase()}!`, `${champ.name} menutup musim ${seasonLabel(state)} sebagai juara dengan ${t[0].pts} poin.`, 'trofi', champ.id);
  }
  const userPid = state.career ? state.career.pid : -1;
  const sqm = squadMap(state);
  const newPlayers = [];
  for (const p of state.players) {
    if (!p.club) continue;
    p.age++;
    if (p.id === userPid) continue;
    let d;
    if (p.age <= 21) d = rint(1, 5); else if (p.age <= 24) d = rint(0, 3); else if (p.age <= 29) d = rint(-1, 2);
    else if (p.age <= 32) d = rint(-3, 0); else d = rint(-5, -1);
    if (p.ovr + d > p.pot && d > 0) d = Math.max(0, p.pot - p.ovr);
    p.a = p.a.map((v) => clamp(v + d + (Math.random() < 0.3 ? rint(-1, 1) : 0), 20, 99));
    refreshPlayer(p);
    if ((p.age >= 35 && Math.random() < 0.55) || p.age >= 38) {
      const club = state.clubs[p.club];
      addNews(state, `${p.n} gantung sepatu`, `Di usia ${p.age} tahun, ${p.n} memutuskan pensiun dari sepak bola profesional.`, 'umum', p.club);
      p.club = null;
      newPlayers.push(regen(state, club, p.pos));
    }
  }
  for (const np of newPlayers) addPlayer(state, np);
  // pastikan setiap klub punya minimal 20 pemain
  for (const id in state.clubs) {
    let sq = state.players.filter((p) => p.club === id);
    while (sq.length < 20) {
      const need = ['GK', 'CB', 'CM', 'ST', 'LB', 'RB', 'LW', 'RW'][sq.length % 8];
      const np = regen(state, state.clubs[id], need);
      addPlayer(state, np); sq.push(np);
    }
  }
  return summary;
}

export function regen(state, club, pos) {
  const L = state.leagues.find((l) => l.id === club.lg);
  const r = Math.random;
  const nat = r() < 0.75 ? L.nat : pick(FOREIGN_POOL[L.id]);
  const ovr = clamp(club.rating - 14 + rint(0, 6), 42, 80);
  const age = rint(17, 19);
  const p = makePlayer({
    id: -1, n: shortGenName(genName(nat, r)), nat, pos, age, a: genAttrs(ovr, pos, r), pot: clamp(ovr + rint(8, 22), ovr, 92),
    club: club.id, num: rint(30, 60), foot: r() < 0.2 ? 'L' : 'R', h: rint(170, 192), skin: skinFor(nat, r), hair: rint(0, 6), hc: HAIR_COLORS[rint(0, 3)],
  });
  p.w = p.h - 105;
  p.val = playerValue(p.ovr, p.age);
  p.wage = playerWage(p.ovr, p.age, club.lg);
  return p;
}

export function addPlayer(state, p) { p.id = state.players.length; state.players.push(p); return p; }

export function avgRating(p) { return p.ss.ap ? p.ss.rt / p.ss.ap : 0; }
