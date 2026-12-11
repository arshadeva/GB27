// Mengenali jenis dokumen dari isi file (bukan cuma dari ekstensi), supaya file yang salah nama tetap terbuka.
import { asciiAt, decodeText, extOf } from './util.js';
import { isCFB, readCFB } from './lib/cfb.js';
import { isZip, zipEntries, storedContent } from './lib/zipnames.js';

export const KIND_NAME = {
  pdf: 'PDF', docx: 'Word', doc: 'Word 97-2003', sheet: 'Spreadsheet', pptx: 'PowerPoint', ppt: 'PowerPoint 97-2003',
  rtf: 'Rich Text', odt: 'OpenDocument Teks', odp: 'OpenDocument Presentasi', epub: 'E-book EPUB', html: 'Halaman Web',
  mht: 'Arsip Web (MHT)', text: 'Teks', json: 'JSON', markdown: 'Markdown', image: 'Gambar', zip: 'Arsip ZIP',
  encrypted: 'Dokumen terkunci', unknown: 'Tidak dikenal', xps: 'XPS', wordxml: 'Word XML', eml: 'Email',
};

const TEXT_EXT = new Set(['txt', 'log', 'ini', 'cfg', 'conf', 'yml', 'yaml', 'srt', 'vtt', 'sql', 'js', 'ts', 'css', 'java', 'kt', 'py', 'c', 'cpp', 'h', 'cs', 'php', 'go', 'rs', 'sh', 'bat', 'properties', 'gradle', 'tex', 'nfo', 'lrc']);

function isPdf(u8) {
  const n = Math.min(u8.length - 5, 1024);
  for (let i = 0; i < n; i++) if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46 && u8[i + 4] === 0x2d) return true;
  return false;
}

function imageType(u8) {
  if (u8.length < 12) return null;
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'png';
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
  if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) return 'gif';
  if (asciiAt(u8, 0, 4) === 'RIFF' && asciiAt(u8, 8, 4) === 'WEBP') return 'webp';
  if (u8[0] === 0x42 && u8[1] === 0x4d && u8.length > 26) return 'bmp';
  if (asciiAt(u8, 4, 8) === 'ftypavif') return 'avif';
  if ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x2a) || (u8[0] === 0x4d && u8[1] === 0x4d && u8[3] === 0x2a)) return 'tiff';
  if (/^ftyp(heic|heix|mif1|msf1)/.test(asciiAt(u8, 4, 8))) return 'heic';
  return null;
}

function looksBinary(u8) {
  const n = Math.min(u8.length, 4096);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const c = u8[i];
    if (c === 0) return true;
    if (c < 9 || (c > 13 && c < 32 && c !== 27)) bad++;
  }
  return bad > n * 0.05;
}

/**
 * Mengembalikan { kind, sub } — kind menentukan pembaca yang dipakai.
 */
