// Logo klub (plesetan) dan bendera negara, digambar sebagai SVG.
import { hashStr, luminance, esc } from './util.js';

const cache = new Map();

export function crestSVG(club, size = 40) {
  const key = club.id + ':' + size;
  if (cache.has(key)) return cache.get(key);
  const h = hashStr(club.id + club.name);
  const c1 = club.c1, c2 = club.c2;
  const shape = h % 4; // 0 perisai, 1 lingkaran, 2 perisai klasik, 3 segi enam
  const pattern = (h >> 3) % 5; // 0 polos, 1 garis vertikal, 2 setengah, 3 diagonal, 4 cincin
  const id = 'c' + h.toString(36);
  let clip;
  if (shape === 0) clip = 'M50 4 L92 16 L88 62 Q80 86 50 98 Q20 86 12 62 L8 16 Z';
  else if (shape === 1) clip = 'M50 4 A46 46 0 1 1 49.9 4 Z';
  else if (shape === 2) clip = 'M10 8 H90 V48 Q90 82 50 98 Q10 82 10 48 Z';
  else clip = 'M50 3 L92 27 L92 73 L50 97 L8 73 L8 27 Z';
  let fill = '';
  if (pattern === 1) {
    fill = `<rect width="100" height="100" fill="${c1}"/>` + [0, 1, 2, 3, 4].map((i) => (i % 2 ? `<rect x="${i * 20}" width="20" height="100" fill="${c2}"/>` : '')).join('');
  } else if (pattern === 2) {
    fill = `<rect width="100" height="100" fill="${c1}"/><rect x="50" width="50" height="100" fill="${c2}"/>`;
  } else if (pattern === 3) {
    fill = `<rect width="100" height="100" fill="${c1}"/><path d="M0 70 L70 0 H100 V10 L10 100 H0Z" fill="${c2}"/>`;
  } else if (pattern === 4) {
    fill = `<rect width="100" height="100" fill="${c2}"/><circle cx="50" cy="52" r="30" fill="${c1}"/>`;
  } else {
    fill = `<rect width="100" height="100" fill="${c1}"/><rect y="0" width="100" height="22" fill="${c2}"/>`;
  }
  const initials = club.short.slice(0, 3);
  const textBg = pattern === 4 ? c1 : (pattern === 2 || pattern === 1 ? '#000' : c1);
  const textColor = luminance(textBg) > 0.6 ? '#111' : '#fff';
  const badgeY = shape === 1 ? 58 : 60;
  const svg = `<svg class="crest" width="${size}" height="${size}" viewBox="0 0 100 100"><defs><clipPath id="${id}"><path d="${clip}"/></clipPath></defs>` +
    `<g clip-path="url(#${id})">${fill}</g>` +
    `<path d="${clip}" fill="none" stroke="${luminance(c1) > 0.8 ? '#333' : '#fff'}" stroke-width="5"/>` +
    (pattern === 1 || pattern === 2 ? `<rect x="22" y="${badgeY - 16}" width="56" height="26" rx="5" fill="rgba(0,0,0,.55)"/>` : '') +
    `<text x="50" y="${badgeY}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${initials.length > 2 ? 22 : 28}" fill="${pattern === 1 || pattern === 2 ? '#fff' : textColor}">${esc(initials)}</text>` +
    ((h >> 7) % 3 === 0 ? `<path d="M50 72 l3 6 6 .8-4.5 4 1.2 6L50 86l-5.7 2.8 1.2-6-4.5-4 6-.8z" fill="#ffd23f"/>` : '') +
    `</svg>`;
  cache.set(key, svg);
  return svg;
}

