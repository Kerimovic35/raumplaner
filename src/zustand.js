// Projektzustand, Rückgängig/Wiederholen, Speicherung
import { standardFarben } from './farben.js';

export const WANDSTAERKE = 150; // mm, außerhalb des Innenmaßes gezeichnet

// Feste Raumelemente (nicht aus dem Inwerk-Sortiment)
export const RAUMELEMENTE = [
  // Türen
  { id: 'r-tuer', name: 'Tür (1-flüglig)', typ: 'Tür', form: 'door', b: 1010, t: 150, h: 2130, gruppe: 'Raumelemente' },
  { id: 'r-tuer2', name: 'Tür (2-flüglig)', typ: 'Tür', form: 'door', b: 1760, t: 150, h: 2130, gruppe: 'Raumelemente', zweifl: true },
  { id: 'r-glastuer', name: 'Glastür', typ: 'Tür', form: 'door', b: 1010, t: 150, h: 2130, gruppe: 'Raumelemente', variante: 'glas' },
  { id: 'r-schiebetuer', name: 'Schiebetür', typ: 'Tür', form: 'door', b: 1010, t: 150, h: 2130, gruppe: 'Raumelemente', variante: 'schiebe' },
  { id: 'r-durchgang', name: 'Durchgang (ohne Tür)', typ: 'Tür', form: 'door', b: 1200, t: 150, h: 2130, gruppe: 'Raumelemente', variante: 'offen' },
  // Fenster
  { id: 'r-fenster1', name: 'Fenster 1-flüglig', typ: 'Fenster', form: 'window', b: 800, t: 150, h: 1400, z: 850, fluegel: 1, gruppe: 'Raumelemente' },
  { id: 'r-fenster', name: 'Fenster 2-flüglig', typ: 'Fenster', form: 'window', b: 1250, t: 150, h: 1400, z: 850, fluegel: 2, gruppe: 'Raumelemente' },
  { id: 'r-fenster3', name: 'Fenster 3-flüglig', typ: 'Fenster', form: 'window', b: 1900, t: 150, h: 1400, z: 850, fluegel: 3, gruppe: 'Raumelemente' },
  { id: 'r-fensterband', name: 'Fensterband', typ: 'Fenster', form: 'window', b: 3000, t: 150, h: 1600, z: 800, fluegel: 3, gruppe: 'Raumelemente' },
  { id: 'r-bodentief', name: 'Bodentiefes Fenster', typ: 'Fenster', form: 'window', b: 1250, t: 150, h: 2250, z: 50, fluegel: 2, gruppe: 'Raumelemente' },
  { id: 'r-fenstertuer', name: 'Fenstertür / Balkontür', typ: 'Fenster', form: 'window', b: 1000, t: 150, h: 2200, z: 30, fluegel: 1, gruppe: 'Raumelemente', tuer: true },
  { id: 'r-panorama', name: 'Panoramafenster (Glasfront)', typ: 'Fenster', form: 'window', b: 4000, t: 150, h: 2500, z: 50, fluegel: 4, gruppe: 'Raumelemente' },
  { id: 'r-oberlicht', name: 'Oberlicht', typ: 'Fenster', form: 'window', b: 1200, t: 150, h: 500, z: 2050, fluegel: 2, gruppe: 'Raumelemente' },
  // Bauteile
  { id: 'r-heizkoerper', name: 'Heizkörper', typ: 'Heizkörper', form: 'radiator', b: 1000, t: 100, h: 600, z: 150, gruppe: 'Raumelemente' },
  { id: 'r-stuetze', name: 'Stütze eckig', typ: 'Stütze / Säule', form: 'column', b: 400, t: 400, h: 2800, raumhoch: true, gruppe: 'Raumelemente' },
  { id: 'r-rundstuetze', name: 'Säule rund', typ: 'Stütze / Säule', form: 'column', b: 400, t: 400, h: 2800, raumhoch: true, rund: true, gruppe: 'Raumelemente' },
  { id: 'r-pfeiler', name: 'Wandpfeiler / Vorsprung', typ: 'Stütze / Säule', form: 'column', b: 600, t: 300, h: 2800, raumhoch: true, gruppe: 'Raumelemente' },
  { id: 'r-schacht', name: 'Schacht / Kamin', typ: 'Stütze / Säule', form: 'column', b: 800, t: 600, h: 2800, raumhoch: true, gruppe: 'Raumelemente' },
  { id: 'r-innenwand', name: 'Innenwand (Trockenbau)', typ: 'Wand', form: 'innerwall', b: 2000, t: 100, h: 2800, raumhoch: true, gruppe: 'Raumelemente' },
  { id: 'r-glaswand', name: 'Glastrennwand', typ: 'Wand', form: 'glasswall', b: 2000, t: 60, h: 2800, raumhoch: true, gruppe: 'Raumelemente' },
  // Deko zum Stapeln (z. B. auf Tisch oder Schrank)
  { id: 'r-topfpflanze', name: 'Topfpflanze klein', typ: 'Deko', form: 'plant', b: 300, t: 300, h: 500, gruppe: 'Raumelemente' },
  { id: 'r-blumenvase', name: 'Blumenvase', typ: 'Deko', form: 'vase', b: 180, t: 180, h: 400, gruppe: 'Raumelemente' },
  { id: 'r-monitor', name: 'Monitor 27"', typ: 'Deko', form: 'monitor', b: 615, t: 200, h: 450, gruppe: 'Raumelemente' },
  { id: 'r-tischleuchte', name: 'Tischleuchte', typ: 'Deko', form: 'desklamp', b: 200, t: 450, h: 450, gruppe: 'Raumelemente' },
  { id: 'r-ordner', name: 'Ordnerreihe', typ: 'Deko', form: 'binders', b: 400, t: 300, h: 320, gruppe: 'Raumelemente' },
  { id: 'r-teppich', name: 'Teppich', typ: 'Deko', form: 'rug', b: 2000, t: 1400, h: 10, gruppe: 'Raumelemente' },
];

