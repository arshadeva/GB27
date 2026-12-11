// Pembaca RTF: mengubah Rich Text Format menjadi HTML (huruf, warna, perataan, tabel, gambar PNG/JPG).
import { h, esc, blobUrl } from '../util.js';
import { metafileImage } from '../lib/metasvg.js';
import { dibToBmp } from '../lib/emf.js';
import { makeSurface } from '../ui/surface.js';

const CHARSET_CP = { 0: 'windows-1252', 1: 'windows-1252', 2: 'windows-1252', 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 130: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250', 255: 'ibm437' };
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'generator', 'xmlnstbl', 'mmathPr', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'pgdsctbl', 'fldinst', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'annotation', 'atnid', 'atnauthor', 'bkmkstart', 'bkmkend', 'xe', 'tc', 'objdata', 'objclass', 'nonshppict', 'filetbl', 'listpicture', 'pnseclvl', 'shpinst', 'sp', 'falt', 'template', 'docvar', 'userprops', 'operator', 'author', 'title', 'company', 'wgrffmtfilter', 'blipuid', 'panose', 'fname', 'passwordhash', 'protusertbl', 'aftncn', 'aftnsep', 'aftnsepc', 'ftncn', 'ftnsep', 'ftnsepc']);
const DPI = 96 / 1440; // twip -> px

function cpDecoder(label) {
  try { return new TextDecoder(label); } catch (e) { return new TextDecoder('windows-1252'); }
}

