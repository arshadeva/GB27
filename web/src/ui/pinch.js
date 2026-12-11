// Gerakan cubit (pinch) untuk memperbesar dan ketuk dua kali.
export function attachPinch(el, { preview, commit, doubleTap }) {
  let start = null;
  let lastTap = 0;
  let lastTapPos = null;
  let moved = false;

  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => {
    const r = el.getBoundingClientRect();
    return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top };
  };

  el.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      start = { d: dist(e.touches), c: mid(e.touches), ratio: 1 };
      e.preventDefault();
    } else if (e.touches.length === 1) {
      moved = false;
    }
  }, { passive: false });

  el.addEventListener('touchmove', (e) => {
    if (start && e.touches.length === 2) {
      e.preventDefault();
      const d = dist(e.touches);
      start.ratio = d / start.d;
      preview(start.ratio, start.c.x, start.c.y);
    } else {
      moved = true;
    }
  }, { passive: false });

  const end = (e) => {
    if (start && e.touches.length < 2) {
      const s = start;
      start = null;
      if (Math.abs(s.ratio - 1) > 0.02) commit(s.ratio, s.c.x, s.c.y);
      else preview(1, s.c.x, s.c.y);
      lastTap = 0;
      return;
    }
    if (doubleTap && e.changedTouches.length === 1 && e.touches.length === 0 && !moved) {
      const t = e.changedTouches[0];
      const now = Date.now();
      const r = el.getBoundingClientRect();
      const pos = { x: t.clientX - r.left, y: t.clientY - r.top };
      if (now - lastTap < 320 && lastTapPos && Math.hypot(pos.x - lastTapPos.x, pos.y - lastTapPos.y) < 40) {
        lastTap = 0;
        doubleTap(pos.x, pos.y);
      } else {
        lastTap = now;
        lastTapPos = pos;
      }
    }
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);

  // Ctrl + roda mouse (untuk uji di komputer)
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    commit(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
}
