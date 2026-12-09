// KI-Assistent: Raumbeschreibung in natürlicher Sprache -> strukturierte Änderungen am Plan (Claude API)
import Anthropic from '@anthropic-ai/sdk';
import {
  WANDFORMEN, STAPELBAR, itemAusProdukt, anWandAusrichten, aufsetzen, schwerkraft, kanten, raumPunkte,
  raumNormalisieren, raumFlaeche, klemme,
} from './zustand.js';
import { BOEDEN, WAENDE, palettenFuer } from './farben.js';

export const MODELLE = {
  'claude-opus-5-5': 'Claude Opus 5.5 (beste Ergebnisse)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 (schneller, günstiger)',
  'claude-haiku-5-5': 'Claude Haiku 5.5 (am günstigsten)',
};
const EINSTELLUNGEN = 'raumplaner.ki.v1';
export function kiEinstellungen() {
  try { return { modell: 'claude-opus-5-5', gruendlich: false, schluessel: '', ...JSON.parse(localStorage.getItem(EINSTELLUNGEN) || '{}') }; }
  catch { return { modell: 'claude-opus-5-5', gruendlich: false, schluessel: '' }; }
}
export function kiEinstellungenSpeichern(e) { localStorage.setItem(EINSTELLUNGEN, JSON.stringify(e)); }

// ---------- Antwortformat (JSON-Schema für strukturierte Ausgabe) ----------
const zahlOderNull = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const textOderNull = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['erklaerung', 'aktionen'],
  properties: {
    erklaerung: { type: 'string', description: 'Kurze Zusammenfassung auf Deutsch, was geändert wurde (2–5 Sätze).' },
    aktionen: {
      type: 'array',
      items: {
        anyOf: [
          {
            type: 'object', additionalProperties: false,
            required: ['aktion', 'punkte', 'hoehe', 'boden', 'wand'],
            properties: {
              aktion: { const: 'raum' },
              punkte: { anyOf: [{ type: 'array', items: { type: 'array', items: { type: 'number' } } }, { type: 'null' }], description: 'Raumecken [x,y] in mm im Uhrzeigersinn, oder null für unverändert' },
              hoehe: zahlOderNull,
              boden: { anyOf: [{ enum: Object.keys(BOEDEN) }, { type: 'null' }] },
              wand: { anyOf: [{ enum: Object.keys(WAENDE) }, { type: 'null' }] },
            },
          },
          {
            type: 'object', additionalProperties: false,
            required: ['aktion', 'produkt_id', 'x', 'y', 'rot', 'breite', 'tiefe', 'farbe', 'stapeln'],
            properties: {
              aktion: { const: 'hinzufuegen' },
              produkt_id: { type: 'string' },
              x: { type: 'number' }, y: { type: 'number' }, rot: { type: 'number' },
              breite: zahlOderNull, tiefe: zahlOderNull,
              farbe: textOderNull,
              stapeln: { type: 'boolean', description: 'true = auf das Möbel an dieser Stelle stellen (Deko auf Tisch, Aufsatzschrank)' },
            },
          },
          {
            type: 'object', additionalProperties: false,
            required: ['aktion', 'uid', 'x', 'y', 'rot', 'breite', 'tiefe', 'farbe'],
            properties: {
              aktion: { const: 'aendern' },
              uid: { type: 'string' },
              x: zahlOderNull, y: zahlOderNull, rot: zahlOderNull, breite: zahlOderNull, tiefe: zahlOderNull,
              farbe: textOderNull,
            },
          },
          {
            type: 'object', additionalProperties: false,
            required: ['aktion', 'uids'],
            properties: { aktion: { const: 'entfernen' }, uids: { type: 'array', items: { type: 'string' } } },
          },
          {
            type: 'object', additionalProperties: false,
            required: ['aktion', 'nur_moebel'],
            properties: { aktion: { const: 'alles_entfernen' }, nur_moebel: { type: 'boolean', description: 'true = Türen/Fenster/Bauteile behalten' } },
          },
        ],
      },
    },
  },
};

