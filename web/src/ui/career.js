// Karier Pemain: hub, latihan, pertandingan, tawaran klub, jeda musim, akhir musim.
import { show, G, topBar, tabsHTML, modal, closeModal, confirmBox, toast, crest, ovrBadge, rtBadge, posBadge, flag, natName, tableHTML, newsHTML, money, playerRow } from './ui.js';
import { icon } from '../icons.js';
import { esc, clamp, rnd, fmtDate, fmtDateShort, gauss, pick, weighted } from '../util.js';
import { saveGame } from '../app.js';
import { saveSettings } from '../store.js';
import { FORMATIONS, POS_GROUP, POS_NAME, ATTR_FIELD, ATTR_FIELD_LONG, ATTR_GK, ATTR_GK_LONG, refreshPlayer, playerWage, playerValue } from '../db.js';
import { fixtureOf, setResult, playWeek, simMatch, table, topScorers, positionOf, addNews, aiTransfers, endSeasonProcess, startSeason, seasonLabel, weekDate, MID_BREAK_WEEK, squadOf, applyPlayedResult, avgRating, lineupFor } from '../season.js';
import { launchMatch, resultHTML, simRemainder } from './matchflow.js';
import { creatorScreen } from './creator.js';
import { managerHub, managerSetup } from './manager.js';
import { homeScreen, playerCard } from './menu.js';
import { chime } from '../audio.js';

export function openCareer(fresh) {
  const s = G.state;
  if (!s) return homeScreen('home');
  if (s.mode === 'player') {
    playerHub('home');
    if (fresh) introModal();
  } else managerHub('home', fresh);
}
export function newCareer(mode, slot) {
  if (mode === 'player') creatorScreen(slot);
  else managerSetup(mode, slot);
}

const S = () => G.state;
const CR = () => G.state.career;
const ME = () => G.state.players[G.state.career.pid];
const CLUB = () => G.state.clubs[G.state.career.clubId];

function introModal() {
  const p = ME(), club = CLUB();
  modal('Selamat Datang!', `<div class="hdr-card" style="margin-bottom:10px">${crest(club, 50)}<div><div class="ttl">${esc(p.n)}</div><div class="small mut">Kontrak pertama bersama ${esc(club.name)} · OVR ${p.ovr} · Potensi tinggi</div></div></div>
    <div class="small" style="line-height:1.6">• Setiap pekan ada <b>2 sesi latihan</b> dan <b>1 pertandingan</b>.<br>• Latihan menaikkan atribut & <b>kepercayaan pelatih</b>, supaya kamu jadi pemain inti.<br>• Di sela jadwal, <b>jalan-jalan di kota</b>: makan untuk energi, gym, barbershop, beli mobil.<br>• Saat <b>jeda pertengahan musim</b> & <b>akhir musim</b>, klub lain bisa menawar. Kamu juga boleh bertahan.</div>`,
    [{ label: 'Ayo Mulai!', act: '_close', cls: 'primary' }], {}, { icon: 'star' });
}

export function computeRole(state) {
  const c = state.career, p = state.players[c.pid];
  const club = state.clubs[c.clubId];
  const slots = FORMATIONS[club.formation] || FORMATIONS['4-3-3'];
  const g = POS_GROUP[p.pos];
  const n = slots.filter((s) => POS_GROUP[s[0]] === g).length;
  const sc = (x) => x.ovr + (x.id === p.id ? c.trust * 0.1 - 3 + (c.energy < 30 ? -3 : 0) : 0);
  const peers = squadOf(state, c.clubId).filter((x) => POS_GROUP[x.pos] === g).sort((a, b) => sc(b) - sc(a));
  const rank = peers.findIndex((x) => x.id === p.id);
  return rank < n ? 'starter' : rank < n + 4 ? 'bench' : 'out';
}
const ROLE_LABEL = { starter: ['Pemain Inti', 'g'], bench: ['Cadangan', 'y'], out: ['Tidak Masuk Skuad', 'r'] };

function curEvent() {
  const s = S(), c = CR();
  if (s.week >= s.totalWeeks) return { type: 'end' };
  const fx = fixtureOf(s, c.clubId);
  const L = s.leagues.find((l) => l.clubIds.includes(c.clubId));
  if (!fx && s.week >= L.fx.length) return { type: 'leagueDone' };
  if (c.ev === 0) return { type: 'train', day: -4 };
  if (c.ev === 1) return { type: 'train', day: -2 };
  if (fx && fx.m[2] < 0) return { type: 'match', fx, day: 0 };
  return { type: 'rest', day: 0 };
}

function topRight() {
  const c = CR();
  return `<span class="chip">${icon('money', 14)} ${money(c.money)}</span>
    <div class="iconbtn" data-act="save">${icon('save', 18)}</div><div class="iconbtn" data-act="menu">${icon('home', 18)}</div>`;
}

const TABS = [['home', 'Beranda', 'home'], ['stats', 'Statistik', 'chart'], ['fix', 'Jadwal', 'calendar'], ['table', 'Klasemen', 'table'], ['news', 'Berita', 'news'], ['contract', 'Kontrak', 'suit']];

