// Dekoder TIFF dasar (tanpa kompresi, LZW, PackBits, Deflate) -> PNG, karena browser tidak bisa menampilkan TIFF.

function lzw(src, expected) {
  const out = new Uint8Array(expected);
  let op = 0;
  let dict = [];
  let bitPos = 0;
  let width = 9;
  const read = () => {
    let v = 0;
    for (let i = 0; i < width; i++) {
      const byte = src[(bitPos >> 3)];
      if (byte === undefined) return 257;
      v = (v << 1) | ((byte >> (7 - (bitPos & 7))) & 1);
      bitPos++;
    }
    return v;
  };
  const reset = () => { dict = []; for (let i = 0; i < 256; i++) dict[i] = [i]; dict[256] = null; dict[257] = null; width = 9; };
  reset();
  let prev = null;
  for (let guard = 0; guard < expected * 2 + 1000; guard++) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = prev.concat([prev[0]]);
    else break;
    for (let i = 0; i < entry.length && op < expected; i++) out[op++] = entry[i];
    if (prev) dict.push(prev.concat([entry[0]]));
    prev = entry;
    if (dict.length + 1 >= 1 << width && width < 12) width++;
    if (op >= expected) break;
  }
  return out;
}

function packbits(src, expected) {
  const out = new Uint8Array(expected);
  let i = 0, o = 0;
  while (i < src.length && o < expected) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { for (let k = 0; k <= n && o < expected; k++) out[o++] = src[i++]; }
    else if (n !== -128) { const v = src[i++]; for (let k = 0; k < 1 - n && o < expected; k++) out[o++] = v; }
  }
  return out;
}