// Bendera sederhana
const FLAGS = {
  ENG: ['stc', '#ffffff', '#ce1124'], ITA: ['v3', '#009246', '#ffffff', '#ce2b37'], GER: ['h3', '#000000', '#dd0000', '#ffce00'],
  ESP: ['h3b', '#aa151b', '#f1bf00', '#aa151b'], IDN: ['h2', '#ce1126', '#ffffff'], DEN: ['nc', '#c60c30', '#ffffff'],
  TUR: ['moon', '#e30a17', '#ffffff'], FRA: ['v3', '#002395', '#ffffff', '#ed2939'], POR: ['v2', '#006600', '#ff0000'],
  BRA: ['dia', '#009c3b', '#ffdf00', '#002776'], ARG: ['h3', '#74acdf', '#ffffff', '#74acdf'], NED: ['h3', '#ae1c28', '#ffffff', '#21468b'],
  BEL: ['v3', '#000000', '#fdda24', '#ef3340'], CRO: ['h3', '#ff0000', '#ffffff', '#171796'], NOR: ['nc2', '#ba0c2f', '#ffffff', '#00205b'],
  SWE: ['nc', '#006aa7', '#fecc00'], POL: ['h2', '#ffffff', '#dc143c'], SRB: ['h3', '#c6363c', '#0c4076', '#ffffff'],
  SUI: ['cross', '#ff0000', '#ffffff'], AUT: ['h3', '#ed2939', '#ffffff', '#ed2939'], USA: ['h3', '#b22234', '#ffffff', '#3c3b6e'],
  MEX: ['v3', '#006847', '#ffffff', '#ce1126'], COL: ['h3b', '#fcd116', '#003893', '#ce1126'], URU: ['h3', '#ffffff', '#0038a8', '#ffffff'],
  NGA: ['v3', '#008751', '#ffffff', '#008751'], SEN: ['v3', '#00853f', '#fdef42', '#e31b23'], CIV: ['v3', '#f77f00', '#ffffff', '#009e60'],
  GHA: ['h3', '#ce1126', '#fcd116', '#006b3f'], CMR: ['v3', '#007a5e', '#ce1126', '#fcd116'], MAR: ['h2', '#c1272d', '#c1272d'],
  ALG: ['v2', '#006633', '#ffffff'], EGY: ['h3', '#ce1126', '#ffffff', '#000000'], JPN: ['circ', '#ffffff', '#bc002d'],
  KOR: ['circ', '#ffffff', '#cd2e3a'], AUS: ['h2', '#00008b', '#00008b'], SCO: ['x', '#005eb8', '#ffffff'], WAL: ['h2', '#ffffff', '#00b140'],
  IRL: ['v3', '#169b62', '#ffffff', '#ff883e'], CZE: ['h2', '#ffffff', '#d7141a'], UKR: ['h2', '#0057b7', '#ffd700'],
  GEO: ['stc', '#ffffff', '#ff0000'], SVK: ['h3', '#ffffff', '#0b4ea2', '#ee1c25'], HUN: ['h3', '#ce2939', '#ffffff', '#477050'],
  ECU: ['h3b', '#ffdd00', '#034ea2', '#ed1c24'], CAN: ['v3', '#ff0000', '#ffffff', '#ff0000'], JAM: ['x', '#009b3a', '#fed100'],
  MLI: ['v3', '#14b53a', '#fcd116', '#ce1126'], GUI: ['v3', '#ce1126', '#fcd116', '#009460'], SVN: ['h3', '#ffffff', '#0000ff', '#ff0000'],
  GRE: ['h3', '#0d5eaf', '#ffffff', '#0d5eaf'], ALB: ['h2', '#e41e20', '#e41e20'], BIH: ['h2', '#002395', '#fecb00'], ISL: ['nc2', '#02529c', '#ffffff', '#dc1e35'],
  FIN: ['nc', '#ffffff', '#003580'], KOS: ['h2', '#244aa5', '#244aa5'], PAR: ['h3', '#d52b1e', '#ffffff', '#0038a8'], VEN: ['h3', '#ffcc00', '#00247d', '#cf142b'],
  ZAM: ['h2', '#198a00', '#198a00'], COD: ['h2', '#007fff', '#007fff'], TUN: ['circ', '#e70013', '#ffffff'], ISR: ['h3', '#ffffff', '#0038b8', '#ffffff'],
  ARM: ['h3', '#d90012', '#0033a0', '#f2a800'], ROU: ['v3', '#002b7f', '#fcd116', '#ce1126'], CPV: ['h2', '#003893', '#003893'],
  BUR: ['h2', '#ef2b2d', '#009e49'], GAB: ['h3', '#009e60', '#fcd116', '#3a75c4'], ANG: ['h2', '#cc092f', '#000000'], NZL: ['h2', '#00247d', '#00247d'],
  PHI: ['h2', '#0038a8', '#ce1126'], GAM: ['h3', '#ce1126', '#0c1c8c', '#3a7728'], RSA: ['h3', '#e03c31', '#007749', '#001489'], MNE: ['h2', '#c40308', '#c40308'], TOG: ['h3', '#006a4e', '#ffce00', '#006a4e'], EQG: ['h3', '#3e9a00', '#ffffff', '#e32118'], GNB: ['v2', '#ce1126', '#fcd116'], THA: ['h3', '#a51931', '#f4f5f8', '#2d2a4a'], MAS: ['h3', '#cc0001', '#ffffff', '#cc0001'], VIE: ['h2', '#da251d', '#da251d'],
};
export function flagSVG(code, w = 24) {
  const f = FLAGS[code] || ['h2', '#888888', '#cccccc'];
  const [t, a, b, c] = f;
  const h = Math.round(w * 0.66);
  let inner = '';
  if (t === 'h3' || t === 'h3b') inner = `<rect width="30" height="20" fill="${a}"/><rect y="${t === 'h3b' ? 5 : 6.67}" width="30" height="${t === 'h3b' ? 10 : 6.67}" fill="${b}"/><rect y="${t === 'h3b' ? 15 : 13.33}" width="30" height="${t === 'h3b' ? 5 : 6.67}" fill="${c}"/>`;
  else if (t === 'v3') inner = `<rect width="10" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/><rect x="20" width="10" height="20" fill="${c}"/>`;
  else if (t === 'h2') inner = `<rect width="30" height="10" fill="${a}"/><rect y="10" width="30" height="10" fill="${b}"/>`;
  else if (t === 'v2') inner = `<rect width="12" height="20" fill="${a}"/><rect x="12" width="18" height="20" fill="${b}"/>`;
  else if (t === 'nc') inner = `<rect width="30" height="20" fill="${a}"/><rect x="9" width="3.5" height="20" fill="${b}"/><rect y="8.25" width="30" height="3.5" fill="${b}"/>`;
  else if (t === 'nc2') inner = `<rect width="30" height="20" fill="${a}"/><rect x="8" width="6" height="20" fill="${b}"/><rect y="7" width="30" height="6" fill="${b}"/><rect x="9.5" width="3" height="20" fill="${c}"/><rect y="8.5" width="30" height="3" fill="${c}"/>`;
  else if (t === 'stc') inner = `<rect width="30" height="20" fill="${a}"/><rect x="13" width="4" height="20" fill="${b}"/><rect y="8" width="30" height="4" fill="${b}"/>`;
  else if (t === 'cross') inner = `<rect width="30" height="20" fill="${a}"/><rect x="13" y="4" width="4" height="12" fill="${b}"/><rect x="9" y="8" width="12" height="4" fill="${b}"/>`;
  else if (t === 'moon') inner = `<rect width="30" height="20" fill="${a}"/><circle cx="12" cy="10" r="5" fill="${b}"/><circle cx="13.3" cy="10" r="4" fill="${a}"/><circle cx="18" cy="10" r="1.6" fill="${b}"/>`;
  else if (t === 'circ') inner = `<rect width="30" height="20" fill="${a}"/><circle cx="15" cy="10" r="5.5" fill="${b}"/>`;
  else if (t === 'dia') inner = `<rect width="30" height="20" fill="${a}"/><path d="M15 2L28 10 15 18 2 10z" fill="${b}"/><circle cx="15" cy="10" r="4" fill="${c}"/>`;
  else if (t === 'x') inner = `<rect width="30" height="20" fill="${a}"/><path d="M0 0L30 20M30 0L0 20" stroke="${b}" stroke-width="3.5"/>`;
  return `<svg class="flag" width="${w}" height="${h}" viewBox="0 0 30 20" preserveAspectRatio="none">${inner}<rect width="30" height="20" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1"/></svg>`;
}

