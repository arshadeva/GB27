// Menu utama (gaya game bola modern), slot data, pengaturan, database.
import { show, G, topBar, tabsHTML, modal, closeModal, confirmBox, toast, crest, ovrBadge, posBadge, flag, natName, newsHTML, money, playerRow } from './ui.js';
import { icon } from '../icons.js';
import { listSlots, deleteSlot, saveSettings } from '../store.js';
import { loadGame, getBaseWorld, newState } from '../app.js';
import { esc, fmtDateShort } from '../util.js';
import { setQuality } from '../gfx/engine.js';
import { setSound } from '../audio.js';
import { DIFF_NAMES } from '../match/match.js';
import { POS_NAME, ATTR_FIELD, ATTR_GK } from '../db.js';
import { seasonLabel } from '../season.js';

let nav = {};
export function registerNav(n) { nav = { ...nav, ...n }; }

const TABS = [['home', 'Beranda', 'home'], ['play', 'Main', 'ball'], ['career', 'Karier', 'trophy'], ['news', 'Berita', 'news'], ['db', 'Database', 'table'], ['set', 'Pengaturan', 'gear']];

function art(kind) {
  // ornamen SVG di latar kartu
  if (kind === 'kick') return `<svg class="bgart" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="rgba(255,255,255,.18)" stroke-width="3"><rect x="20" y="20" width="260" height="160" rx="6"/><line x1="150" y1="20" x2="150" y2="180"/><circle cx="150" cy="100" r="34"/><rect x="20" y="60" width="40" height="80"/><rect x="240" y="60" width="40" height="80"/></g><circle cx="215" cy="70" r="26" fill="rgba(255,255,255,.9)"/><path d="M215 52l10 7-4 12h-12l-4-12z" fill="#0a0f20"/></svg>`;
  if (kind === 'player') return `<svg class="bgart" viewBox="0 0 200 200" preserveAspectRatio="xMaxYMid slice"><g fill="rgba(255,255,255,.2)"><circle cx="150" cy="50" r="18"/><path d="M120 80h60l10 60h-20l-5 50h-30l-5-50h-20z"/></g></svg>`;
  if (kind === 'mgr') return `<svg class="bgart" viewBox="0 0 200 200" preserveAspectRatio="xMaxYMid slice"><g fill="none" stroke="rgba(255,255,255,.25)" stroke-width="4"><rect x="110" y="40" width="70" height="100" rx="6"/><path d="M125 65h40M125 85h40M125 105h25"/></g></svg>`;
  if (kind === 'coach') return `<svg class="bgart" viewBox="0 0 200 200" preserveAspectRatio="xMaxYMid slice"><g fill="none" stroke="rgba(255,255,255,.25)" stroke-width="5"><circle cx="140" cy="100" r="30"/><path d="M165 80l25-20v18l-18 12"/></g></svg>`;
  return '';
}

export function homeScreen(tab = 'home') {
  const right = `<span class="chip">${icon('globe', 14)} ${seasonLabelSafe()}</span>`;
  const body = {
    home: homeBody, play: playBody, career: careerBody, news: newsBody, db: dbBody, set: setBody,
  }[tab]();
  show(`<div class="scr">${topBar('', { logo: true, back: false, tabs: tabsHTML(TABS, tab), right })}<div class="body" id="hb">${body}</div></div>`, {
    tab: (d) => homeScreen(d.k),
    kick: () => nav.kickoff(),
    pcareer: () => startNew('player'),
    mcareer: () => startNew('manager'),
    ccareer: () => startNew('coach'),
    load: () => slotsScreen('load'),
    cont: () => continueLast(),
    news: () => homeScreen('news'),
    newdata: () => slotsScreen('new'),
    dbLeague: (d) => { dbState.lg = d.k; dbState.club = null; homeScreen('db'); },
    dbClub: (d) => { dbState.club = d.k; homeScreen('db'); },
    dbPlayer: (d) => playerCard(+d.k),
    set: (d) => changeSetting(d.k, d.v),
    help: () => helpModal(),
  }, { back: () => { if (tab !== 'home') homeScreen('home'); else confirmBox('Keluar Game', 'Yakin mau keluar dari GB27?', 'Keluar', () => { if (window.AndroidSave && window.AndroidSave.exit) window.AndroidSave.exit(); }); } });
}

