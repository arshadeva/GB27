// Pembaca teks: TXT, kode, log, JSON (dirapikan), Markdown, Word XML 2003, dan "tampilkan sebagai teks".
import { h, esc, decodeText, parseXml, desc } from '../util.js';
import { makeSurface } from '../ui/surface.js';

const ENCODINGS = ['utf-8', 'windows-1252', 'utf-16le', 'utf-16be', 'iso-8859-1', 'windows-1250', 'windows-1251', 'gbk', 'shift_jis', 'big5', 'euc-kr'];
const MAX = 3 * 1048576;

function printableStrings(u8) {
  // ambil potongan teks yang terbaca dari file biner
  const out = [];
  let cur = '';
  for (let i = 0; i < u8.length && out.length < 20000; i++) {
    const c = u8[i];
    if ((c >= 32 && c < 127) || c === 9 || c >= 160) cur += String.fromCharCode(c);
    else {
      if (cur.length >= 4) out.push(cur);
      cur = '';
    }
  }
  if (cur.length >= 4) out.push(cur);
  // UTF-16LE
  let w = '';
  for (let i = 0; i + 1 < u8.length && out.length < 40000; i += 2) {
    const c = u8[i] | (u8[i + 1] << 8);
    if ((c >= 32 && c < 0xd800 && c !== 0xfffe) || c === 9) w += String.fromCharCode(c);
    else {
      if (w.length >= 6) out.push(w);
      w = '';
    }
  }
  if (w.length >= 6) out.push(w);
  return out.join('\n');
}

function inline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<span class="img-missing">$1</span>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (m, t, u) => `<a href="${u.replace(/"/g, '&quot;')}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_]+)__/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>');
}

export function markdown(src) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let html = '';
  let i = 0;
  let list = null;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      closeList();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      html += `<pre class="md-code">${esc(buf.join('\n'))}</pre>`;
      continue;
    }
    const hm = /^(#{1,6})\s+(.*)$/.exec(line);
    if (hm) { closeList(); html += `<h${hm[1].length}>${inline(esc(hm[2]))}</h${hm[1].length}>`; i++; continue; }
    if (/^\s*(\*\s*\*\s*\*|-\s*-\s*-|_\s*_\s*_)[\s*_-]*$/.test(line)) { closeList(); html += '<hr>'; i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-+/.test(lines[i + 1])) {
      closeList();
      const row = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(esc(c.trim())));
      html += '<table><tr>' + row(line).map((c) => `<th>${c}</th>`).join('') + '</tr>';
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) html += '<tr>' + row(lines[i++]).map((c) => `<td>${c}</td>`).join('') + '</tr>';
      html += '</table>';
      continue;
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      const t = ul ? 'ul' : 'ol';
      if (list !== t) { closeList(); html += `<${t}>`; list = t; }
      html += `<li>${inline(esc((ul || ol)[1]))}</li>`;
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      closeList();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      html += `<blockquote>${inline(esc(buf.join(' ')))}</blockquote>`;
      continue;
    }
    if (!line.trim()) { closeList(); i++; continue; }
    closeList();
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#|```|\s*[-*+]\s|\s*\d+[.)]\s|>|\s*\|)/.test(lines[i])) buf.push(lines[i++]);
    html += `<p>${inline(esc(buf.join('\n'))).replace(/\n/g, '<br>')}</p>`;
  }
  closeList();
  return html;
}

function jsonHtml(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { return null; }
  const s = JSON.stringify(obj, null, 2);
  return esc(s).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, (m, str, colon, kw, n) => {
    if (str) return colon ? `<span class="j-k">${str}</span>${colon}` : `<span class="j-s">${str}</span>`;
    if (kw) return `<span class="j-b">${kw}</span>`;
    return `<span class="j-n">${n}</span>`;
  });
}

function wordXmlHtml(text) {
  const doc = parseXml(text);
  let html = '';
  for (const p of desc(doc, 'p')) {
    const t = desc(p, 't').map((x) => x.textContent).join('');
    html += `<p>${esc(t) || '&nbsp;'}</p>`;
  }
  return html;
}

export async function render(ctx) {
  const u8 = ctx.u8;
  const kind = ctx.kind;
  let enc = null;
  let wrapOn = true;
  const surf = makeSurface(ctx.host, { cls: 'text-surf', fitPad: 0 });

  function draw() {
    let text;
    let encName;
    if (ctx.sub === 'raw' && !enc) {
      const d = decodeText(u8.subarray(0, Math.min(u8.length, 4096)));
      text = /[\u0000-\u0008]/.test(d.text) ? printableStrings(u8) : decodeText(u8).text;
      encName = 'teks yang terbaca';
    } else {
      const d = decodeText(u8, enc);
      text = d.text;
      encName = d.enc;
    }
    let truncated = false;
    if (text.length > MAX) { text = text.slice(0, MAX); truncated = true; }
    surf.content.innerHTML = '';
    let el;
    if (kind === 'json') {
      const jh = jsonHtml(text);
      el = h('pre', { class: 'txt code' + (wrapOn ? ' wrap' : ''), html: jh || esc(text) });
    } else if (kind === 'markdown') {
      el = h('div', { class: 'paper md', html: markdown(text) });
    } else if (kind === 'wordxml') {
      el = h('div', { class: 'paper doc-flow', style: { padding: '24px' }, html: wordXmlHtml(text) });
    } else {
      const code = /^(js|ts|css|java|kt|py|c|cpp|h|cs|php|go|rs|sh|bat|sql|xml|json|yml|yaml|ini|cfg|conf|properties|gradle|log)$/.test(ctx.sub || '');
      el = h('pre', { class: 'txt' + (code ? ' code' : '') + (wrapOn ? ' wrap' : '') }, text);
    }
    surf.content.appendChild(el);
    if (truncated) surf.content.appendChild(h('div', { class: 'more-note' }, 'File sangat besar: hanya 3 juta karakter pertama yang ditampilkan.'));
    ctx.setSubtitle(`Teks · ${encName}`);
  }
  draw();

  return {
    search: surf.search,
    zoomBy: surf.zoomBy,
    fit: () => surf.setZoom(1),
    extra: () => [
      { label: wrapOn ? 'Matikan potong baris' : 'Potong baris panjang', icon: 'text', act: () => { wrapOn = !wrapOn; draw(); } },
      { label: 'Ganti encoding teks…', icon: 'text', act: () => ctx.openSheet('Encoding', ENCODINGS.map((e) => ({ label: e.toUpperCase(), icon: e === enc ? 'check' : 'text', act: () => { enc = e; draw(); } }))) },
    ],
    dispose() {},
  };
}
