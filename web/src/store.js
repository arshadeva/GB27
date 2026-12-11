// Penyimpanan data tanpa login: memakai jembatan Android (file internal) bila ada, kalau tidak localStorage.
const bridge = () => (typeof window !== 'undefined' && window.AndroidSave ? window.AndroidSave : null);

export function saveKey(key, value) {
  const s = JSON.stringify(value);
  try {
    const b = bridge();
    if (b) b.save(key, s);
    else localStorage.setItem('gb27_' + key, s);
    return true;
  } catch (e) {
    console.warn('save gagal', e);
    return false;
  }
}

export function loadKey(key) {
  try {
    const b = bridge();
    const s = b ? b.load(key) : localStorage.getItem('gb27_' + key);
    if (!s) return null;
    return JSON.parse(s);
  } catch (e) {
    console.warn('load gagal', e);
    return null;
  }
}

export function removeKey(key) {
  try {
    const b = bridge();
    if (b) b.remove(key);
    else localStorage.removeItem('gb27_' + key);
  } catch (e) { /* abaikan */ }
}

export const SLOT_COUNT = 3;

export function listSlots() {
  const out = [];
  for (let i = 0; i < SLOT_COUNT; i++) out.push(loadKey('meta_' + i));
  return out;
}
export function saveSlot(i, state, meta) {
  const ok = saveKey('slot_' + i, state);
  if (ok) saveKey('meta_' + i, { ...meta, savedAt: Date.now() });
  return ok;
}
export function loadSlot(i) { return loadKey('slot_' + i); }
export function deleteSlot(i) { removeKey('slot_' + i); removeKey('meta_' + i); }

const DEFAULT_SETTINGS = {
  quality: 1, // 0 rendah, 1 sedang, 2 tinggi
  fps: 30,
  sound: true,
  difficulty: 1,
  halfMinutes: 3,
  camera: 'broadcast',
  careerCam: 'pov',
  btnSize: 1,
  lastSlot: -1,
};
export function loadSettings() { return { ...DEFAULT_SETTINGS, ...(loadKey('settings') || {}) }; }
export function saveSettings(s) { saveKey('settings', s); }