function seasonLabelSafe() { return G.state ? 'Musim ' + seasonLabel(G.state) : 'Musim 2026/27'; }

function homeBody() {
  const slots = listSlots();
  const last = G.settings.lastSlot >= 0 ? slots[G.settings.lastSlot] : null;
  return `<div class="home">
    <div class="tile big t-kick" data-act="kick">${art('kick')}<div class="glow"></div><div class="tt">Kick Off</div><div class="ts">Main langsung · pilih tim & tingkat kesulitan</div></div>
    <div class="tile t-player" data-act="pcareer">${art('player')}<div class="ti">${icon('boot', 26)}</div><div class="tt">Karier<br>Pemain</div><div class="ts">Buat pemainmu, mulai dari klub terkecil</div></div>
    <div class="tile t-mgr" data-act="mcareer">${art('mgr')}<div class="ti">${icon('suit', 26)}</div><div class="tt">Karier<br>Manajer</div><div class="ts">Transfer, skuad, taktik, keuangan</div></div>
    <div class="tile ${last ? 't-player' : 't-load'}" data-act="${last ? 'cont' : 'load'}" style="${last ? 'background:linear-gradient(135deg,#c6ff00,#1fd17c);color:#0a0f20' : ''}"><div class="ti">${icon(last ? 'play' : 'folder', 26)}</div><div class="tt" style="${last ? 'color:#0a0f20;text-shadow:none' : ''}">${last ? 'Lanjutkan' : 'Muat Data'}</div><div class="ts" style="${last ? 'color:#0a0f20' : ''}">${last ? esc(last.name || '') + ' · ' + esc(last.club || '') : 'Lanjutkan permainan tersimpan'}</div></div>
    <div class="tile t-coach" data-act="ccareer">${art('coach')}<div class="ti">${icon('whistle', 26)}</div><div class="tt">Karier<br>Pelatih</div><div class="ts">Mulai dari bawah, raih tawaran kerja</div></div>
  </div>`;
}

function playBody() {
  return `<div class="grid2">
    <div class="tile t-kick" data-act="kick" style="min-height:150px">${art('kick')}<div class="tt">Kick Off</div><div class="ts">Laga persahabatan bebas · 7 liga · 126 klub</div></div>
    <div class="panel"><h3>${icon('info', 14)} Cara Main</h3><div class="small mut" style="line-height:1.6">
      <b style="color:var(--txt)">Joystick kiri</b> untuk bergerak.<br>
      <b style="color:var(--txt)">Umpan</b> mengoper ke arah joystick · <b style="color:var(--txt)">Terobosan</b> umpan ke depan ruang kosong.<br>
      <b style="color:var(--txt)">Tembak</b>: tahan untuk mengisi tenaga, lepas untuk menembak.<br>
      Saat bertahan: <b style="color:var(--txt)">Ganti</b> pemain, <b style="color:var(--txt)">Tekel</b>, <b style="color:var(--txt)">Sprint + Tekel</b> = sliding.</div>
      <button class="btn sm" style="margin-top:8px" data-act="help">${icon('info', 14)} Selengkapnya</button></div>
  </div>`;
}

function careerBody() {
  return `<div class="grid3" style="margin-bottom:10px">
    <div class="tile t-player" data-act="pcareer" style="min-height:120px">${art('player')}<div class="tt">Karier Pemain</div><div class="ts">Buat pemain: negara, posisi, kaki, tinggi, rambut, wajah, selebrasi</div></div>
    <div class="tile t-mgr" data-act="mcareer" style="min-height:120px">${art('mgr')}<div class="tt">Karier Manajer</div><div class="ts">Pilih klub mana saja, kontrol penuh</div></div>
    <div class="tile t-coach" data-act="ccareer" style="min-height:120px">${art('coach')}<div class="tt">Karier Pelatih</div><div class="ts">Pelatih baru di klub terkecil</div></div>
  </div>
  <div class="grid2"><button class="btn" data-act="load">${icon('folder', 18)} Muat Data</button><button class="btn" data-act="newdata">${icon('plus', 18)} Data Baru</button></div>`;
}

