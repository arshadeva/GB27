// Kick Off: laga cepat antar 2 klub mana saja.
import { show, G, topBar, crest, ovrBadge, flag, toast } from './ui.js';
import { icon } from '../icons.js';
import { getBaseWorld } from '../app.js';
import { esc } from '../util.js';
import { launchMatch, resultHTML } from './matchflow.js';
import { DIFF_NAMES } from '../match/match.js';
import { lineupFor } from '../season.js';
import { teamRatings } from '../db.js';
import { homeScreen } from './menu.js';

const K = { hl: 0, hc: 0, al: 0, ac: 1, side: 'home', diff: null, half: null };

function W() { return G.state || getBaseWorld(); }

export function kickoffScreen() {
  const w = W();
  if (K.diff == null) K.diff = G.settings.difficulty;
  if (K.half == null) K.half = G.settings.halfMinutes;
  const L = w.leagues;
  const hL = L[K.hl], aL = L[K.al];
  K.hc = (K.hc + hL.clubIds.length) % hL.clubIds.length;
  K.ac = (K.ac + aL.clubIds.length) % aL.clubIds.length;
  const H = w.clubs[hL.clubIds[K.hc]], A = w.clubs[aL.clubIds[K.ac]];
  const ratings = (c) => { const l = lineupFor(w, c.id); return teamRatings(l.xi, l.formation); };
  const rh = ratings(H), ra = ratings(A);
  const teamCol = (side, lg, club, r) => `<div class="panel col" style="flex:1;align-items:center;text-align:center;${K.side === side ? 'border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset' : ''}">
    <div class="sel" style="width:100%"><div class="iconbtn" data-act="lg" data-s="${side}" data-d="-1">${icon('arrowL', 16)}</div><div class="val">${flag(lg.nat, 16)} ${esc(lg.name)}</div><div class="iconbtn" data-act="lg" data-s="${side}" data-d="1">${icon('arrowR', 16)}</div></div>
    <div style="display:flex;align-items:center;gap:10px"><div class="iconbtn" data-act="cl" data-s="${side}" data-d="-1">${icon('arrowL', 18)}</div><div>${crest(club, 76)}</div><div class="iconbtn" data-act="cl" data-s="${side}" data-d="1">${icon('arrowR', 18)}</div></div>
    <div class="ttl" style="font-size:17px">${esc(club.name)}</div>
    <div style="display:flex;gap:10px;font-size:11px" class="mut"><span>SER ${Math.round(r.att)}</span><span>TEN ${Math.round(r.mid)}</span><span>BER ${Math.round(r.def)}</span></div>
    <div style="display:flex;gap:6px;align-items:center">${ovrBadge(r.ovr)}<button class="btn sm ${K.side === side ? 'primary' : ''}" data-act="side" data-s="${side}">${K.side === side ? icon('user', 14) + ' Tim Kamu' : 'Pilih Tim Ini'}</button></div>
  </div>`;
  show(`<div class="scr">${topBar('Kick Off', { right: `<button class="btn primary" data-act="go">${icon('play', 16)} Main</button>` })}
    <div class="body"><div style="display:flex;gap:10px;align-items:stretch">
      ${teamCol('home', hL, H, rh)}
      <div style="display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px"><div class="ttl" style="font-size:24px;color:var(--acc)">VS</div><div class="small mut">Kandang · Tandang</div><button class="btn sm" data-act="swap">${icon('swap', 14)}</button></div>
      ${teamCol('away', aL, A, ra)}
    </div>
    <div class="panel" style="margin-top:10px;display:flex;gap:14px;flex-wrap:wrap">
      <div class="field"><label>Tingkat Kesulitan</label><div class="opts">${DIFF_NAMES.map((n, i) => `<button class="opt ${K.diff === i ? 'on' : ''}" data-act="diff" data-v="${i}">${n}</button>`).join('')}</div></div>
      <div class="field"><label>Durasi Babak</label><div class="opts">${[2, 3, 4, 5, 7].map((v) => `<button class="opt ${K.half === v ? 'on' : ''}" data-act="half" data-v="${v}">${v} mnt</button>`).join('')}</div></div>
      <div class="field"><label>Mode</label><div class="opts"><button class="opt ${K.side !== 'watch' ? 'on' : ''}" data-act="side" data-s="${K.side === 'watch' ? 'home' : K.side}">Main</button><button class="opt ${K.side === 'watch' ? 'on' : ''}" data-act="side" data-s="watch">Tonton AI vs AI</button></div></div>
    </div></div></div>`, {
    back: () => homeScreen('play'),
    lg: (d) => { const k = d.s === 'home' ? 'hl' : 'al'; K[k] = (K[k] + +d.d + L.length) % L.length; if (d.s === 'home') K.hc = 0; else K.ac = 0; kickoffScreen(); },
    cl: (d) => { const k = d.s === 'home' ? 'hc' : 'ac'; K[k] += +d.d; kickoffScreen(); },
    side: (d) => { K.side = d.s; kickoffScreen(); },
    swap: () => { [K.hl, K.al] = [K.al, K.hl]; [K.hc, K.ac] = [K.ac, K.hc]; kickoffScreen(); },
    diff: (d) => { K.diff = +d.v; kickoffScreen(); },
    half: (d) => { K.half = +d.v; kickoffScreen(); },
    go: () => {
      if (H.id === A.id) { toast('Pilih dua tim yang berbeda'); return; }
      launchMatch({
        state: w, homeId: H.id, awayId: A.id, humanSide: K.side === 'watch' ? null : K.side, difficulty: K.diff, halfMinutes: K.half,
        onEnd: (res) => kickoffResult(res),
      });
    },
  }, { back: () => homeScreen('play') });
}

function kickoffResult(res) {
  const w = W();
  show(`<div class="scr">${topBar('Hasil Pertandingan', { back: false, right: `<button class="btn" data-act="menu">${icon('home', 16)} Menu</button><button class="btn primary" data-act="again">${icon('play', 16)} Main Lagi</button>` })}<div class="body">${resultHTML(w, res)}</div></div>`, {
    menu: () => homeScreen('home'), again: () => kickoffScreen(),
  }, { back: () => homeScreen('home') });
}
