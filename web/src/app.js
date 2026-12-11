// State permainan global, simpan/muat.
import { buildWorld } from './db.js';
import { startSeason, seasonLabel, addNews } from './season.js';
import { G } from './ui/ui.js';
import { saveSlot, loadSlot, saveSettings } from './store.js';

let baseWorld = null;
export function getBaseWorld() {
  if (!baseWorld) baseWorld = buildWorld(2026);
  return baseWorld;
}

export function newState(mode) {
  const w = buildWorld(2026);
  const state = { v: 1, mode, year: 2026, week: 0, phase: 'season', news: [], clubs: w.clubs, leagues: w.leagues, players: w.players, created: Date.now() };
  startSeason(state);
  addNews(state, 'Musim baru dimulai!', `Musim ${seasonLabel(state)} resmi bergulir. Tujuh liga, ${Object.keys(state.clubs).length} klub, dan ribuan pemain siap bertarung.`, 'umum');
  return state;
}

export function slotMeta(state) {
  const m = { mode: state.mode, season: seasonLabel(state), week: state.week + 1 };
  if (state.mode === 'player' && state.career) {
    const p = state.players[state.career.pid];
    m.name = p.n; m.club = state.clubs[p.club].name; m.ovr = p.ovr; m.clubId = p.club;
  } else if (state.mgr) {
    m.name = state.mgr.name; m.club = state.clubs[state.mgr.clubId].name; m.clubId = state.mgr.clubId;
  }
  return m;
}

export function saveGame(silent) {
  if (!G.state || G.slot < 0) return false;
  const ok = saveSlot(G.slot, G.state, slotMeta(G.state));
  G.settings.lastSlot = G.slot;
  saveSettings(G.settings);
  return ok;
}

export function loadGame(i) {
  const s = loadSlot(i);
  if (!s || !s.players) return null;
  G.state = s; G.slot = i;
  G.settings.lastSlot = i; saveSettings(G.settings);
  return s;
}

export function P(id) { return G.state.players[id]; }
export function C(id) { return G.state.clubs[id]; }
