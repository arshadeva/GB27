// OfficeArt (gambar & bentuk di DOC/PPT/XLS lama): baca record, BLIP gambar, dan properti bentuk.
import { blobUrl, mimeOfImage, isUnrenderableImage } from '../util.js';
import { dibToBmp } from './emf.js';
import { metafileImage } from './metasvg.js';
import { tiffToPng } from './tiff.js';

export function rh(buf, off) {
  if (off + 8 > buf.length) return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const vi = dv.getUint16(off, true);
  return { ver: vi & 0xf, inst: vi >> 4, type: dv.getUint16(off + 2, true), len: dv.getUint32(off + 4, true), off, body: off + 8 };
}

/** Telusuri record (rekursif ke dalam container ver=0xF). cb(rec) -> true untuk berhenti. */
export function walk(buf, start, end, cb, depth = 0) {
  let p = start;
  let guard = 0;
  while (p + 8 <= end && guard++ < 200000) {
    const r = rh(buf, p);
    if (!r) break;
    const recEnd = Math.min(end, r.body + r.len);
    if (cb(r) === true) return true;
    if (r.ver === 0xf && depth < 12 && r.len > 0) {
      if (walk(buf, r.body, recEnd, cb, depth + 1) === true) return true;
    }
    if (r.body + r.len <= p) break;
    p = r.body + r.len;
  }
  return false;
}

export const isBlip = (t) => t >= 0xf018 && t <= 0xf117;

async function inflate(u8) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate');
    return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());
  } catch (e) {
    return null;
  }
}

/** Record BLIP di buf[off] -> {url, mime} atau {bad:true}. */
export async function blipImage(buf, off) {
  const r = rh(buf, off);
  if (!r) return null;
  const twoUid = r.inst & 1;
  let data, mime;
  const end = Math.min(buf.length, r.body + r.len);
  if (r.type === 0xf01a || r.type === 0xf01b || r.type === 0xf01c) {
    const hdr = r.body + 16 * (1 + twoUid);
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    if (hdr + 34 > end) return null;
    const cbSave = dv.getUint32(hdr + 28, true);
    const comp = buf[hdr + 32];
    let raw = buf.subarray(hdr + 34, Math.min(end, hdr + 34 + cbSave));
    if (comp === 0) raw = (await inflate(raw)) || raw;
    if (r.type === 0xf01c) return { bad: true, mime: 'image/x-pict' };
    const bm = metafileImage(raw);
    if (!bm) return { bad: true, mime: r.type === 0xf01a ? 'image/emf' : 'image/wmf' };
    data = bm.u8; mime = bm.mime;
  } else {
    const start = r.body + 16 * (1 + twoUid) + 1;
    data = buf.subarray(start, end);
    if (r.type === 0xf01f) {
      const bmp = dibToBmp(data, 0, data.length);
      if (!bmp) return null;
      data = bmp.u8; mime = bmp.mime;
    } else if (r.type === 0xf029) {
      try { data = new Uint8Array(await (await tiffToPng(data)).arrayBuffer()); mime = 'image/png'; } catch (e) { return { bad: true, mime: 'image/tiff' }; }
    } else mime = mimeOfImage('', data);
  }
  if (!mime || mime === 'application/octet-stream' || isUnrenderableImage(mime)) return { bad: true, mime };
  return { url: blobUrl(data, mime), mime };
}

/** Kumpulkan entri FBSE dari BStoreContainer: [{blipOff|null, foDelay, size}] berurutan (indeks 1-based = pib). */
export function readBStore(buf, start, end) {
  const out = [];
  walk(buf, start, end, (r) => {
    if (r.type === 0xf001) {
      // isi BStore: FBSE berurutan
      let p = r.body;
      const e = Math.min(end, r.body + r.len);
      while (p + 8 <= e) {
        const f = rh(buf, p);
        if (!f) break;
        if (f.type === 0xf007) {
          const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
          const size = dv.getUint32(f.body + 20, true);
          const foDelay = dv.getUint32(f.body + 28, true);
          const cbName = buf[f.body + 33];
          const inner = f.body + 36 + cbName;
          const embedded = f.len > 36 + cbName + 8 ? inner : null;
          out.push({ blipOff: embedded, foDelay, size });
        } else if (isBlip(f.type)) out.push({ blipOff: p, foDelay: 0, size: f.len });
        else out.push(null);
        p = f.body + f.len;
      }
      return true;
    }
    return false;
  });
  return out;
}

/** Properti OPT (0xF00B / 0xF121 / 0xF122) -> Map pid -> nilai (u32), plus data kompleks. */
export function readOpt(buf, r) {
  const m = new Map();
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = r.inst;
  let cpos = r.body + n * 6;
  for (let i = 0; i < n; i++) {
    const o = r.body + i * 6;
    if (o + 6 > buf.length) break;
    const id = dv.getUint16(o, true);
    const val = dv.getUint32(o + 2, true);
    const pid = id & 0x3fff;
    if (id & 0x8000) {
      m.set(pid, { complex: buf.subarray(cpos, cpos + val), val });
      cpos += val;
    } else m.set(pid, val);
  }
  return m;
}

