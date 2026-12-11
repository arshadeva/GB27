// Membaca daftar nama file di dalam ZIP (tanpa ekstrak) untuk mengenali jenis dokumen.

export function isZip(u8) {
  return u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b && (u8[2] === 3 || u8[2] === 5 || u8[2] === 7) ;
}

export function zipEntries(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) {
    if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 5 && u8[i + 3] === 6) { eocd = i; break; }
  }
  const dec = new TextDecoder('utf-8');
  if (eocd >= 0) {
    let n = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    if (off === 0xffffffff || off >= u8.length) off = -1;
    if (off >= 0) {
      for (let k = 0; k < n && off + 46 <= u8.length; k++) {
        if (dv.getUint32(off, true) !== 0x02014b50) break;
        const method = dv.getUint16(off + 10, true);
        const csize = dv.getUint32(off + 20, true);
        const usize = dv.getUint32(off + 24, true);
        const nl = dv.getUint16(off + 28, true);
        const xl = dv.getUint16(off + 30, true);
        const cl = dv.getUint16(off + 32, true);
        const lho = dv.getUint32(off + 42, true);
        const name = dec.decode(u8.subarray(off + 46, off + 46 + nl));
        out.push({ name, method, csize, usize, lho });
        off += 46 + nl + xl + cl;
      }
      if (out.length) return out;
    }
  }
  // cadangan: pindai header lokal
  let off = 0;
  while (off + 30 <= u8.length && out.length < 5000) {
    if (dv.getUint32(off, true) !== 0x04034b50) {
      const nx = indexOfSig(u8, off + 1);
      if (nx < 0) break;
      off = nx;
      continue;
    }
    const method = dv.getUint16(off + 8, true);
    const csize = dv.getUint32(off + 18, true);
    const nl = dv.getUint16(off + 26, true);
    const xl = dv.getUint16(off + 28, true);
    const name = dec.decode(u8.subarray(off + 30, off + 30 + nl));
    out.push({ name, method, csize, usize: dv.getUint32(off + 22, true), lho: off });
    off += 30 + nl + xl + (csize > 0 ? csize : 1);
  }
  return out;
}

function indexOfSig(u8, from) {
  for (let i = from; i + 4 <= u8.length; i++) if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 3 && u8[i + 3] === 4) return i;
  return -1;
}

/** Isi file yang disimpan tanpa kompresi (mis. "mimetype" pada ODF/EPUB). */
export function storedContent(u8, entry) {
  if (!entry || entry.method !== 0) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const o = entry.lho;
  if (o + 30 > u8.length || dv.getUint32(o, true) !== 0x04034b50) return null;
  const nl = dv.getUint16(o + 26, true);
  const xl = dv.getUint16(o + 28, true);
  const start = o + 30 + nl + xl;
  return u8.subarray(start, start + (entry.csize || entry.usize));
}