export function playerHub(tab = 'home') {
  const s = S();
  if (s.phase === 'midbreak') return midBreakScreen();
  if (s.phase === 'endseason') return endSeasonScreen();
  const c = CR(), p = ME(), club = CLUB();
  c.role = computeRole(s);
  const body = { home: homeTab, stats: statsTab, fix: fixTab, table: tableTab, news: () => `<div class="list">${newsHTML(s, s.news)}</div>`, contract: contractTab }[tab]();
  show(`<div class="scr">${topBar('', { back: false, tabs: tabsHTML(TABS, tab), right: topRight() })}<div class="body">${body}</div></div>`, {
    tab: (d) => playerHub(d.k),
    save: () => { toast(saveGame() ? 'Tersimpan' + ' ' + icon('check', 14) : 'Gagal menyimpan'); },
    menu: () => { saveGame(); homeScreen('home'); },
    go: () => doEvent(),
    world: () => window.__nav.world(),
    player: (d) => playerCard(+d.k),
    leagueDone: () => finishLeague(),
  }, { back: () => { saveGame(); homeScreen('home'); } });
}

function homeTab() {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  const ev = curEvent();
  let evHTML = '';
  const date = ev.day != null ? fmtDate(weekDate(s, s.week, ev.day)) : '';
  if (ev.type === 'train') evHTML = `<div class="small mut">${date}</div><div class="ttl" style="font-size:22px;margin:4px 0">${icon('cone', 22)} Latihan Tim</div><div class="small mut">Sesi ${c.ev + 1} dari 2 pekan ini · Pilih fokus latihan</div>`;
  else if (ev.type === 'match') {
    const opp = s.clubs[ev.fx.opp];
    evHTML = `<div class="small mut">${date} · Pekan ${s.week + 1}</div><div style="display:flex;align-items:center;gap:10px;margin:6px 0">${crest(club, 40)}<b class="ttl" style="font-size:18px">VS</b>${crest(opp, 40)}<div><div style="font-weight:900">${esc(opp.name)}</div><div class="small mut">${ev.fx.home ? 'Kandang · ' + esc(club.stadium) : 'Tandang · ' + esc(opp.stadium)}</div></div></div>
      <span class="pill ${ROLE_LABEL[c.role][1]}">${ROLE_LABEL[c.role][0]}</span>`;
  } else if (ev.type === 'rest') evHTML = `<div class="ttl" style="font-size:20px">${icon('bed', 20)} Hari Istirahat</div><div class="small mut">Tidak ada laga liga pekan ini.</div>`;
  else if (ev.type === 'leagueDone') evHTML = `<div class="ttl" style="font-size:20px">${icon('trophy', 20)} Liga Selesai</div><div class="small mut">Semua laga ligamu sudah dimainkan.</div>`;
  const tb = table(s, club.lg);
  const myPos = tb.findIndex((r) => r.id === club.id);
  const mini = tb.slice(0, 4).concat(myPos >= 4 ? [tb[myPos]] : []);
  const bar = (label, v, col) => `<div class="stat"><span>${label}</span><b>${Math.round(v)}</b><div class="bar"><i style="width:${clamp(v, 0, 100)}%;background:${col}"></i></div></div>`;
  return `<div style="display:grid;grid-template-columns:1.15fr 1fr 1fr;gap:10px">
    <div class="panel col" style="background:linear-gradient(150deg,rgba(0,224,255,.16),rgba(18,26,58,.9))"><h3>${icon('calendar', 14)} Agenda Berikutnya</h3>${evHTML}
      <div class="col" style="margin-top:auto;gap:8px">
        ${ev.type === 'leagueDone' || ev.type === 'end' ? `<button class="btn primary block" data-act="leagueDone">${icon('play', 16)} Lanjut ke Akhir Musim</button>` : `<button class="btn primary block" data-act="go">${icon('play', 16)} ${ev.type === 'match' ? 'Ke Pertandingan' : ev.type === 'train' ? 'Mulai Latihan' : 'Lanjut'}</button>`}
        <button class="btn cyan block" data-act="world">${icon('city', 16)} Jalan-jalan Kota</button>
      </div></div>
    <div class="panel col"><div style="display:flex;gap:10px;align-items:center">${ovrBadge(p.ovr)}<div style="min-width:0"><div style="font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.n)}</div><div class="small mut">${posBadge(p.pos)} ${p.age} th · #${p.num} · ${crest(club, 14)} ${esc(club.short)}</div></div></div>
      ${bar('Energi', c.energy, c.energy < 30 ? '#ff5e57' : '#c6ff00')}${bar('Moral', c.morale, '#00e0ff')}${bar('Kepercayaan', c.trust, '#ffd23f')}
      <div class="kv" style="margin-top:4px"><span>Main</span><b>${p.ss.ap}</b><span>Gol / Assist</span><b>${p.ss.g} / ${p.ss.as}</b><span>Rating</span><b>${p.ss.ap ? avgRating(p).toFixed(2) : '-'}</b><span>Potensi</span><b>${p.pot}</b></div></div>
    <div class="panel col"><h3>${icon('table', 14)} ${esc(s.leagues.find((l) => l.id === club.lg).name)}</h3>${tableHTML(s, mini, club.id, true)}
      <div class="small mut">Posisi ${esc(club.short)}: <b style="color:var(--txt)">${myPos + 1}</b></div>
      <h3 style="margin-top:4px">${icon('news', 14)} Berita</h3>${s.news.slice(0, 2).map((n) => `<div class="small" style="margin-bottom:4px">• ${esc(n.t)}</div>`).join('')}</div>
  </div>`;
}