export function detect(u8, name, mime) {
  const ext = extOf(name);
  mime = (mime || '').toLowerCase();
  if (!u8 || u8.length === 0) return { kind: 'empty' };

  if (isPdf(u8)) return { kind: 'pdf' };

  if (isZip(u8)) {
    let entries = [];
    try { entries = zipEntries(u8); } catch (e) { entries = []; }
    const names = entries.map((e) => e.name);
    const has = (n) => names.includes(n);
    const starts = (p) => names.some((n) => n.startsWith(p));
    const mt = entries.find((e) => e.name === 'mimetype');
    let mtype = '';
    if (mt) {
      const c = storedContent(u8, mt);
      if (c) mtype = asciiAt(c, 0, Math.min(c.length, 100)).trim();
    }
    if (mtype === 'application/epub+zip' || has('META-INF/container.xml') && names.some((n) => /\.opf$/i.test(n))) return { kind: 'epub' };
    if (mtype.includes('opendocument.text') || (!mtype && has('content.xml') && /^(odt|ott)$/.test(ext))) return { kind: 'odt' };
    if (mtype.includes('opendocument.spreadsheet') || (!mtype && has('content.xml') && /^(ods|ots)$/.test(ext))) return { kind: 'sheet', sub: 'ods' };
    if (mtype.includes('opendocument.presentation') || (!mtype && has('content.xml') && /^(odp|otp)$/.test(ext))) return { kind: 'odp' };
    if (mtype.includes('opendocument.graphics')) return { kind: 'odp', sub: 'odg' };
    if (has('word/document.xml') || starts('word/')) return { kind: 'docx' };
    if (has('xl/workbook.xml') || has('xl/workbook.bin') || starts('xl/')) return { kind: 'sheet', sub: has('xl/workbook.bin') ? 'xlsb' : 'xlsx' };
    if (has('ppt/presentation.xml') || starts('ppt/')) return { kind: 'pptx' };
    if (names.some((n) => /\.fdseq$/i.test(n))) return { kind: 'xps' };
    if (has('content.xml')) return { kind: 'odt' };
    if (names.length && names.every((n) => /^(word|xl|ppt)\//.test(n) === false) && has('[Content_Types].xml')) {
      // dokumen OOXML dengan struktur tidak biasa: tebak dari ekstensi
      if (/^doc/.test(ext)) return { kind: 'docx' };
      if (/^xl/.test(ext)) return { kind: 'sheet', sub: 'xlsx' };
      if (/^pp|^pot/.test(ext)) return { kind: 'pptx' };
    }
    return { kind: 'zip' };
  }

  if (isCFB(u8)) {
    let cfb = null;
    try { cfb = readCFB(u8); } catch (e) { cfb = null; }
    if (cfb) {
      if (cfb.has('EncryptedPackage') || cfb.has('EncryptionInfo')) return { kind: 'encrypted', sub: 'ooxml' };
      if (cfb.has('WordDocument')) return { kind: 'doc', cfb };
      if (cfb.has('Workbook') || cfb.has('Book')) return { kind: 'sheet', sub: 'xls' };
      if (cfb.has('PowerPoint Document')) return { kind: 'ppt', cfb };
      if (cfb.has('__properties_version1.0') || cfb.names.some((n) => n.startsWith('__substg1.0_'))) return { kind: 'eml', sub: 'msg', cfb };
    }
    if (/^xl/.test(ext)) return { kind: 'sheet', sub: 'xls' };
    if (/^doc|^dot/.test(ext)) return { kind: 'doc', cfb };
    if (/^pp|^pot/.test(ext)) return { kind: 'ppt', cfb };
    return { kind: 'unknown', sub: 'cfb' };
  }

  const head = asciiAt(u8, 0, 16);
  if (head.startsWith('{\\rtf') || head.startsWith('{\\urtf')) return { kind: 'rtf' };

  const img = imageType(u8);
  if (img) return { kind: 'image', sub: img };

  // BIFF2-5 tanpa CFB (XLS sangat lama)
  if (u8[0] === 0x09 && (u8[1] === 0x00 || u8[1] === 0x02 || u8[1] === 0x04) && u8[3] === 0x00) return { kind: 'sheet', sub: 'xls' };

  if (looksBinary(u8)) {
    // UTF-16 teks punya banyak byte nol
    const t = decodeText(u8.subarray(0, Math.min(u8.length, 4096)));
    if (t.enc.startsWith('UTF-16')) return textKind(ext, t.text);
    if (/^(xls|xlsx)$/.test(ext)) return { kind: 'sheet', sub: 'xls' };
    return { kind: 'unknown' };
  }

  const sample = decodeText(u8.subarray(0, Math.min(u8.length, 8192))).text;
  return textKind(ext, sample, mime);
}

function textKind(ext, sample, mime = '') {
  const s = sample.replace(/^﻿/, '').trimStart();
  const low = s.slice(0, 3000).toLowerCase();
  if (/^mime-version:/i.test(s) || (/^(from|date|subject|content-type):/im.test(s.slice(0, 2000)) && /multipart\/related|text\/html/i.test(s.slice(0, 4000)))) {
    if (/multipart\/related/i.test(low) || /^(mht|mhtml)$/.test(ext)) return { kind: 'mht' };
    return { kind: 'eml', sub: 'eml' };
  }
  if (low.includes('urn:schemas-microsoft-com:office:spreadsheet') || low.includes('progid="excel.sheet"')) return { kind: 'sheet', sub: 'xml2003' };
  if (low.includes('<w:worddocument') || low.includes('progid="word.document"')) return { kind: 'wordxml' };
  if (low.startsWith('<svg') || (low.startsWith('<?xml') && low.includes('<svg'))) return { kind: 'image', sub: 'svg' };
  const isHtml = /^<!doctype html|^<html|^<head|^<body|^<table|^<meta/.test(low) || (/<html[\s>]/.test(low) && /<body[\s>]/.test(low));
  if (isHtml) {
    if (/^(xls|xlsx|xlsm|csv)$/.test(ext) || low.includes('urn:schemas-microsoft-com:office:excel')) return { kind: 'sheet', sub: 'html' };
    return { kind: 'html' };
  }
  if (/^(csv|tsv|tab)$/.test(ext) || mime.includes('csv') || mime.includes('tab-separated')) return { kind: 'sheet', sub: ext === 'tsv' || ext === 'tab' ? 'tsv' : 'csv' };
  if (/^(xls|xlsx)$/.test(ext)) {
    // banyak "xls" dari sistem lain sebenarnya CSV / tab
    return { kind: 'sheet', sub: s.split('\n')[0].includes('\t') ? 'tsv' : 'csv' };
  }
  if (ext === 'json' || ext === 'geojson' || mime.includes('json')) return { kind: 'json' };
  if (/^(md|markdown)$/.test(ext) || mime.includes('markdown')) return { kind: 'markdown' };
  if (/^(xml|svg|xsl|plist|rss|opf|ncx|kml|gpx)$/.test(ext) || low.startsWith('<?xml')) return { kind: 'text', sub: 'xml' };
  if (TEXT_EXT.has(ext)) return { kind: 'text', sub: ext };
  return { kind: 'text' };
}
