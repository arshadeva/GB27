// Ambil gambar bitmap yang tersimpan di dalam EMF/WMF (gambar vektor Windows), supaya tetap bisa tampil.

export function dibToBmp(u8, off, len) {
  if (off < 0 || off + 40 > u8.length) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hs = dv.getUint32(off, true);
  if (hs !== 40 && hs !== 12 && hs !== 108 && hs !== 124 && hs !== 56 && hs !== 64) return null;
  if (hs === 12) {
    const bits = dv.getUint16(off + 10, true);
    const pal = bits <= 8 ? (1 << bits) * 3 : 0;
    return wrapBmp(u8.subarray(off, Math.min(u8.length, off + len)), 14 + hs + pal);
  }
  const bits = dv.getUint16(off + 14, true);
  const comp = dv.getUint32(off + 16, true);
  const imgSize = dv.getUint32(off + 20, true);
  let used = dv.getUint32(off + 32, true);
  if (comp === 4 || comp === 5) {
    // JPEG/PNG langsung di dalam DIB
    const start = off + hs + used * 4;
    const data = u8.subarray(start, Math.min(u8.length, start + (imgSize || len)));
    return { u8: data, mime: comp === 4 ? 'image/jpeg' : 'image/png' };
  }
  if (!used && bits <= 8) used = 1 << bits;
  const masks = comp === 3 && hs === 40 ? 12 : 0;
  return wrapBmp(u8.subarray(off, Math.min(u8.length, off + len)), 14 + hs + masks + used * 4);
}

function wrapBmp(dib, pixOff) {
  const out = new Uint8Array(14 + dib.length);
  const dv = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d;
  dv.setUint32(2, out.length, true);
  dv.setUint32(10, pixOff, true);
  out.set(dib, 14);
  return { u8: out, mime: 'image/bmp' };
}

function findEmfPlusImage(u8, dv) {
  // gambar EMF+ (PNG/JPEG terkompresi) di dalam record komentar, bisa terpecah beberapa record
  let pos = 0;
  let best = null;
  let acc = null, accTotal = 0;
  let guard = 0;
  while (pos + 8 <= u8.length && guard++ < 200000) {
    const type = dv.getUint32(pos, true);
    const size = dv.getUint32(pos + 4, true);
    if (size < 8 || pos + size > u8.length) break;
    if (type === 70 && size >= 16 && dv.getUint32(pos + 12, true) === 0x2b464d45) {
      const dataLen = dv.getUint32(pos + 8, true);
      let p = pos + 16;
      const end = Math.min(pos + 12 + dataLen, pos + size);
      while (p + 12 <= end) {
        const rt = dv.getUint16(p, true), fl = dv.getUint16(p + 2, true), rs = dv.getUint32(p + 4, true), ds = dv.getUint32(p + 8, true);
        if (rs < 12) break;
        if (rt === 0x4008 && ((fl >> 8) & 0x7f) === 5) {
          if (fl & 0x8000) {
            const total = dv.getUint32(p + 12, true);
            if (!acc || accTotal !== total) { acc = []; accTotal = total; }
            acc.push(u8.subarray(p + 16, p + 12 + ds));
            const got = acc.reduce((a, b) => a + b.length, 0);
            if (got >= total) { best = pickImg(concat(acc), best); acc = null; }
          } else best = pickImg(u8.subarray(p + 12, p + 12 + ds), best);
        }
        p += rs;
      }
    }
    pos += size;
    if (type === 14) break;
  }
  return best;
}
function concat(arr) {
  const n = arr.reduce((a, b) => a + b.length, 0);
  const o = new Uint8Array(n);
  let k = 0;
  for (const a of arr) { o.set(a, k); k += a.length; }
  return o;
}
function pickImg(obj, best) {
  // EmfPlusImage: Version(4) Type(4) [Bitmap: Width Height Stride PixelFormat Type(4) data]
  if (obj.length < 28) return best;
  const dv = new DataView(obj.buffer, obj.byteOffset, obj.byteLength);
  if (dv.getUint32(4, true) !== 1 || dv.getUint32(24, true) !== 1) return best;
  const data = obj.subarray(28);
  let mime = null;
  if (data[0] === 0x89 && data[1] === 0x50) mime = 'image/png';
  else if (data[0] === 0xff && data[1] === 0xd8) mime = 'image/jpeg';
  else if (data[0] === 0x47 && data[1] === 0x49) mime = 'image/gif';
  else if (data[0] === 0x42 && data[1] === 0x4d) mime = 'image/bmp';
  if (!mime) return best;
  return !best || data.length > best.u8.length ? { u8: data, mime } : best;
}

/** EMF atau WMF -> {u8, mime} gambar bitmap terbesar di dalamnya, atau null. */
export function metafileToImage(u8) {
  if (!u8 || u8.length < 64) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let best = null;
  const consider = (r) => { if (r && (!best || r.u8.length > best.u8.length)) best = r; };
  if (dv.getUint32(0, true) === 1 && dv.getUint32(40, true) === 0x464d4520) {
    // EMF
    const plus = findEmfPlusImage(u8, dv);
    if (plus) consider(plus);
    let pos = 0, guard = 0;
    while (pos + 8 <= u8.length && guard++ < 500000) {
      const type = dv.getUint32(pos, true), size = dv.getUint32(pos + 4, true);
      if (size < 8 || pos + size > u8.length) break;
      let ob = -1;
      if (type === 81 || type === 80) ob = 48;
      else if (type === 76 || type === 77 || type === 114) ob = 84;
      if (ob > 0 && size >= ob + 16) {
        const offBmi = dv.getUint32(pos + ob, true), cbBmi = dv.getUint32(pos + ob + 4, true);
        const offBits = dv.getUint32(pos + ob + 8, true), cbBits = dv.getUint32(pos + ob + 12, true);
        if (cbBmi && cbBits && offBits === offBmi + cbBmi) consider(dibToBmp(u8, pos + offBmi, cbBmi + cbBits));
        else if (cbBmi && cbBits) {
          const dib = new Uint8Array(cbBmi + cbBits);
          dib.set(u8.subarray(pos + offBmi, pos + offBmi + cbBmi));
          dib.set(u8.subarray(pos + offBits, pos + offBits + cbBits), cbBmi);
          consider(dibToBmp(dib, 0, dib.length));
        }
      }
      if (type === 14) break;
      pos += size;
    }
    return best;
  }
  // WMF (dengan atau tanpa header "placeable")
  let pos = dv.getUint32(0, true) === 0x9ac6cdd7 ? 22 : 0;
  if (pos + 18 > u8.length) return null;
  const hdrWords = dv.getUint16(pos + 2, true);
  pos += hdrWords * 2;
  let guard = 0;
  while (pos + 6 <= u8.length && guard++ < 500000) {
    const sz = dv.getUint32(pos, true) * 2, fn = dv.getUint16(pos + 4, true);
    if (sz < 6 || pos + sz > u8.length) break;
    let dib = -1;
    if (fn === 0x0f43) dib = pos + 28;
    else if (fn === 0x0b41) dib = pos + 26;
    else if (fn === 0x0940) dib = pos + 22;
    if (dib > 0 && dib + 40 <= pos + sz) consider(dibToBmp(u8, dib, pos + sz - dib));
    if (fn === 0) break;
    pos += sz;
  }
  return best;
}