function statsTab() {
  const s = S(), c = CR(), p = ME();
  const names = p.pos === 'GK' ? ATTR_GK_LONG : ATTR_FIELD_LONG;
  const attrs = p.a.map((v, i) => `<div class="stat"><span>${names[i]}</span><b>${Math.round(v)}</b><div class="bar"><i style="width:${v}%;background:${v >= 80 ? '#1fd17c' : v >= 65 ? '#c6ff00' : v >= 50 ? '#ffd23f' : '#ff5e57'}"></i></div></div>`).join('');
  const hist = c.history.map((h) => `<tr><td>${h.y}</td><td class="l">${esc(h.club)}</td><td>${h.ap}</td><td>${h.g}</td><td>${h.as}</td><td>${h.rt ? h.rt.toFixed(2) : '-'}</td><td>${h.ovr}</td></tr>`).join('');
  const tot = { ap: c.totals.ap + p.ss.ap, g: c.totals.g + p.ss.g, as: c.totals.as + p.ss.as };
  return `<div class="grid2"><div class="panel col"><h3>${icon('chart', 14)} Atribut · OVR ${p.ovr}</h3>${attrs}
      <div class="kv"><span>Tinggi / Berat</span><b>${p.h} cm / ${p.w} kg</b><span>Kaki</span><b>${p.foot === 'L' ? 'Kiri' : 'Kanan'}</b><span>Negara</span><b>${flag(p.nat, 14)} ${natName(p.nat)}</b><span>Nilai Pasar</span><b>${money(p.val)}</b></div></div>
    <div class="col"><div class="panel"><h3>${icon('star', 14)} Musim ${seasonLabel(s)}</h3><div class="grid3" style="text-align:center">
      <div><div class="big-num">${p.ss.ap}</div><div class="small mut">Main</div></div><div><div class="big-num">${p.ss.g}</div><div class="small mut">Gol</div></div><div><div class="big-num">${p.ss.as}</div><div class="small mut">Assist</div></div></div>
      <div class="kv" style="margin-top:8px"><span>Rating rata-rata</span><b>${p.ss.ap ? avgRating(p).toFixed(2) : '-'}</b><span>Clean sheet</span><b>${p.ss.cs}</b><span>Total karier</span><b>${tot.ap} main · ${tot.g} gol · ${tot.as} assist</b></div></div>
      <div class="panel"><h3>${icon('trophy', 14)} Trofi & Riwayat</h3>${c.trophies.length ? c.trophies.map((t) => `<span class="chip acc" style="margin:2px">${icon('trophy', 12)} ${esc(t)}</span>`).join('') : '<div class="small mut">Belum ada trofi.</div>'}
      ${hist ? `<table class="tbl" style="margin-top:8px"><thead><tr><th>Musim</th><th>Klub</th><th>M</th><th>G</th><th>A</th><th>Rt</th><th>OVR</th></tr></thead><tbody>${hist}</tbody></table>` : ''}</div></div></div>`;
}

function fixTab() {
  const s = S(), c = CR();
  const L = s.leagues.find((l) => l.clubIds.includes(c.clubId));
  const rows = L.fx.map((md, w) => {
    const m = md.find((x) => x[0] === c.clubId || x[1] === c.clubId);
    if (!m) return '';
    const home = m[0] === c.clubId, opp = s.clubs[home ? m[1] : m[0]];
    let res = '<span class="mut small">' + fmtDateShort(weekDate(s, w)) + '</span>';
    if (m[2] >= 0) { const my = home ? m[2] : m[3], th = home ? m[3] : m[2]; res = `<span class="pill ${my > th ? 'g' : my < th ? 'r' : ''}">${m[2]} - ${m[3]}</span>`; }
    return `<div class="li ${w === s.week ? 'on' : ''}"><span class="small mut" style="width:28px">P${w + 1}</span>${crest(opp, 22)}<div class="nm">${esc(opp.name)} <span class="small mut">(${home ? 'K' : 'T'})</span></div>${res}</div>`;
  }).join('');
  return `<div class="list" style="max-width:640px;margin:0 auto">${rows}</div>`;
}

function tableTab() {
  const s = S(), club = CLUB();
  const ts = topScorers(s, club.lg, 10);
  return `<div style="display:grid;grid-template-columns:1.6fr 1fr;gap:10px"><div class="panel">${tableHTML(s, table(s, club.lg), club.id)}</div>
    <div class="panel"><h3>${icon('ball', 14)} Top Skor</h3><div class="list">${ts.map((p, i) => `<div class="li" data-act="player" data-k="${p.id}"><b style="width:18px">${i + 1}</b>${crest(s.clubs[p.club], 20)}<div class="nm">${esc(p.n)}</div><b>${p.ss.g}</b></div>`).join('') || '<div class="empty">Belum ada gol.</div>'}</div></div></div>`;
}

