// Gambar grafik Office (DrawingML chart) dari nilai cache-nya menjadi SVG sederhana.
import { kid, kids, at, num, esc } from '../util.js';
import { readColor, css, fillEl, readFill, mix } from './dml.js';

function cache(el) {
  // strRef/numRef/strLit/numLit/multiLvlStrRef -> array nilai menurut idx
  if (!el) return [];
  let c = el;
  for (const n of ['strRef', 'numRef', 'multiLvlStrRef']) { const r = kid(el, n); if (r) { c = r; break; } }
  const cc = kid(c, 'strCache') || kid(c, 'numCache') || kid(c, 'multiLvlStrCache') || kid(el, 'strLit') || kid(el, 'numLit') || c;
  const src = kid(cc, 'lvl') || cc;
  const out = [];
  const n = num(at(kid(src, 'ptCount') || kid(cc, 'ptCount'), 'val'), 0);
  for (const pt of kids(src, 'pt')) {
    const v = kid(pt, 'v');
    out[num(at(pt, 'idx'))] = v ? v.textContent : '';
  }
  for (let i = 0; i < Math.max(n, out.length); i++) if (out[i] === undefined) out[i] = '';
  const fc = kid(cc, 'formatCode');
  out.fmt = fc ? fc.textContent : '';
  return out;
}

function richText(el) {
  if (!el) return '';
  const ts = el.getElementsByTagNameNS('*', 't');
  let s = '';
  for (const t of Array.from(ts)) s += t.textContent;
  if (!s) { const v = el.getElementsByTagNameNS('*', 'v')[0]; if (v) s = v.textContent; }
  return s;
}

function niceTicks(min, max, n) {
  if (min === max) { if (min === 0) { max = 1; } else if (min > 0) min = 0; else max = 0; }
  const span = max - min;
  const raw = span / Math.max(1, n);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) || raw;
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { lo, hi: hi === lo ? lo + step : hi, ticks };
}

function fmtVal(v, fmt) {
  if (v == null || !isFinite(v)) return '';
  if (fmt && /%/.test(fmt)) {
    const d = (/0\.(0+)%/.exec(fmt) || [, ''])[1].length;
    return (v * 100).toFixed(d) + '%';
  }
  const a = Math.abs(v);
  let s;
  if (a >= 1e9) s = (v / 1e9).toFixed(1).replace(/\.0$/, '') + ' M';
  else if (a >= 1e6) s = (v / 1e6).toFixed(1).replace(/\.0$/, '') + ' jt';
  else if (a >= 1000) s = Math.round(v).toLocaleString('id-ID');
  else s = String(Math.round(v * 100) / 100).replace('.', ',');
  return s;
}