function newsBody() {
  if (!G.state) return `<div class="panel"><div class="empty">${icon('news', 40)}<br><br>Berita muncul setelah kamu memulai atau memuat karier.<br>Transfer, hasil laga, top skor, dan kabar tentang kariermu akan tampil di sini.</div></div>`;
  return `<div class="list">${newsHTML(G.state, G.state.news, 60)}</div>`;
}

const dbState = { lg: 'ENG', club: null };
function dbBody() {
  const W = G.state || getBaseWorld();
  const lgs = W.leagues.map((l) => `<button class="opt ${l.id === dbState.lg ? 'on' : ''}" data-act="dbLeague" data-k="${l.id}">${flag(l.nat, 16)} ${esc(l.name)}</button>`).join('');
  const L = W.leagues.find((l) => l.id === dbState.lg);
  let right = '';
  if (dbState.club) {
    const club = W.clubs[dbState.club];
    const sq = W.players.filter((p) => p.club === club.id).sort((a, b) => b.ovr - a.ovr);
    right = `<div class="panel"><div class="hdr-card" style="margin-bottom:8px">${crest(club, 44)}<div><div class="ttl" style="font-size:16px">${esc(club.name)}</div><div class="small mut">${esc(club.stadium)} · Rating ${club.rating} · Dana ${money(club.budget)}</div></div></div>
      <div class="list">${sq.map((p) => playerRow(p, null, `<span class="small mut">${money(p.val)}</span>`, 'dbPlayer', `data-k="${p.id}"`)).join('')}</div></div>`;
  } else right = `<div class="panel"><div class="empty">Pilih klub untuk melihat skuad.</div></div>`;
  return `<div class="opts" style="margin-bottom:10px">${lgs}</div>
    <div class="split" style="height:auto"><div class="panel"><div class="list">${L.clubIds.map((id) => { const c = W.clubs[id]; return `<div class="li ${id === dbState.club ? 'on' : ''}" data-act="dbClub" data-k="${id}">${crest(c, 26)}<div class="nm">${esc(c.name)}<div class="sub">${esc(c.stadium)}</div></div>${ovrBadge(c.rating)}</div>`; }).join('')}</div></div>${right}</div>`;
}

export function playerCard(id, extraBtns = [], h = {}) {
  const W = G.state || getBaseWorld();
  const p = W.players[id];
  const club = p.club ? W.clubs[p.club] : null;
  const names = p.pos === 'GK' ? ATTR_GK : ATTR_FIELD;
  const attrs = p.a.map((v, i) => `<div class="stat"><span>${names[i]}</span><b>${Math.round(v)}</b><div class="bar"><i style="width:${v}%;background:${v >= 80 ? '#1fd17c' : v >= 65 ? '#c6ff00' : v >= 50 ? '#ffd23f' : '#ff5e57'}"></i></div></div>`).join('');
  modal(esc(p.n), `<div class="grid2"><div class="col">
    <div class="hdr-card">${ovrBadge(p.ovr)}<div><div class="ttl">${esc(p.n)}</div><div class="small mut">${flag(p.nat, 16)} ${natName(p.nat)} · ${p.age} th · ${POS_NAME[p.pos]}</div></div></div>
    <div class="kv"><span>Klub</span><b>${club ? esc(club.name) : 'Pensiun'}</b><span>Nomor</span><b>${p.num}</b><span>Kaki</span><b>${p.foot === 'L' ? 'Kiri' : 'Kanan'}</b><span>Tinggi / Berat</span><b>${p.h} cm / ${p.w} kg</b><span>Potensi</span><b>${p.pot}</b><span>Nilai</span><b>${money(p.val)}</b><span>Gaji</span><b>${money(p.wage)}/pekan</b></div>
    <div class="kv"><span>Main musim ini</span><b>${p.ss.ap}</b><span>Gol / Assist</span><b>${p.ss.g} / ${p.ss.as}</b><span>Rating rata-rata</span><b>${p.ss.ap ? (p.ss.rt / p.ss.ap).toFixed(2) : '-'}</b></div>
  </div><div class="col">${attrs}</div></div>`, extraBtns, h, { wide: true });
}