// Formen, die an der Wand „kleben“
export const WANDFORMEN = new Set(['door', 'window', 'radiator']);
// Formen, die mit Tischen überlappen dürfen (Stühle schieben sich unter den Tisch)
export const UNTERSCHIEBBAR = new Set(['chair', 'visitor', 'stool', 'container', 'deskpanel', 'rug']);
// Stapeln: was oben stehen darf und was als Ablage dient
export const STAPELBAR = new Set(['cabinet', 'shelf', 'container', 'plant', 'vase', 'monitor', 'desklamp', 'binders', 'coatstand', 'pouf', 'board']);
export const ABLAGE = new Set(['desk', 'table', 'cornerdesk', 'bench', 'cabinet', 'container', 'shelf', 'counter', 'rug']);

let zaehler = 1;
export const neueUid = () => 'i' + Date.now().toString(36) + (zaehler++).toString(36);

export function neuesProjekt(name = 'Neuer Raum', b = 6000, t = 4500, h = 2800, punkte = null) {
  const raum = { b, t, h, boden: 'Teppich grau', wand: 'Weiß', punkte: punkte || rechteck(b, t) };
  raumNormalisieren(raum);
  return {
    version: 2,
    name,
    raum,
    items: [],
    geaendert: new Date().toISOString(),
  };
}

export function itemAusProdukt(p, x, y, rot = 0) {
  const f = standardFarben(p.form, p.name);
  return {
    uid: neueUid(),
    pid: p.id, name: p.name, typ: p.typ, form: p.form, gruppe: p.gruppe,
    b: p.b, t: p.t, h: p.h, z: p.z ?? (p.form === 'deskpanel' ? 740 : 0),
    bMin: p.bMin ?? p.b, bMax: p.bMax ?? p.b, tMin: p.tMin ?? p.t, tMax: p.tMax ?? p.t,
    x, y, rot,
    farbe: f.haupt, gestell: f.neben,
    preis: p.preis ?? null, url: p.url ?? null, zweifl: !!p.zweifl, gespiegelt: false,
    lieferant: p.lieferant ?? null, hersteller: p.hersteller ?? null,
    kopfL: p.kopfL ?? null, kopfB: p.kopfB ?? null, rundKopf: !!p.rundKopf,
    rund: p.rund ?? (/rund(?!fu)|oval/i.test(p.name) && p.form === 'table'),
    variante: p.variante ?? null, fluegel: p.fluegel ?? null, tuerFenster: !!p.tuer, raumhoch: !!p.raumhoch,
  };
}