export function rtfToHtml(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  const n = s.length;
  let pos = 0;
  let ansiCp = 'windows-1252';
  const fonts = {};
  const colors = [null];
  const out = [];
  let st = { b: 0, i: 0, u: 0, s: 0, fs: 24, cf: 0, cb: 0, f: -1, sup: 0, sub: 0, skip: 0, uc: 1, al: '', intbl: 0, hidden: 0 };
  const stack = [];
  let bytes = [];
  let para = '';
  let curSpan = null;
  let spanText = '';
  let table = null;
  let cellBuf = '';
  let row = null;
  let ucSkip = 0;
  let fontDef = null; // saat membaca fonttbl
  let colorDef = null;
  let pict = null;
  let fieldDepth = 0;
  let paraAl = '';
  let paraInTbl = false;

  const spanKey = () => [st.b, st.i, st.u, st.s, st.fs, st.cf, st.cb, st.sup, st.sub].join(',');
  function flushSpan() {
    if (!spanText) return;
    const css = [];
    if (st0.fs && st0.fs !== 24) css.push(`font-size:${st0.fs / 2}pt`);
    if (st0.cf && colors[st0.cf]) css.push('color:' + colors[st0.cf]);
    if (st0.cb && colors[st0.cb]) css.push('background:' + colors[st0.cb]);
    let t = spanText;
    if (st0.b) t = `<b>${t}</b>`;
    if (st0.i) t = `<i>${t}</i>`;
    if (st0.u) t = `<u>${t}</u>`;
    if (st0.s) t = `<s>${t}</s>`;
    if (st0.sup) t = `<sup>${t}</sup>`;
    if (st0.sub) t = `<sub>${t}</sub>`;
    para += css.length ? `<span style="${css.join(';')}">${t}</span>` : t;
    spanText = '';
  }
  let st0 = Object.assign({}, st);
  function addText(t) {
    if (st.skip || st.hidden) return;
    if (pict) return;
    const k = spanKey();
    if (curSpan !== k) { flushSpan(); curSpan = k; st0 = Object.assign({}, st); }
    spanText += esc(t).replace(/\t/g, '&emsp;');
  }
  function flushBytes() {
    if (!bytes.length) return;
    const cp = st.f >= 0 && fonts[st.f] && fonts[st.f].cp ? fonts[st.f].cp : ansiCp;
    const txt = cpDecoder(cp).decode(new Uint8Array(bytes));
    bytes = [];
    if (fontDef) { fontDef.name += txt; return; }
    addText(txt);
  }
  function endPara(tag = 'p') {
    flushBytes();
    flushSpan();
    curSpan = null;
    const html = para;
    para = '';
    if (paraInTbl || st.intbl) {
      cellBuf += (cellBuf ? '<br>' : '') + html;
      return;
    }
    if (table) closeTable();
    out.push(`<${tag}${paraAl ? ` style="text-align:${paraAl}"` : ''}>${html || '&nbsp;'}</${tag}>`);
  }
  function closeTable() {
    if (!table) return;
    if (row && row.length) table.push(row);
    out.push('<table>' + table.map((r) => '<tr>' + r.map((c) => `<td>${c || '&nbsp;'}</td>`).join('') + '</tr>').join('') + '</table>');
    table = null;
    row = null;
  }

  while (pos < n) {
    const ch = s[pos];
    if (ch === '{') {
      flushBytes();
      stack.push(Object.assign({}, st, { _font: fontDef, _color: colorDef, _pict: pict, _field: fieldDepth }));
      pos++;
      continue;
    }
    if (ch === '}') {
      flushBytes();
      if (pict && stack.length && stack[stack.length - 1]._pict !== pict) {
        // akhir grup gambar
        const p = pict;
        pict = null;
        const hex = p.hex.join('').replace(/[^0-9a-fA-F]/g, '');
        let b = null, mime = null;
        if (hex.length > 20 && p.type !== 'other') {
          b = new Uint8Array(hex.length >> 1);
          for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16);
          if (p.type === 'png' || p.type === 'jpeg') mime = 'image/' + p.type;
          else if (p.type === 'meta') { const m = metafileImage(b); if (m) { b = m.u8; mime = m.mime; } }
          else if (p.type === 'dib') { const m = dibToBmp(b, 0, b.length); if (m) { b = m.u8; mime = m.mime; } }
        }
        if (mime) {
          const url = blobUrl(b, mime);
          const w = p.wgoal ? p.wgoal * DPI : p.w ? p.w : null;
          flushSpan();
          para += `<img src="${url}"${w ? ` style="width:${Math.round(w * (p.scalex || 100) / 100)}px"` : ''}>`;
        } else if (hex.length > 20) {
          flushSpan();
          para += '<span class="img-missing">gambar</span>';
        }
      }
      const prev = stack.pop();
      if (fontDef && (!prev || prev._font !== fontDef)) {
        fonts[fontDef.id] = fontDef;
        fontDef = null;
      }
      if (prev) {
        const keepFont = prev._font;
        flushSpan();
        curSpan = null;
        st = prev;
        fontDef = keepFont && fonts[keepFont.id] === keepFont ? null : keepFont;
        colorDef = prev._color;
        if (!pict) pict = prev._pict && prev._pict.done ? null : prev._pict;
      }
      pos++;
      continue;
    }
    if (ch === '\\') {
      const nx = s[pos + 1];
      if (nx === undefined) break;
      if (/[a-zA-Z]/.test(nx)) {
        let j = pos + 1;
        while (j < n && /[a-zA-Z]/.test(s[j]) && j - pos < 34) j++;
        const word = s.slice(pos + 1, j);
        let numStr = '';
        if (s[j] === '-' || /[0-9]/.test(s[j] || '')) {
          let k = j + 1;
          while (k < n && /[0-9]/.test(s[k])) k++;
          numStr = s.slice(j, k);
          j = k;
        }
        if (s[j] === ' ') j++;
        pos = j;
        const num = numStr ? parseInt(numStr, 10) : null;
        if (word !== 'u' && word !== 'bin') flushBytes();
        if (word === 'bin') { pos += num || 0; continue; }
        if (word === 'shppict') { st.skip = 0; continue; }
        if (st.skip && word !== 'u') {
          continue;
        }
        if (pict) {
          if (word === 'pngblip') pict.type = 'png';
          else if (word === 'jpegblip') pict.type = 'jpeg';
          else if (word === 'emfblip' || word === 'wmetafile') pict.type = 'meta';
          else if (word === 'dibitmap') pict.type = 'dib';
          else if (word === 'wbitmap') pict.type = 'other';
          else if (word === 'picw') pict.w0 = num;
          else if (word === 'pich') pict.h0 = num;
          else if (word === 'picwgoal') pict.wgoal = num;
          else if (word === 'pichgoal') pict.hgoal = num;
          else if (word === 'picscalex') pict.scalex = num;
          continue;
        }
        switch (word) {
          case 'ansicpg': ansiCp = 'windows-' + num; if (num === 65001) ansiCp = 'utf-8'; break;
          case 'fonttbl': st.inFontTbl = 1; break;
          case 'colortbl': colorDef = { r: 0, g: 0, b: 0, set: false }; st.inColorTbl = 1; break;
          case 'f':
            if (st.inFontTbl) { fontDef = { id: num, name: '', cp: null }; }
            else st.f = num;
            break;
          case 'fcharset': if (fontDef) fontDef.cp = CHARSET_CP[num] || null; break;
          case 'cpg': if (fontDef && num) fontDef.cp = num === 65001 ? 'utf-8' : 'windows-' + num; break;
          case 'red': if (colorDef) { colorDef.r = num; colorDef.set = true; } break;
          case 'green': if (colorDef) { colorDef.g = num; colorDef.set = true; } break;
          case 'blue': if (colorDef) { colorDef.b = num; colorDef.set = true; } break;
          case 'pict': pict = { hex: [], type: null }; break;
          case 'shppict': break;
          case 'b': st.b = num === 0 ? 0 : 1; break;
          case 'i': st.i = num === 0 ? 0 : 1; break;
          case 'ul': st.u = num === 0 ? 0 : 1; break;
          case 'uld': case 'uldb': case 'ulw': case 'uldash': case 'ulth': st.u = 1; break;
          case 'ulnone': st.u = 0; break;
          case 'strike': case 'striked': st.s = num === 0 ? 0 : 1; break;
          case 'fs': st.fs = num || 24; break;
          case 'cf': st.cf = num || 0; break;
          case 'cb': case 'highlight': case 'chcbpat': st.cb = num || 0; break;
          case 'super': st.sup = 1; break;
          case 'sub': st.sub = 1; break;
          case 'nosupersub': st.sup = 0; st.sub = 0; break;
          case 'v': st.hidden = num === 0 ? 0 : 1; break;
          case 'plain': Object.assign(st, { b: 0, i: 0, u: 0, s: 0, fs: 24, cf: 0, cb: 0, sup: 0, sub: 0, hidden: 0 }); break;
          case 'uc': st.uc = num; break;
          case 'u': {
            flushBytes();
            let code = num < 0 ? num + 65536 : num;
            addText(String.fromCharCode(code));
            ucSkip = st.uc;
            // lewati karakter pengganti
            while (ucSkip > 0 && pos < n) {
              if (s[pos] === '\\' && s[pos + 1] === "'") { pos += 4; ucSkip--; }
              else if (s[pos] === '\\' || s[pos] === '{' || s[pos] === '}') break;
              else { pos++; ucSkip--; }
            }
            break;
          }
          case 'par': case 'sect': endPara(); break;
          case 'line': flushBytes(); flushSpan(); curSpan = null; para += '<br>'; break;
          case 'page': endPara(); out.push('<hr class="pg-break">'); break;
          case 'tab': addText('\t'); break;
          case 'emdash': addText('—'); break;
          case 'endash': addText('–'); break;
          case 'bullet': addText('•'); break;
          case 'lquote': addText('‘'); break;
          case 'rquote': addText('’'); break;
          case 'ldblquote': addText('“'); break;
          case 'rdblquote': addText('”'); break;
          case 'emspace': case 'enspace': case 'qmspace': addText(' '); break;
          case 'pard': paraAl = ''; st.intbl = 0; paraInTbl = false; break;
          case 'ql': paraAl = ''; break;
          case 'qc': paraAl = 'center'; break;
          case 'qr': paraAl = 'right'; break;
          case 'qj': paraAl = 'justify'; break;
          case 'intbl': st.intbl = 1; paraInTbl = true; break;
          case 'trowd': if (!table) table = []; if (!row) row = []; break;
          case 'cell': case 'nestcell':
            endPara();
            if (!table) table = [];
            if (!row) row = [];
            row.push(cellBuf);
            cellBuf = '';
            break;
          case 'row': case 'nestrow':
            if (cellBuf) { if (!row) row = []; row.push(cellBuf); cellBuf = ''; }
            if (!table) table = [];
            if (row) table.push(row);
            row = null;
            paraInTbl = false;
            st.intbl = 0;
            break;
          case 'fldrslt': break;
          default:
            if (SKIP.has(word)) st.skip = 1;
        }
        continue;
      }
      // simbol kontrol
      if (nx === "'") {
        const hx = s.substr(pos + 2, 2);
        pos += 4;
        if (st.skip) continue;
        if (pict) continue;
        bytes.push(parseInt(hx, 16));
        continue;
      }
      pos += 2;
      if (nx === '*') { st.skip = 1; continue; }
      flushBytes();
      if (st.skip) continue;
      if (nx === '\\' || nx === '{' || nx === '}') addText(nx);
      else if (nx === '~') addText(' ');
      else if (nx === '_') addText('‑');
      else if (nx === '\n' || nx === '\r') endPara();
      continue;
    }
    if (ch === '\r' || ch === '\n') { pos++; continue; }
    // teks biasa
    if (pict) {
      let j = pos;
      while (j < n && s[j] !== '\\' && s[j] !== '{' && s[j] !== '}') j++;
      pict.hex.push(s.slice(pos, j));
      pos = j;
      continue;
    }
    if (st.inColorTbl && ch === ';') {
      colors.push(colorDef && colorDef.set ? `rgb(${colorDef.r},${colorDef.g},${colorDef.b})` : null);
      colorDef = { r: 0, g: 0, b: 0, set: false };
      pos++;
      continue;
    }
    if (fontDef) {
      if (ch === ';') { fonts[fontDef.id] = fontDef; } else fontDef.name += ch;
      pos++;
      continue;
    }
    if (st.skip || st.inFontTbl || st.inColorTbl) { pos++; continue; }
    let j = pos;
    while (j < n && s[j] !== '\\' && s[j] !== '{' && s[j] !== '}' && s[j] !== '\r' && s[j] !== '\n') j++;
    flushBytes();
    // karakter 8-bit langsung (jarang): dekode sesuai codepage
    const chunk = s.slice(pos, j);
    if (/[\x80-\xff]/.test(chunk)) {
      for (let k = 0; k < chunk.length; k++) bytes.push(chunk.charCodeAt(k) & 255);
      flushBytes();
    } else addText(chunk);
    pos = j;
  }
  flushBytes();
  if (para || spanText) endPara();
  closeTable();
  return out.join('');
}

export async function render(ctx) {
  ctx.setLoading('Menyusun dokumen RTF…');
  const html = rtfToHtml(ctx.u8);
  const surf = makeSurface(ctx.host, { pageWidth: 794 + 16, fitPad: 0 });
  surf.content.appendChild(h('div', { class: 'paper doc-flow', style: { width: '794px', padding: '72px 76px', minHeight: '1123px' }, html }));
  surf.fitWidth(1);
  return docControls(surf);
}

export function docControls(surf) {
  let reading = false;
  return {
    search: surf.search,
    zoomBy: surf.zoomBy,
    fit: () => (reading ? surf.setZoom(1) : surf.fitWidth(1)),
    setReading(on) {
      reading = on;
      surf.scroller.classList.toggle('reading', on);
      if (on) surf.setZoom(1); else surf.fitWidth(1);
    },
    onResize: () => { if (!reading) surf.fitWidth(1); },
    dispose() {},
  };
}
