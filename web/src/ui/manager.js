// Karier Manajer & Karier Pelatih: skuad, taktik, transfer, keuangan, dewan direksi, tawaran kerja.
import { show, G, topBar, tabsHTML, modal, closeModal, confirmBox, toast, crest, ovrBadge, rtBadge, posBadge, flag, tableHTML, newsHTML, money, playerRow } from './ui.js';
import { icon } from '../icons.js';
import { esc, clamp, rnd, fmtDateShort, weighted, pick, ratingColor } from '../util.js';
import { saveGame, newState, getBaseWorld } from '../app.js';
import { FORMATIONS, POS_GROUP, ATTR_FIELD_LONG, bestXI, effOvr, teamRatings, posPenalty, refreshPlayer, playerWage } from '../db.js';
import { fixtureOf, setResult, playWeek, simMatch, table, topScorers, positionOf, addNews, aiTransfers, endSeasonProcess, startSeason, seasonLabel, weekDate, MID_BREAK_WEEK, squadOf, applyPlayedResult } from '../season.js';
import { launchMatch, resultHTML, simRemainder } from './matchflow.js';
import { homeScreen, playerCard } from './menu.js';
import { DIFF_NAMES } from '../match/match.js';
import { chime } from '../audio.js';

const S = () => G.state;
const M = () => G.state.mgr;
const CLUB = () => G.state.clubs[G.state.mgr.clubId];
const LEAGUE = (s, clubId) => s.leagues.find((l) => l.clubIds.includes(clubId));
const isMgr = () => S().mode === 'manager';
const MODE_NAME = { manager: 'Manajer', coach: 'Pelatih' };
const FOCUS = [['Seimbang', 'sparkle', [0, 1, 2, 3, 4, 5]], ['Menyerang', 'target', [1, 3]], ['Umpan & Kreasi', 'swap', [2, 3]], ['Bertahan', 'shield', [4]], ['Fisik & Kecepatan', 'run', [0, 5]], ['Pemain Muda', 'star', [0, 1, 2, 3, 4, 5]]];

// ---------------- setup ----------------
const setup = { lg: 0, ci: 0, name: '' };
export function managerSetup(mode, slot) {
  const W = getBaseWorld();
  const L = W.leagues[setup.lg];
  const clubs = L.clubIds.map((id) => W.clubs[id]).sort((a, b) => b.rating - a.rating);
  if (setup.ci >= clubs.length) setup.ci = 0;
  const club = mode === 'coach' ? clubs[clubs.length - 1] : clubs[setup.ci];
  const lgOpts = W.leagues.map((l, i) => `<button class="opt ${i === setup.lg ? 'on' : ''}" data-act="lg" data-i="${i}">${flag(l.nat, 16)} ${esc(l.name)}</button>`).join('');
  show(`<div class="scr">${topBar(mode === 'coach' ? 'Karier Pelatih Baru' : 'Karier Manajer Baru')}<div class="body"><div style="display:grid;grid-template-columns:1.2fr 1fr;gap:10px">
    <div class="panel col"><div class="field"><label>Nama ${MODE_NAME[mode]}</label><input class="txt" id="mname" maxlength="22" placeholder="Nama kamu" value="${esc(setup.name)}"></div>
      <div class="field"><label>Liga</label><div class="opts">${lgOpts}</div></div>
      ${mode === 'coach' ? `<div class="small mut" style="line-height:1.6">Sebagai <b style="color:var(--txt)">Pelatih</b>, kamu memulai dari klub terkecil di liga pilihan. Kamu mengatur taktik, susunan pemain & latihan. Transfer diurus manajemen klub. Tampil bagus = tawaran dari klub yang lebih besar.</div>`
        : `<div class="field"><label>Klub (urut dari terkuat)</label><div class="sel"><div class="iconbtn" data-act="ci" data-d="-1">${icon('arrowL', 16)}</div><div class="val">${esc(club.name)}</div><div class="iconbtn" data-act="ci" data-d="1">${icon('arrowR', 16)}</div></div></div>`}
    </div>
    <div class="panel col" style="align-items:center;text-align:center;justify-content:center">${crest(club, 92)}<div class="ttl" style="font-size:20px">${esc(club.name)}</div><div class="small mut">${esc(club.stadium)}</div>
      <div class="kv" style="width:100%;margin-top:6px"><span>Rating</span><b>${club.rating}</b><span>Formasi</span><b>${club.formation}</b><span>Anggaran transfer</span><b>${money(club.budget)}</b></div>
      <button class="btn primary block" data-act="start" style="margin-top:8px">${icon('play', 16)} Mulai Karier</button></div></div></div></div>`, {
    back: () => homeScreen('home'),
    lg: (d) => { keepName(); setup.lg = +d.i; setup.ci = 0; managerSetup(mode, slot); },
    ci: (d) => { keepName(); setup.ci = (setup.ci + +d.d + clubs.length) % clubs.length; managerSetup(mode, slot); },
    start: () => { keepName(); startManager(mode, slot, club.id); },
  }, { back: () => homeScreen('home') });
}
function keepName() { const el = document.getElementById('mname'); if (el) setup.name = el.value.trim(); }

function startManager(mode, slot, clubId) {
  const s = newState(mode);
  const club = s.clubs[clubId];
  s.mgr = { name: setup.name || (mode === 'coach' ? 'Coach Baru' : 'Manajer Baru'), clubId, formation: club.formation, lineup: null, focus: 0, trust: 60, history: [], trophies: [], offers: [], wage: mgrWage(club), years: 3, money: 0, fin: [], obj: null, rec: { w: 0, d: 0, l: 0 } };
  s.mgr.obj = objectiveFor(s, clubId);
  G.state = s; G.slot = slot;
  autoLineup();
  if (mode === 'coach') boardSignings(s, clubId, 2);
  addNews(s, `${s.mgr.name} resmi jadi ${MODE_NAME[mode].toLowerCase()} ${club.name}`, `Manajemen ${club.name} memperkenalkan ${s.mgr.name} sebagai ${MODE_NAME[mode].toLowerCase()} baru dengan kontrak 3 musim. Target: ${s.mgr.obj.label}.`, 'umum', clubId);
  saveGame();
  managerHub('home', true);
}