export class Verlauf {
  constructor(onChange) { this.stapel = []; this.pos = -1; this.onChange = onChange; }
  merken(projekt) {
    const snap = JSON.stringify(projekt);
    if (this.stapel[this.pos] === snap) return;
    this.stapel = this.stapel.slice(0, this.pos + 1);
    this.stapel.push(snap);
    if (this.stapel.length > 150) this.stapel.shift();
    this.pos = this.stapel.length - 1;
  }
  kannZurueck() { return this.pos > 0; }
  kannVor() { return this.pos < this.stapel.length - 1; }
  zurueck() { if (!this.kannZurueck()) return null; this.pos--; return JSON.parse(this.stapel[this.pos]); }
  vor() { if (!this.kannVor()) return null; this.pos++; return JSON.parse(this.stapel[this.pos]); }
}

const SPEICHER = 'raumplaner.projekte.v1';
const AKTUELL = 'raumplaner.aktuell.v1';

export function alleProjekte() {
  try { return JSON.parse(localStorage.getItem(SPEICHER) || '{}'); } catch { return {}; }
}
export function projektSpeichern(projekt) {
  const alle = alleProjekte();
  projekt.geaendert = new Date().toISOString();
  alle[projekt.name] = projekt;
  localStorage.setItem(SPEICHER, JSON.stringify(alle));
}
export function projektLoeschen(name) {
  const alle = alleProjekte(); delete alle[name];
  localStorage.setItem(SPEICHER, JSON.stringify(alle));
}
export function autoSpeichern(projekt) {
  try { localStorage.setItem(AKTUELL, JSON.stringify(projekt)); } catch { /* voll */ }
}
export function autoLaden() {
  try { const p = JSON.parse(localStorage.getItem(AKTUELL)); return p && p.raum ? p : null; } catch { return null; }
}

