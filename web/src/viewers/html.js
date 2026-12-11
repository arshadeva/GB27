// Pembaca HTML (tanpa skrip), arsip web MHT/MHTML, dan email (EML / Outlook MSG).
import { h, esc, decodeText, blobUrl, fmtSize, clamp } from '../util.js';
import { icon } from '../icons.js';
import { domSearch } from '../ui/search.js';
import { attachPinch } from '../ui/pinch.js';
import { readCFB } from '../lib/cfb.js';

function latin1(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return s;
}
function bytesOf(str) {
  const u = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) u[i] = str.charCodeAt(i) & 255;
  return u;
}
function decodeWith(u8, charset) {
  if (charset) {
    try { return new TextDecoder(charset.toLowerCase()).decode(u8); } catch (e) { /* label tak dikenal */ }
  }
  return decodeText(u8).text;
}

function htmlCharset(u8) {
  const head = latin1(u8.subarray(0, 4096));
  const m = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------- MIME
function parseHeaders(block) {
  const lines = block.split(/\r?\n/);
  const out = {};
  let last = null;
  for (const l of lines) {
    if (/^[ \t]/.test(l) && last) { out[last] += ' ' + l.trim(); continue; }
    const i = l.indexOf(':');
    if (i <= 0) continue;
    last = l.slice(0, i).trim().toLowerCase();
    out[last] = (out[last] ? out[last] + ', ' : '') + l.slice(i + 1).trim();
  }
  return out;
}
function param(v, name) {
  if (!v) return null;
  const m = new RegExp(name + '\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))', 'i').exec(v);
  return m ? (m[1] != null ? m[1] : m[2]) : null;
}
function decodeQP(s) {
  s = s.replace(/=\r?\n/g, '');
  return s.replace(/=([0-9A-Fa-f]{2})/g, (m, x) => String.fromCharCode(parseInt(x, 16)));
}
function decodeBody(raw, cte) {
  cte = (cte || '').toLowerCase();
  if (cte.includes('base64')) {
    try { return bytesOf(atob(raw.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch (e) { return bytesOf(raw); }
  }
  if (cte.includes('quoted-printable')) return bytesOf(decodeQP(raw));
  return bytesOf(raw);
}
function encodedWords(s) {
  if (!s) return '';
  return s.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, txt) => {
    try {
      const bytes = enc.toUpperCase() === 'B' ? bytesOf(atob(txt)) : bytesOf(decodeQP(txt.replace(/_/g, ' ')));
      return decodeWith(bytes, cs);
    } catch (e) { return m; }
  }).replace(/\?=\s+=\?/g, '?==?');
}

function parseMime(str) {
  const sep = /\r?\n\r?\n/.exec(str);
  const headBlock = sep ? str.slice(0, sep.index) : str;
  const body = sep ? str.slice(sep.index + sep[0].length) : '';
  const headers = parseHeaders(headBlock);
  const ct = headers['content-type'] || 'text/plain';
  const part = { headers, type: ct.split(';')[0].trim().toLowerCase(), charset: param(ct, 'charset'), name: encodedWords(param(headers['content-disposition'], 'filename') || param(ct, 'name') || ''), parts: [] };
  if (/^multipart\//.test(part.type)) {
    const b = param(ct, 'boundary');
    if (b) {
      const chunks = body.split('--' + b);
      for (let i = 1; i < chunks.length; i++) {
        const c = chunks[i];
        if (c.startsWith('--')) break;
        part.parts.push(parseMime(c.replace(/^\r?\n/, '')));
      }
    }
  } else {
    part.data = decodeBody(body, headers['content-transfer-encoding']);
  }
  return part;
}
function flatten(p, out = []) {
  if (p.parts.length) p.parts.forEach((x) => flatten(x, out));
  else out.push(p);
  return out;
}

// ---------------------------------------------------------------- tampilan iframe
function showHtml(ctx, html, opts = {}) {
  const frame = h('iframe', { class: 'html-frame', sandbox: 'allow-same-origin', referrerpolicy: 'no-referrer' });
  const box = h('div', { class: 'html-box' + (opts.withHead ? ' with-head' : '') });
  if (opts.head) box.appendChild(opts.head);
  box.appendChild(frame);
  ctx.host.appendChild(box);
  // matikan skrip dan konten aktif
  const safe = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, '');
  const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
  const style = '<style>html{-webkit-text-size-adjust:100%}body{margin:12px;font-family:Roboto,Arial,sans-serif;word-wrap:break-word}img{max-width:100%;height:auto}mark.dl-hit{background:#fde047}mark.dl-hit.cur{background:#f97316;color:#fff}</style>';
  frame.srcdoc = /<head[^>]*>/i.test(safe) ? safe.replace(/<head([^>]*)>/i, `<head$1>${viewport}${style}`) : viewport + style + safe;
  let search = null;
  let zoom = 1;
  const ready = new Promise((res) => { frame.onload = res; setTimeout(res, 4000); });
  ready.then(() => {
    const d = frame.contentDocument;
    if (!d || !d.body) return;
    search = domSearch(d.body);
    d.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      e.preventDefault();
      if (href.startsWith('#')) {
        const t = d.getElementById(href.slice(1)) || d.querySelector(`a[name="${href.slice(1)}"]`);
        if (t) t.scrollIntoView();
      } else if (/^(https?:|mailto:|tel:)/i.test(href)) window.open(href, '_blank');
    });
    const fit = () => {
      const sw = d.documentElement.scrollWidth;
      const cw = frame.clientWidth;
      if (sw > cw + 4) { zoom = Math.max(0.3, cw / sw); d.body.style.zoom = String(zoom); }
    };
    fit();
    attachPinch(d.documentElement, {
      preview() {},
      commit(r) { zoom = clamp(zoom * r, 0.3, 4); d.body.style.zoom = String(zoom); },
      doubleTap() { zoom = zoom < 1 ? 1 : zoom > 1.5 ? 1 : 1.8; d.body.style.zoom = String(zoom); },
    });
  });
  return {
    ready,
    search: {
      run: (q) => (search ? search.run(q) : { index: 0, total: 0 }),
      next: (d) => (search ? search.next(d) : { index: 0, total: 0 }),
      clear: () => search && search.clear(),
    },
    zoomBy(f) {
      const d = frame.contentDocument;
      if (!d || !d.body) return;
      zoom = clamp(zoom * f, 0.3, 4);
      d.body.style.zoom = String(zoom);
    },
  };
}