function mgrWage(club) { return Math.round(playerWage(club.rating - 3, 40, club.lg) * 1.3 / 50) * 50; }

function objectiveFor(s, clubId) {
  const L = LEAGUE(s, clubId);
  const n = L.clubIds.length;
  const rank = L.clubIds.map((id) => s.clubs[id]).sort((a, b) => b.rating - a.rating).findIndex((c) => c.id === clubId) + 1;
  if (rank <= 1) return { tgt: 1, label: 'Juara liga' };
  if (rank <= 3) return { tgt: 3, label: 'Finis 3 besar' };
  if (rank <= 5) return { tgt: 5, label: 'Finis 5 besar' };
  if (rank <= 8) return { tgt: 8, label: 'Finis 8 besar' };
  if (rank <= n - 5) return { tgt: n - 4, label: `Papan tengah (di atas posisi ${n - 3})` };
  return { tgt: n - 3, label: 'Hindari degradasi' };
}

// ---------------- lineup ----------------
function squad() { return squadOf(S(), M().clubId); }
function autoLineup() {
  const m = M();
  const xi = bestXI(squad(), m.formation);
  m.lineup = xi.map((p) => (p ? p.id : -1));
}
function ensureLineup() {
  const m = M();
  const ids = new Set(squad().map((p) => p.id));
  if (!m.lineup || m.lineup.length !== 11 || m.lineup.some((id) => !ids.has(id))) autoLineup();
}

// Pemain didatangkan manajemen (mode pelatih)
function boardSignings(s, clubId, n) {
  const club = s.clubs[clubId];
  for (let k = 0; k < n; k++) {
    const sq = squadOf(s, clubId);
    const need = ['GK', 'DEF', 'MID', 'ATT'].map((g) => [g, sq.filter((p) => POS_GROUP[p.pos] === g).sort((a, b) => b.ovr - a.ovr)]).sort((a, b) => (a[1][0] ? a[1][0].ovr : 0) - (b[1][0] ? b[1][0].ovr : 0))[0][0];
    const cands = s.players.filter((p) => p.club && p.club !== clubId && POS_GROUP[p.pos] === need && p.ovr >= club.rating - 1 && p.ovr <= club.rating + 4 && squadOf(s, p.club).length > 19);
    if (!cands.length) continue;
    const p = pick(cands);
    const from = s.clubs[p.club];
    p.club = clubId; p.wage = Math.max(p.wage, playerWage(p.ovr, p.age, club.lg));
    addNews(s, `${club.name} datangkan ${p.n}`, `Manajemen ${club.name} merekrut ${p.n} (${p.pos}, OVR ${p.ovr}) dari ${from.name} untuk memperkuat skuad.`, 'transfer', clubId);
  }
}

// ---------------- hub ----------------
function tabs() {
  const t = [['home', 'Beranda', 'home'], ['squad', 'Skuad', 'shirt'], ['train', 'Latihan', 'cone']];
  if (isMgr()) t.push(['transfer', 'Transfer', 'swap']);
  t.push(['fix', 'Jadwal', 'calendar'], ['table', 'Klasemen', 'table'], ['news', 'Berita', 'news'], [isMgr() ? 'fin' : 'job', isMgr() ? 'Keuangan' : 'Karier', isMgr() ? 'money' : 'suit']);
  return t;
}

export function managerHub(tab = 'home', fresh) {
  const s = S(), m = M();
  ensureLineup();
  const right = `${isMgr() ? `<span class="chip">${icon('money', 14)} ${money(CLUB().budget)}</span>` : ''}<span class="chip" style="color:${m.trust < 30 ? '#ff5e57' : 'inherit'}">${icon('shield', 14)} ${Math.round(m.trust)}%</span>
    <div class="iconbtn" data-act="save">${icon('save', 18)}</div><div class="iconbtn" data-act="menu">${icon('home', 18)}</div>`;
  const body = { home: homeTab, squad: squadTab, train: trainTab, transfer: transferTab, fix: fixTab, table: tableTab, news: () => `<div class="list">${newsHTML(s, s.news)}</div>`, fin: finTab, job: jobTab }[tab]();
  show(`<div class="scr">${topBar('', { back: false, tabs: tabsHTML(tabs(), tab), right })}<div class="body">${body}</div></div>`, {
    tab: (d) => { sel = null; managerHub(d.k); },
    save: () => toast(saveGame() ? 'Tersimpan ' + icon('check', 14) : 'Gagal menyimpan'),
    menu: () => { saveGame(); homeScreen('home'); },
    play: () => playMatch(false),
    side: () => playMatch(false, true),
    sim: () => playMatch(true),
    next: () => finishWeek(),
    leagueDone: () => finishLeague(),
    resume: () => { s.phase = 'season'; m.offers = []; saveGame(); managerHub('home'); },
    newSeason: () => newSeason(),
    accept: (d) => acceptJob(+d.i),
    // skuad
    slot: (d) => clickSlot(+d.i),
    pl: (d) => clickPlayer(+d.k),
    form: (d) => { m.formation = d.k; autoLineup(); saveGame(); managerHub('squad'); },
    auto: () => { autoLineup(); sel = null; saveGame(); managerHub('squad'); },
    info: (d) => playerCard(+d.k),
    // latihan
    focus: (d) => { m.focus = +d.i; saveGame(); managerHub('train'); toast('Fokus latihan: ' + FOCUS[m.focus][0]); },
    // transfer
    tsub: (d) => { tState.sub = d.k; managerHub('transfer'); },
    tpos: (d) => { tState.pos = d.k; managerHub('transfer'); },
    buy: (d) => buyPlayer(+d.k),
    sell: (d) => sellPlayer(+d.k),
    player: (d) => playerCard(+d.k),
  }, { back: () => { saveGame(); homeScreen('home'); } });
  if (fresh) {
    const club = CLUB();
    modal(`Selamat Datang, ${esc(m.name)}!`, `<div class="hdr-card" style="margin-bottom:10px">${crest(club, 50)}<div><div class="ttl">${esc(club.name)}</div><div class="small mut">${MODE_NAME[s.mode]} · kontrak ${m.years} musim</div></div></div>
      <div class="small" style="line-height:1.6">• Target dewan direksi: <b>${m.obj.label}</b>.<br>• Atur <b>susunan pemain & formasi</b> di menu Skuad, dan fokus latihan mingguan di menu Latihan.<br>${isMgr() ? '• Bursa transfer dibuka di <b>4 pekan awal</b> musim & saat <b>jeda pertengahan musim</b>.<br>' : '• Transfer diurus manajemen. Fokus pada hasil di lapangan.<br>'}• Kepercayaan dewan turun jika hasil buruk. Terlalu rendah = <b>dipecat</b>!</div>`,
      [{ label: 'Siap!', act: '_close', cls: 'primary' }], {}, { icon: isMgr() ? 'suit' : 'whistle' });
  }
}