async function inflate(src) {
  if (typeof DecompressionStream === 'undefined') throw new Error('deflate');
  const ds = new DecompressionStream('deflate');
  const buf = await new Response(new Blob([src]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}

/** TIFF (halaman pertama) -> Blob PNG */
export async function tiffToPng(u8) {
  const le = u8[0] === 0x49;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
  if (u16(2) !== 42) throw new Error('TIFF tidak didukung (BigTIFF).');
  const ifd = u32(4);
  const n = u16(ifd);
  const tags = {};
  const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const size = (SZ[type] || 1) * count;
    const off = size <= 4 ? e + 8 : u32(e + 8);
    const vals = [];
    for (let k = 0; k < Math.min(count, 1 << 20); k++) {
      if (type === 3) vals.push(u16(off + k * 2));
      else if (type === 4) vals.push(u32(off + k * 4));
      else if (type === 1 || type === 7 || type === 2) vals.push(u8[off + k]);
      else if (type === 5) vals.push(u32(off + k * 8) / (u32(off + k * 8 + 4) || 1));
      else vals.push(0);
    }
    tags[tag] = vals;
  }
  const W = tags[256][0], H = tags[257][0];
  const bps = tags[258] ? tags[258][0] : 1;
  const comp = tags[259] ? tags[259][0] : 1;
  const photo = tags[262] ? tags[262][0] : 1;
  const spp = tags[277] ? tags[277][0] : 1;
  const rps = tags[278] ? tags[278][0] : H;
  const pred = tags[317] ? tags[317][0] : 1;
  const planar = tags[284] ? tags[284][0] : 1;
  const extra = tags[338] ? tags[338][0] : 0;
  if (comp === 6 || comp === 7) throw new Error('TIFF dengan kompresi JPEG belum didukung.');
  if (![1, 5, 8, 32946, 32773].includes(comp)) throw new Error('Kompresi TIFF ini belum didukung.');
  if (planar !== 1 || (bps !== 8 && bps !== 1 && bps !== 16 && bps !== 4)) throw new Error('Format TIFF ini belum didukung.');
  let offs = tags[273], counts = tags[279];
  let tileW = 0, tileH = 0;
  if (!offs && tags[324]) { offs = tags[324]; counts = tags[325]; tileW = tags[322][0]; tileH = tags[323][0]; }
  if (!offs) throw new Error('TIFF tanpa data gambar.');
  const rowBytes = (w) => Math.ceil((w * spp * bps) / 8);
  const decode = async (data, expected) => {
    if (comp === 1) return data;
    if (comp === 5) return lzw(data, expected);
    if (comp === 32773) return packbits(data, expected);
    return inflate(data);
  };
  const pix = new Uint8Array(rowBytes(W) * H);
  const unpred = (buf, w, rows) => {
    if (pred !== 2 || bps !== 8) return;
    const rb = rowBytes(w);
    for (let r = 0; r < rows; r++) for (let x = spp; x < rb; x++) buf[r * rb + x] = (buf[r * rb + x] + buf[r * rb + x - spp]) & 255;
  };
  if (tileW) {
    const across = Math.ceil(W / tileW);
    for (let t = 0; t < offs.length; t++) {
      const tb = rowBytes(tileW) * tileH;
      const data = await decode(u8.subarray(offs[t], offs[t] + counts[t]), tb);
      unpred(data, tileW, tileH);
      const tx = (t % across) * tileW, ty = Math.floor(t / across) * tileH;
      for (let r = 0; r < tileH && ty + r < H; r++) {
        const dst = (ty + r) * rowBytes(W) + rowBytes(tx);
        const len = Math.min(rowBytes(tileW), rowBytes(W) - rowBytes(tx));
        pix.set(data.subarray(r * rowBytes(tileW), r * rowBytes(tileW) + len), dst);
      }
    }
  } else {
    let pos = 0;
    for (let s = 0; s < offs.length; s++) {
      const rows = Math.min(rps, H - s * rps);
      const exp = rowBytes(W) * rows;
      const data = await decode(u8.subarray(offs[s], offs[s] + (counts ? counts[s] : exp)), exp);
      unpred(data, W, rows);
      pix.set(data.subarray(0, Math.min(exp, pix.length - pos)), pos);
      pos += exp;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c2 = canvas.getContext('2d');
  const img = c2.createImageData(W, H);
  const d = img.data;
  const pal = tags[320];
  const rb = rowBytes(W);
  const sample = (row, x, ch) => {
    const idx = x * spp + ch;
    if (bps === 8) return pix[row * rb + idx];
    if (bps === 16) return pix[row * rb + idx * 2 + (le ? 1 : 0)];
    if (bps === 4) { const b = pix[row * rb + (idx >> 1)]; return idx & 1 ? b & 15 : b >> 4; }
    return (pix[row * rb + (idx >> 3)] >> (7 - (idx & 7))) & 1;
  };
  const maxv = bps === 1 ? 1 : bps === 4 ? 15 : 255;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      let r, g, b, a = 255;
      if (photo === 2) {
        r = sample(y, x, 0); g = sample(y, x, 1); b = sample(y, x, 2);
        if (spp > 3) a = sample(y, x, 3);
        if (spp > 3 && extra === 1 && a) { r = Math.min(255, (r * 255) / a); g = Math.min(255, (g * 255) / a); b = Math.min(255, (b * 255) / a); }
      } else if (photo === 3 && pal) {
        const i = sample(y, x, 0), k = pal.length / 3;
        r = pal[i] >> 8; g = pal[k + i] >> 8; b = pal[2 * k + i] >> 8;
      } else if (photo === 5) {
        const C = sample(y, x, 0), M = sample(y, x, 1), Y = sample(y, x, 2), K = sample(y, x, 3);
        r = 255 - Math.min(255, C + K); g = 255 - Math.min(255, M + K); b = 255 - Math.min(255, Y + K);
      } else {
        let v = Math.round((sample(y, x, 0) * 255) / maxv);
        if (photo === 0) v = 255 - v;
        r = g = b = v;
        if (spp > 1) a = sample(y, x, 1);
      }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a;
    }
  }
  c2.putImageData(img, 0, 0);
  return new Promise((res, rej) => canvas.toBlob((bl) => (bl ? res(bl) : rej(new Error('TIFF gagal diubah'))), 'image/png'));
}