function contractTab() {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  return `<div class="grid2"><div class="panel col"><h3>${icon('suit', 14)} Kontrak Saat Ini</h3><div class="hdr-card">${crest(club, 46)}<div><div class="ttl">${esc(club.name)}</div><div class="small mut">${esc(club.stadium)} · Rating ${club.rating}</div></div></div>
    <div class="kv"><span>Gaji</span><b>${money(c.wage)} / pekan</b><span>Sisa kontrak</span><b>${c.years} musim</b><span>Status</span><b>${ROLE_LABEL[c.role][0]}</b><span>Nilai pasar</span><b>${money(p.val)}</b></div></div>
    <div class="panel"><h3>${icon('swap', 14)} Bursa Transfer</h3><div class="small mut" style="line-height:1.6">Klub lain akan mengirim tawaran saat <b style="color:var(--txt)">jeda pertengahan musim</b> (setelah pekan ${MID_BREAK_WEEK}) dan <b style="color:var(--txt)">akhir musim</b>, tergantung statistik & performamu. Jika performamu kurang, bisa jadi tidak ada tawaran. Kamu selalu boleh bertahan di klub sekarang.</div>
    <div class="kv" style="margin-top:10px"><span>Rating rata-rata</span><b>${p.ss.ap ? avgRating(p).toFixed(2) : '-'}</b><span>Ketertarikan klub</span><b>${interestLabel()}</b></div></div></div>`;
}
function interestLabel() { const sc = perfScore(); return sc > 1.5 ? 'Sangat Tinggi' : sc > 0.7 ? 'Tinggi' : sc > 0.1 ? 'Sedang' : 'Rendah'; }

// ---------- event ----------
function doEvent() {
  const ev = curEvent();
  if (ev.type === 'train') trainingModal();
  else if (ev.type === 'match') preMatch(ev.fx);
  else if (ev.type === 'rest') { CR().ev = 3; finishWeek(); }
}

export function trainingModal(fromWorld) {
  const p = ME(), c = CR();
  const names = p.pos === 'GK' ? ATTR_GK_LONG : ATTR_FIELD_LONG;
  const ic = ['run', 'target', 'swap', 'sparkle', 'shield', 'gym'];
  const items = names.map((n, i) => `<div class="shop-item" data-act="tr" data-i="${i}" style="cursor:pointer"><div class="si">${icon(ic[i], 20)}</div><div class="nm"><b>${n}</b><small>Saat ini ${Math.round(p.a[i])}</small></div>${icon('arrowR', 18)}</div>`).join('') +
    `<div class="shop-item" data-act="tr" data-i="6" style="cursor:pointer"><div class="si">${icon('whistle', 20)}</div><div class="nm"><b>Taktik & Kerja Sama</b><small>Kepercayaan pelatih naik banyak</small></div>${icon('arrowR', 18)}</div>`;
  modal('Pilih Fokus Latihan', `${c.energy < 30 ? `<div class="pill r" style="margin-bottom:8px">Energi rendah, latihan kurang efektif. Makan atau tidur dulu!</div>` : ''}<div class="grid2">${items}</div>`, [], {
    tr: (d) => { closeModal(); runTraining(+d.i, fromWorld); },
  }, { wide: true, icon: 'cone' });
}

function runTraining(i, fromWorld) {
  const p = ME(), c = CR(), s = S();
  const names = p.pos === 'GK' ? ATTR_GK_LONG : ATTR_FIELD_LONG;
  const before = p.ovr;
  const ageF = p.age <= 21 ? 1.15 : p.age <= 25 ? 1 : p.age <= 29 ? 0.65 : 0.35;
  const base = 0.24 * clamp((p.pot - p.ovr) / 14, 0.15, 1.3) * (0.35 + (c.energy / 100) * 0.65) * rnd(0.75, 1.25) * ageF;
  const lines = [];
  if (i < 6) {
    const g = Math.min(99 - p.a[i], base);
    p.a[i] += g; lines.push(`+${g.toFixed(2)} ${names[i]}`);
    const j = (i + 1 + Math.floor(Math.random() * 5)) % 6;
    const g2 = Math.min(99 - p.a[j], base * 0.35); p.a[j] += g2; lines.push(`+${g2.toFixed(2)} ${names[j]}`);
    c.trust = clamp(c.trust + 1.5, 0, 100);
  } else {
    for (let k = 0; k < 6; k++) p.a[k] = Math.min(99, p.a[k] + base * 0.18);
    c.trust = clamp(c.trust + 4.5, 0, 100);
    lines.push(`+${(base * 0.18).toFixed(2)} semua atribut`);
  }
  lines.push(`+${i < 6 ? '1.5' : '4.5'} kepercayaan pelatih`);
  c.energy = clamp(c.energy - 16, 0, 100);
  c.morale = clamp(c.morale + 1, 0, 100);
  refreshPlayer(p);
  c.ev++;
  saveGame();
  const after = p.ovr;
  modal('Latihan Selesai', `<div style="text-align:center"><div class="ttl" style="font-size:20px;color:var(--acc)">${icon('check', 22)} Kerja Bagus!</div>
    <div style="margin:10px 0">${lines.map((l) => `<div class="chip acc" style="margin:3px">${l}</div>`).join('')}</div>
    <div class="small mut">Energi -16 · OVR ${before}${after > before ? ` → <b style="color:var(--acc)">${after}</b>` : ''}</div></div>`, [{ label: 'Lanjut', act: 'ok', cls: 'primary' }], { ok: () => { closeModal(); if (after > before) chime(true); if (fromWorld) fromWorld(); else playerHub('home'); } }, { onClose: () => { if (fromWorld) fromWorld(); else playerHub('home'); } });
}