function transferOpen() { const s = S(); return s.week < 4 || s.phase === 'midbreak' || s.phase === 'endseason'; }

function homeTab() {
  const s = S(), m = M(), club = CLUB();
  const L = LEAGUE(s, club.id);
  const tb = table(s, L.id);
  const myPos = tb.findIndex((r) => r.id === club.id) + 1;
  let main = '';
  if (s.phase === 'sacked') {
    main = `<h3>${icon('exit', 14)} Kamu Dipecat</h3><div class="small mut">Dewan direksi ${esc(club.name)} kehilangan kepercayaan. Pilih klub baru yang menawarkan pekerjaan.</div><div class="list" style="margin-top:6px">${offersHTML(true)}</div>`;
  } else if (s.phase === 'midbreak') {
    main = `<h3>${icon('calendar', 14)} Jeda Pertengahan Musim</h3><div class="small mut">Paruh musim selesai. Posisi ${esc(club.short)}: <b style="color:var(--txt)">${myPos}</b>. ${isMgr() ? 'Bursa transfer paruh musim dibuka.' : 'Manajemen merekrut pemain baru.'}</div>
      <div class="list" style="margin-top:6px">${offersHTML(false)}</div><button class="btn primary block" data-act="resume" style="margin-top:auto">${icon('play', 16)} Lanjutkan Musim di ${esc(club.short)}</button>`;
  } else if (s.phase === 'endseason') {
    const E = s.endSummary || {};
    main = `<h3>${icon('trophy', 14)} Akhir Musim ${esc(E.y || '')}</h3><div class="kv"><span>Posisi akhir</span><b>${E.pos}</b><span>Target</span><b>${esc(E.obj || '')} ${E.met ? '✔' : '✘'}</b><span>Juara liga</span><b>${E.champ ? esc(s.clubs[E.champ].name) : '-'}</b></div>
      ${m.sacked ? `<div class="pill r">Kamu dipecat. Pilih tawaran klub baru:</div>` : ''}
      <div class="list" style="margin-top:6px">${offersHTML(!!m.sacked)}</div>${m.sacked ? '' : `<button class="btn primary block" data-act="newSeason" style="margin-top:auto">${icon('play', 16)} Musim Baru di ${esc(club.short)}</button>`}`;
  } else {
    const fx = fixtureOf(s, club.id);
    if (!fx) main = `<h3>${icon('trophy', 14)} Liga Selesai</h3><div class="small mut">Semua laga ligamu sudah dimainkan.</div><button class="btn primary block" data-act="leagueDone" style="margin-top:auto">${icon('play', 16)} Lanjut ke Akhir Musim</button>`;
    else {
      const opp = s.clubs[fx.opp];
      const H = fx.home ? club : opp, A = fx.home ? opp : club;
      const xi = m.lineup.map((id) => s.players[id]);
      const tr = teamRatings(xi, m.formation);
      const oxi = bestXI(squadOf(s, opp.id), opp.formation);
      const otr = teamRatings(oxi, opp.formation);
      main = `<h3>${icon('calendar', 14)} Pekan ${s.week + 1} · ${fmtDateShort(weekDate(s, s.week))}</h3><div class="vs" style="padding:4px 0">
        <div class="team">${crest(H, 52)}<div class="nm" style="font-size:13px">${esc(H.short)}</div></div><div style="text-align:center"><div class="vsx" style="font-size:24px">VS</div><div class="small mut">${esc(H.stadium)}</div></div><div class="team">${crest(A, 52)}<div class="nm" style="font-size:13px">${esc(A.short)}</div></div></div>
        <div class="small mut" style="text-align:center">Kekuatan: ${esc(club.short)} <b style="color:var(--txt)">${tr.ovr}</b> vs ${esc(opp.short)} <b style="color:var(--txt)">${otr.ovr}</b> · ${m.formation} · ${DIFF_NAMES[G.settings.difficulty]}</div>
        <div style="display:flex;gap:6px;margin-top:auto;flex-wrap:wrap">${s.mode === 'coach'
          ? `<button class="btn primary grow" data-act="side">${icon('whistle', 16)} Pinggir Lapangan</button><button class="btn grow" data-act="play">${icon('play', 16)} Kontrol Tim</button>`
          : `<button class="btn primary grow" data-act="play">${icon('play', 16)} Main</button><button class="btn grow" data-act="side">${icon('whistle', 16)} Pinggir Lapangan</button>`}<button class="btn grow" data-act="sim">${icon('sparkle', 16)} Simulasi</button></div>
        <div class="small mut" style="margin-top:4px">Pinggir Lapangan: POV pelatih di area teknik — mondar-mandir, beri gestur, ganti pemain & taktik.</div>`;
    }
  }
  const mini = tb.slice(0, 5);
  if (myPos > 5) mini.push(tb[myPos - 1]);
  const trustCol = m.trust >= 60 ? '#1fd17c' : m.trust >= 35 ? '#ffd23f' : '#ff5e57';
  return `<div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:10px">
    <div class="panel col" style="background:linear-gradient(150deg,rgba(198,255,0,.12),rgba(18,26,58,.9))">${main}</div>
    <div class="panel col"><h3>${icon('shield', 14)} Dewan Direksi</h3><div class="hdr-card">${crest(club, 40)}<div><div style="font-weight:900">${esc(m.name)}</div><div class="small mut">${MODE_NAME[s.mode]} ${esc(club.name)}</div></div></div>
      <div class="stat"><span>Kepercayaan</span><b>${Math.round(m.trust)}</b><div class="bar"><i style="width:${m.trust}%;background:${trustCol}"></i></div></div>
      <div class="kv"><span>Target</span><b>${esc(m.obj.label)}</b><span>Posisi sekarang</span><b>${myPos}</b><span>M / S / K musim ini</span><b>${m.rec.w} / ${m.rec.d} / ${m.rec.l}</b><span>Sisa kontrak</span><b>${m.years} musim</b></div></div>
    <div class="panel col"><h3>${icon('table', 14)} ${esc(L.name)}</h3>${tableHTML(s, mini, club.id, true)}
      <h3 style="margin-top:4px">${icon('news', 14)} Berita</h3>${s.news.slice(0, 2).map((n) => `<div class="small" style="margin-bottom:4px">• ${esc(n.t)}</div>`).join('')}</div></div>`;
}

