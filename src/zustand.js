// Projektzustand, Rückgängig/Wiederholen, Speicherung
import { standardFarben } from './farben.js';

export const WANDSTAERKE = 150; // mm, außerhalb des Innenmaßes gezeichnet

// Feste Raumelemente (nicht aus dem Inwerk-Sortiment)
export const RAUMELEMENTE = [
  { id: 'r-tuer', name: 'Tür (1-flüglig)', typ: 'Tür', form: 'door', b: 1010, t: 150, h: 2130, gruppe: 'Raumelemente' },
  { id: 'r-tuer2', name: 'Tür (2-flüglig)', typ: 'Tür', form: 'door', b: 1760, t: 150, h: 2130, gruppe: 'Raumelemente', zweifl: true },
  { id: 'r-fenster', name: 'Fenster', typ: 'Fenster', form: 'window', b: 1250, t: 150, h: 1400, z: 850, gruppe: 'Raumelemente' },
  { id: 'r-fensterband', name: 'Fensterband', typ: 'Fenster', form: 'window', b: 3000, t: 150, h: 1600, z: 800, gruppe: 'Raumelemente' },
  { id: 'r-heizkoerper', name: 'Heizkörper', typ: 'Heizkörper', form: 'radiator', b: 1000, t: 100, h: 600, z: 150, gruppe: 'Raumelemente' },
  { id: 'r-stuetze', name: 'Stütze / Säule', typ: 'Stütze', form: 'column', b: 400, t: 400, h: 3000, gruppe: 'Raumelemente' },
];

// Formen, die an der Wand „kleben“
export const WANDFORMEN = new Set(['door', 'window', 'radiator']);
// Formen, die mit Tischen überlappen dürfen (Stühle schieben sich unter den Tisch)
export const UNTERSCHIEBBAR = new Set(['chair', 'visitor', 'stool', 'container', 'deskpanel']);

let zaehler = 1;
export const neueUid = () => 'i' + Date.now().toString(36) + (zaehler++).toString(36);

export function neuesProjekt(name = 'Neuer Raum', b = 6000, t = 4500, h = 2800) {
  return {
    version: 1,
    name,
    raum: { b, t, h, boden: 'Teppich grau', wand: 'Weiß' },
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

// Probleme: Überschneidungen und Möbel außerhalb des Raums
export function konflikte(projekt) {
  const set = new Set();
  const { b: rb, t: rt } = projekt.raum;
  const its = projekt.items;
  for (const it of its) {
    if (WANDFORMEN.has(it.form)) continue;
    const h = huelle(it);
    if (h.x0 < -2 || h.y0 < -2 || h.x1 > rb + 2 || h.y1 > rt + 2) set.add(it.uid);
  }
  for (let i = 0; i < its.length; i++) {
    for (let j = i + 1; j < its.length; j++) {
      const a = its[i], b = its[j];
      if (WANDFORMEN.has(a.form) || WANDFORMEN.has(b.form)) continue;
      if (UNTERSCHIEBBAR.has(a.form) || UNTERSCHIEBBAR.has(b.form)) continue;
      if (a.z >= b.z + b.h || b.z >= a.z + a.h) continue;
      if (ueberlappen(a, b)) { set.add(a.uid); set.add(b.uid); }
    }
  }
  return set;
}

// Wand, an der ein Wandelement sitzt: 0 oben, 1 rechts, 2 unten, 3 links
export function wandVonRot(rot) {
  const r = ((Math.round(rot) % 360) + 360) % 360;
  return { 0: 0, 90: 1, 180: 2, 270: 3 }[r] ?? 0;
}
export function anWandAusrichten(it, raum) {
  // nächstgelegene Wand bestimmen und das Element darauf setzen
  const d = [it.y, raum.b - it.x, raum.t - it.y, it.x];
  const w = d.indexOf(Math.min(...d));
  const tiefe = it.form === 'radiator' ? it.t / 2 + 30 : 0;
  if (w === 0) { it.rot = 0; it.y = tiefe; it.x = klemme(it.x, it.b / 2, raum.b - it.b / 2); }
  if (w === 2) { it.rot = 180; it.y = raum.t - tiefe; it.x = klemme(it.x, it.b / 2, raum.b - it.b / 2); }
  if (w === 3) { it.rot = 270; it.x = tiefe; it.y = klemme(it.y, it.b / 2, raum.t - it.b / 2); }
  if (w === 1) { it.rot = 90; it.x = raum.b - tiefe; it.y = klemme(it.y, it.b / 2, raum.t - it.b / 2); }
  return w;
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