export function preMatch(fx) {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  fx = fx || fixtureOf(s, c.clubId);
  c.role = computeRole(s);
  const opp = s.clubs[fx.opp];
  const H = fx.home ? club : opp, A = fx.home ? opp : club;
  const role = c.role;
  const info = role === 'starter' ? 'Kamu masuk <b>starting XI</b>! Kontrol pemainmu sendiri selama 90 menit.' : role === 'bench' ? 'Kamu di <b>bangku cadangan</b>. Jika main, kamu masuk di babak kedua.' : 'Pelatih tidak memasukkanmu ke skuad. Tingkatkan latihan & kepercayaan pelatih.';
  show(`<div class="scr">${topBar('Hari Pertandingan', { backAct: 'back' })}<div class="body"><div class="panel"><div class="vs">
      <div class="team">${crest(H, 70)}<div class="nm">${esc(H.name)}</div><div class="small mut">${H.id === club.id ? 'Timmu' : ''}</div></div>
      <div style="text-align:center"><div class="vsx">VS</div><div class="small mut">${esc(H.stadium)}</div><div class="small mut">Pekan ${s.week + 1} · ${fmtDateShort(weekDate(s, s.week))}</div></div>
      <div class="team">${crest(A, 70)}<div class="nm">${esc(A.name)}</div><div class="small mut">${A.id === club.id ? 'Timmu' : ''}</div></div></div></div>
    <div class="panel" style="margin-top:10px;display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span class="pill ${ROLE_LABEL[role][1]}">${ROLE_LABEL[role][0]}</span><div class="small grow" style="min-width:200px">${info}</div>
      ${role !== 'out' ? `<button class="btn primary" data-act="play">${icon('play', 16)} Main</button>` : ''}<button class="btn" data-act="sim">${icon('sparkle', 16)} Simulasi</button></div>
    ${role !== 'out' ? `<div class="panel" style="margin-top:10px"><div class="field"><label>${icon('camera', 12)} Kamera Pertandingan</label><div class="opts">${[['pov', 'POV · Mata Pemain'], ['broadcast', 'Siaran TV'], ['close', 'Dekat']].map(([v, l]) => `<button class="opt ${(G.settings.careerCam || 'pov') === v ? 'on' : ''}" data-act="cam" data-v="${v}">${l}</button>`).join('')}</div><div class="small mut" style="margin-top:4px">Mode POV: lihat lapangan dari mata pemainmu. Joystick mengikuti arah pandang. Bisa diganti saat main lewat tombol kamera.</div></div></div>` : ''}</div></div>`, {
    back: () => playerHub('home'),
    cam: (d) => { G.settings.careerCam = d.v; saveSettings(G.settings); preMatch(fx); },
    play: () => playCareer(fx, false),
    sim: () => playCareer(fx, true),
  }, { back: () => playerHub('home') });
}

function goalsToEvents(state, goals, h, a, upTo = 90) {
  return goals.filter((g) => g.min <= upTo).map((g) => ({ side: g.side, pid: g.pid, name: state.players[g.pid].n, ast: g.ast, min: g.min }));
}

function playCareer(fx, sim) {
  const s = S(), c = CR(), p = ME();
  const hId = fx.m[0], aId = fx.m[1];
  const role = c.role;
  const before = { ...p.ss };
  if (sim) {
    let r;
    if (role === 'starter') r = simMatch(s, hId, aId, null);
    else {
      r = simMatch(s, hId, aId, null);
      if (role === 'bench' && Math.random() < 0.6) { p.ss.ap++; p.ss.rt += clamp(6.3 + gauss() * 0.45 + (c.morale - 60) / 100, 5, 8.2); }
    }
    setResult(s, c.clubId, r.hg, r.ag);
    const res = { hg: r.hg, ag: r.ag, homeId: hId, awayId: aId, events: goalsToEvents(s, r.goals), quit: false, minute: 90, players: null, stats: null };
    afterMatch(res, before, true);
    return;
  }
  const opts = {
    state: s, homeId: hId, awayId: aId, humanSide: fx.home ? 'home' : 'away', controlMode: 'player', userPid: p.id, celebration: c.cel, quitLabel: 'Simulasi Sisa Laga', camera: G.settings.careerCam || 'pov',
    onEnd: (res) => {
      if (res.quit) simRemainder(s, res);
      if (firstHalf) { for (const e of firstHalf) { if (e.pid >= 0 && s.players[e.pid]) { s.players[e.pid].ss.g++; if (e.ast >= 0) s.players[e.ast].ss.as++; } } }
      applyPlayedResult(s, res);
      afterMatch(res, before, false);
    },
  };
  let firstHalf = null;
  if (role === 'bench') {
    // babak pertama disimulasikan, pemain masuk di babak kedua
    const r = simMatch(s, hId, aId, null, { noStats: true });
    firstHalf = goalsToEvents(s, r.goals, null, null, 45);
    opts.startHalf = 2;
    opts.startScore = [firstHalf.filter((e) => e.side === 'h').length, firstHalf.filter((e) => e.side === 'a').length];
    opts.startEvents = firstHalf;
    c.role = 'starter';
    opts.homeLineup = lineupFor(s, hId); opts.awayLineup = lineupFor(s, aId);
    c.role = 'bench';
  }
  launchMatch(opts);
}