// ---------------- skuad ----------------
let sel = null; // {slot:i} atau {pid}
function squadTab() {
  const s = S(), m = M();
  const sq = squad();
  const slots = FORMATIONS[m.formation];
  const xi = m.lineup.map((id) => s.players[id]);
  const tr = teamRatings(xi, m.formation);
  const chips = slots.map((sl, i) => {
    const p = xi[i];
    const e = Math.round(effOvr(p, sl[0]));
    const left = 6 + sl[1] * 88, top = 50 + sl[2] * 40;
    return `<div class="pchip ${sel && sel.slot === i ? 'on' : ''}" data-act="slot" data-i="${i}" style="left:${left}%;top:${top}%"><div class="dot" style="${sel && sel.slot === i ? '' : `background:${ratingColor(e)}`}">${e}</div><div class="pn">${sl[0]} · ${esc(shortN(p.n))}</div></div>`;
  }).join('');
  const inXI = new Map(m.lineup.map((id, i) => [id, i]));
  const order = { GK: 0, DEF: 1, MID: 2, ATT: 3 };
  const list = sq.slice().sort((a, b) => (inXI.has(a.id) ? 0 : 1) - (inXI.has(b.id) ? 0 : 1) || order[POS_GROUP[a.pos]] - order[POS_GROUP[b.pos]] || b.ovr - a.ovr)
    .map((p) => `<div class="li ${sel && sel.pid === p.id ? 'on' : ''}" data-act="pl" data-k="${p.id}">${ovrBadge(p.ovr)}${posBadge(p.pos)}<div class="nm">${esc(p.n)}<div class="sub">${p.age} th · ${p.ss.ap} main · ${p.ss.g} gol${inXI.has(p.id) ? ` · <b style="color:var(--acc)">${slots[inXI.get(p.id)][0]}</b>` : ''}</div></div><div class="iconbtn" data-act="info" data-k="${p.id}">${icon('info', 16)}</div></div>`).join('');
  const forms = Object.keys(FORMATIONS).map((f) => `<button class="opt ${f === m.formation ? 'on' : ''}" data-act="form" data-k="${f}">${f}</button>`).join('');
  return `<div class="split" style="height:auto"><div class="col"><div class="pitch">${chips}</div>
      <div class="opts">${forms}<button class="opt" data-act="auto">${icon('sparkle', 12)} Auto</button></div>
      <div class="small mut">Kekuatan: <b style="color:var(--txt)">${tr.ovr}</b> · Serang ${Math.round(tr.att)} · Tengah ${Math.round(tr.mid)} · Bertahan ${Math.round(tr.def)}<br>Ketuk posisi di lapangan lalu ketuk pemain di daftar untuk mengganti, atau ketuk dua posisi untuk menukar.</div></div>
    <div class="panel" style="max-height:calc(100vh - 90px);overflow:auto"><div class="list">${list}</div></div></div>`;
}
function shortN(n) { const parts = n.split(' '); return parts.length > 1 ? parts[parts.length - 1] : n; }

function clickSlot(i) {
  const m = M();
  if (sel && sel.slot != null && sel.slot !== i) { const t = m.lineup[i]; m.lineup[i] = m.lineup[sel.slot]; m.lineup[sel.slot] = t; sel = null; }
  else if (sel && sel.pid != null) { placePlayer(sel.pid, i); sel = null; }
  else if (sel && sel.slot === i) sel = null;
  else sel = { slot: i };
  saveGame(); managerHub('squad');
}
function clickPlayer(pid) {
  if (sel && sel.slot != null) { placePlayer(pid, sel.slot); sel = null; }
  else if (sel && sel.pid === pid) sel = null;
  else sel = { pid };
  saveGame(); managerHub('squad');
}
function placePlayer(pid, i) {
  const m = M();
  const k = m.lineup.indexOf(pid);
  if (k >= 0) { m.lineup[k] = m.lineup[i]; m.lineup[i] = pid; }
  else m.lineup[i] = pid;
}

// ---------------- latihan ----------------
function trainTab() {
  const s = S(), m = M();
  const young = squad().filter((p) => p.age <= 23).sort((a, b) => b.pot - a.pot).slice(0, 8);
  return `<div class="grid2"><div class="panel col"><h3>${icon('cone', 14)} Fokus Latihan Mingguan</h3><div class="small mut">Fokus latihan berlaku setiap pekan. Pemain muda berkembang lebih cepat.</div>
    <div class="col" style="gap:6px">${FOCUS.map((f, i) => `<div class="shop-item" data-act="focus" data-i="${i}" style="cursor:pointer;${i === m.focus ? 'border-color:var(--acc);background:rgba(198,255,0,.1)' : ''}"><div class="si">${icon(f[1], 20)}</div><div class="nm"><b>${f[0]}</b><small>${i === 5 ? 'Perkembangan pemain ≤ 21 tahun dua kali lipat' : f[2].length === 6 ? 'Semua atribut naik sedikit' : 'Fokus: ' + f[2].map((k) => ATTR_FIELD_LONG[k]).join(', ')}</small></div>${i === m.focus ? icon('check', 18) : ''}</div>`).join('')}</div></div>
    <div class="panel"><h3>${icon('star', 14)} Talenta Muda</h3><div class="list">${young.map((p) => `<div class="li" data-act="player" data-k="${p.id}">${ovrBadge(p.ovr)}${posBadge(p.pos)}<div class="nm">${esc(p.n)}<div class="sub">${p.age} th · Potensi ${p.pot}</div></div></div>`).join('') || '<div class="empty">Tidak ada pemain muda.</div>'}</div></div></div>`;
}
function trainingTick() {
  const s = S(), m = M();
  const f = FOCUS[m.focus] || FOCUS[0];
  for (const p of squad()) {
    if (p.ovr >= p.pot) continue;
    const ageF = p.age <= 21 ? (m.focus === 5 ? 2 : 1) : p.age <= 23 ? 0.6 : p.age <= 27 ? 0.25 : 0;
    if (!ageF) continue;
    const inc = 0.05 * ageF * clamp((p.pot - p.ovr) / 10, 0.2, 1.5);
    const ks = p.pos === 'GK' ? [0, 1, 2, 3, 4, 5] : f[2];
    for (const k of ks) p.a[k] = Math.min(99, p.a[k] + inc * (6 / ks.length) * 0.5);
    refreshPlayer(p);
  }
}