// ---------- Prompt ----------
const ANLEITUNG = `Du bist ein erfahrener Büroplaner und bedienst einen Raumplaner (2D/3D). Der Nutzer beschreibt auf Deutsch, wie ein Raum aussehen oder eingerichtet werden soll. Du antwortest ausschließlich mit Aktionen im vorgegebenen JSON-Format; die App setzt sie um.

Koordinaten und Konventionen:
- Alle Maße in Millimetern. Ursprung oben links, x nach rechts, y nach unten (Draufsicht). Der Raum ist ein Vieleck aus Ecken (punkte).
- Möbel: x/y ist die Mitte, breite (entlang lokaler x-Achse) und tiefe (lokale y-Achse). rot in Grad im Uhrzeigersinn (0, 90, 180, 270 üblich).
- Die Vorderseite eines Möbels zeigt bei rot=0 nach unten (+y): Schränke öffnen nach +y, an einem Schreibtisch sitzt man auf der +y-Seite. Ein Stuhl mit rot=0 hat die Lehne unten (+y) und schaut nach oben (−y) – er gehört also mit gleicher Drehung vor die +y-Kante des Tisches (Stuhlmitte ≈ Tischkante + 150 mm, darf unter den Tisch ragen).
- Möbel an der oberen Wand (y=0) mit Rücken zur Wand: rot=0. An der unteren Wand: rot=180. Linke Wand (x=0): rot=270 … rechte Wand: rot=90. Bei schrägen Wänden passend drehen.
- Türen, Fenster und Heizkörper (Raumelemente r-…) nur grob an die gewünschte Wand setzen (x/y nahe der Wandlinie); die App rastet sie automatisch an der nächsten Wand ein. Wände sind in der Raumbeschreibung nummeriert.
- Stapeln: Deko (Topfpflanze klein, Vase, Monitor, Tischleuchte, Ordner) auf Tische/Schränke stellen mit stapeln=true und x/y innerhalb der Ablagefläche; Schrank auf Schrank ebenso.
- Konfigurierbare Möbel: breite/tiefe nur innerhalb der angegebenen Spanne setzen; sonst null lassen (Standardmaß).
- Farbe: nur Namen aus der genannten Farbpalette der Produktform, sonst null.
- Verwende nur produkt_id aus dem Katalog. Halte die Lieferanten-Auswahl des Nutzers ein (der Katalog ist bereits danach gefiltert). Wenn der Nutzer einen Lieferanten oder Hersteller nennt, nimm dessen Produkte.

Planungsregeln (ArbStättV/ASR als Orientierung):
- Laufwege mind. 800 mm, Hauptwege/Fluchtwege ≥ 1000 mm; Türaufschlag (Radius = Türbreite) freihalten.
- Bewegungsfläche am Arbeitsplatz mind. 1000 mm Tiefe hinter dem Tisch; zwischen Tischreihen Rücken an Rücken ≥ 1500 mm.
- Bildschirmarbeitsplätze möglichst seitlich zum Fenster (Blick parallel zur Fensterwand), nicht mit Rücken oder Blick direkt zum Fenster.
- Standardschreibtisch 1600×800 mm, Container unter den Tisch, Schränke an Wände, keine Möbel vor Fenster/Heizkörper stellen wenn vermeidbar.
- Möbel dürfen sich nicht überschneiden (Ausnahme: Stühle/Container unter Tischen) und müssen vollständig im Raum stehen.

Vorgehen:
- Ändere nur, was gewünscht ist. Bestehende Elemente über ihre uid ändern oder entfernen. Bei „neu einrichten“ zuerst alles_entfernen (nur_moebel=true).
- Für eine neue Raumform eine Aktion raum mit allen Ecken. Für reine Möbeländerungen punkte=null.
- Rechne Positionen sorgfältig nach, damit nichts kollidiert oder aus dem Raum ragt.
- Ist etwas unklar oder passt nicht in den Raum, triff eine sinnvolle Annahme und nenne sie in der erklaerung.
- Die erklaerung richtet sich an den Nutzer (Deutsch, „Sie“), ohne Koordinaten-Details.`;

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
  if (!einstellungen.schluessel) throw new Error('Bitte zuerst einen API-Schlüssel in den KI-Einstellungen hinterlegen.');
  const client = new Anthropic({ apiKey: einstellungen.schluessel, dangerouslyAllowBrowser: true });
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
    betas: ['server-side-fallback-2026-07-01'],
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
