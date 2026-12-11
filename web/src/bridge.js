// Penghubung ke sisi Android (window.Android). Di browser biasa ada cadangan supaya bisa dites.
const A = window.Android;
export const isAndroid = !!A;

let H = {};
export function setHandlers(h) {
  H = h;
}

window.__dl = {
  onFile: (info) => H.onFile && H.onFile(info),
  onScan: (list) => H.onScan && H.onScan(list),
  onError: (msg) => H.onError && H.onError(msg),
  onCancel: () => H.onCancel && H.onCancel(),
  onResume: () => H.onResume && H.onResume(),
  onRecentChanged: () => H.onRecentChanged && H.onRecentChanged(),
  back: () => (H.back ? H.back() : 'exit'),
};

// ---- cadangan browser (untuk uji coba di komputer)
const memFiles = new Map();
function browserRecents() {
  try {
    return JSON.parse(localStorage.getItem('dl_recent') || '[]');
  } catch (e) {
    return [];
  }
}
function browserAddRecent(info) {
  const list = browserRecents().filter((r) => r.id !== info.recentId);
  list.unshift({ id: info.recentId, name: info.name, size: info.size, mime: info.mime, time: Date.now() });
  localStorage.setItem('dl_recent', JSON.stringify(list.slice(0, 40)));
}
function browserOpen(file, src = 'pick') {
  const id = 'b' + Math.abs(hash(file.name + file.size)).toString(16);
  memFiles.set(id, file);
  const info = { token: null, name: file.name, size: file.size, mime: file.type || '', url: URL.createObjectURL(file), src, recentId: id };
  browserAddRecent(info);
  setTimeout(() => window.__dl.onFile(info), 0);
}
function hash(s) {
  let x = 0;
  for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
  return x;
}

export const bridge = {
  ready() {
    if (!A) return;
    try {
      const s = A.ready();
      if (s) setTimeout(() => window.__dl.onFile(JSON.parse(s)), 0);
    } catch (e) { /* abaikan */ }
  },
  pickFile() {
    if (A) return A.pickFile();
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.onchange = () => inp.files[0] && browserOpen(inp.files[0]);
    inp.click();
  },
  recents() {
    if (A) {
      try {
        return JSON.parse(A.recents());
      } catch (e) {
        return [];
      }
    }
    return browserRecents();
  },
  openRecent(id) {
    if (A) return A.openRecent(id);
    const f = memFiles.get(id);
    if (f) browserOpen(f, 'recent');
    else window.__dl.onError('File ini hanya bisa dibuka lagi di aplikasi Android.');
  },
  removeRecent(id) {
    if (A) return A.removeRecent(id);
    localStorage.setItem('dl_recent', JSON.stringify(browserRecents().filter((r) => r.id !== id)));
  },
  clearRecents() {
    if (A) return A.clearRecents();
    localStorage.removeItem('dl_recent');
  },
  hasAllFiles() {
    return A ? !!A.hasAllFiles() : false;
  },
  requestAllFiles() {
    if (A) A.requestAllFiles();
  },
  scan() {
    if (A) return A.scan();
    setTimeout(() => window.__dl.onScan([]), 0);
  },
  openPath(p) {
    if (A) A.openPath(p);
  },
  share(token) {
    if (A && token) A.share(token);
  },
  openWith(token) {
    if (A && token) A.openWith(token);
  },
  release(token) {
    if (A && token) A.release(token);
  },
  copyText(t) {
    if (A) return A.copyText(t);
    if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {});
  },
  appInfo() {
    if (!A) return { version: 'web' };
    try {
      return JSON.parse(A.appInfo());
    } catch (e) {
      return {};
    }
  },
  exit() {
    if (A) A.exit();
  },
  /** khusus uji coba di browser */
  openFileObject: browserOpen,
};
