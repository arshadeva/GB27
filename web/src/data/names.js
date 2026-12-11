// Nama fiktif untuk pemain yang di-generate, per kelompok bahasa.
const N = {
  en: {
    f: 'Jack Harry Oliver George Charlie Jacob Alfie Noah Leo Archie Callum Kieran Ryan Lewis Jamie Connor Mason Tyler Ben Sam Joe Dan Josh Kyle Reece Ethan Liam Owen Rhys Toby',
    l: 'Smith Jones Taylor Brown Walker Wright Hughes Edwards Green Hall Wood Harris Clarke Turner Hill Cooper Ward Morris Moore King Baker Carter Bennett Parker Shaw Fletcher Barnes Cole Palmer Webb Bishop Knight Hayes Stone Ellis',
  },
  it: {
    f: 'Luca Marco Matteo Andrea Lorenzo Alessandro Davide Simone Federico Riccardo Gabriele Stefano Nicolo Tommaso Pietro Giacomo Filippo Emanuele Daniele Fabio',
    l: 'Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti DeLuca Mancini Costa Giordano Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferri Galli Leone Longo',
  },
  de: {
    f: 'Lukas Leon Finn Jonas Paul Felix Maximilian Elias Niklas Tim Jan Moritz Florian Tobias Julian Kevin Marco Dennis Sebastian Fabian',
    l: 'Muller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Neumann Schwarz Zimmermann Braun Kruger Hofmann Hartmann Lange Werner Krause Lehmann Kaiser Fuchs Vogel Keller Berger',
  },
  es: {
    f: 'Pablo Alejandro Daniel Javier Sergio Carlos Diego Adrian Alvaro Mario Raul Ivan Hugo Marcos Jorge Ruben Victor Iker Unai Mateo',
    l: 'Garcia Fernandez Gonzalez Rodriguez Lopez Martinez Sanchez Perez Gomez Martin Jimenez Ruiz Hernandez Diaz Moreno Alvarez Romero Navarro Torres Dominguez Vazquez Ramos Gil Serrano Blanco Molina Castro Ortega Rubio Medina',
  },
  pt: {
    f: 'Joao Pedro Lucas Gabriel Mateus Rafael Thiago Bruno Felipe Gustavo Diogo Tiago Andre Rodrigo Vitor Caio Leandro Renan Igor Murilo',
    l: 'Silva Santos Oliveira Souza Pereira Costa Rodrigues Almeida Nascimento Lima Araujo Carvalho Gomes Ribeiro Martins Rocha Barbosa Ferreira Mendes Cardoso Teixeira Moura Freitas Pinto Correia',
  },
  fr: {
    f: 'Lucas Hugo Theo Nathan Enzo Mathis Louis Rayan Yanis Adam Kylian Moussa Ibrahim Amadou Mamadou Ousmane Youssouf Sofiane Karim Malik',
    l: 'Martin Bernard Dubois Durand Lefevre Moreau Laurent Simon Michel Garnier Faure Rousseau Blanc Guerin Diallo Traore Kone Camara Toure Diop Ndiaye Sissoko Cisse Coulibaly Fofana Kante Mendy Sarr Bamba Doumbia',
  },
  nl: {
    f: 'Daan Sem Lars Milan Bram Thijs Jesse Ruben Stijn Niels Koen Joris Bas Wout Tim Luuk Jens Rick Mees Sven',
    l: 'deJong deVries vanDijk Bakker Janssen Visser Smit Meijer deBoer Mulder deGroot Bos Vos Peters Hendriks vanLeeuwen Dekker Brouwer deWit Dijkstra Smits vandenBerg Kuipers Verhoeven',
  },
  id: {
    f: 'Rizky Ahmad Dimas Fajar Bagus Andika Yoga Arif Reza Rendy Muhammad Ilham Hendra Rachmat Febri Asnawi Pratama Saddil Ramadhan Hansamu Wahyu Taufik Yudha Aji Irfan Ridwan Doni Eka Fikri Dendi',
    l: 'Saputra Pratama Nugroho Hidayat Santoso Wijaya Kurniawan Setiawan Gunawan Purnomo Siregar Simanjuntak Sitorus Lubis Nasution Harahap Rahman Putra Ramadhani Firmansyah Hakim Sihombing Tampubolon Wanggai Mofu Sanadi Kogoya Bonai Maulana Septian',
  },
  dk: {
    f: 'Mads Rasmus Mikkel Jonas Kasper Anders Oliver Emil Frederik Magnus Lucas Victor Christian Andreas Jesper Nikolaj Sebastian Mathias Lasse Simon',
    l: 'Jensen Nielsen Hansen Pedersen Andersen Christensen Larsen Sorensen Rasmussen Jorgensen Petersen Madsen Kristensen Olsen Thomsen Poulsen Johansen Knudsen Mortensen Moller Berg Lindqvist Eriksson Holm Dahl',
  },
  tr: {
    f: 'Emre Burak Mert Can Arda Kerem Yusuf Ahmet Mehmet Mustafa Hakan Oguz Cenk Baris Serdar Ozan Kaan Umut Efe Furkan',
    l: 'Yilmaz Kaya Demir Sahin Celik Yildiz Yildirim Ozturk Aydin Ozdemir Arslan Dogan Kilic Aslan Cetin Kara Koc Kurt Ozkan Simsek Polat Erdogan Aksoy Guler Tekin Korkmaz Bulut Keskin Unal Karaca',
  },
  af: {
    f: 'Victor Samuel Emmanuel Kelechi Chidi Kwame Kofi Yaw Abdul Joseph Daniel Moses Peter Isaac Taiwo Kehinde Ademola Tunde Jordan Felix',
    l: 'Okafor Okonkwo Adeyemi Mensah Asante Boateng Owusu Osei Eze Nwosu Balogun Afolabi Ogunleye Amartey Agyemang Ndidi Onyeka Musa Iheanacho Danso Sarpong Appiah Ayew Partey',
  },
  sl: {
    f: 'Luka Ivan Marko Petar Nikola Stefan Filip Josip Mateo Dusan Jakub Tomas Andriy Oleksandr Mykola Pavel Lukas Michal Bartosz Kamil',
    l: 'Kovac Horvat Novak Petrovic Jovanovic Nikolic Markovic Babic Juric Peric Kowalski Nowak Wisniewski Wojcik Kaminski Lewicki Shevchenko Bondarenko Kovalenko Dvorak Svoboda Cerny Prochazka Kral',
  },
  jp: {
    f: 'Takumi Daichi Kaito Ren Haruto Sota Yuto Ryo Kenta Shota Takeshi Hiroki Kazuki Daiki Yuki',
    l: 'Sato Suzuki Takahashi Tanaka Watanabe Ito Yamamoto Nakamura Kobayashi Kato Yoshida Yamada Sasaki Matsumoto Inoue Kimura Hayashi Ueda Endo Mitoma',
  },
  kr: {
    f: 'Min-jae Heung-min Jae-sung Hee-chan Kang-in Seung-ho Ui-jo Woo-yeong Jun-ho Tae-hwan',
    l: 'Kim Lee Park Choi Jung Kang Cho Yoon Jang Lim Han Oh Seo Shin Kwon',
  },
};