export function renderChart(doc, W, H, C) {
  const cs = doc.documentElement;
  const chart = kid(cs, 'chart');
  if (!chart) return '';
  const plot = kid(chart, 'plotArea');
  const accents = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map((a) => C.theme.colors[a]);
  const palette = (i) => {
    const base = accents[i % 6] || '4472C4';
    const col = { r: parseInt(base.slice(0, 2), 16), g: parseInt(base.slice(2, 4), 16), b: parseInt(base.slice(4, 6), 16), a: 1 };
    const round = Math.floor(i / 6);
    return round === 0 ? col : mix(col, round % 2 ? -0.35 : 0.35);
  };
  const txt = kid(cs, 'txPr');
  const defSz = txt ? num(at(txt.getElementsByTagNameNS('*', 'defRPr')[0], 'sz'), 1000) / 100 : 10;
  const fs = Math.max(8, Math.min(16, defSz * 1.333));
  const txtColor = '#595959';

  // grup grafik
  const groups = [];
  for (const g of kids(plot)) {
    const ln = g.localName;
    if (!/Chart$/.test(ln)) continue;
    const type = ln.replace(/3D/, '').replace(/Chart$/, '');
    const grouping = at(kid(g, 'grouping'), 'val') || 'clustered';
    const dir = at(kid(g, 'barDir'), 'val') || 'col';
    const gap = num(at(kid(g, 'gapWidth'), 'val'), 150);
    const hole = num(at(kid(g, 'holeSize'), 'val'), 50);
    const varyColors = at(kid(g, 'varyColors'), 'val');
    const series = kids(g, 'ser').map((s, i) => {
      const order = num(at(kid(s, 'order'), 'val'), i);
      const sp = kid(s, 'spPr');
      let color = null;
      const f = sp && readFill(fillEl(sp), C);
      if (f && (f.type === 'solid' || f.type === 'grad')) color = f.color;
      const lnEl = sp && kid(sp, 'ln');
      let lineColor = null;
      if (lnEl) { const lf = readFill(fillEl(lnEl), C); if (lf && lf.type === 'solid') lineColor = lf.color; }
      const pts = {};
      for (const d of kids(s, 'dPt')) {
        const dsp = kid(d, 'spPr');
        const df = dsp && readFill(fillEl(dsp), C);
        if (df && df.color) pts[num(at(kid(d, 'idx'), 'val'))] = df.color;
      }
      const vals = cache(kid(s, 'val') || kid(s, 'yVal')).map((v) => (v === '' ? null : parseFloat(v)));
      return {
        name: richText(kid(s, 'tx')) || 'Seri ' + (order + 1),
        cats: cache(kid(s, 'cat') || kid(s, 'xVal')),
        vals,
        fmt: cache(kid(s, 'val') || kid(s, 'yVal')).fmt,
        color: color || lineColor || palette(order),
        lineColor: lineColor || color || palette(order),
        pts,
        idx: order,
        noLine: lnEl && kid(lnEl, 'noFill'),
      };
    });
    if (series.length) groups.push({ type, grouping, dir, gap, hole, series, varyColors });
  }
  if (!groups.length) return '';

  let title = '';
  const tEl = kid(chart, 'title');
  const autoDel = at(kid(chart, 'autoTitleDeleted'), 'val');
  if (tEl) title = richText(kid(tEl, 'tx')) || (groups[0].series.length === 1 ? groups[0].series[0].name : 'Chart Title');
  else if (autoDel !== '1' && autoDel !== 'true' && groups[0].series.length === 1 && /pie|doughnut/.test(groups[0].type)) title = groups[0].series[0].name;
  const legendEl = kid(chart, 'legend');
  const legendPos = legendEl ? at(kid(legendEl, 'legendPos'), 'val') || 'r' : null;

  const bgFill = kid(cs, 'spPr') ? readFill(fillEl(kid(cs, 'spPr')), C) : null;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0;font-family:Roboto,Arial,sans-serif">`);
  if (bgFill && bgFill.type === 'solid') out.push(`<rect width="${W}" height="${H}" fill="${css(bgFill.color)}"/>`);
  let top = 6, bottom = H - 6, left = 6, right = W - 6;
  if (title) {
    out.push(`<text x="${W / 2}" y="${top + fs * 1.3}" text-anchor="middle" font-size="${(fs * 1.35).toFixed(1)}" fill="${txtColor}">${esc(title.slice(0, 90))}</text>`);
    top += fs * 2.1;
  }
  const g0 = groups[0];
  const pie = /pie|doughnut|ofPie/.test(g0.type);
  // legenda
  const legendItems = pie ? (g0.series[0].cats.length ? g0.series[0].cats : g0.series[0].vals.map((_, i) => String(i + 1))).map((c, i) => ({ name: c, color: g0.series[0].pts[i] || palette(i) }))
    : groups.flatMap((g) => g.series.map((s) => ({ name: s.name, color: /line|scatter|radar/.test(g.type) ? s.lineColor : s.color })));
  if (legendPos && legendItems.length) {
    const lfs = fs * 0.95;
    if (legendPos === 'r' || legendPos === 'l' || legendPos === 'tr') {
      const lw = Math.min(W * 0.35, 18 + Math.max(...legendItems.map((it) => String(it.name).length)) * lfs * 0.55);
      const x0 = legendPos === 'l' ? left : right - lw;
      let y = (top + bottom) / 2 - (legendItems.length * lfs * 1.5) / 2;
      for (const it of legendItems.slice(0, 30)) {
        out.push(`<rect x="${x0}" y="${y}" width="${lfs * 0.75}" height="${lfs * 0.75}" fill="${css(it.color)}"/><text x="${x0 + lfs * 1.1}" y="${y + lfs * 0.72}" font-size="${lfs.toFixed(1)}" fill="${txtColor}">${esc(String(it.name).slice(0, 30))}</text>`);
        y += lfs * 1.5;
      }
      if (legendPos === 'l') left += lw + 6; else right -= lw + 6;
    } else {
      // atas/bawah: baris mendatar yang membungkus
      const rows = [];
      let row = [], rw = 0;
      for (const it of legendItems.slice(0, 40)) {
        const iw = lfs * 1.6 + String(it.name).slice(0, 30).length * lfs * 0.55;
        if (rw + iw > right - left && row.length) { rows.push(row); row = []; rw = 0; }
        row.push({ it, iw }); rw += iw;
      }
      if (row.length) rows.push(row);
      const lh = rows.length * lfs * 1.5;
      let y = legendPos === 't' ? top : bottom - lh;
      for (const r of rows) {
        const tw = r.reduce((a, b) => a + b.iw, 0);
        let x = (left + right) / 2 - tw / 2;
        for (const { it, iw } of r) {
          out.push(`<rect x="${x}" y="${y + lfs * 0.2}" width="${lfs * 0.75}" height="${lfs * 0.75}" fill="${css(it.color)}"/><text x="${x + lfs * 1.05}" y="${y + lfs * 0.92}" font-size="${lfs.toFixed(1)}" fill="${txtColor}">${esc(String(it.name).slice(0, 30))}</text>`);
          x += iw;
        }
        y += lfs * 1.5;
      }
      if (legendPos === 't') top += lh + 4; else bottom -= lh + 4;
    }
  }

  if (pie) {
    const s = g0.series[0];
    const vals = s.vals.map((v) => Math.max(0, v || 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const r = Math.max(10, Math.min(right - left, bottom - top) / 2 - 4);
    const inner = g0.type === 'doughnut' ? (r * Math.min(90, Math.max(10, g0.hole))) / 100 : 0;
    let a = -Math.PI / 2;
    const fp = kid(kids(plot).find((g) => /Chart$/.test(g.localName)), 'firstSliceAng');
    if (fp) a += (num(at(fp, 'val')) * Math.PI) / 180;
    vals.forEach((v, i) => {
      if (!v) return;
      const sw = (v / total) * Math.PI * 2;
      const a2 = a + sw;
      const large = sw > Math.PI ? 1 : 0;
      const col = css(s.pts[i] || palette(i));
      if (sw >= Math.PI * 2 - 1e-6) {
        out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>`);
        if (inner) out.push(`<circle cx="${cx}" cy="${cy}" r="${inner}" fill="#fff"/>`);
      } else {
        const p = (ang, rr) => `${(cx + rr * Math.cos(ang)).toFixed(2)} ${(cy + rr * Math.sin(ang)).toFixed(2)}`;
        const d = inner
          ? `M${p(a, r)}A${r} ${r} 0 ${large} 1 ${p(a2, r)}L${p(a2, inner)}A${inner} ${inner} 0 ${large} 0 ${p(a, inner)}Z`
          : `M${cx} ${cy}L${p(a, r)}A${r} ${r} 0 ${large} 1 ${p(a2, r)}Z`;
        out.push(`<path d="${d}" fill="${col}" stroke="#fff" stroke-width="1.2"/>`);
      }
      const pct = v / total;
      if (pct > 0.04) {
        const mid = a + sw / 2, rr = inner ? (r + inner) / 2 : r * 0.62;
        out.push(`<text x="${(cx + rr * Math.cos(mid)).toFixed(1)}" y="${(cy + rr * Math.sin(mid) + fs * 0.35).toFixed(1)}" text-anchor="middle" font-size="${(fs * 0.9).toFixed(1)}" fill="#fff" font-weight="bold">${Math.round(pct * 100)}%</text>`);
      }
      a = a2;
    });
    out.push('</svg>');
    return out.join('');
  }

  // grafik bersumbu
  const horiz = g0.type === 'bar' && g0.dir === 'bar';
  const scatter = g0.type === 'scatter' || g0.type === 'bubble';
  const radar = g0.type === 'radar';
  const nCat = Math.max(...groups.flatMap((g) => g.series.map((s) => Math.max(s.vals.length, s.cats.length))), 1);
  const cats = (groups[0].series.find((s) => s.cats.length) || { cats: [] }).cats;
  let vmin = Infinity, vmax = -Infinity;
  let pctStack = false;
  for (const g of groups) {
    const stacked = /stacked/i.test(g.grouping) && g.type !== 'scatter';
    if (/percentStacked/.test(g.grouping)) { pctStack = true; vmin = Math.min(vmin, 0); vmax = Math.max(vmax, 1); continue; }
    if (stacked) {
      for (let i = 0; i < nCat; i++) {
        let pos = 0, neg = 0;
        for (const s of g.series) { const v = s.vals[i] || 0; if (v >= 0) pos += v; else neg += v; }
        vmax = Math.max(vmax, pos); vmin = Math.min(vmin, neg);
      }
    } else for (const s of g.series) for (const v of s.vals) if (v != null && isFinite(v)) { vmax = Math.max(vmax, v); vmin = Math.min(vmin, v); }
  }
  if (!isFinite(vmin)) { vmin = 0; vmax = 1; }
  if (/bar|area/.test(g0.type) && vmin > 0) vmin = 0;
  if (vmax < 0 && /bar|area/.test(g0.type)) vmax = 0;
  const valFmt = pctStack ? '0%' : at(plot.getElementsByTagNameNS('*', 'numFmt')[0], 'formatCode') || g0.series[0].fmt;

  if (radar) {
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const r = Math.max(10, Math.min(right - left, bottom - top) / 2 - fs * 1.6);
    const tk = niceTicks(Math.min(0, vmin), vmax, 4);
    const ang = (i) => -Math.PI / 2 + (i * Math.PI * 2) / nCat;
    for (const t of tk.ticks) {
      const rr = ((t - tk.lo) / (tk.hi - tk.lo)) * r;
      out.push(`<polygon points="${Array.from({ length: nCat }, (_, i) => `${(cx + rr * Math.cos(ang(i))).toFixed(1)},${(cy + rr * Math.sin(ang(i))).toFixed(1)}`).join(' ')}" fill="none" stroke="#d9d9d9"/>`);
    }
    for (let i = 0; i < nCat; i++) {
      out.push(`<line x1="${cx}" y1="${cy}" x2="${(cx + r * Math.cos(ang(i))).toFixed(1)}" y2="${(cy + r * Math.sin(ang(i))).toFixed(1)}" stroke="#d9d9d9"/>`);
      out.push(`<text x="${(cx + (r + fs) * Math.cos(ang(i))).toFixed(1)}" y="${(cy + (r + fs) * Math.sin(ang(i)) + fs * 0.35).toFixed(1)}" text-anchor="middle" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${esc(String(cats[i] || i + 1).slice(0, 14))}</text>`);
    }
    for (const s of g0.series) {
      const pts = s.vals.map((v, i) => { const rr = (((v || 0) - tk.lo) / (tk.hi - tk.lo)) * r; return `${(cx + rr * Math.cos(ang(i))).toFixed(1)},${(cy + rr * Math.sin(ang(i))).toFixed(1)}`; });
      out.push(`<polygon points="${pts.join(' ')}" fill="${/filled/.test(at(kid(kids(plot).find((g) => /Chart$/.test(g.localName)), 'radarStyle'), 'val') || '') ? css(Object.assign({}, s.color, { a: 0.4 })) : 'none'}" stroke="${css(s.lineColor)}" stroke-width="2"/>`);
    }
    out.push('</svg>');
    return out.join('');
  }

  const tk = niceTicks(vmin, vmax, Math.max(2, Math.round((horiz ? right - left : bottom - top) / 50)));
  const labW = Math.max(...tk.ticks.map((t) => fmtVal(t, valFmt).length)) * fs * 0.58 + 8;
  const catLabels = scatter ? [] : cats.length ? cats : Array.from({ length: nCat }, (_, i) => String(i + 1));
  const longest = Math.max(1, ...catLabels.map((c) => String(c).length));
  // ruang label kategori
  let catH = fs * 1.6;
  const plotW0 = right - left - (horiz ? Math.min((right - left) * 0.35, longest * fs * 0.58 + 8) : labW);
  const slot = plotW0 / nCat;
  const rotate = !horiz && longest * fs * 0.55 > slot;
  if (rotate) catH = Math.min((bottom - top) * 0.35, Math.min(longest, 18) * fs * 0.45 + fs);
  let px0, px1, py0, py1;
  if (horiz) {
    px0 = left + Math.min((right - left) * 0.35, longest * fs * 0.58 + 8); px1 = right - 4; py0 = top + 2; py1 = bottom - fs * 1.6;
  } else {
    px0 = left + labW; px1 = right - 4; py0 = top + 4; py1 = bottom - catH;
  }
  if (px1 - px0 < 20 || py1 - py0 < 20) { out.push('</svg>'); return out.join(''); }
  const vpos = (v) => (horiz ? px0 + ((v - tk.lo) / (tk.hi - tk.lo)) * (px1 - px0) : py1 - ((v - tk.lo) / (tk.hi - tk.lo)) * (py1 - py0));
  // garis bantu & label nilai
  for (const t of tk.ticks) {
    const p = vpos(t).toFixed(1);
    if (horiz) {
      out.push(`<line x1="${p}" y1="${py0}" x2="${p}" y2="${py1}" stroke="#e0e0e0"/><text x="${p}" y="${py1 + fs * 1.2}" text-anchor="middle" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${esc(fmtVal(t, valFmt))}</text>`);
    } else {
      out.push(`<line x1="${px0}" y1="${p}" x2="${px1}" y2="${p}" stroke="#e0e0e0"/><text x="${px0 - 4}" y="${(+p + fs * 0.33).toFixed(1)}" text-anchor="end" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${esc(fmtVal(t, valFmt))}</text>`);
    }
  }
  // sumbu x untuk scatter
  let xs = null;
  if (scatter) {
    const allX = g0.series.flatMap((s) => s.cats.map((c, i) => { const v = parseFloat(c); return isFinite(v) ? v : i + 1; }));
    const xt = niceTicks(Math.min(...allX, 0), Math.max(...allX, 1), Math.max(2, Math.round((px1 - px0) / 70)));
    xs = (v) => px0 + ((v - xt.lo) / (xt.hi - xt.lo)) * (px1 - px0);
    for (const t of xt.ticks) out.push(`<text x="${xs(t).toFixed(1)}" y="${py1 + fs * 1.2}" text-anchor="middle" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${esc(fmtVal(t, ''))}</text>`);
  }
  const band = (horiz ? py1 - py0 : px1 - px0) / nCat;
  const cpos = (i) => (horiz ? py0 + band * (i + 0.5) : px0 + band * (i + 0.5));
  // label kategori
  if (!scatter) {
    const step = Math.max(1, Math.ceil((rotate ? fs * 1.1 : 0) / band) || 1);
    catLabels.forEach((c, i) => {
      if (i % step) return;
      const label = esc(String(c).slice(0, rotate ? 18 : 40));
      if (horiz) out.push(`<text x="${px0 - 4}" y="${(cpos(i) + fs * 0.33).toFixed(1)}" text-anchor="end" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${label}</text>`);
      else if (rotate) out.push(`<text transform="translate(${cpos(i).toFixed(1)},${(py1 + fs * 0.6).toFixed(1)}) rotate(-45)" text-anchor="end" font-size="${(fs * 0.8).toFixed(1)}" fill="${txtColor}">${label}</text>`);
      else out.push(`<text x="${cpos(i).toFixed(1)}" y="${py1 + fs * 1.2}" text-anchor="middle" font-size="${(fs * 0.85).toFixed(1)}" fill="${txtColor}">${label}</text>`);
    });
  }
  // sumbu nol
  const z = vpos(Math.max(tk.lo, Math.min(tk.hi, 0))).toFixed(1);
  out.push(horiz ? `<line x1="${z}" y1="${py0}" x2="${z}" y2="${py1}" stroke="#bfbfbf"/>` : `<line x1="${px0}" y1="${z}" x2="${px1}" y2="${z}" stroke="#bfbfbf"/>`);

  for (const g of groups) {
    const stacked = /stacked/i.test(g.grouping);
    const pct = /percentStacked/.test(g.grouping);
    const totals = [];
    if (pct) for (let i = 0; i < nCat; i++) totals[i] = g.series.reduce((a, s) => a + Math.abs(s.vals[i] || 0), 0) || 1;
    const norm = (v, i) => (pct ? v / totals[i] : v);
    if (g.type === 'bar') {
      const nb = stacked ? 1 : g.series.length;
      const bw = band / (nb + g.gap / 100);
      const posAcc = new Array(nCat).fill(0), negAcc = new Array(nCat).fill(0);
      g.series.forEach((s, si) => {
        for (let i = 0; i < nCat; i++) {
          const v0 = s.vals[i];
          if (v0 == null || !isFinite(v0)) continue;
          const v = norm(v0, i);
          let a, b;
          if (stacked) { if (v >= 0) { a = posAcc[i]; b = posAcc[i] += v; } else { a = negAcc[i]; b = negAcc[i] += v; } } else { a = 0; b = v; }
          const off = cpos(i) - (nb * bw) / 2 + (stacked ? 0 : si * bw);
          const p1 = vpos(a), p2 = vpos(b);
          const col = css(g.varyColors === '1' && g.series.length === 1 ? s.pts[i] || palette(i) : s.pts[i] || s.color);
          if (horiz) out.push(`<rect x="${Math.min(p1, p2).toFixed(1)}" y="${off.toFixed(1)}" width="${Math.abs(p2 - p1).toFixed(1)}" height="${Math.max(0.5, bw - 0.5).toFixed(1)}" fill="${col}"/>`);
          else out.push(`<rect x="${off.toFixed(1)}" y="${Math.min(p1, p2).toFixed(1)}" width="${Math.max(0.5, bw - 0.5).toFixed(1)}" height="${Math.abs(p2 - p1).toFixed(1)}" fill="${col}"/>`);
        }
      });
    } else if (g.type === 'line' || g.type === 'area' || scatter) {
      const acc = new Array(nCat).fill(0);
      g.series.forEach((s) => {
        const pts = [];
        for (let i = 0; i < nCat; i++) {
          let v = s.vals[i];
          if (v == null || !isFinite(v)) { if (!stacked) { pts.push(null); continue; } v = 0; }
          v = norm(v, i);
          if (stacked) v = acc[i] += v;
          const x = scatter ? xs(isFinite(parseFloat(s.cats[i])) ? parseFloat(s.cats[i]) : i + 1) : cpos(i);
          pts.push([x, vpos(v)]);
        }
        const valid = pts.filter(Boolean);
        if (!valid.length) return;
        if (g.type === 'area') {
          const d = `M${valid[0][0].toFixed(1)} ${z}` + valid.map((p) => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + `L${valid[valid.length - 1][0].toFixed(1)} ${z}Z`;
          out.push(`<path d="${d}" fill="${css(Object.assign({}, s.color, { a: stacked ? 1 : 0.75 }))}"/>`);
        } else {
          let d = '', pen = false;
          for (const p of pts) { if (!p) { pen = false; continue; } d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); pen = true; }
          if (!(scatter && s.noLine)) out.push(`<path d="${d}" fill="none" stroke="${css(s.lineColor)}" stroke-width="2.2" stroke-linejoin="round"/>`);
          if (valid.length <= 60) for (const p of valid) out.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${scatter ? 3.2 : 2.6}" fill="${css(s.lineColor)}"/>`);
        }
      });
    }
  }
  out.push('</svg>');
  return out.join('');
}