function afterMatch(res, before, simmed) {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  const home = res.homeId === club.id;
  const my = home ? res.hg : res.ag, th = home ? res.ag : res.hg;
  const played = p.ss.ap > before.ap;
  const rt = played ? p.ss.rt - before.rt : 0;
  const g = p.ss.g - before.g, a = p.ss.as - before.as;
  const lines = [];
  if (played) {
    const dt = (rt - 6.5) * 5;
    c.trust = clamp(c.trust + dt, 0, 100);
    lines.push(`Kepercayaan ${dt >= 0 ? '+' : ''}${dt.toFixed(1)}`);
    if (rt >= 7) {
      const k = Math.floor(Math.random() * 6);
      const inc = rnd(0.15, 0.45) * (p.age <= 23 ? 1.2 : 0.8);
      p.a[k] = Math.min(99, p.a[k] + inc);
      lines.push(`+${inc.toFixed(2)} ${(p.pos === 'GK' ? ATTR_GK_LONG : ATTR_FIELD_LONG)[k]}`);
    }
    c.energy = clamp(c.energy - 22, 0, 100);
    c.fame = (c.fame || 0) + Math.max(0, rt - 6) * 2 + g * 3;
  } else { c.trust = clamp(c.trust - 0.5, 0, 100); c.energy = clamp(c.energy - 4, 0, 100); }
  c.morale = clamp(c.morale + (my > th ? 5 : my < th ? -4 : 0) + (played ? (rt - 6.5) * 3 : -1), 0, 100);
  refreshPlayer(p);
  // berita
  if (g >= 3) addNews(s, `HAT-TRICK! ${p.n} menggila`, `${p.n} mencetak ${g} gol saat ${club.name} menghadapi ${s.clubs[home ? res.awayId : res.homeId].name}. Bintang muda ini jadi buah bibir.`, 'karier', club.id);
  else if (g === 2) addNews(s, `Brace ${p.n} warnai laga ${club.name}`, `Dua gol dari ${p.n} membuat namanya makin diperhitungkan.`, 'karier', club.id);
  else if (played && rt >= 8) addNews(s, `${p.n} jadi bintang lapangan`, `Penampilan impresif dengan rating ${rt.toFixed(1)}. Pelatih memuji kerja kerasnya.`, 'karier', club.id);
  else if (played && rt < 5.5) addNews(s, `Laga buruk untuk ${p.n}`, `Rating ${rt.toFixed(1)} jadi catatan. Fans berharap ia segera bangkit.`, 'karier', club.id);
  c.lastMatch = { res: { hg: res.hg, ag: res.ag, homeId: res.homeId, awayId: res.awayId }, rt, g, a, played };
  c.ev = 3;
  saveGame();
  const side = `<h3 style="margin-top:10px">${icon('user', 14)} Penampilanmu</h3>${played ? `<div class="li">${rtBadge(rt)}<div class="nm">${esc(p.n)}<div class="sub">${g} gol · ${a} assist</div></div></div>` : `<div class="small mut">Tidak bermain.</div>`}<div style="margin-top:6px">${lines.map((l) => `<span class="chip" style="margin:2px">${l}</span>`).join('')}</div>`;
  const resFull = { ...res, stats: res.stats, players: res.players };
  show(`<div class="scr">${topBar('Hasil Pertandingan', { back: false, right: `<button class="btn primary" data-act="next">${icon('arrowR', 16)} Lanjut</button>` })}<div class="body">${resultHTML(s, resFull, { side, extra: simmed ? '<div class="small mut">Simulasi</div>' : '' })}${!res.stats ? `<div class="panel">${side}</div>` : ''}</div></div>`, {
    next: () => finishWeek(),
  }, { back: () => finishWeek() });
}

function finishWeek() {
  const s = S(), c = CR();
  c.ev = 0;
  const wasWeek = s.week;
  playWeek(s);
  c.money += c.wage;
  c.energy = clamp(c.energy + 28, 0, 100);
  if (wasWeek < 3) aiTransfers(s, 3);
  if (s.week === MID_BREAK_WEEK) {
    s.phase = 'midbreak';
    aiTransfers(s, 14);
    c.offers = genOffers();
    saveGame();
    return midBreakScreen();
  }
  if (s.week >= s.totalWeeks) { s.phase = 'endseason'; saveGame(); return endSeasonScreen(); }
  saveGame();
  playerHub('home');
}

function finishLeague() {
  const s = S();
  while (s.week < s.totalWeeks) {
    playWeek(s); CR().money += CR().wage;
    if (s.week === MID_BREAK_WEEK) { s.phase = 'midbreak'; aiTransfers(s, 14); CR().offers = genOffers(); saveGame(); return midBreakScreen(); }
  }
  s.phase = 'endseason'; saveGame(); endSeasonScreen();
}

// ---------- tawaran ----------
function perfScore() {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  const ap = p.ss.ap;
  const avg = ap ? avgRating(p) : 6.0;
  const att = POS_GROUP[p.pos] === 'ATT' || p.pos === 'CAM';
  let sc = (avg - 6.5) * 2 + (ap ? ((p.ss.g + p.ss.as * 0.6) / ap) * (att ? 2 : 4) : 0) + (p.ovr - club.rating) / 4 + Math.min(ap, 19) / 19 * 0.4;
  if (ap < 3) sc -= 0.8;
  return sc;
}

