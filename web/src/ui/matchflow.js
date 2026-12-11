// Menjalankan pertandingan 3D dan menampilkan hasil.
import { createMatch, DIFF_NAMES } from '../match/match.js';
import { setScene } from '../gfx/engine.js';
import { hideUI, show, G, crest, rtBadge, topBar } from './ui.js';
import { lineupFor, squadOf, simMatch } from '../season.js';
import { icon } from '../icons.js';
import { esc } from '../util.js';
import { unlockAudio } from '../audio.js';

// Pemain cadangan: kiper cadangan + 6 pemain terbaik di luar starting XI
export function benchFor(state, clubId, xi) {
  const ids = new Set(xi.map((p) => p && p.id));
  const sq = squadOf(state, clubId).filter((p) => !ids.has(p.id)).sort((a, b) => b.ovr - a.ovr);
  const gk = sq.find((p) => p.pos === 'GK');
  const rest = sq.filter((p) => p !== gk).slice(0, gk ? 6 : 7);
  return gk ? [gk, ...rest] : rest;
}

export function launchMatch(o) {
  const state = o.state;
  const h = o.homeLineup || lineupFor(state, o.homeId);
  const a = o.awayLineup || lineupFor(state, o.awayId);
  unlockAudio();
  hideUI();
  const m = createMatch({
    state, homeId: o.homeId, awayId: o.awayId,
    homeXI: h.xi, homeFormation: h.formation, awayXI: a.xi, awayFormation: a.formation,
    homeBench: o.homeBench || benchFor(state, o.homeId, h.xi), awayBench: o.awayBench || benchFor(state, o.awayId, a.xi),
    humanSide: o.humanSide ?? null, coachSide: o.coachSide ?? null, controlMode: o.controlMode || 'team', userPid: o.userPid,
    difficulty: o.difficulty ?? G.settings.difficulty, halfMinutes: o.halfMinutes ?? G.settings.halfMinutes,
    camera: o.camera || G.settings.camera, quality: G.settings.quality, btnSize: G.settings.btnSize, celebration: o.celebration,
    startHalf: o.startHalf, startScore: o.startScore, startEvents: o.startEvents, quitLabel: o.quitLabel,
    onEnd: (res) => {
      setScene(null);
      o.onEnd(res);
    },
  });
  setScene(m);
  return m;
}

export function resultHTML(state, res, opts = {}) {
  const H = state.clubs[res.homeId], A = state.clubs[res.awayId];
  const ev = res.events;
  const scorers = (side) => ev.filter((e) => e.side === side).map((e) => `<div class="small">${icon('ball', 12)} ${esc(e.name)} ${e.min}'</div>`).join('') || '<div class="small mut">-</div>';
  const s = res.stats;
  const stat = (label, a, b) => {
    const t = (+a || 0) + (+b || 0) || 1;
    return `<div style="display:grid;grid-template-columns:44px 1fr 44px;gap:6px;align-items:center;font-size:12px;margin:3px 0"><b>${a}</b><div><div class="mut" style="text-align:center;font-size:10px">${label}</div><div style="display:flex;height:6px;border-radius:4px;overflow:hidden;background:rgba(255,255,255,.1)"><i style="width:${(a / t) * 100}%;background:var(--acc2)"></i><i style="flex:1"></i><i style="width:${(b / t) * 100}%;background:var(--hot)"></i></div></div><b style="text-align:right">${b}</b></div>`;
  };
  const mvp = res.players && res.players.length ? res.players.slice().sort((x, y) => y.rt - x.rt)[0] : null;
  return `<div class="panel" style="margin-bottom:10px"><div class="vs">
      <div class="team">${crest(H, 64)}<div class="nm">${esc(H.name)}</div>${scorers('h')}</div>
      <div style="text-align:center"><div class="big-num" style="font-size:52px">${res.hg} - ${res.ag}</div><div class="small mut">${res.quit ? 'Disimulasikan dari menit ' + res.minute : 'Full Time'}</div>${opts.extra || ''}</div>
      <div class="team">${crest(A, 64)}<div class="nm">${esc(A.name)}</div>${scorers('a')}</div></div></div>
    ${s ? `<div class="grid2"><div class="panel">${stat('Penguasaan %', res.poss[0], res.poss[1])}${stat('Tembakan', s[0].sh, s[1].sh)}${stat('Tepat Sasaran', s[0].sot, s[1].sot)}${stat('Umpan Sukses', s[0].pc, s[1].pc)}${stat('Sepak Pojok', s[0].cor, s[1].cor)}</div>
    <div class="panel">${mvp ? `<h3>${icon('star', 14)} Pemain Terbaik</h3><div class="li">${rtBadge(mvp.rt)}<div class="nm">${esc(state.players[mvp.pid].n)}<div class="sub">${esc(state.clubs[mvp.side === 'home' ? res.homeId : res.awayId].name)} · ${mvp.g} gol · ${mvp.a} assist</div></div></div>` : ''}${opts.side || ''}</div></div>` : ''}`;
}

// Pertandingan dihentikan di tengah jalan: sisa menit disimulasikan.
export function simRemainder(state, res) {
  const r = simMatch(state, res.homeId, res.awayId, null, { noStats: true });
  const onPitch = (side, pid) => {
    const sn = side === 'h' ? 'home' : 'away';
    const list = res.players.filter((x) => x.side === sn);
    return list.find((x) => x.pid === pid) || list.filter((x) => state.players[x.pid].pos !== 'GK')[Math.floor(Math.random() * Math.max(1, list.length - 1))] || null;
  };
  for (const g of r.goals.filter((x) => x.min > res.minute)) {
    if (g.side === 'h') res.hg++; else res.ag++;
    const pr = onPitch(g.side, g.pid);
    let pa = g.ast >= 0 ? onPitch(g.side, g.ast) : null;
    if (pa && pr && pa.pid === pr.pid) pa = null;
    if (pr) { pr.g++; pr.rt = Math.min(10, pr.rt + 0.8); }
    if (pa) { pa.a++; pa.rt = Math.min(10, pa.rt + 0.5); }
    const pid = pr ? pr.pid : g.pid;
    res.events.push({ side: g.side, pid, name: state.players[pid].n, ast: pa ? pa.pid : -1, min: g.min });
  }
  res.events.sort((a, b) => a.min - b.min);
}

export function difficultyLabel(i) { return DIFF_NAMES[i]; }
export { squadOf };