// ---------------- transfer ----------------
const tState = { sub: 'buy', pos: 'ALL' };
function askPrice(s, p) {
  const sq = squadOf(s, p.club).sort((a, b) => b.ovr - a.ovr);
  const key = sq.indexOf(p) < 5;
  return Math.round(p.val * (1.12 + (key ? 0.35 : 0)) / 1e4) * 1e4;
}
function refuses(p) { const club = CLUB(); return p.ovr > club.rep + 9 || S().clubs[p.club].rating > club.rating + 10; }
function transferTab() {
  const s = S(), club = CLUB();
  const open = transferOpen();
  const sub = `<div class="opts" style="margin-bottom:8px"><button class="opt ${tState.sub === 'buy' ? 'on' : ''}" data-act="tsub" data-k="buy">${icon('plus', 12)} Beli Pemain</button><button class="opt ${tState.sub === 'sell' ? 'on' : ''}" data-act="tsub" data-k="sell">${icon('minus', 12)} Jual Pemain</button>
    <span class="chip" style="margin-left:auto">${icon('money', 14)} Anggaran ${money(club.budget)}</span><span class="pill ${open ? 'g' : 'r'}">${open ? 'Bursa Dibuka' : 'Bursa Tutup'}</span></div>`;
  if (tState.sub === 'sell') {
    const rows = squad().sort((a, b) => b.ovr - a.ovr).map((p) => `<div class="li">${ovrBadge(p.ovr)}${posBadge(p.pos)}<div class="nm" data-act="player" data-k="${p.id}">${esc(p.n)}<div class="sub">${p.age} th · Nilai ${money(p.val)} · Gaji ${money(p.wage)}</div></div><button class="btn sm" data-act="sell" data-k="${p.id}" ${open ? '' : 'disabled'}>Jual</button></div>`).join('');
    return sub + `<div class="list">${rows}</div>`;
  }
  const posF = ['ALL', 'GK', 'DEF', 'MID', 'ATT'].map((k) => `<button class="opt ${tState.pos === k ? 'on' : ''}" data-act="tpos" data-k="${k}">${k === 'ALL' ? 'Semua' : k}</button>`).join('');
  const cands = s.players.filter((p) => p.club && p.club !== club.id && p.ovr >= club.rating - 6 && (tState.pos === 'ALL' || POS_GROUP[p.pos] === tState.pos))
    .sort((a, b) => b.ovr - a.ovr).slice(0, 70);
  const rows = cands.map((p) => {
    const price = askPrice(s, p);
    const no = refuses(p);
    return `<div class="li">${ovrBadge(p.ovr)}${posBadge(p.pos)}<div class="nm" data-act="player" data-k="${p.id}">${esc(p.n)}<div class="sub">${crest(s.clubs[p.club], 12)} ${esc(s.clubs[p.club].short)} · ${p.age} th · ${flag(p.nat, 12)}</div></div><b class="small" style="color:${price > club.budget ? '#ff5e57' : 'var(--acc)'}">${money(price)}</b>${no ? '<span class="pill r">Menolak</span>' : `<button class="btn sm primary" data-act="buy" data-k="${p.id}" ${open ? '' : 'disabled'}>Beli</button>`}</div>`;
  }).join('');
  return sub + `<div class="opts" style="margin-bottom:8px">${posF}</div><div class="list">${rows || '<div class="empty">Tidak ada pemain.</div>'}</div>`;
}
function buyPlayer(pid) {
  const s = S(), club = CLUB(), p = s.players[pid];
  if (!transferOpen()) return toast('Bursa transfer sedang tutup');
  const price = askPrice(s, p);
  if (price > club.budget) return toast('Anggaran tidak cukup');
  if (squad().length >= 32) return toast('Skuad penuh (maks 32)');
  if (squadOf(s, p.club).length <= 18) return toast(`${esc(s.clubs[p.club].short)} menolak menjual (skuad tipis)`);
  const wage = Math.max(p.wage, playerWage(p.ovr, p.age, club.lg));
  confirmBox('Beli Pemain', `Beli <b>${esc(p.n)}</b> (${p.pos}, OVR ${p.ovr}) dari ${esc(s.clubs[p.club].name)} seharga <b>${money(price)}</b>? Gaji ${money(wage)}/pekan.`, 'Beli', () => {
    const from = s.clubs[p.club];
    club.budget -= price; from.budget += price;
    p.club = club.id; p.wage = wage;
    const used = new Set(squad().filter((x) => x.id !== p.id).map((x) => x.num));
    while (used.has(p.num)) p.num = p.num >= 99 ? 2 : p.num + 1;
    addNews(s, `RESMI: ${p.n} gabung ${club.name}`, `${club.name} menebus ${p.n} dari ${from.name} dengan biaya ${money(price)}.`, 'transfer', club.id);
    chime(true); saveGame(); managerHub('transfer'); toast(`${esc(p.n)} bergabung!`);
  });
}
function sellPlayer(pid) {
  const s = S(), club = CLUB(), p = s.players[pid];
  if (!transferOpen()) return toast('Bursa transfer sedang tutup');
  if (squad().length <= 18) return toast('Skuad minimal 18 pemain');
  const fee = Math.round(p.val * rnd(0.85, 1.05) / 1e4) * 1e4;
  const buyers = Object.values(s.clubs).filter((c) => c.id !== club.id && c.budget >= fee && Math.abs(c.rating - p.ovr) <= 7 && squadOf(s, c.id).length < 30);
  if (!buyers.length) return toast('Tidak ada klub yang berminat');
  const buyer = pick(buyers);
  confirmBox('Tawaran Masuk', `<b>${esc(buyer.name)}</b> menawar <b>${esc(p.n)}</b> seharga <b>${money(fee)}</b>. Terima?`, 'Jual', () => {
    club.budget += fee; buyer.budget -= fee;
    p.club = buyer.id; p.wage = Math.max(p.wage, playerWage(p.ovr, p.age, buyer.lg));
    addNews(s, `${p.n} hijrah ke ${buyer.name}`, `${club.name} melepas ${p.n} ke ${buyer.name} senilai ${money(fee)}.`, 'transfer', buyer.id);
    ensureLineup(); saveGame(); managerHub('transfer'); toast('Pemain terjual');
  });
}