function genOffers() {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  const sc = perfScore();
  let n = sc > 1.5 ? 3 : sc > 0.7 ? 2 : sc > 0.1 ? 1 : Math.random() < 0.25 ? 1 : 0;
  const lo = p.ovr - 6 + sc * 2, hi = p.ovr + 3 + Math.max(0, sc) * 3;
  const cands = Object.values(s.clubs).filter((x) => x.id !== club.id && x.rating >= lo && x.rating <= hi);
  const offers = [];
  for (let i = 0; i < n && cands.length; i++) {
    const k = weighted(cands, (x) => 1 + (x.rating > club.rating ? 1.5 : 0) + (x.lg === club.lg ? 0.6 : 0));
    cands.splice(cands.indexOf(k), 1);
    const role = p.ovr >= k.rating ? 'Pemain Inti' : p.ovr >= k.rating - 4 ? 'Rotasi' : 'Cadangan';
    const wage = Math.round(playerWage(p.ovr, p.age, k.lg) * rnd(1.05, 1.6) / 50) * 50;
    offers.push({ club: k.id, role, wage: Math.max(wage, c.wage + 100), years: 2 + Math.floor(Math.random() * 3), fee: Math.round(p.val * rnd(1, 1.35) / 1e4) * 1e4 });
  }
  if (offers.length) addNews(s, `${offers.length} klub mengincar ${p.n}`, `Performa ${p.n} menarik perhatian ${offers.map((o) => s.clubs[o.club].name).join(', ')}.`, 'transfer', offers[0].club);
  return offers;
}

function offersHTML() {
  const s = S(), c = CR();
  if (!c.offers.length) return `<div class="empty">${icon('info', 30)}<br>Belum ada klub yang menawar. Tingkatkan performa & statistikmu!</div>`;
  return c.offers.map((o, i) => { const k = s.clubs[o.club]; const L = s.leagues.find((l) => l.id === k.lg); return `<div class="slot" style="cursor:default">${crest(k, 46)}<div class="grow"><div style="font-weight:900">${esc(k.name)}</div><div class="small mut">${flag(L.nat, 14)} ${esc(L.name)} · Rating ${k.rating} · ${o.role}</div><div class="small">Gaji <b>${money(o.wage)}</b>/pekan · ${o.years} musim · Biaya transfer ${money(o.fee)}</div></div><button class="btn primary sm" data-act="accept" data-i="${i}">Terima</button></div>`; }).join('');
}

function acceptOffer(i) {
  const s = S(), c = CR(), p = ME();
  const o = c.offers[i];
  const from = CLUB(), to = s.clubs[o.club];
  confirmBox('Terima Tawaran?', `Pindah dari <b>${esc(from.name)}</b> ke <b>${esc(to.name)}</b> dengan gaji ${money(o.wage)}/pekan selama ${o.years} musim?`, 'Pindah', () => {
    p.club = to.id; c.clubId = to.id; c.wage = o.wage; p.wage = o.wage; c.years = o.years; c.trust = o.role === 'Pemain Inti' ? 55 : o.role === 'Rotasi' ? 42 : 32;
    const used = new Set(squadOf(s, to.id).filter((x) => x.id !== p.id).map((x) => x.num));
    while (used.has(p.num)) p.num = p.num >= 99 ? 2 : p.num + 1;
    from.budget += o.fee; to.budget = Math.max(0, to.budget - o.fee);
    addNews(s, `RESMI: ${p.n} gabung ${to.name}`, `${to.name} memboyong ${p.n} dari ${from.name} dengan biaya ${money(o.fee)}. Ia dikontrak ${o.years} musim.`, 'transfer', to.id);
    c.offers = [];
    c.morale = clamp(c.morale + 10, 0, 100);
    chime(true);
    if (s.phase === 'midbreak') { s.phase = 'season'; saveGame(); playerHub('home'); toast(`Selamat datang di ${esc(to.name)}!`); }
    else { endSeasonScreen(); }
  });
}

function midBreakScreen() {
  const s = S(), c = CR(), p = ME(), club = CLUB();
  const pos = positionOf(s, club.id);
  show(`<div class="scr">${topBar('Jeda Pertengahan Musim', { back: false, right: `<button class="btn primary" data-act="stay">${icon('check', 16)} Bertahan di ${esc(club.short)}</button>` })}
    <div class="body"><div style="display:grid;grid-template-columns:1fr 1.3fr;gap:10px"><div class="panel col"><h3>${icon('chart', 14)} Paruh Musim Pertama</h3>
      <div class="hdr-card">${crest(club, 44)}<div><div class="ttl">${esc(club.name)}</div><div class="small mut">Posisi klasemen: ${pos}</div></div></div>
      <div class="grid3" style="text-align:center"><div><div class="big-num">${p.ss.ap}</div><div class="small mut">Main</div></div><div><div class="big-num">${p.ss.g}</div><div class="small mut">Gol</div></div><div><div class="big-num">${p.ss.as}</div><div class="small mut">Assist</div></div></div>
      <div class="kv"><span>Rating rata-rata</span><b>${p.ss.ap ? avgRating(p).toFixed(2) : '-'}</b><span>OVR</span><b>${p.ovr}</b><span>Ketertarikan klub</span><b>${interestLabel()}</b></div>
      <div class="small mut">Bursa transfer paruh musim dibuka. Klub AI juga aktif berbelanja, cek Berita.</div></div>
    <div class="panel"><h3>${icon('swap', 14)} Tawaran Masuk</h3><div class="list">${offersHTML()}</div></div></div></div></div>`, {
    stay: () => { s.phase = 'season'; c.offers = []; c.morale = clamp(c.morale + 3, 0, 100); saveGame(); playerHub('home'); },
    accept: (d) => acceptOffer(+d.i),
  }, { back: () => {} });
}

