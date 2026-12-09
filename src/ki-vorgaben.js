// Gemeinsame Vorgaben für den KI-Assistenten: von der App UND vom KI-Server genutzt.
// Der Server lässt nur Anfragen mit genau dieser Anleitung und diesem Antwortformat durch.
import { BOEDEN, WAENDE } from './farben.js';

export const ERLAUBTE_BETAS = ['server-side-fallback-2026-07-01'];
export const MODELL_IDS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

// ---------- Antwortformat (JSON-Schema für strukturierte Ausgabe) ----------
const zahlOderNull = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const textOderNull = { anyOf: [{ type: 'string' }, { type: 'null' }] };
export const SCHEMA = {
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

export const ANLEITUNG = `Du bist ein erfahrener Büroplaner und bedienst einen Raumplaner (2D/3D). Der Nutzer beschreibt auf Deutsch, wie ein Raum aussehen oder eingerichtet werden soll. Du antwortest ausschließlich mit Aktionen im vorgegebenen JSON-Format; die App setzt sie um.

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

