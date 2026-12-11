// Ikon SVG (garis), dipakai sebagai innerHTML.
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  more: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  open: '<path d="M3 7.5V18a2 2 0 002 2h14a2 2 0 002-2V9.5a2 2 0 00-2-2h-7L10 5H5a2 2 0 00-2 2.5z"/><path d="M12 11v6M9 14h6"/>',
  folder: '<path d="M3 7.5V18a2 2 0 002 2h14a2 2 0 002-2V9.5a2 2 0 00-2-2h-7L10 5H5a2 2 0 00-2 2.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  file: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>',
  files: '<path d="M9 7V5a2 2 0 012-2h6l4 4v10a2 2 0 01-2 2h-2"/><path d="M13 7H5a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V9z"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.5M8.2 13.2l7.6 4.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  zoomin: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6M11 8v6"/>',
  zoomout: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6"/>',
  fit: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><circle cx="12" cy="8" r=".8" fill="currentColor"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 5v6h-6"/>',
  page: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 016.5 3H20v15H6.5A2.5 2.5 0 004 20.5z"/><path d="M4 20.5A2.5 2.5 0 006.5 23H20v-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/>',
  sort: '<path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5"/>',
  grid: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9.5h17M3.5 15h17M9.5 3.5v17M15 3.5v17"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  warn: '<path d="M12 4l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.6" r=".8" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  goto: '<path d="M5 12h12M13 7l5 5-5 5"/>',
  text: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',
  chevr: '<path d="M9 5l7 7-7 7"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
}

/** Jenis file untuk lencana warna: label dan kelas warna. */
export function fileKind(name) {
  const e = (/\.([A-Za-z0-9]+)$/.exec(name || '') || [])[1];
  const x = (e || '').toLowerCase();
  if (x === 'pdf') return { label: 'PDF', cls: 'k-pdf', group: 'pdf' };
  if (/^(doc|docx|docm|dot|dotx|dotm|odt|ott|rtf|wps)$/.test(x)) return { label: x === 'rtf' ? 'RTF' : x === 'odt' ? 'ODT' : 'W', cls: 'k-word', group: 'word' };
  if (/^(xls|xlsx|xlsm|xlsb|xlt|xltx|xltm|ods|csv|tsv)$/.test(x)) return { label: x === 'csv' ? 'CSV' : x === 'ods' ? 'ODS' : 'X', cls: 'k-excel', group: 'excel' };
  if (/^(ppt|pptx|pptm|pps|ppsx|ppsm|pot|potx|odp)$/.test(x)) return { label: x === 'odp' ? 'ODP' : 'P', cls: 'k-ppt', group: 'ppt' };
  if (x === 'epub') return { label: 'EPUB', cls: 'k-epub', group: 'other' };
  if (/^(txt|md|log|json|xml|ini|cfg|yml|yaml|srt)$/.test(x)) return { label: 'TXT', cls: 'k-txt', group: 'text' };
  if (/^(html|htm|mht|mhtml|xhtml)$/.test(x)) return { label: 'WEB', cls: 'k-web', group: 'other' };
  if (/^(png|jpg|jpeg|gif|webp|bmp|svg)$/.test(x)) return { label: 'IMG', cls: 'k-img', group: 'other' };
  if (x === 'zip') return { label: 'ZIP', cls: 'k-zip', group: 'other' };
  return { label: (x || '?').slice(0, 4).toUpperCase(), cls: 'k-other', group: 'other' };
}