// ---- Geometrie ----
export function ecken(it) {
  const r = it.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const hb = it.b / 2, ht = it.t / 2;
  return [[-hb, -ht], [hb, -ht], [hb, ht], [-hb, ht]].map(([lx, ly]) => [it.x + lx * c - ly * s, it.y + lx * s + ly * c]);
}
export function huelle(it) {
  const e = ecken(it);
  const xs = e.map(p => p[0]), ys = e.map(p => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
export function lokal(it, wx, wy) {
  const r = -it.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const dx = wx - it.x, dy = wy - it.y;
  return [dx * c - dy * s, dx * s + dy * c];
}
export function trifft(it, wx, wy, toleranz = 0) {
  const [lx, ly] = lokal(it, wx, wy);
  return Math.abs(lx) <= it.b / 2 + toleranz && Math.abs(ly) <= it.t / 2 + toleranz;
}
function projektion(pkte, ax) {
  let min = Infinity, max = -Infinity;
  for (const p of pkte) { const v = p[0] * ax[0] + p[1] * ax[1]; min = Math.min(min, v); max = Math.max(max, v); }
  return [min, max];
}
export function ueberlappen(a, b, rand = 5) {
  const ea = ecken(a), eb = ecken(b);
  for (const e of [ea, eb]) {
    for (let i = 0; i < 2; i++) {
      const dx = e[i + 1][0] - e[i][0], dy = e[i + 1][1] - e[i][1];
      const l = Math.hypot(dx, dy) || 1, ax = [-dy / l, dx / l];
      const [a0, a1] = projektion(ea, ax), [b0, b1] = projektion(eb, ax);
      if (a1 - rand <= b0 || b1 - rand <= a0) return false;
    }
  }
  return true;
}

// ---- Raum als Vieleck ----
export function rechteck(b, t) { return [[0, 0], [b, 0], [b, t], [0, t]]; }

export function raumPunkte(raum) {
  if (!raum.punkte || raum.punkte.length < 3) raum.punkte = rechteck(raum.b, raum.t);
  return raum.punkte;
}

export function flaecheSigniert(pkte) {
  let a = 0;
  for (let i = 0; i < pkte.length; i++) { const [x1, y1] = pkte[i], [x2, y2] = pkte[(i + 1) % pkte.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
export function raumFlaeche(raum) { return Math.abs(flaecheSigniert(raumPunkte(raum))); }

// Punkte auf ganze mm runden, doppelte entfernen, Ursprung auf 0/0 schieben; liefert die Verschiebung
export function raumNormalisieren(raum, items = null) {
  let p = raumPunkte(raum).map(([x, y]) => [Math.round(x), Math.round(y)]);
  p = p.filter((q, i) => { const n = p[(i + 1) % p.length]; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 1; });
  if (p.length < 3) p = rechteck(raum.b, raum.t);
  const mx = Math.min(...p.map(q => q[0])), my = Math.min(...p.map(q => q[1]));
  p = p.map(([x, y]) => [x - mx, y - my]);
  if (items && (mx || my)) for (const it of items) { it.x -= mx; it.y -= my; }
  raum.punkte = p;
  raum.b = Math.max(...p.map(q => q[0])); raum.t = Math.max(...p.map(q => q[1]));
  return [mx, my];
}

export function imRaum(raum, x, y) {
  const p = raumPunkte(raum);
  let innen = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}

// Wände = Kanten des Vielecks, mit Richtung, Länge und Innen-Normale
export function kanten(raum) {
  const p = raumPunkte(raum), A = flaecheSigniert(p), n = p.length;
  const k = [];
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    // Innenseite hängt von der Umlaufrichtung ab
    const innen = A > 0 ? [-d[1], d[0]] : [d[1], -d[0]];
    k.push({ i, a, b, len, d, innen });
  }
  // konvexe Ecken (für Wandverlängerung in 3D und 2D)
  for (let i = 0; i < n; i++) {
    const vor = k[(i - 1 + n) % n], nach = k[i];
    const kreuz = vor.d[0] * nach.d[1] - vor.d[1] * nach.d[0];
    k[i].startKonvex = Math.sign(kreuz) === Math.sign(A);
    k[(i - 1 + n) % n].endeKonvex = k[i].startKonvex;
  }
  return k;
}

export function naechsteKante(raum, x, y) {
  let best = null;
  for (const k of kanten(raum)) {
    const s = klemme((x - k.a[0]) * k.d[0] + (y - k.a[1]) * k.d[1], 0, k.len);
    const px = k.a[0] + k.d[0] * s, py = k.a[1] + k.d[1] * s;
    const dist = Math.hypot(x - px, y - py);
    if (!best || dist < best.dist) best = { k, s, dist };
  }
  return best;
}

// Wandelement (Tür, Fenster, Heizkörper) auf die nächste Wand setzen
export function anWandAusrichten(it, raum) {
  const ks = kanten(raum);
  let ziel = naechsteKante(raum, it.x, it.y);
  if (!ziel) return 0;
  const { k } = ziel;
  if (it.form !== 'radiator' && it.b > k.len - 60) it.b = Math.max(300, Math.round((k.len - 60) / 10) * 10); // nicht länger als die Wand
  const s = klemme(ziel.s, Math.min(it.b / 2, k.len / 2), Math.max(k.len - it.b / 2, k.len / 2));
  const tiefe = it.form === 'radiator' ? it.t / 2 + 30 : 0;
  it.x = k.a[0] + k.d[0] * s + k.innen[0] * tiefe;
  it.y = k.a[1] + k.d[1] * s + k.innen[1] * tiefe;
  // lokales +y zeigt in den Raum
  it.rot = ((Math.atan2(-k.innen[0], k.innen[1]) * 180 / Math.PI) % 360 + 360) % 360;
  it.wand = k.i; it.wandPos = s;
  void ks;
  return k.i;
}

// Kante, auf der ein Wandelement sitzt (gespeicherter Index, sonst die nächste parallele)
export function wandVon(it, raum) {
  const ks = kanten(raum);
  if (it.wand != null && ks[it.wand]) {
    const k = ks[it.wand];
    const s = (it.x - k.a[0]) * k.d[0] + (it.y - k.a[1]) * k.d[1];
    const abst = Math.abs((it.x - k.a[0]) * k.innen[0] + (it.y - k.a[1]) * k.innen[1]);
    if (abst < 400 && s > -50 && s < k.len + 50) return { k, s };
  }
  const z = naechsteKante(raum, it.x, it.y);
  return z ? { k: z.k, s: z.s } : null;
}

// Probleme: Überschneidungen und Möbel außerhalb des Raums
export function konflikte(projekt) {
  const set = new Set();
  const raum = projekt.raum, pkte = raumPunkte(raum);
  const its = projekt.items;
  for (const it of its) {
    if (WANDFORMEN.has(it.form)) continue;
    const e = ecken(it), [cx, cy] = [it.x, it.y];
    // Ecken minimal nach innen ziehen, damit wandbündige Möbel nicht als „außen“ gelten
    const raus = e.some(([x, y]) => { const dx = cx - x, dy = cy - y, l = Math.hypot(dx, dy) || 1; return !imRaum(raum, x + dx / l * 3, y + dy / l * 3); });
    const eckeDrin = pkte.some(([x, y]) => { const [lx, ly] = lokal(it, x, y); return Math.abs(lx) < it.b / 2 - 3 && Math.abs(ly) < it.t / 2 - 3; });
    if (raus || eckeDrin) set.add(it.uid);
  }
  for (let i = 0; i < its.length; i++) {
    for (let j = i + 1; j < its.length; j++) {
      const a = its[i], b = its[j];
      if (WANDFORMEN.has(a.form) || WANDFORMEN.has(b.form)) continue;
      if (UNTERSCHIEBBAR.has(a.form) || UNTERSCHIEBBAR.has(b.form)) continue;
      if ((a.z || 0) >= (b.z || 0) + b.h - 2 || (b.z || 0) >= (a.z || 0) + a.h - 2) continue;
      if (ueberlappen(a, b)) { set.add(a.uid); set.add(b.uid); }
    }
  }
  return set;
}

// ---- Stapeln ----
function stehtAuf(it, unten, x = it.x, y = it.y) {
  if (unten === it || !ABLAGE.has(unten.form)) return false;
  if (!trifft(unten, x, y)) return false;
  if (unten.form === 'cornerdesk') { // L-Form: Aussparung vorne rechts ist frei
    let [lx, ly] = lokal(unten, x, y); if (unten.gespiegelt) lx = -lx;
    const tief = Math.min(800, unten.t * 0.66), arm = Math.min(800, unten.b * 0.45);
    if (ly > -unten.t / 2 + tief && lx > -unten.b / 2 + arm) return false;
  }
  return true;
}
// Höhe, auf der ein Element an seiner Position abgestellt würde (oberste Ablagefläche darunter)
export function ablageHoehe(it, items, ignorieren = new Set()) {
  let z = 0;
  for (const o of items) {
    if (ignorieren.has(o.uid) || !stehtAuf(it, o)) continue;
    z = Math.max(z, (o.z || 0) + o.h);
  }
  return z;
}
export function aufsetzen(it, items, ignorieren) {
  if (!STAPELBAR.has(it.form)) return false;
  const z = ablageHoehe(it, items, ignorieren);
  const alt = it.z || 0;
  it.z = z; it.gestapelt = z > 0;
  return alt !== z;
}
// Alles, was (auch mehrstufig) auf den gegebenen Elementen steht
export function aufliegende(basis, items) {
  const ergebnis = new Set(), offen = [...basis];
  while (offen.length) {
    const u = offen.pop();
    for (const o of items) {
      if (ergebnis.has(o.uid) || basis.some(b => b.uid === o.uid) || !o.gestapelt) continue;
      if (Math.abs((o.z || 0) - ((u.z || 0) + u.h)) < 3 && stehtAuf(o, u)) { ergebnis.add(o.uid); offen.push(o); }
    }
  }
  return ergebnis;
}
// Nach Löschen/Verschieben: Gestapeltes fällt auf die neue Unterlage
export function schwerkraft(items) {
  const sortiert = items.filter(i => i.gestapelt).sort((a, b) => (a.z || 0) - (b.z || 0));
  let geaendert = false;
  for (const it of sortiert) geaendert = aufsetzen(it, items) || geaendert;
  return geaendert;
}

export const klemme = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));

export function arbeitsplaetze(projekt) {
  let n = 0;
  for (const it of projekt.items) {
    if (it.form === 'desk' || it.form === 'cornerdesk') n += 1;
    if (it.form === 'bench') n += Math.max(2, 2 * Math.floor(it.b / 1400));
  }
  return n;
}