/** Cari gambar dari indeks pib (1-based), mencari blip di buf lain (mis. stream WordDocument/Pictures) bila disimpan terpisah. */
export async function pibImage(bstore, pib, mainBuf, delayBuf) {
  const e = bstore[pib - 1];
  if (!e) return null;
  if (e.blipOff != null) return blipImage(mainBuf, e.blipOff);
  if (delayBuf && e.foDelay < delayBuf.length) return blipImage(delayBuf, e.foDelay);
  return null;
}

/** Cari BLIP pertama di rentang buf (gambar inline Word, dsb.). */
export async function firstBlip(buf, start, end) {
  let found = -1;
  walk(buf, start, end, (r) => {
    if (r.type === 0xf007) {
      const cbName = buf[r.body + 33];
      const inner = r.body + 36 + cbName;
      const ir = rh(buf, inner);
      if (ir && isBlip(ir.type)) { found = inner; return true; }
    }
    if (isBlip(r.type) && r.ver !== 0xf) { found = r.off; return true; }
    return false;
  });
  return found >= 0 ? blipImage(buf, found) : null;
}

function readArr(u8) {
  // IMsoArray: nElems, nElemsAlloc, cbElem lalu data
  if (!u8 || u8.length < 6) return { n: 0, cb: 0, dv: null };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let cb = dv.getUint16(4, true);
  if (cb === 0xfff0) cb = 4;
  return { n: dv.getUint16(0, true), cb, dv };
}

/** Geometri bebas (freeform) dari properti OPT -> path SVG untuk kotak w x h, atau null. */
export function customPath(opt, w, h) {
  const vp = opt.get(0x0145);
  if (!vp || !vp.complex) return null;
  const va = readArr(vp.complex);
  const verts = [];
  for (let i = 0; i < va.n; i++) {
    const o = 6 + i * va.cb;
    if (o + va.cb > va.dv.byteLength) break;
    if (va.cb >= 8) verts.push([va.dv.getInt32(o, true), va.dv.getInt32(o + 4, true)]);
    else verts.push([va.dv.getInt16(o, true), va.dv.getInt16(o + 2, true)]);
  }
  if (!verts.length) return null;
  const num = (k, d) => (typeof opt.get(k) === 'number' ? opt.get(k) | 0 : d);
  const gl = num(0x0140, 0), gt = num(0x0141, 0), gr = num(0x0142, 21600), gb = num(0x0143, 21600);
  if (gr <= gl || gb <= gt) return null; // kotak geometri tidak sah
  const sx = w / (gr - gl || 1), sy = h / (gb - gt || 1);
  const P = (v) => `${((v[0] - gl) * sx).toFixed(2)} ${((v[1] - gt) * sy).toFixed(2)}`;
  const shapePath = num(0x0144, 1);
  const sp = opt.get(0x0146);
  let d = '';
  let vi = 0;
  let started = false, closed = false;
  const next = () => verts[vi++];
  const segs = [];
  if (sp && sp.complex) {
    const sa = readArr(sp.complex);
    const cb = sa.cb || 2;
    for (let i = 0; i < sa.n && 6 + i * cb + 2 <= sa.dv.byteLength; i++) segs.push(sa.dv.getUint16(6 + i * cb, true));
  }
  if (!segs.length) {
    const curves = shapePath === 2 || shapePath === 3;
    d = 'M' + P(verts[0]);
    if (curves) for (let i = 1; i + 2 < verts.length; i += 3) d += 'C' + P(verts[i]) + ' ' + P(verts[i + 1]) + ' ' + P(verts[i + 2]);
    else for (let i = 1; i < verts.length; i++) d += 'L' + P(verts[i]);
    if (shapePath === 1 || shapePath === 3) d += 'Z';
    return d;
  }
  for (const s of segs) {
    const type = s >>> 13, cnt = s & 0x1fff;
    if (type === 0) {
      for (let k = 0; k < Math.max(1, cnt); k++) { const v = next(); if (!v) break; if (!started) { d += 'M0 0'; started = true; } d += 'L' + P(v); }
    } else if (type === 1) {
      for (let k = 0; k < Math.max(1, cnt); k++) {
        const a = next(), b = next(), c = next();
        if (!c) break;
        if (!started) { d += 'M0 0'; started = true; }
        d += 'C' + P(a) + ' ' + P(b) + ' ' + P(c);
      }
    } else if (type === 2) {
      const v = next();
      if (v) { d += 'M' + P(v); started = true; }
    } else if (type === 3) {
      if (started) d += 'Z';
      closed = true;
    } else if (type === 5 || type === 6) {
      vi += s & 0xff; // escape: lewati titiknya
    }
    if (vi > verts.length) break;
  }
  if (!closed && (shapePath === 1 || shapePath === 3) && started) d += 'Z';
  return d || null;
}