function endSeasonScreen() {
  const s = S(), c = CR(), p = ME();
  if (!s.endSummary) {
    const club = CLUB();
    const pos = positionOf(s, club.id);
    const L = s.leagues.find((l) => l.clubIds.includes(club.id));
    const champ = table(s, L.id)[0].id;
    const ts = topScorers(s, L.id, 1)[0];
    const rec = { y: seasonLabel(s), club: club.name, ap: p.ss.ap, g: p.ss.g, as: p.ss.as, rt: p.ss.ap ? avgRating(p) : 0, ovr: p.ovr };
    const awards = [];
    if (champ === club.id) awards.push(`Juara ${L.name} ${seasonLabel(s)}`);
    if (ts && ts.id === p.id) awards.push(`Top Skor ${L.name} ${seasonLabel(s)}`);
    if (p.ss.ap >= 10 && avgRating(p) >= 7.3) awards.push(`Pemain Terbaik ${club.short} ${seasonLabel(s)}`);
    c.trophies.push(...awards);
    c.history.push(rec);
    c.totals.ap += p.ss.ap; c.totals.g += p.ss.g; c.totals.as += p.ss.as;
    const sum = endSeasonProcess(s);
    // perkembangan musim untuk pemain user
    const gap = clamp((p.pot - p.ovr) / 12, 0, 1.2);
    const grow = p.age <= 21 ? 1.6 : p.age <= 24 ? 1.0 : p.age <= 28 ? 0.3 : p.age <= 31 ? -0.6 : -1.6;
    p.a = p.a.map((v) => clamp(v + grow * (grow > 0 ? gap : 1), 20, 99));
    refreshPlayer(p);
    c.years = Math.max(0, c.years - 1);
    if (c.years === 0) { c.years = 2; c.wage = Math.max(c.wage, Math.round(playerWage(p.ovr, p.age, club.lg) / 50) * 50); p.wage = c.wage; }
    c.offers = genOffers();
    s.endSummary = { pos, champ, rec, awards, champions: sum.champions, topScorer: sum.topScorer, ovr: p.ovr, age: p.age };
    saveGame();
  }
  const E = s.endSummary, club = CLUB();
  show(`<div class="scr">${topBar('Akhir Musim ' + E.rec.y, { back: false, right: `<button class="btn primary" data-act="next">${icon('play', 16)} Musim Baru</button>` })}
    <div class="body"><div style="display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:10px">
      <div class="panel col"><h3>${icon('trophy', 14)} Musimmu</h3><div class="kv"><span>Klub</span><b>${esc(E.rec.club)}</b><span>Posisi akhir</span><b>${E.pos}</b><span>Main / Gol / Assist</span><b>${E.rec.ap} / ${E.rec.g} / ${E.rec.as}</b><span>Rating</span><b>${E.rec.rt ? E.rec.rt.toFixed(2) : '-'}</b><span>OVR baru</span><b>${E.ovr} (usia ${E.age})</b></div>
        ${E.awards.length ? E.awards.map((a) => `<div class="chip acc">${icon('trophy', 12)} ${esc(a)}</div>`).join('') : '<div class="small mut">Tidak ada penghargaan musim ini.</div>'}</div>
      <div class="panel"><h3>${icon('star', 14)} Juara Liga</h3><div class="list">${s.leagues.map((L) => `<div class="li">${crest(s.clubs[E.champions[L.id]], 22)}<div class="nm">${esc(s.clubs[E.champions[L.id]].name)}<div class="sub">${esc(L.name)}</div></div></div>`).join('')}</div></div>
      <div class="panel"><h3>${icon('swap', 14)} Tawaran Klub</h3><div class="list">${offersHTML()}</div><div class="small mut" style="margin-top:6px">Tekan "Musim Baru" untuk bertahan di ${esc(club.name)}.</div></div>
    </div></div></div>`, {
    next: () => newSeason(),
    accept: (d) => acceptOffer(+d.i),
  }, { back: () => {} });
}

function newSeason() {
  const s = S(), c = CR();
  s.year++;
  startSeason(s);
  aiTransfers(s, 22);
  s.phase = 'season';
  s.endSummary = null;
  c.ev = 0; c.offers = []; c.energy = 100;
  addNews(s, `Musim ${seasonLabel(s)} dimulai`, `Babak baru dimulai. Saatnya ${ME().n} membuktikan diri lagi.`, 'umum', c.clubId);
  saveGame();
  playerHub('home');
}

export { CR, ME, CLUB, curEvent, doEvent };