function settingsHTML() {
  const s = G.settings;
  const row = (k, label, opts, cur) => `<div class="field"><label>${label}</label><div class="opts">${opts.map(([v, l]) => `<button class="opt ${String(cur) === String(v) ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  return `<div class="grid2"><div class="panel col">
    <h3>${icon('eye', 14)} Grafis</h3>
    ${row('quality', 'Kualitas Grafis', [[0, 'Rendah (HP kentang)'], [1, 'Sedang'], [2, 'Tinggi']], s.quality)}
    ${row('fps', 'Batas FPS', [[30, '30 FPS (hemat)'], [60, '60 FPS (mulus)']], s.fps)}
    ${row('camera', 'Kamera Pertandingan', [['broadcast', 'Siaran'], ['close', 'Dekat']], s.camera)}
    ${row('careerCam', 'Kamera Karier Pemain', [['pov', 'POV (mata pemain)'], ['broadcast', 'Siaran'], ['close', 'Dekat']], s.careerCam || 'pov')}
  </div><div class="panel col">
    <h3>${icon('ball', 14)} Permainan</h3>
    ${row('difficulty', 'Tingkat Kesulitan', DIFF_NAMES.map((n, i) => [i, n]), s.difficulty)}
    ${row('halfMinutes', 'Durasi per Babak', [[2, '2 mnt'], [3, '3 mnt'], [4, '4 mnt'], [5, '5 mnt'], [7, '7 mnt']], s.halfMinutes)}
    ${row('sound', 'Suara', [[1, 'Nyala'], [0, 'Mati']], s.sound ? 1 : 0)}
    ${row('btnSize', 'Ukuran Tombol', [[0.85, 'Kecil'], [1, 'Normal'], [1.15, 'Besar']], s.btnSize)}
  </div></div>`;
}
function setBody() { return settingsHTML(); }

function changeSetting(k, v) {
  const s = G.settings;
  if (k === 'camera' || k === 'careerCam') s[k] = v;
  else if (k === 'sound') { s.sound = v === '1'; setSound(s.sound); }
  else s[k] = +v;
  saveSettings(s);
  if (k === 'quality' || k === 'fps') setQuality(s.quality, s.fps);
  const hb = document.getElementById('hb');
  if (hb) hb.innerHTML = settingsHTML();
  else if (document.querySelector('#modal .mbody')) document.querySelector('#modal .mbody').innerHTML = settingsHTML();
}
export function settingsModal() {
  modal('Pengaturan', settingsHTML(), [{ label: 'Tutup', act: '_close', cls: 'primary' }], { set: (d) => changeSetting(d.k, d.v) }, { wide: true, icon: 'gear' });
}

function helpModal() {
  modal('Panduan', `<div class="small" style="line-height:1.7">
  <b>KONTROL PERTANDINGAN</b><br>
  • Joystick kiri: gerak. Tombol <b>Sprint</b>: lari cepat (tahan).<br>
  • <b>Umpan</b>: operan datar ke arah joystick. <b>Terobosan</b>: umpan ke ruang di depan rekan.<br>
  • <b>Tembak</b>: tahan untuk mengisi tenaga, lepas untuk menembak. Arahkan joystick atas/bawah untuk memilih sudut.<br>
  • Bertahan: <b>Ganti</b> pemain terdekat bola, <b>Tekel</b> merebut bola, Sprint + Tekel dari jarak 2–4 m = <b>sliding</b>, <b>Tekan</b> = rekan ikut menekan.<br><br>
  <b>KARIER PEMAIN</b><br>
  • Kamu mengontrol pemainmu sendiri. Saat rekan pegang bola, tekan <b>Minta Bola</b> atau <b>Minta Terobosan</b>.<br>
  • Di luar jadwal, jalan-jalan di kota: makan, gym, barbershop, beli mobil, dll.<br>
  • Jeda pertengahan musim & akhir musim: klub lain bisa menawar tergantung performamu. Kamu bebas bertahan.<br><br>
  <b>DATA</b><br>• Tersimpan otomatis di HP tanpa login (3 slot). Bisa muat, hapus, dan buat data baru.</div>`, [{ label: 'Oke', act: '_close', cls: 'primary' }], {}, { icon: 'info' });
}

// ---- slot ----
export function slotsScreen(purpose, mode) {
  const slots = listSlots();
  const MODE = { player: 'Karier Pemain', manager: 'Karier Manajer', coach: 'Karier Pelatih' };
  const rows = slots.map((m, i) => `<div class="slot" data-act="pick" data-i="${i}"><div class="n">${i + 1}</div>
    ${m ? `${m.clubId && G.state && G.state.clubs[m.clubId] ? crest(G.state.clubs[m.clubId], 40) : icon('save', 34)}<div class="grow"><div style="font-weight:800">${esc(m.name || '-')} ${m.ovr ? `<span class="pill c">OVR ${m.ovr}</span>` : ''}</div><div class="small mut">${MODE[m.mode] || ''} · ${esc(m.club || '')} · Musim ${m.season} · Pekan ${m.week}</div><div class="small mut">Disimpan ${fmtDateShort(new Date(m.savedAt || Date.now()))}</div></div>
      ${purpose === 'load' ? `<div class="iconbtn" data-act="del" data-i="${i}">${icon('trash', 18)}</div>` : ''}`
    : `<div class="grow mut" style="font-weight:700">Slot kosong</div>`}</div>`).join('');
  show(`<div class="scr">${topBar(purpose === 'load' ? 'Muat Data' : 'Data Baru · Pilih Slot')}<div class="body"><div class="list" style="gap:10px;max-width:720px;margin:0 auto">${rows}</div>
    <p class="small mut" style="text-align:center">Data tersimpan di HP tanpa login. ${purpose === 'new' ? 'Pilih slot untuk ' + (MODE[mode] || 'karier baru') + '.' : ''}</p></div></div>`, {
    back: () => homeScreen('home'),
    del: (d, el, e) => { e.stopPropagation(); confirmBox('Hapus Data', `Hapus data di slot ${+d.i + 1}? Tidak bisa dibatalkan.`, 'Hapus', () => { deleteSlot(+d.i); if (G.settings.lastSlot === +d.i) { G.settings.lastSlot = -1; saveSettings(G.settings); } slotsScreen(purpose, mode); }, true); },
    pick: (d) => {
      const i = +d.i;
      if (purpose === 'load') {
        if (!slots[i]) { toast('Slot kosong'); return; }
        const s = loadGame(i);
        if (!s) { toast('Data rusak / tidak bisa dimuat'); return; }
        toast('Data dimuat');
        nav.openCareer();
      } else {
        const go = () => { if (!mode) chooseMode(i); else nav.newCareer(mode, i); };
        if (slots[i]) confirmBox('Timpa Data?', `Slot ${i + 1} sudah berisi data (${esc(slots[i].name || '')}). Timpa dengan data baru?`, 'Timpa', go, true);
        else go();
      }
    },
  }, { back: () => homeScreen('home') });
}

function chooseMode(slot) {
  modal('Pilih Mode', `<div class="grid3">
    <div class="tile t-player" data-act="m" data-k="player" style="min-height:120px"><div class="tt">Karier Pemain</div></div>
    <div class="tile t-mgr" data-act="m" data-k="manager" style="min-height:120px"><div class="tt">Karier Manajer</div></div>
    <div class="tile t-coach" data-act="m" data-k="coach" style="min-height:120px"><div class="tt">Karier Pelatih</div></div></div>`, [], { m: (d) => { closeModal(); nav.newCareer(d.k, slot); } }, { wide: true });
}

function startNew(mode) { slotsScreen('new', mode); }

function continueLast() {
  const i = G.settings.lastSlot;
  if (i < 0) return slotsScreen('load');
  if (G.state && G.slot === i) { nav.openCareer(); return; }
  const s = loadGame(i);
  if (!s) { toast('Data tidak ditemukan'); G.settings.lastSlot = -1; saveSettings(G.settings); homeScreen('home'); return; }
  nav.openCareer();
}

export { newState };