// ---------------- jadwal / klasemen / keuangan / karier ----------------
function fixTab() {
  const s = S(), club = CLUB();
  const L = LEAGUE(s, club.id);
  return `<div class="list" style="max-width:640px;margin:0 auto">${L.fx.map((md, w) => {
    const m = md.find((x) => x[0] === club.id || x[1] === club.id);
    if (!m) return '';
    const home = m[0] === club.id, opp = s.clubs[home ? m[1] : m[0]];
    let res = `<span class="mut small">${fmtDateShort(weekDate(s, w))}</span>`;
    if (m[2] >= 0) { const my = home ? m[2] : m[3], th = home ? m[3] : m[2]; res = `<span class="pill ${my > th ? 'g' : my < th ? 'r' : ''}">${m[2]} - ${m[3]}</span>`; }
    return `<div class="li ${w === s.week ? 'on' : ''}"><span class="small mut" style="width:28px">P${w + 1}</span>${crest(opp, 22)}<div class="nm">${esc(opp.name)} <span class="small mut">(${home ? 'K' : 'T'})</span></div>${res}</div>`;
  }).join('')}</div>`;
}
function tableTab() {
  const s = S(), club = CLUB();
  const ts = topScorers(s, club.lg, 10);
  return `<div style="display:grid;grid-template-columns:1.6fr 1fr;gap:10px"><div class="panel">${tableHTML(s, table(s, club.lg), club.id)}</div>
    <div class="panel"><h3>${icon('ball', 14)} Top Skor</h3><div class="list">${ts.map((p, i) => `<div class="li" data-act="player" data-k="${p.id}"><b style="width:18px">${i + 1}</b>${crest(s.clubs[p.club], 20)}<div class="nm">${esc(p.n)}</div><b>${p.ss.g}</b></div>`).join('') || '<div class="empty">Belum ada gol.</div>'}</div></div></div>`;
}
function wageBill() { return squad().reduce((t, p) => t + p.wage, 0); }
function finTab() {
  const s = S(), m = M(), club = CLUB();
  const bill = wageBill();
  const val = squad().reduce((t, p) => t + p.val, 0);
  const rows = m.fin.slice(-10).reverse().map((f) => `<tr><td>P${f.w + 1}</td><td style="color:#1fd17c">+${money(f.inc)}</td><td style="color:#ff5e57">-${money(f.exp)}</td><td><b>${money(f.inc - f.exp)}</b></td></tr>`).join('');
  return `<div class="grid2"><div class="panel col"><h3>${icon('money', 14)} Ringkasan Keuangan</h3><div class="kv"><span>Anggaran klub</span><b>${money(club.budget)}</b><span>Total gaji / pekan</span><b>${money(bill)}</b><span>Nilai skuad</span><b>${money(val)}</b><span>Jumlah pemain</span><b>${squad().length}</b><span>Gajimu</span><b>${money(m.wage)} / pekan</b><span>Tabunganmu</span><b>${money(m.money)}</b></div>
    <div class="small mut">Pemasukan: tiket (laga kandang), hak siar, bonus kemenangan, hadiah akhir musim. Pengeluaran: gaji pemain.</div></div>
    <div class="panel"><h3>${icon('chart', 14)} 10 Pekan Terakhir</h3>${rows ? `<table class="tbl"><thead><tr><th>Pekan</th><th>Masuk</th><th>Keluar</th><th>Saldo</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">Belum ada data.</div>'}</div></div>`;
}
function jobTab() {
  const s = S(), m = M(), club = CLUB();
  const hist = m.history.map((h) => `<tr><td>${h.y}</td><td class="l">${esc(h.club)}</td><td>${h.pos}</td><td>${h.w}-${h.d}-${h.l}</td><td>${h.met ? '✔' : '✘'}</td></tr>`).join('');
  return `<div class="grid2"><div class="panel col"><h3>${icon('suit', 14)} Kontrak</h3><div class="hdr-card">${crest(club, 44)}<div><div class="ttl">${esc(club.name)}</div><div class="small mut">${MODE_NAME[s.mode]} · ${esc(m.name)}</div></div></div>
    <div class="kv"><span>Gaji</span><b>${money(m.wage)} / pekan</b><span>Sisa kontrak</span><b>${m.years} musim</b><span>Tabungan</span><b>${money(m.money)}</b><span>Kepercayaan dewan</span><b>${Math.round(m.trust)}%</b></div>
    <div class="small mut">Tawaran dari klub lain datang saat jeda pertengahan musim & akhir musim jika performamu bagus.</div></div>
    <div class="panel"><h3>${icon('trophy', 14)} Trofi & Riwayat</h3>${m.trophies.length ? m.trophies.map((t) => `<span class="chip acc" style="margin:2px">${icon('trophy', 12)} ${esc(t)}</span>`).join('') : '<div class="small mut">Belum ada trofi.</div>'}
    ${hist ? `<table class="tbl" style="margin-top:8px"><thead><tr><th>Musim</th><th>Klub</th><th>Pos</th><th>M-S-K</th><th>Target</th></tr></thead><tbody>${hist}</tbody></table>` : ''}</div></div>`;
}

