// Pencarian teks di dalam dokumen HTML: menandai semua hasil dengan <mark>.
export function domSearch(root) {
  let hits = [];
  let idx = -1;

  function clear() {
    const marks = root.querySelectorAll('mark.dl-hit');
    const parents = new Set();
    marks.forEach((m) => {
      const p = m.parentNode;
      if (!p) return;
      p.replaceChild(document.createTextNode(m.textContent), m);
      parents.add(p);
    });
    parents.forEach((p) => p.normalize());
    hits = [];
    idx = -1;
  }

  function state() {
    return { index: idx + 1, total: hits.length };
  }

  function focus() {
    hits.forEach((m) => m.classList.remove('cur'));
    const m = hits[idx];
    if (m) {
      m.classList.add('cur');
      m.scrollIntoView({ block: 'center', inline: 'center' });
    }
  }

  function run(q) {
    clear();
    if (!q) return state();
    const ql = q.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentNode;
        if (!n.nodeValue || !p || p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      const t = n.nodeValue;
      const tl = t.toLowerCase();
      let i = tl.indexOf(ql);
      if (i < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (i >= 0) {
        if (i > last) frag.appendChild(document.createTextNode(t.slice(last, i)));
        const m = document.createElement('mark');
        m.className = 'dl-hit';
        m.textContent = t.slice(i, i + q.length);
        frag.appendChild(m);
        hits.push(m);
        last = i + q.length;
        i = tl.indexOf(ql, last);
      }
      if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
      n.parentNode.replaceChild(frag, n);
      if (hits.length > 20000) break;
    }
    idx = hits.length ? 0 : -1;
    focus();
    return state();
  }

  function next(dir = 1) {
    if (!hits.length) return state();
    idx = (idx + dir + hits.length) % hits.length;
    focus();
    return state();
  }

  return { run, next, clear, state };
}
