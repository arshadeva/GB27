// Pembaca Compound File Binary (format file Office lama: .doc .xls .ppt).

const END = 0xfffffffa;

export function isCFB(u8) {
  return u8.length > 512 && u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0 && u8[4] === 0xa1 && u8[5] === 0xb1 && u8[6] === 0x1a && u8[7] === 0xe1;
}

export function readCFB(u8) {
  if (!isCFB(u8)) throw new Error('Bukan file Office lama (CFB).');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const u32 = (o) => (o + 4 <= u8.length ? dv.getUint32(o, true) : 0xfffffffe);
  const secShift = dv.getUint16(30, true);
  const sec = secShift === 12 ? 4096 : 512;
  const miniSec = 1 << (dv.getUint16(32, true) || 6);
  const numFat = u32(44);
  const dirStart = u32(48);
  const miniCutoff = u32(56) || 4096;
  const miniFatStart = u32(60);
  const difatStart = u32(68);
  const secOff = (s) => (s + 1) * sec;
  const per = sec / 4;

  const fatSecs = [];
  for (let i = 0; i < 109; i++) {
    const v = u32(76 + i * 4);
    if (v < END) fatSecs.push(v);
  }
  let d = difatStart;
  let guard = 0;
  while (d < END && guard++ < 50000 && fatSecs.length < Math.max(numFat, 1) * 2 + 200) {
    const off = secOff(d);
    if (off >= u8.length) break;
    for (let i = 0; i < per - 1; i++) {
      const v = u32(off + i * 4);
      if (v < END) fatSecs.push(v);
    }
    d = u32(off + (per - 1) * 4);
  }
  const fat = new Uint32Array(fatSecs.length * per);
  fatSecs.forEach((s, i) => {
    const off = secOff(s);
    for (let j = 0; j < per; j++) fat[i * per + j] = u32(off + j * 4);
  });

  function chain(start, table) {
    const out = [];
    let s = start;
    const seen = new Set();
    while (s < END && s < table.length && !seen.has(s)) {
      seen.add(s);
      out.push(s);
      s = table[s];
    }
    return out;
  }
  function readChain(start, size) {
    const secs = chain(start, fat);
    const buf = new Uint8Array(secs.length * sec);
    secs.forEach((s, i) => {
      const off = secOff(s);
      if (off < u8.length) buf.set(u8.subarray(off, Math.min(off + sec, u8.length)), i * sec);
    });
    return size != null ? buf.subarray(0, Math.min(size, buf.length)) : buf;
  }

  const dirBuf = readChain(dirStart);
  const entries = [];
  const ddv = new DataView(dirBuf.buffer, dirBuf.byteOffset, dirBuf.byteLength);
  for (let o = 0; o + 128 <= dirBuf.length; o += 128) {
    const nameLen = ddv.getUint16(o + 64, true);
    let name = '';
    for (let j = 0; j < Math.min(31, Math.max(0, nameLen / 2 - 1)); j++) name += String.fromCharCode(ddv.getUint16(o + j * 2, true));
    entries.push({
      name,
      type: dirBuf[o + 66],
      left: ddv.getUint32(o + 68, true),
      right: ddv.getUint32(o + 72, true),
      child: ddv.getUint32(o + 76, true),
      start: ddv.getUint32(o + 116, true),
      size: ddv.getUint32(o + 120, true),
    });
  }
  const root = entries[0] || { start: END, size: 0 };

  let miniStream = null;
  let miniFat = null;
  function ensureMini() {
    if (miniStream) return;
    miniStream = readChain(root.start, root.size);
    const mf = readChain(miniFatStart);
    miniFat = new Uint32Array(mf.length >> 2);
    const mdv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
    for (let i = 0; i < miniFat.length; i++) miniFat[i] = mdv.getUint32(i * 4, true);
  }

  function readEntry(e) {
    if (!e) return null;
    if (e.size < miniCutoff) {
      ensureMini();
      const secs = chain(e.start, miniFat);
      const buf = new Uint8Array(secs.length * miniSec);
      secs.forEach((s, i) => {
        const off = s * miniSec;
        buf.set(miniStream.subarray(off, Math.min(off + miniSec, miniStream.length)), i * miniSec);
      });
      return buf.subarray(0, Math.min(e.size, buf.length));
    }
    return readChain(e.start, e.size);
  }

  /** Anak-anak langsung sebuah storage (pohon merah-hitam: left/right = saudara). */
  function childrenOf(idx) {
    const out = [];
    const e = entries[idx];
    if (!e || e.child >= END) return out;
    const stack = [e.child];
    const seen = new Set();
    while (stack.length) {
      const i = stack.pop();
      if (i >= END || i >= entries.length || seen.has(i)) continue;
      seen.add(i);
      const c = entries[i];
      out.push(c);
      stack.push(c.left, c.right);
    }
    return out;
  }

  const top = childrenOf(0);
  return {
    entries,
    top,
    names: top.map((e) => e.name),
    has(name) {
      const n = name.toLowerCase();
      return top.some((e) => e.name.toLowerCase() === n);
    },
    read(name) {
      const n = name.toLowerCase();
      const e = top.find((x) => x.name.toLowerCase() === n && x.type === 2);
      return e ? readEntry(e) : null;
    },
    readEntry,
    childrenOf: (e) => childrenOf(entries.indexOf(e)),
  };
}