// ---------------- pertandingan ----------------
function playMatch(sim, sideline) {
  const s = S(), m = M(), club = CLUB();
  const fx = fixtureOf(s, club.id);
  if (!fx) return;
  ensureLineup();
  if (sim) {
    const r = simMatch(s, fx.m[0], fx.m[1], null);
    setResult(s, club.id, r.hg, r.ag);
    afterMatch({ hg: r.hg, ag: r.ag, homeId: fx.m[0], awayId: fx.m[1], events: r.goals.map((g) => ({ side: g.side, pid: g.pid, name: s.players[g.pid].n, ast: g.ast, min: g.min })), quit: false, minute: 90, players: null, stats: null }, true);
    return;
  }
  const side = fx.home ? 'home' : 'away';
  launchMatch({
    state: s, homeId: fx.m[0], awayId: fx.m[1], quitLabel: 'Simulasi Sisa Laga',
    ...(sideline ? { coachSide: side, camera: 'coach' } : { humanSide: side, controlMode: 'team' }),
    onEnd: (res) => {
      if (res.quit) simRemainder(s, res);
      applyPlayedResult(s, res);
      afterMatch(res, false);
    },
  });
}

function afterMatch(res, simmed) {
  const s = S(), m = M(), club = CLUB();
  const home = res.homeId === club.id;
  const my = home ? res.hg : res.ag, th = home ? res.ag : res.hg;
  const opp = s.clubs[home ? res.awayId : res.homeId];
  const diff = (opp.rating - club.rating) / 10; // positif = lawan lebih kuat
  let dt = my > th ? 3 + Math.max(0, diff) * 3 : my < th ? -3.5 + Math.max(0, diff) * 2.5 : 0.5 + diff * 1.5;
  dt = clamp(dt, -6, 8);
  m.trust = clamp(m.trust + dt, 0, 100);
  if (my > th) m.rec.w++; else if (my < th) m.rec.l++; else m.rec.d++;
  m.lastDt = dt;
  if (my - th >= 4) addNews(s, `${club.name} pesta gol ${my}-${th}`, `Tim asuhan ${m.name} menggilas ${opp.name}. Taktik ${m.formation} berjalan sempurna.`, 'hasil', club.id);
  else if (th - my >= 4) addNews(s, `${club.name} dibantai ${opp.name}`, `Kekalahan ${my}-${th} jadi sorotan. Kursi ${m.name} mulai panas.`, 'hasil', club.id);
  saveGame();
  const side = `<h3 style="margin-top:10px">${icon('shield', 14)} Dewan Direksi</h3><div class="chip" style="color:${dt >= 0 ? '#1fd17c' : '#ff5e57'}">Kepercayaan ${dt >= 0 ? '+' : ''}${dt.toFixed(1)} → ${Math.round(m.trust)}%</div>`;
  show(`<div class="scr">${topBar('Hasil Pertandingan', { back: false, right: `<button class="btn primary" data-act="next">${icon('arrowR', 16)} Lanjut</button>` })}<div class="body">${resultHTML(s, res, { side, extra: simmed ? '<div class="small mut">Simulasi</div>' : '' })}${!res.stats ? `<div class="panel">${side}</div>` : ''}</div></div>`, {
    next: () => finishWeek(),
  }, { back: () => finishWeek() });
}

function finance(fx) {
  const s = S(), m = M(), club = CLUB();
  const bill = wageBill();
  let inc = bill * 0.55;
  if (fx && fx.home) inc += bill * 0.9 * (0.7 + club.rep / 100);
  if (fx && fx.m[2] >= 0) { const my = fx.home ? fx.m[2] : fx.m[3], th = fx.home ? fx.m[3] : fx.m[2]; if (my > th) inc += bill * 0.2; }
  inc = Math.round(inc / 100) * 100;
  club.budget = Math.max(0, club.budget + inc - bill);
  m.money += m.wage;
  m.fin.push({ w: s.week, inc, exp: bill });
  if (m.fin.length > 40) m.fin.shift();
}

function finishWeek() {
  const s = S(), m = M(), club = CLUB();
  const fx = fixtureOf(s, club.id);
  if (fx && fx.m[2] < 0) { const r = simMatch(s, fx.m[0], fx.m[1], null); setResult(s, club.id, r.hg, r.ag); }
  playWeek(s);
  finance(fx);
  trainingTick();
  if (s.week < 4) aiTransfers(s, 3);
  if (s.week >= 8) {
    const pos = positionOf(s, club.id);
    m.trust = clamp(m.trust + (pos <= m.obj.tgt ? 0.4 : pos > m.obj.tgt + 4 ? -0.8 : -0.2), 0, 100);
  }
  if (m.trust < 12 && s.week >= 6 && s.week < s.totalWeeks) return sack();
  if (s.week === MID_BREAK_WEEK) {
    s.phase = 'midbreak';
    aiTransfers(s, 14);
    if (!isMgr()) boardSignings(s, club.id, 1);
    m.offers = jobOffers(false);
    saveGame();
    return managerHub('home');
  }
  if (s.week >= s.totalWeeks) return endSeason();
  saveGame();
  managerHub('home');
}

function finishLeague() {
  const s = S();
  while (s.week < s.totalWeeks) {
    playWeek(s);
    if (s.week === MID_BREAK_WEEK) { s.phase = 'midbreak'; aiTransfers(s, 14); M().offers = jobOffers(false); saveGame(); return managerHub('home'); }
  }
  endSeason();
}

function sack() {
  const s = S(), m = M(), club = CLUB();
  s.phase = 'sacked';
  m.offers = jobOffers(true);
  addNews(s, `${club.name} pecat ${m.name}`, `Rentetan hasil buruk membuat dewan direksi ${club.name} memberhentikan ${m.name}.`, 'umum', club.id);
  saveGame();
  managerHub('home');
  modal('Kamu Dipecat!', `<div class="small" style="line-height:1.6">Dewan direksi ${esc(club.name)} memutus kontrakmu karena hasil buruk. Untungnya ada klub lain yang tertarik. Pilih tawaran di Beranda.</div>`, [{ label: 'Oke', act: '_close', cls: 'primary' }], {}, { icon: 'exit' });
}

