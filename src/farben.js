// Dekore, Gestell- und Stofffarben (Annäherungen an gängige Büromöbel-Dekore)
export const DEKORE = {
  'Weiß': '#f1f0eb',
  'Lichtgrau': '#d2d3cf',
  'Ahorn': '#e2cb9f',
  'Buche': '#d6a774',
  'Eiche hell': '#c9a777',
  'Eiche': '#a88152',
  'Nussbaum': '#6e4d36',
  'Graphit': '#55585c',
  'Anthrazit': '#3b3e42',
  'Schwarz': '#232323',
};

export const GESTELLE = {
  'Weiß': '#f4f4f2',
  'Silber': '#b9bdc1',
  'Aluminium': '#a9aeb3',
  'Graphit': '#55585c',
  'Anthrazit': '#3b3e42',
  'Schwarz': '#1e1e1e',
};

export const STOFFE = {
  'Schwarz': '#262626',
  'Anthrazit': '#44474b',
  'Grau': '#8a8d90',
  'Blau': '#2f4c7e',
  'Petrol': '#2c6670',
  'Grün': '#4f6d4b',
  'Rot': '#9a2f2d',
  'Orange': '#c8692b',
  'Beige': '#cbb999',
  'Weiß': '#ecebe6',
};

export const BOEDEN = {
  'Teppich grau': '#9da0a2',
  'Teppich anthrazit': '#5d6064',
  'Parkett Eiche': '#c4a072',
  'Vinyl hell': '#d9d4ca',
  'Beton': '#b4b2ad',
  'Linoleum blau': '#7d8fa6',
};

export const WAENDE = {
  'Weiß': '#f4f3ef',
  'Hellgrau': '#dcdcd8',
  'Sand': '#e6dccb',
  'Salbei': '#c7d0c0',
  'Taubenblau': '#c4cfda',
};

// Welche Formen nutzen welche Farbpalette
export function palettenFuer(form) {
  switch (form) {
    case 'chair': case 'visitor': case 'stool': case 'armchair': case 'sofa': case 'pouf':
      return { haupt: ['Bezug', STOFFE], neben: ['Gestell', GESTELLE] };
    case 'panel': case 'deskpanel': case 'booth':
      return { haupt: ['Stoff', STOFFE], neben: ['Rahmen', GESTELLE] };
    case 'plant':
      return { haupt: ['Topf', DEKORE], neben: null };
    case 'floorlamp': case 'desklamp': case 'monitor':
      return { haupt: ['Farbe', GESTELLE], neben: null };
    case 'rug': case 'vase':
      return { haupt: ['Farbe', STOFFE], neben: null };
    case 'innerwall': case 'glasswall': case 'binders':
      return { haupt: ['Farbe', DEKORE], neben: null };
    case 'door': case 'window': case 'column': case 'radiator':
      return { haupt: ['Farbe', DEKORE], neben: null };
    default:
      return { haupt: ['Dekor', DEKORE], neben: ['Gestell', GESTELLE] };
  }
}

const FARBWOERTER = [
  ['schwarz', 'Schwarz'], ['anthrazit', 'Anthrazit'], ['graphit', 'Graphit'], ['weiß', 'Weiß'], ['weiss', 'Weiß'],
  ['buche', 'Buche'], ['ahorn', 'Ahorn'], ['nussbaum', 'Nussbaum'], ['eiche', 'Eiche'], ['lichtgrau', 'Lichtgrau'],
  ['silber', 'Silber'], ['alu', 'Aluminium'], ['grau', 'Lichtgrau'], ['blau', 'Blau'], ['rot', 'Rot'], ['grün', 'Grün'], ['orange', 'Orange'], ['beige', 'Beige'],
];

export function standardFarben(form, name = '') {
  const n = name.toLowerCase();
  const p = palettenFuer(form);
  let haupt = null;
  for (const [wort, farbe] of FARBWOERTER) {
    if (n.includes(wort) && p.haupt[1][farbe]) { haupt = farbe; break; }
  }
  if (!haupt) {
    haupt = {
      chair: 'Schwarz', visitor: 'Anthrazit', stool: 'Schwarz', armchair: 'Grau', sofa: 'Grau',
      panel: 'Grau', deskpanel: 'Grau', booth: 'Grau', plant: 'Weiß', cabinet: 'Lichtgrau', shelf: 'Lichtgrau',
      container: 'Lichtgrau', counter: 'Weiß', door: 'Weiß', window: 'Weiß', column: 'Lichtgrau', radiator: 'Weiß',
      board: 'Weiß', coatstand: 'Schwarz', floorlamp: 'Silber', pouf: 'Petrol', rug: 'Anthrazit', vase: 'Blau', monitor: 'Schwarz', desklamp: 'Silber',
    }[form] || 'Weiß';
  }
  let neben = null;
  if (p.neben) neben = n.includes('schwarz') ? 'Schwarz' : (form === 'chair' ? 'Schwarz' : 'Silber');
  return { haupt, neben };
}

export function farbwert(form, art, name) {
  const p = palettenFuer(form);
  const tab = art === 'neben' ? (p.neben ? p.neben[1] : GESTELLE) : p.haupt[1];
  return tab[name] || Object.values(tab)[0];
}
