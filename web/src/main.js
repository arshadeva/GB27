// Titik masuk aplikasi GB27.
import { initEngine, engine } from './gfx/engine.js';
import { loadSettings } from './store.js';
import { G, onBack, toast } from './ui/ui.js';
import { homeScreen, registerNav } from './ui/menu.js';
import { kickoffScreen } from './ui/kickoff.js';
import { setSound, unlockAudio } from './audio.js';
import { openCareer, newCareer, playerHub } from './ui/career.js';
import { openWorld } from './world/world.js';

window.__reportError = (e) => { console.error('GB27 error', e); };
window.addEventListener('error', (e) => { console.error('GB27 window error', e.message); });

function boot() {
  G.settings = loadSettings();
  setSound(G.settings.sound);
  initEngine(document.getElementById('gl'), G.settings);
  registerNav({ kickoff: kickoffScreen, openCareer, newCareer });
  window.__gs = () => G.state;
  window.__engine = engine;
  window.__nav = { home: () => homeScreen('home'), openCareer, newCareer, world: openWorld, hub: playerHub };
  homeScreen('home');
  const b = document.getElementById('boot');
  b.classList.add('hide');
  setTimeout(() => b.remove(), 500);
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  // tombol kembali Android
  window.__onBack = () => {
    if (!onBack()) return 'exit';
    return 'handled';
  };
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

export { toast };