export const NAT_LANG = {
  ENG: 'en', SCO: 'en', WAL: 'en', IRL: 'en', USA: 'en', AUS: 'en', CAN: 'en', JAM: 'en', NZL: 'en',
  ITA: 'it', GER: 'de', AUT: 'de', SUI: 'de', ESP: 'es', ARG: 'es', MEX: 'es', COL: 'es', URU: 'es', ECU: 'es', PAR: 'es', VEN: 'es',
  POR: 'pt', BRA: 'pt', CPV: 'pt', ANG: 'pt', FRA: 'fr', BEL: 'fr', SEN: 'fr', CIV: 'fr', ALG: 'fr', MAR: 'fr', CMR: 'fr', GUI: 'fr', MLI: 'fr', TUN: 'fr', BUR: 'fr', GAB: 'fr', COD: 'fr',
  NED: 'nl', IDN: 'id', DEN: 'dk', NOR: 'dk', SWE: 'dk', ISL: 'dk', FIN: 'dk', TUR: 'tr', NGA: 'af', GHA: 'af', EGY: 'af', ZAM: 'af',
  CRO: 'sl', SRB: 'sl', POL: 'sl', CZE: 'sl', UKR: 'sl', SVK: 'sl', SVN: 'sl', BIH: 'sl', HUN: 'sl', ROU: 'sl', GEO: 'sl', KOS: 'sl', ALB: 'sl', GRE: 'sl', ARM: 'sl',
  JPN: 'jp', KOR: 'kr',
};

const cache = {};
function lists(lang) {
  if (!cache[lang]) {
    const d = N[lang] || N.en;
    cache[lang] = { f: d.f.split(' '), l: d.l.split(' ').map((s) => s.replace(/^(de|van|vanden)([A-Z])/, (m, a, b) => a.replace('vanden', 'van den') + ' ' + b)) };
  }
  return cache[lang];
}
export function genName(nat, r) {
  const L = lists(NAT_LANG[nat] || 'en');
  const f = L.f[Math.floor(r() * L.f.length)];
  const l = L.l[Math.floor(r() * L.l.length)];
  return f + ' ' + l;
}

// Negara asing yang sering muncul per liga
export const FOREIGN_POOL = {
  ENG: ['FRA', 'BRA', 'ESP', 'POR', 'NED', 'BEL', 'ARG', 'NGA', 'GHA', 'SEN', 'DEN', 'NOR', 'GER', 'SCO', 'IRL', 'USA', 'JPN', 'COL', 'URU', 'SWE', 'CIV', 'WAL'],
  ITA: ['FRA', 'BRA', 'ARG', 'NED', 'BEL', 'SRB', 'CRO', 'POR', 'ESP', 'NGA', 'SEN', 'POL', 'DEN', 'SUI', 'SWE', 'URU', 'GER', 'ALB', 'KOS'],
  GER: ['FRA', 'AUT', 'SUI', 'NED', 'DEN', 'BEL', 'CRO', 'POL', 'JPN', 'KOR', 'USA', 'BRA', 'GHA', 'NGA', 'SWE', 'NOR', 'CZE', 'HUN', 'BIH'],
  ESP: ['ARG', 'BRA', 'URU', 'FRA', 'POR', 'COL', 'MAR', 'SEN', 'NED', 'BEL', 'MEX', 'JPN', 'VEN', 'ECU', 'GER', 'CRO'],
  IDN: ['BRA', 'ARG', 'JPN', 'ESP', 'POR', 'NED', 'KOR', 'AUS', 'MEX', 'COL', 'NGA', 'CRO'],
  DEN: ['SWE', 'NOR', 'ISL', 'FIN', 'GER', 'NED', 'NGA', 'GHA', 'BRA', 'POL', 'AUT', 'SUI', 'JPN'],
  TUR: ['BRA', 'POR', 'FRA', 'NED', 'BEL', 'NGA', 'SEN', 'CMR', 'POL', 'CRO', 'SRB', 'GER', 'ARG', 'COL', 'MAR', 'BIH', 'ALB'],
};