// ---------------------------------------------------------------- MHT
function renderMht(ctx) {
  const root = parseMime(latin1(ctx.u8));
  const parts = flatten(root);
  const main = parts.find((p) => p.type === 'text/html') || parts.find((p) => /^text\//.test(p.type));
  if (!main) throw new Error('Isi halaman tidak ditemukan di arsip MHT.');
  let html = decodeWith(main.data, main.charset || htmlCharset(main.data));
  if (main.type !== 'text/html') html = `<pre style="white-space:pre-wrap">${esc(html)}</pre>`;
  for (const p of parts) {
    if (p === main) continue;
    const loc = p.headers['content-location'];
    const cid = (p.headers['content-id'] || '').replace(/[<>]/g, '');
    const url = blobUrl(p.data, p.type || 'application/octet-stream');
    const repl = (needle) => {
      if (!needle) return;
      html = html.split(needle).join(url);
    };
    if (cid) repl('cid:' + cid);
    if (loc) {
      repl(loc);
      const base = loc.split(/[\\/]/).pop();
      if (base && base.length > 3) {
        const re = new RegExp(`(src|href)=(["'])([^"']*[\\\\/])?${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\2`, 'gi');
        html = html.replace(re, `$1=$2${url}$2`);
      }
    }
  }
  return showHtml(ctx, html);
}

// ---------------------------------------------------------------- email
function emailHead(meta, attachments, ctx) {
  const rows = [['Dari', meta.from], ['Kepada', meta.to], ['Cc', meta.cc], ['Tanggal', meta.date]].filter((r) => r[1]);
  const head = h('div', { class: 'mail-head' },
    h('div', { class: 'mail-subj' }, meta.subject || '(tanpa subjek)'),
    ...rows.map(([a, b]) => h('div', { class: 'mail-row' }, h('span', null, a), h('b', null, b))));
  if (attachments.length) {
    const list = h('div', { class: 'mail-att' });
    for (const a of attachments) {
      list.appendChild(h('button', { class: 'chip', html: icon('file') + esc(a.name || 'lampiran') + ` <small>${fmtSize(a.data.length)}</small>`, onclick: () => ctx.openChild(a.data, a.name || 'lampiran', a.type) }));
    }
    head.appendChild(list);
  }
  return head;
}

function renderEml(ctx) {
  const root = parseMime(latin1(ctx.u8));
  const H = root.headers;
  const meta = { subject: encodedWords(H.subject), from: encodedWords(H.from), to: encodedWords(H.to), cc: encodedWords(H.cc), date: H.date };
  const parts = flatten(root);
  const htmlPart = parts.find((p) => p.type === 'text/html' && !/attachment/i.test(p.headers['content-disposition'] || ''));
  const textPart = parts.find((p) => p.type === 'text/plain' && !/attachment/i.test(p.headers['content-disposition'] || ''));
  const atts = parts.filter((p) => p !== htmlPart && p !== textPart && (p.name || /attachment/i.test(p.headers['content-disposition'] || '')))
    .map((p) => ({ name: p.name, data: p.data, type: p.type }));
  let html;
  if (htmlPart) {
    html = decodeWith(htmlPart.data, htmlPart.charset);
    for (const p of parts) {
      const cid = (p.headers['content-id'] || '').replace(/[<>]/g, '');
      if (cid && p.data) html = html.split('cid:' + cid).join(blobUrl(p.data, p.type));
    }
  } else if (textPart) {
    html = `<pre style="white-space:pre-wrap;font-family:inherit">${esc(decodeWith(textPart.data, textPart.charset))}</pre>`;
  } else html = '<p>(email tanpa isi)</p>';
  return showHtml(ctx, html, { head: emailHead(meta, atts, ctx), withHead: true });
}

function renderMsg(ctx) {
  const cfb = ctx.det.cfb || readCFB(ctx.u8);
  const str = (id, entryList) => {
    const list = entryList || cfb.top;
    const u = list.find((e) => e.name.toUpperCase() === ('__substg1.0_' + id + '001F'));
    if (u) return new TextDecoder('utf-16le').decode(cfb.readEntry(u)).replace(/\u0000+$/, '');
    const a = list.find((e) => e.name.toUpperCase() === ('__substg1.0_' + id + '001E'));
    if (a) return decodeText(cfb.readEntry(a)).text.replace(/\u0000+$/, '');
    return '';
  };
  const bin = (id, entryList) => {
    const list = entryList || cfb.top;
    const e = list.find((x) => x.name.toUpperCase() === ('__substg1.0_' + id + '0102'));
    return e ? cfb.readEntry(e) : null;
  };
  const meta = { subject: str('0037'), from: [str('0C1A'), str('5D01') || str('0C1F')].filter(Boolean).join(' '), to: str('0E04'), cc: str('0E03') };
  const hdr = str('007D');
  const dm = /^Date:\s*(.+)$/im.exec(hdr);
  if (dm) meta.date = dm[1];
  const atts = [];
  for (const e of cfb.top) {
    if (e.type !== 1 || !/^__attach_version1\.0_/i.test(e.name)) continue;
    const kidsList = cfb.childrenOf(e);
    const data = bin('3701', kidsList);
    if (!data) continue;
    atts.push({ name: str('3707', kidsList) || str('3704', kidsList) || 'lampiran', data, type: str('370E', kidsList) });
  }
  let html;
  const hb = bin('1013');
  const hs = str('1013');
  if (hb) html = decodeText(hb).text;
  else if (hs) html = hs;
  else html = `<pre style="white-space:pre-wrap;font-family:inherit">${esc(str('1000') || '(email tanpa isi teks)')}</pre>`;
  return showHtml(ctx, html, { head: emailHead(meta, atts, ctx), withHead: true });
}

export async function render(ctx) {
  let v;
  if (ctx.kind === 'mht') v = renderMht(ctx);
  else if (ctx.kind === 'eml') v = ctx.sub === 'msg' ? renderMsg(ctx) : renderEml(ctx);
  else v = showHtml(ctx, decodeWith(ctx.u8, htmlCharset(ctx.u8)));
  await v.ready;
  return { search: v.search, zoomBy: v.zoomBy, dispose() {} };
}
