// KI-Assistent: Raumbeschreibung in natürlicher Sprache -> strukturierte Änderungen am Plan (Claude API)
import Anthropic from '@anthropic-ai/sdk';
import {
  WANDFORMEN, STAPELBAR, itemAusProdukt, anWandAusrichten, aufsetzen, schwerkraft, kanten, raumPunkte,
  raumNormalisieren, raumFlaeche, klemme,
} from './zustand.js';
import { BOEDEN, WAENDE, palettenFuer } from './farben.js';
import { ANLEITUNG, SCHEMA, ERLAUBTE_BETAS } from './ki-vorgaben.js';

export const MODELLE = {
  'claude-opus-5-5': 'Claude Opus 5.5 (beste Ergebnisse)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 (schneller, günstiger)',
  'claude-haiku-5-5': 'Claude Haiku 5.5 (am günstigsten)',
};
const EINSTELLUNGEN = 'raumplaner.ki.v1';
// Standard-Adresse des eigenen KI-Dienstes (server/); in den Einstellungen änderbar
export const KI_SERVER_STANDARD = 'https://raumplaner-ki.menteon.de';
const STANDARD = { modell: 'claude-opus-5-5', gruendlich: false, schluessel: '', verbindung: 'server', server: KI_SERVER_STANDARD, passwort: '' };
export function kiEinstellungen() {
  try { return { ...STANDARD, ...JSON.parse(localStorage.getItem(EINSTELLUNGEN) || '{}') }; }
  catch { return { ...STANDARD }; }
}
// Prüft, ob der KI-Dienst erreichbar ist: { erreichbar, bereit, passwort }
export async function kiServerStatus(url) {
  try {
    const r = await fetch(url.replace(/\/$/, '') + '/status', { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!r.ok) return { erreichbar: false };
    const d = await r.json();
    return { erreichbar: d.dienst === 'raumplaner-ki', bereit: !!d.bereit, passwort: !!d.passwort, speicher: !!d.speicher };
  } catch { return { erreichbar: false }; }
}
export function kiEinstellungenSpeichern(e) { localStorage.setItem(EINSTELLUNGEN, JSON.stringify(e)); }

function katalogText(produkte) {
  const zeilen = produkte.map(p => {
    const b = p.bMax && p.bMax !== p.bMin ? `${p.bMin}-${p.bMax}` : p.b;
    const t = p.tMax && p.tMax !== p.tMin ? `${p.tMin}-${p.tMax}` : p.t;
    return `${p.id} | ${p.name} | ${p.typ} | ${p.form} | ${b}x${t}x${p.h}${p.lieferant ? ' | ' + p.lieferant : ''}${p.preis ? ' | ab ' + Math.round(p.preis) + ' €' : ''}`;
  });
  const formen = [...new Set(produkte.map(p => p.form))];
  const paletten = formen.map(f => { const pa = palettenFuer(f); return `${f}: ${Object.keys(pa.haupt[1]).join(', ')}`; });
  return `Katalog (produkt_id | Name | Typ | Form | B×T×H mm (Spannen = konfigurierbar) | Lieferant | Preis):\n${zeilen.join('\n')}\n\nFarbpaletten je Form:\n${paletten.join('\n')}`;
}

function zustandText(projekt) {
  const r = projekt.raum;
  const w = kanten(r).map(k => `Wand ${k.i}: (${k.a.map(Math.round)}) → (${k.b.map(Math.round)}), Länge ${Math.round(k.len)} mm, Innenseite Richtung (${k.innen.map(v => Math.round(v * 100) / 100)})`);
  const its = projekt.items.map(i => `${i.uid} | ${i.name} | ${i.form} | ${Math.round(i.b)}x${Math.round(i.t)}x${Math.round(i.h)} | x=${Math.round(i.x)} y=${Math.round(i.y)} rot=${Math.round(i.rot)}${i.z ? ' z=' + Math.round(i.z) : ''} | ${i.farbe || ''}`);
  return `Aktueller Raum:
- Ecken (mm): ${JSON.stringify(raumPunkte(r).map(p => p.map(Math.round)))}
- Raumhöhe ${r.h} mm, Fläche ${(raumFlaeche(r) / 1e6).toFixed(1)} m², Boden „${r.boden}“, Wandfarbe „${r.wand}“
${w.join('\n')}

Elemente im Raum (uid | Name | Form | B×T×H | Position | Farbe):
${its.length ? its.join('\n') : '(keine)'}`;
}

// ---------- Aufruf ----------
export async function kiAnfrage({ einstellungen, projekt, produkte, verlauf, text, bild, signal }) {
  let client;
  if (einstellungen.verbindung === 'eigen') {
    if (!einstellungen.schluessel) throw new Error('Bitte zuerst einen API-Schlüssel in den KI-Einstellungen hinterlegen.');
    client = new Anthropic({ apiKey: einstellungen.schluessel, dangerouslyAllowBrowser: true });
  } else {
    // eigener KI-Dienst: hält den Schlüssel, prüft die Anfrage und leitet sie weiter
    client = new Anthropic({
      apiKey: 'raumplaner', baseURL: einstellungen.server.replace(/\/$/, ''), dangerouslyAllowBrowser: true, maxRetries: 1,
      defaultHeaders: einstellungen.passwort ? { 'x-raumplaner-zugang': einstellungen.passwort } : {},
    });
  }
  const inhalt = [];
  if (bild) inhalt.push({ type: 'image', source: { type: 'base64', media_type: bild.typ, data: bild.daten } });
  inhalt.push({ type: 'text', text: `${zustandText(projekt)}\n\nWunsch des Nutzers:\n${text}` });
  const messages = [];
  for (const v of verlauf.slice(-6)) { // kurzer Gesprächsverlauf für Rückfragen wie „mach den Tisch größer“
    messages.push({ role: 'user', content: v.frage }, { role: 'assistant', content: v.antwort || '(erledigt)' });
  }
  messages.push({ role: 'user', content: inhalt });

  const stream = client.beta.messages.stream({
    model: einstellungen.modell,
    max_tokens: 64000,
    betas: ERLAUBTE_BETAS,
    fallbacks: 'default',
    output_config: { effort: einstellungen.gruendlich ? 'high' : 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: [
      { type: 'text', text: ANLEITUNG },
      { type: 'text', text: katalogText(produkte), cache_control: { type: 'ephemeral' } },
    ],
    messages,
  }, { signal });
  const antwort = await stream.finalMessage();
  if (antwort.stop_reason === 'refusal') throw new Error('Die KI hat diese Anfrage abgelehnt. Bitte anders formulieren.');
  if (antwort.stop_reason === 'max_tokens') throw new Error('Die Antwort war zu lang und wurde abgeschnitten. Bitte den Wunsch aufteilen.');
  const json = antwort.content.filter(b => b.type === 'text').map(b => b.text).join('');
  let daten;
  try { daten = JSON.parse(json); } catch { throw new Error('Die Antwort der KI konnte nicht gelesen werden. Bitte erneut versuchen.'); }
  if (!daten || !Array.isArray(daten.aktionen)) throw new Error('Die Antwort der KI hatte ein unerwartetes Format.');
  return { ...daten, nutzung: antwort.usage, modell: antwort.model };
}

// ---------- Umsetzen ----------
const zahl = (v, def) => (typeof v === 'number' && isFinite(v) ? v : def);

export function aktionenAnwenden(projekt, aktionen, produktNachId) {
  const bericht = { neu: 0, geaendert: 0, entfernt: 0, raum: false, uebersprungen: [] };
  const items = () => projekt.items;
  for (const a of aktionen) {
    try {
      if (a.aktion === 'raum') {
        const r = projekt.raum;
        if (Array.isArray(a.punkte) && a.punkte.length >= 3 && a.punkte.every(p => Array.isArray(p) && p.length >= 2 && p.every(n => isFinite(n)))) {
          r.punkte = a.punkte.map(p => [klemme(p[0], -60000, 60000), klemme(p[1], -60000, 60000)]);
          raumNormalisieren(r, projekt.items);
          bericht.raum = true;
        }
        if (isFinite(a.hoehe) && a.hoehe >= 2000 && a.hoehe <= 8000) { r.h = Math.round(a.hoehe); for (const it of items()) if (it.raumhoch) it.h = r.h - (it.z || 0); bericht.raum = true; }
        if (a.boden && BOEDEN[a.boden]) { r.boden = a.boden; bericht.raum = true; }
        if (a.wand && WAENDE[a.wand]) { r.wand = a.wand; bericht.raum = true; }
      } else if (a.aktion === 'alles_entfernen') {
        const vorher = items().length;
        projekt.items = items().filter(i => a.nur_moebel && (WANDFORMEN.has(i.form) || String(i.pid).startsWith('r-') && ['column', 'innerwall', 'glasswall'].includes(i.form)));
        bericht.entfernt += vorher - projekt.items.length;
      } else if (a.aktion === 'entfernen') {
        const weg = new Set(a.uids || []);
        const vorher = items().length;
        projekt.items = items().filter(i => !weg.has(i.uid));
        bericht.entfernt += vorher - projekt.items.length;
      } else if (a.aktion === 'hinzufuegen') {
        const p = produktNachId.get(String(a.produkt_id));
        if (!p) { bericht.uebersprungen.push(`unbekanntes Produkt ${a.produkt_id}`); continue; }
        const it = itemAusProdukt(p, zahl(a.x, 1000), zahl(a.y, 1000), ((zahl(a.rot, 0) % 360) + 360) % 360);
        if (it.raumhoch) it.h = projekt.raum.h;
        masseSetzen(it, a);
        if (a.farbe && palettenFuer(it.form).haupt[1][a.farbe]) it.farbe = a.farbe;
        if (WANDFORMEN.has(it.form)) anWandAusrichten(it, projekt.raum);
        else if (a.stapeln && STAPELBAR.has(it.form)) aufsetzen(it, items());
        projekt.items.push(it);
        bericht.neu++;
      } else if (a.aktion === 'aendern') {
        const it = items().find(i => i.uid === a.uid);
        if (!it) { bericht.uebersprungen.push(`Element ${a.uid} nicht gefunden`); continue; }
        if (isFinite(a.x) && a.x !== null) it.x = a.x;
        if (isFinite(a.y) && a.y !== null) it.y = a.y;
        if (isFinite(a.rot) && a.rot !== null) it.rot = ((a.rot % 360) + 360) % 360;
        masseSetzen(it, a);
        if (a.farbe && palettenFuer(it.form).haupt[1][a.farbe]) it.farbe = a.farbe;
        if (WANDFORMEN.has(it.form)) anWandAusrichten(it, projekt.raum);
        else if (it.gestapelt) aufsetzen(it, items(), new Set([it.uid]));
        bericht.geaendert++;
      }
    } catch (e) {
      bericht.uebersprungen.push(`${a.aktion}: ${e.message}`);
    }
  }
  // Wandelemente nach Raumänderung neu einrasten, Gestapeltes nachziehen
  if (bericht.raum) for (const it of items()) if (WANDFORMEN.has(it.form)) anWandAusrichten(it, projekt.raum);
  schwerkraft(items());
  return bericht;
}

function masseSetzen(it, a) {
  const konfigB = it.bMax > it.bMin, konfigT = it.tMax > it.tMin;
  const frei = ['column', 'innerwall', 'glasswall', 'rug', 'door', 'window', 'radiator', 'panel'].includes(it.form);
  if (isFinite(a.breite) && a.breite > 0 && a.breite !== null) it.b = konfigB ? klemme(a.breite, it.bMin, it.bMax) : (frei ? klemme(a.breite, 50, 20000) : it.b);
  if (isFinite(a.tiefe) && a.tiefe > 0 && a.tiefe !== null) it.t = konfigT ? klemme(a.tiefe, it.tMin, it.tMax) : (frei ? klemme(a.tiefe, 20, 20000) : it.t);
}