export const NATIONS = {
  ENG: 'Inggris', ITA: 'Italia', GER: 'Jerman', ESP: 'Spanyol', IDN: 'Indonesia', DEN: 'Denmark', TUR: 'Turki', FRA: 'Prancis', POR: 'Portugal',
  BRA: 'Brasil', ARG: 'Argentina', NED: 'Belanda', BEL: 'Belgia', CRO: 'Kroasia', NOR: 'Norwegia', SWE: 'Swedia', POL: 'Polandia', SRB: 'Serbia',
  SUI: 'Swiss', AUT: 'Austria', USA: 'Amerika Serikat', MEX: 'Meksiko', COL: 'Kolombia', URU: 'Uruguay', NGA: 'Nigeria', SEN: 'Senegal',
  CIV: 'Pantai Gading', GHA: 'Ghana', CMR: 'Kamerun', MAR: 'Maroko', ALG: 'Aljazair', EGY: 'Mesir', JPN: 'Jepang', KOR: 'Korea Selatan',
  AUS: 'Australia', SCO: 'Skotlandia', WAL: 'Wales', IRL: 'Irlandia', CZE: 'Ceko', UKR: 'Ukraina', GEO: 'Georgia', SVK: 'Slovakia', HUN: 'Hungaria',
  ECU: 'Ekuador', CAN: 'Kanada', JAM: 'Jamaika', MLI: 'Mali', GUI: 'Guinea', SVN: 'Slovenia', GRE: 'Yunani', ALB: 'Albania', BIH: 'Bosnia',
  ISL: 'Islandia', FIN: 'Finlandia', KOS: 'Kosovo', PAR: 'Paraguay', VEN: 'Venezuela', ZAM: 'Zambia', COD: 'Kongo', TUN: 'Tunisia', ISR: 'Israel',
  ARM: 'Armenia', ROU: 'Rumania', CPV: 'Tanjung Verde', BUR: 'Burkina Faso', GAB: 'Gabon', ANG: 'Angola', NZL: 'Selandia Baru', PHI: 'Filipina',
  THA: 'Thailand', MAS: 'Malaysia', VIE: 'Vietnam', GAM: 'Gambia', RSA: 'Afrika Selatan', MNE: 'Montenegro', TOG: 'Togo', EQG: 'Guinea Ekuatorial', GNB: 'Guinea-Bissau',
};