function jobOffers(sacked) {
  const s = S(), m = M(), club = CLUB();
  const all = Object.values(s.clubs).filter((c) => c.id !== club.id);
  let cands, n;
  if (sacked) {
    cands = all.filter((c) => c.rating <= club.rating - 1 && c.rating >= club.rating - 12);
    if (cands.length < 2) cands = all.slice().sort((a, b) => a.rating - b.rating).slice(0, 10);
    n = 2;
  } else {
    const pos = positionOf(s, club.id);
    const L = LEAGUE(s, club.id);
    const perf = (m.trust - 50) / 20 + (m.obj.tgt - pos) / Math.max(3, L.clubIds.length / 5);
    n = perf > 2 ? 3 : perf > 1 ? 2 : perf > 0.3 ? 1 : 0;
    cands = all.filter((c) => c.rating >= club.rating + 1 && c.rating <= club.rating + 3 + Math.max(0, perf) * 3);
  }
  const offers = [];
  for (let i = 0; i < n && cands.length; i++) {
    const c = weighted(cands, (x) => 1 + (x.lg === club.lg ? 0.5 : 0));
    cands.splice(cands.indexOf(c), 1);
    offers.push({ club: c.id, wage: Math.max(mgrWage(c), sacked ? 0 : m.wage), years: 2 + Math.floor(Math.random() * 2) });
  }
  if (offers.length && !sacked) addNews(s, `${m.name} diincar klub lain`, `Kinerja ${m.name} bersama ${club.name} menarik minat ${offers.map((o) => s.clubs[o.club].name).join(', ')}.`, 'umum', offers[0].club);
  return offers;
}

function offersHTML(must) {
  const s = S(), m = M();
  if (!m.offers.length) return must ? '' : `<div class="small mut">Belum ada tawaran kerja dari klub lain.</div>`;
  return m.offers.map((o, i) => { const c = s.clubs[o.club]; const L = LEAGUE(s, c.id); return `<div class="slot" style="cursor:default;padding:8px">${crest(c, 38)}<div class="grow"><div style="font-weight:900">${esc(c.name)}</div><div class="small mut">${flag(L.nat, 12)} ${esc(L.name)} · Rating ${c.rating} · ${money(o.wage)}/pekan · ${o.years} musim</div></div><button class="btn primary sm" data-act="accept" data-i="${i}">Terima</button></div>`; }).join('');
}

function acceptJob(i) {
  const s = S(), m = M();
  const o = m.offers[i];
  const from = CLUB(), to = s.clubs[o.club];
  confirmBox('Terima Pekerjaan?', `Jadi ${MODE_NAME[s.mode].toLowerCase()} <b>${esc(to.name)}</b> dengan gaji ${money(o.wage)}/pekan selama ${o.years} musim?`, 'Terima', () => {
    m.clubId = to.id; m.wage = o.wage; m.years = o.years; m.trust = 60; m.formation = to.formation; m.lineup = null; m.offers = []; m.sacked = false;
    m.obj = objectiveFor(s, to.id);
    autoLineup();
    addNews(s, `${m.name} resmi tangani ${to.name}`, `${to.name} menunjuk ${m.name} sebagai ${MODE_NAME[s.mode].toLowerCase()} baru. Target: ${m.obj.label}.`, 'umum', to.id);
    chime(true);
    if (s.phase === 'endseason') { saveGame(); managerHub('home'); }
    else { s.phase = 'season'; saveGame(); managerHub('home'); }
    toast(`Selamat datang di ${esc(to.name)}!`);
  });
}

function endSeason() {
  const s = S(), m = M(), club = CLUB();
  const L = LEAGUE(s, club.id);
  const tb = table(s, L.id);
  const pos = tb.findIndex((r) => r.id === club.id) + 1;
  const row = tb[pos - 1];
  const met = pos <= m.obj.tgt;
  const y = seasonLabel(s);
  m.history.push({ y, club: club.name, pos, w: row.w, d: row.d, l: row.l, met });
  if (pos === 1) m.trophies.push(`Juara ${L.name} ${y}`);
  const sum = endSeasonProcess(s);
  m.trust = clamp(m.trust + (met ? 15 : pos > m.obj.tgt + 4 ? -30 : -12), 0, 100);
  m.years = Math.max(0, m.years - 1);
  if (m.years === 0 && m.trust >= 30) { m.years = 2; m.wage = Math.max(m.wage, mgrWage(club)); addNews(s, `${club.name} perpanjang kontrak ${m.name}`, `${m.name} diperpanjang 2 musim lagi.`, 'umum', club.id); }
  m.sacked = m.trust < 20 || m.years === 0;
  m.offers = jobOffers(m.sacked);
  if (m.sacked) addNews(s, `${m.name} tidak dipertahankan ${club.name}`, `Gagal memenuhi target (${m.obj.label}), ${m.name} harus angkat koper.`, 'umum', club.id);
  s.phase = 'endseason';
  s.endSummary = { y, pos, met, obj: m.obj.label, champ: sum.champions[L.id] };
  saveGame();
  managerHub('home');
  if (pos === 1) { chime(true); modal('JUARA!', `<div style="text-align:center">${crest(club, 80)}<div class="ttl" style="font-size:24px;color:var(--acc);margin-top:8px">${esc(club.name)}</div><div>Juara ${esc(L.name)} ${y}!</div></div>`, [{ label: 'Mantap!', act: '_close', cls: 'primary' }], {}, { icon: 'trophy' }); }
}

function newSeason() {
  const s = S(), m = M();
  s.year++;
  startSeason(s);
  aiTransfers(s, 22);
  s.phase = 'season';
  s.endSummary = null;
  m.offers = []; m.rec = { w: 0, d: 0, l: 0 };
  m.obj = objectiveFor(s, m.clubId);
  if (!isMgr()) boardSignings(s, m.clubId, 2);
  ensureLineup();
  addNews(s, `Musim ${seasonLabel(s)} dimulai`, `Target dewan untuk ${CLUB().name}: ${m.obj.label}.`, 'umum', m.clubId);
  saveGame();
  managerHub('home');
}
