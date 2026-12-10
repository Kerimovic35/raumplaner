// Raumplaner – Hauptlogik und Oberfläche
import { Plan2D, fmtM, fmtCm } from './plan2d.js';
import { Ansicht3D } from './ansicht3d.js';
import { kiAnfrage, aktionenAnwenden, kiEinstellungen, kiEinstellungenSpeichern, kiServerStatus, MODELLE, KI_SERVER_STANDARD } from './ki.js';
import { entwuerfe, reineDaten, entwurfsLink, entwurfAusLink } from './entwuerfe.js';
import { palettenFuer, BOEDEN, WAENDE } from './farben.js';
import {
  RAUMELEMENTE, WANDFORMEN, STAPELBAR, ABLAGE, raumPunkte, raumFlaeche, raumNormalisieren, imRaum, ecken, aufsetzen, schwerkraft, rechteck, neuesProjekt, itemAusProdukt, Verlauf, neueUid, konflikte, huelle, ueberlappen,
  alleProjekte, projektSpeichern, projektLoeschen, autoSpeichern, autoLaden, anWandAusrichten, arbeitsplaetze, klemme,
} from './zustand.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = v => v == null ? '–' : v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const mmInCm = v => Math.round(v / 10);

const KATALOG = window.INWERK_KATALOG || { produkte: [], stand: '' };
const PRODUKTE = [...KATALOG.produkte, ...RAUMELEMENTE];
const produktNachId = new Map(PRODUKTE.map(p => [String(p.id), p]));
const GRUPPEN = ['Alle', ...new Set(KATALOG.produkte.map(p => p.gruppe)), 'Raumelemente'];

// Grundformen für Räume (Punkte im Uhrzeigersinn, Ursprung oben links)
const RAUMFORMEN = {
  rechteck: { name: 'Rechteck', pkte: (b, t) => rechteck(b, t) },
  l: { name: 'L-Form', pkte: (b, t) => [[0, 0], [b * 0.6, 0], [b * 0.6, t * 0.45], [b, t * 0.45], [b, t], [0, t]] },
  u: { name: 'U-Form', pkte: (b, t) => [[0, 0], [b * 0.35, 0], [b * 0.35, t * 0.4], [b * 0.65, t * 0.4], [b * 0.65, 0], [b, 0], [b, t], [0, t]] },
  t: { name: 'T-Form', pkte: (b, t) => [[0, 0], [b, 0], [b, t * 0.45], [b * 0.7, t * 0.45], [b * 0.7, t], [b * 0.3, t], [b * 0.3, t * 0.45], [0, t * 0.45]] },
  schraeg: { name: 'Schräge Ecke', pkte: (b, t) => [[0, 0], [b * 0.72, 0], [b, t * 0.32], [b, t], [0, t]] },
  nische: { name: 'Mit Nische', pkte: (b, t) => [[0, 0], [b, 0], [b, t], [b * 0.62, t], [b * 0.62, t * 0.82], [b * 0.38, t * 0.82], [b * 0.38, t], [0, t]] },
};
const rund50 = v => Math.round(v / 50) * 50;
function raumFormPunkte(art, b, t) { return (RAUMFORMEN[art] || RAUMFORMEN.rechteck).pkte(b, t).map(([x, y]) => [rund50(x), rund50(y)]); }
const FORM_ICONS = {
  rechteck: 'M3 3h18v14H3z', l: 'M3 3h11v6h7v8H3z', u: 'M3 3h6v6h6V3h6v14H3z', t: 'M3 3h18v6h-5v8H8V9H3z',
  schraeg: 'M3 3h13l5 5v9H3z', nische: 'M3 3h18v14h-6v-3H9v3H3z',
};
const formIcon = art => `<svg viewBox="0 0 24 20" width="26" height="22" aria-hidden="true"><path d="${FORM_ICONS[art]}" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

class App {
  constructor() {
    this.projekt = autoLaden() || neuesProjekt();
    this.auswahl = new Set();
    this.konflikte = new Set();
    this.ansicht = '2d';
    this.gruppe = 'Alle';
    const filter = JSON.parse(localStorage.getItem('raumplaner.filter.v1') || '{}');
    this.lieferanten = new Set(filter.lieferanten || []); // leer = alle
    this.hersteller = filter.hersteller || '';
    this.verlauf = new Verlauf();
    this.verlauf.merken(this.projekt);
    this.ablage = null;

    this.plan = new Plan2D($('#plan'), this);
    this.d3 = new Ansicht3D($('#ansicht3d'), this);
    this.uiBinden();
    this.kiVerlauf = []; this.kiBild = null; this.kiLaeuft = null;
    this.ungespeichert = false;
    this.katalogZeichnen();
    this.alles();
    this.serverPruefen().then(() => { const id = entwurfAusLink(); if (id && id !== this.projekt.server?.id) this.serverOeffnen(id); });
    window.addEventListener('hashchange', () => { const id = entwurfAusLink(); if (id && id !== this.projekt.server?.id) this.serverOeffnen(id); });
  }

  // ---------- Zustand ----------
  geaendert(dauerhaft = true) {
    this.konflikte = konflikte(this.projekt);
    this.plan.zeichnen();
    if (this.ansicht !== '2d') this.d3Planen();
    if (dauerhaft) {
      if (!this.ungespeichert) { this.ungespeichert = true; this.knoepfe(); }
      this.verlauf.merken(this.projekt);
      autoSpeichern(this.projekt);
      this.panelZeichnen();
      this.stuecklisteZeichnen();
    } else {
      this.panelWerteAktualisieren();
    }
    this.statusInfo();
  }
  // nach Änderungen an der Raumform: Ursprung normalisieren, Wandelemente neu ausrichten
  raumGeaendert() {
    const r = this.projekt.raum;
    const [mx, my] = raumNormalisieren(r, this.projekt.items);
    this.plan.ox += mx * this.plan.skala; this.plan.oy += my * this.plan.skala;
    for (const it of this.projekt.items) if (WANDFORMEN.has(it.form)) anWandAusrichten(it, r);
    schwerkraft(this.projekt.items);
    this.geaendert(true);
  }
  raumFormSetzen(art) {
    const r = this.projekt.raum;
    r.punkte = raumFormPunkte(art, r.b, r.t);
    this.raumGeaendert();
    this.plan.einpassen();
  }
  zoomAnzeige() { const el = $('#zoomWert'); if (el) el.textContent = this.plan.zoomProzent() + ' %'; }
  raumModusSetzen(an) {
    this.plan.raumModus = an;
    if (an) this.auswahl.clear();
    $('#raumBearbeiten')?.classList.toggle('aktiv', an);
    $('#raumBearbeiten') && ($('#raumBearbeiten').textContent = an ? 'Fertig' : 'Raum bearbeiten');
    $('.pane-2d').classList.toggle('raum-modus', an);
    this.plan.zeichnen(); this.panelZeichnen();
  }

  d3Planen() {
    if (this.d3Timer) return;
    this.d3Timer = requestAnimationFrame(() => { this.d3Timer = null; this.d3.aufbauen(); });
  }
  alles() {
    $('#projektname').value = this.projekt.name;
    this.konflikte = konflikte(this.projekt);
    this.plan.eingepasst = false; this.plan.groesse();
    if (this.ansicht !== '2d') this.d3.aufbauen();
    this.panelZeichnen(); this.stuecklisteZeichnen(); this.statusInfo(); this.knoepfe();
  }
  auswahlGeaendert(nurPlan = false) {
    this.plan.zeichnen();
    if (this.ansicht !== '2d') this.d3Planen();
    if (!nurPlan || true) this.panelZeichnen();
  }
  gewaehlt() { return this.projekt.items.filter(i => this.auswahl.has(i.uid)); }

  knoepfe() {
    const sp = document.querySelector('[data-cmd=speichern]');
    if (sp) {
      const team = this.serverBereit?.();
      sp.textContent = this.ungespeichert ? 'Speichern •' : 'Speichern';
      sp.classList.toggle('ungespeichert', !!this.ungespeichert);
      sp.title = team ? 'Für das Team auf dem Server speichern (Strg+S)' : 'Server nicht erreichbar – speichert im Browser (Strg+S)';
    }
    const ort = $('#speicherOrt');
    if (ort) ort.textContent = this.projekt.server ? '☁ Team-Entwurf' : (this.serverBereit?.() ? 'nicht gespeichert' : 'nur im Browser');
    document.querySelector('[data-cmd=zurueck]').disabled = !this.verlauf.kannZurueck();
    document.querySelector('[data-cmd=vor]').disabled = !this.verlauf.kannVor();
  }

  // ---------- Aktionen ----------
  hinzufuegen(id, x, y, rot = 0, auswaehlen = true) {
    const p = produktNachId.get(String(id));
    if (!p) return null;
    const r = this.projekt.raum;
    let stapeln = x != null; // abgelegt per Drag & Drop: auf Tisch/Schrank darunter stellen
    if (x == null) {
      const g = this.gewaehlt();
      // Deko/Schrank anklicken, während ein Tisch oder Schrank ausgewählt ist: obendrauf stellen
      const deko = ['plant', 'vase', 'monitor', 'desklamp', 'binders'].includes(p.form) && p.h < 1000;
      if (STAPELBAR.has(p.form) && deko && g.length === 1 && ABLAGE.has(g[0].form) && g[0].form !== 'rug' && p.b <= g[0].b + 50 && p.t <= g[0].t + 50) {
        [x, y] = [g[0].x, g[0].y]; rot = g[0].rot; stapeln = true;
      } else [x, y] = this.freierPlatz(p); // freien Platz nahe der Mitte suchen
    }
    const it = itemAusProdukt(p, x, y, rot);
    if (it.raumhoch) it.h = r.h;
    if (WANDFORMEN.has(it.form)) anWandAusrichten(it, r);
    else {
      const h = huelle(it);
      it.x += Math.max(0, -h.x0) - Math.max(0, h.x1 - r.b);
      it.y += Math.max(0, -h.y0) - Math.max(0, h.y1 - r.t);
      if (stapeln) {
        aufsetzen(it, this.projekt.items);
        // auf der Ablage einen freien Platz suchen, damit Deko nicht ineinander steht
        const basis = this.gewaehlt()[0];
        if (it.z > 0 && basis && basis.x === x) {
          const r0 = basis.rot * Math.PI / 180, ux = Math.cos(r0), uy = Math.sin(r0), vx = -Math.sin(r0), vy = Math.cos(r0);
          const mb = Math.max(0, basis.b / 2 - it.b / 2 - 20), mt = Math.max(0, basis.t / 2 - it.t / 2 - 20);
          const plaetze = [[0, 0], [-mb, -mt], [mb, -mt], [-mb, 0], [mb, 0], [-mb / 2, -mt], [mb / 2, -mt], [0, -mt], [-mb, mt], [mb, mt]];
          const gleicheEbene = this.projekt.items.filter(o => o !== it && Math.abs((o.z || 0) - it.z) < 3);
          for (const [a, b2] of plaetze) {
            const kand = { ...it, x: x + ux * a + vx * b2, y: y + uy * a + vy * b2 };
            if (!gleicheEbene.some(o => ueberlappen(kand, o, 2))) { it.x = kand.x; it.y = kand.y; break; }
          }
        }
      }
    }
    this.projekt.items.push(it);
    // nach dem Abstellen auf ein ausgewähltes Möbel bleibt dieses ausgewählt (weitere Deko lässt sich direkt dazustellen)
    const basisBleibt = stapeln && x != null && this.gewaehlt().length === 1 && ABLAGE.has(this.gewaehlt()[0].form) && it.z > 0 && this.gewaehlt()[0].x === x;
    if (auswaehlen && !basisBleibt) { this.auswahl = new Set([it.uid]); }
    if (basisBleibt) this.toast(`${it.name} steht jetzt auf ${this.gewaehlt()[0].name}`);
    this.geaendert(true);
    this.knoepfe();
    return it;
  }

  freierPlatz(p) {
    const r = this.projekt.raum;
    const probe = { b: p.b + 100, t: p.t + 100, rot: 0, z: 0, h: p.h, form: 'probe' };
    const andere = this.projekt.items.filter(i => !WANDFORMEN.has(i.form) || i.form === 'radiator');
    const kandidaten = [];
    for (let y = p.t / 2 + 200; y <= r.t - p.t / 2; y += 250) for (let x = p.b / 2 + 200; x <= r.b - p.b / 2; x += 250) {
      if (ecken({ x, y, b: p.b + 100, t: p.t + 100, rot: 0 }).every(([ex, ey]) => imRaum(r, ex, ey))) kandidaten.push([x, y]);
    }
    kandidaten.sort((a, b) => Math.hypot(a[0] - r.b / 2, a[1] - r.t / 2) - Math.hypot(b[0] - r.b / 2, b[1] - r.t / 2));
    for (const [x, y] of kandidaten) {
      Object.assign(probe, { x, y });
      if (!andere.some(o => ueberlappen(probe, o, 0) && (o.z || 0) < 50)) return [x, y];
    }
    return [r.b / 2, r.t / 2];
  }

  loeschen() {
    if (!this.auswahl.size) return;
    this.projekt.items = this.projekt.items.filter(i => !this.auswahl.has(i.uid));
    schwerkraft(this.projekt.items); // was darauf stand, fällt herunter
    this.auswahl.clear(); this.geaendert(true); this.knoepfe();
  }
  duplizieren() {
    const neu = this.gewaehlt().map(i => ({ ...i, uid: neueUid(), x: i.x + 300, y: i.y + 300 }));
    for (const n of neu) if (WANDFORMEN.has(n.form)) anWandAusrichten(n, this.projekt.raum);
    this.projekt.items.push(...neu);
    for (const n of neu) if (n.gestapelt) aufsetzen(n, this.projekt.items, new Set([n.uid]));
    this.auswahl = new Set(neu.map(n => n.uid)); this.geaendert(true); this.knoepfe();
  }
  drehen(grad) {
    const g = this.gewaehlt().filter(i => !WANDFORMEN.has(i.form));
    if (!g.length) return;
    const cx = g.reduce((s, i) => s + i.x, 0) / g.length, cy = g.reduce((s, i) => s + i.y, 0) / g.length;
    const r = grad * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    for (const i of g) {
      const dx = i.x - cx, dy = i.y - cy;
      i.x = cx + dx * c - dy * s; i.y = cy + dx * s + dy * c;
      i.rot = (((i.rot + grad) % 360) + 360) % 360;
    }
    this.geaendert(true);
  }
  verschieben(dx, dy) {
    for (const i of this.gewaehlt()) { i.x += dx; i.y += dy; if (WANDFORMEN.has(i.form)) anWandAusrichten(i, this.projekt.raum); }
    this.geaendert(true);
  }
  rueckgaengig(vor = false) {
    const p = vor ? this.verlauf.vor() : this.verlauf.zurueck();
    if (!p) return;
    p.server = this.projekt.server; // Verknüpfung zum Server-Entwurf nicht zurückdrehen
    this.projekt = p;
    this.auswahl = new Set([...this.auswahl].filter(u => p.items.some(i => i.uid === u)));
    const plan = this.plan.eingepasst; this.konflikte = konflikte(p);
    this.plan.eingepasst = plan; this.plan.zeichnen();
    if (this.ansicht !== '2d') this.d3.aufbauen();
    autoSpeichern(p);
    $('#projektname').value = p.name;
    this.panelZeichnen(); this.stuecklisteZeichnen(); this.statusInfo(); this.knoepfe();
  }

  // Arbeitsplatz-Set: Schreibtisch + Drehstuhl + Rollcontainer
  setEinfuegen(art) {
    const r = this.projekt.raum;
    const finde = (form, wort) => this.findeProdukt(form, wort);
    const tisch = art === 'hv' ? finde('desk', 'höhenverstell') : finde('desk', '^Schreibtisch');
    const stuhl = finde('chair', 'drehstuhl') || finde('chair');
    const cont = finde('container', 'rollcontainer');
    const teile = [];
    if (art === 'besprechung') {
      const t = finde('table', 'besprechung') || finde('table');
      const s = finde('visitor', 'konferenz') || finde('visitor');
      if (!t || !s) return;
      const tb = { ...t, b: 1600, t: 800 };
      const [x, y] = this.freierPlatz({ ...tb, b: tb.b + 300, t: tb.t + 1200 });
      teile.push([tb, x, y, 0]);
      for (const dx of [-400, 400]) { teile.push([s, x + dx, y - tb.t / 2 - 150, 180]); teile.push([s, x + dx, y + tb.t / 2 + 150, 0]); }
    } else {
      if (!tisch || !stuhl) return;
      const tb = { ...tisch, b: klemme(1600, tisch.bMin ?? 1600, tisch.bMax ?? 1600), t: klemme(800, tisch.tMin ?? 800, tisch.tMax ?? 800) };
      const [x, y] = this.freierPlatz({ ...tb, t: tb.t + 900 });
      const ty = y - 350;
      teile.push([tb, x, ty, 0]);
      teile.push([stuhl, x - 100, ty + tb.t / 2 + 150, 0]);
      if (cont) teile.push([cont, x + tb.b / 2 - cont.b / 2 - 60, ty + tb.t / 2 - cont.t / 2 - 40, 0]);
    }
    const neu = [];
    for (const [p, x, y, rot] of teile) {
      const it = itemAusProdukt(p, x, y, rot);
      this.projekt.items.push(it); neu.push(it.uid);
    }
    this.auswahl = new Set(neu);
    this.geaendert(true); this.knoepfe();
  }

  // ---------- UI ----------
  uiBinden() {
    document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); this.befehl(b.dataset.cmd); }));
    document.querySelectorAll('[data-ansicht]').forEach(b => b.addEventListener('click', () => this.ansichtSetzen(b.dataset.ansicht)));
    document.querySelectorAll('[data-kamera]').forEach(b => b.addEventListener('click', () => {
      ({ standard: () => this.d3.kameraStandard(), oben: () => this.d3.kameraOben(), auge: () => this.d3.kameraAugenhoehe() })[b.dataset.kamera]();
    }));
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('aktiv', x === b));
      $('#tab-eigenschaften').hidden = b.dataset.tab !== 'eigenschaften';
      $('#tab-stueckliste').hidden = b.dataset.tab !== 'stueckliste';
      $('#tab-ki').hidden = b.dataset.tab !== 'ki';
      if (b.dataset.tab === 'ki') { this.kiZeichnen(); this.kiStatusPruefen(); $('#kiText')?.focus(); }
    }));
    $('#projektname').addEventListener('change', e => { this.projekt.name = e.target.value.trim() || 'Unbenannt'; this.geaendert(true); });
    $('#suche').addEventListener('input', () => this.produkteZeichnen());
    $('#optRaster').addEventListener('change', e => { this.plan.raster = e.target.checked; this.plan.zeichnen(); });
    $('#optMagnet').addEventListener('change', e => { this.plan.magnet = e.target.checked; });
    $('#optMasse').addEventListener('change', e => { this.plan.masse = e.target.checked; this.plan.zeichnen(); });
    $('#einpassen').addEventListener('click', () => this.plan.einpassen());
    $('#zoomEin').addEventListener('click', () => this.plan.zoomSchritt(1));
    $('#zoomAus').addEventListener('click', () => this.plan.zoomSchritt(-1));
    $('#zoomWert').addEventListener('click', () => this.plan.einpassen());
    $('#zoomAuswahl').addEventListener('click', () => this.plan.zoomAufAuswahl());
    $('#raumBearbeiten').addEventListener('click', () => this.raumModusSetzen(!this.plan.raumModus));
    $('#zoom3dEin').addEventListener('click', () => this.d3.zoom(0.75));
    $('#zoom3dAus').addEventListener('click', () => this.d3.zoom(1 / 0.75));
    document.addEventListener('click', () => { document.querySelector('.menue-liste').hidden = true; });
    $('#dateiwahl').addEventListener('change', e => this.importieren(e.target.files[0]));

    document.addEventListener('keydown', e => {
      const t = e.target;
      if (t.matches('input, select, textarea') || $('#dialog').open) return;
      const strg = e.ctrlKey || e.metaKey;
      if (e.key === ' ') { this.plan.leertaste = true; e.preventDefault(); return; }
      if (strg && e.key.toLowerCase() === 'z') { e.preventDefault(); this.rueckgaengig(e.shiftKey); return; }
      if (strg && e.key.toLowerCase() === 'y') { e.preventDefault(); this.rueckgaengig(true); return; }
      if (strg && e.key.toLowerCase() === 's') { e.preventDefault(); this.befehl('speichern'); return; }
      if (strg && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplizieren(); return; }
      if (strg && e.key.toLowerCase() === 'c') { this.ablage = JSON.stringify(this.gewaehlt()); return; }
      if (strg && e.key.toLowerCase() === 'v' && this.ablage) {
        const neu = JSON.parse(this.ablage).map(i => ({ ...i, uid: neueUid(), x: i.x + 400, y: i.y + 400 }));
        this.projekt.items.push(...neu); this.auswahl = new Set(neu.map(n => n.uid)); this.ablage = JSON.stringify(neu);
        this.geaendert(true); return;
      }
      if (strg && e.key.toLowerCase() === 'a') { e.preventDefault(); this.auswahl = new Set(this.projekt.items.map(i => i.uid)); this.auswahlGeaendert(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.loeschen(); return; }
      if (e.key === 'Escape') { if (this.plan.raumModus) { this.raumModusSetzen(false); return; } this.auswahl.clear(); this.auswahlGeaendert(); return; }
      if (!strg && (e.key === '+' || e.key === '=')) { this.ansicht === '3d' ? this.d3.zoom(0.75) : this.plan.zoomSchritt(1); return; }
      if (!strg && e.key === '-') { this.ansicht === '3d' ? this.d3.zoom(1 / 0.75) : this.plan.zoomSchritt(-1); return; }
      if (!strg && e.key === '0') { this.plan.einpassen(); return; }
      if (!strg && e.key.toLowerCase() === 'f') { this.plan.zoomAufAuswahl(); return; }
      if (e.key.toLowerCase() === 'r') { this.drehen(e.shiftKey ? -90 : 90); return; }
      const schritt = e.shiftKey ? 100 : 10;
      const pf = { ArrowLeft: [-schritt, 0], ArrowRight: [schritt, 0], ArrowUp: [0, -schritt], ArrowDown: [0, schritt] }[e.key];
      if (pf && this.auswahl.size) { e.preventDefault(); this.verschieben(...pf); }
    });
    document.addEventListener('keyup', e => { if (e.key === ' ') this.plan.leertaste = false; });
  }

  befehl(cmd) {
    const m = {
      neu: () => this.dialogNeu(),
      oeffnen: () => this.dialogOeffnen(),
      speichern: () => this.speichern(),
      teilen: () => this.teilen(),
      zurueck: () => this.rueckgaengig(false),
      vor: () => this.rueckgaengig(true),
      exportmenue: () => { const l = document.querySelector('.menue-liste'); l.hidden = !l.hidden; },
      png2d: () => this.herunterladen(this.planBild(), dateiname(this.projekt.name, 'grundriss.png')),
      png3d: () => this.bild3d(url => this.herunterladen(url, dateiname(this.projekt.name, '3d.png'))),
      csv: () => this.csvExport(),
      json: () => this.herunterladen('data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.projekt, null, 1)), dateiname(this.projekt.name, 'raumplan.json')),
      import: () => $('#dateiwahl').click(),
      druck: () => this.druckansicht(),
    };
    document.querySelector('.menue-liste').hidden = cmd === 'exportmenue' ? document.querySelector('.menue-liste').hidden : true;
    m[cmd]?.();
  }

  ansichtSetzen(a) {
    this.ansicht = a;
    document.querySelectorAll('[data-ansicht]').forEach(b => b.classList.toggle('aktiv', b.dataset.ansicht === a));
    $('.buehne').dataset.ansicht = a;
    this.d3.sichtbar = a !== '2d';
    requestAnimationFrame(() => {
      this.plan.groesse(); this.plan.einpassen(); this.d3.groesse();
      if (a !== '2d') this.d3.aufbauen();
    });
  }

  // ---------- Katalog ----------
  katalogZeichnen() {
    $('#gruppen').innerHTML = GRUPPEN.map(g => `<button data-gruppe="${esc(g)}" class="${g === this.gruppe ? 'aktiv' : ''}">${esc(g)}</button>`).join('');
    $('#gruppen').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      this.gruppe = b.dataset.gruppe;
      $('#gruppen').querySelectorAll('button').forEach(x => x.classList.toggle('aktiv', x === b));
      this.produkteZeichnen();
    }));
    $('#sets').innerHTML = `<span class="sets-titel">Schnell einfügen</span>
      <button data-set="ap">Arbeitsplatz</button><button data-set="hv">Steh-Sitz-Arbeitsplatz</button><button data-set="besprechung">Besprechung 4 P.</button>`;
    $('#sets').querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => this.setEinfuegen(b.dataset.set)));
    const lf = KATALOG.lieferanten || {};
    $('#katalogfuss').innerHTML = KATALOG.produkte.length
      ? Object.entries(lf).map(([n, l]) => `${l.anzahl} von <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(n)}</a> (Stand ${esc(new Date(l.stand).toLocaleDateString('de-DE'))})`).join(' · ') + '. Maße/Preise ohne Gewähr.'
      : 'Katalog nicht geladen (data/katalog.js fehlt).';
    $('#hersteller').addEventListener('change', e => { this.hersteller = e.target.value; this.filterMerken(); this.produkteZeichnen(); });
    this.lieferfilterZeichnen();
    this.produkteZeichnen();
  }

  lieferfilterZeichnen() {
    const namen = Object.keys(KATALOG.lieferanten || {});
    const anzahl = n => KATALOG.produkte.filter(p => p.lieferant === n).length;
    $('#lieferanten').innerHTML = `<button data-lieferant="" class="${this.lieferanten.size ? '' : 'aktiv'}">Alle</button>` +
      namen.map(n => `<button data-lieferant="${esc(n)}" class="${this.lieferanten.has(n) ? 'aktiv' : ''}" aria-pressed="${this.lieferanten.has(n)}">${esc(n)} <span>${anzahl(n)}</span></button>`).join('');
    $('#lieferanten').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const n = b.dataset.lieferant;
      if (!n) this.lieferanten.clear();
      else if (this.lieferanten.has(n)) this.lieferanten.delete(n);
      else this.lieferanten.add(n);
      if (this.lieferanten.size === namen.length) this.lieferanten.clear();
      this.filterMerken(); this.lieferfilterZeichnen(); this.produkteZeichnen();
    }));
    // Herstellerliste passend zu den gewählten Lieferanten
    const zaehler = new Map();
    for (const p of KATALOG.produkte) if (this.passtLieferant(p)) zaehler.set(p.hersteller, (zaehler.get(p.hersteller) || 0) + 1);
    if (this.hersteller && !zaehler.has(this.hersteller)) this.hersteller = '';
    $('#hersteller').innerHTML = `<option value="">Alle Hersteller</option>` +
      [...zaehler].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([h, n]) => `<option value="${esc(h)}" ${h === this.hersteller ? 'selected' : ''}>${esc(h)} (${n})</option>`).join('');
  }

  passtLieferant(p) { return !p.lieferant || !this.lieferanten.size || this.lieferanten.has(p.lieferant); }
  passtFilter(p) { return this.passtLieferant(p) && (!p.lieferant || !this.hersteller || p.hersteller === this.hersteller); }
  filterMerken() { localStorage.setItem('raumplaner.filter.v1', JSON.stringify({ lieferanten: [...this.lieferanten], hersteller: this.hersteller })); }

  // Produkt für Vorlagen/Sets: bevorzugt aus dem gefilterten Sortiment, mit Herstellermaßen
  findeProdukt(form, wort) {
    const passt = p => p.form === form && (!wort || new RegExp(wort, 'i').test(p.typ + ' ' + p.name));
    const gut = p => !/Richtwert|geschätzt/.test(p.masseQuelle || '');
    const pool = KATALOG.produkte.filter(p => this.passtFilter(p));
    const nurForm = p => p.form === form;
    return pool.find(p => passt(p) && gut(p)) || pool.find(passt) || pool.find(p => nurForm(p) && gut(p)) || pool.find(nurForm) || KATALOG.produkte.find(passt);
  }

  produkteZeichnen() {
    const q = $('#suche').value.trim().toLowerCase();
    const worte = q.split(/\s+/).filter(Boolean);
    // Bei einer Suche wird im ganzen Katalog gesucht
    let liste = PRODUKTE.filter(p => (worte.length || this.gruppe === 'Alle' || p.gruppe === this.gruppe) && this.passtFilter(p));
    if (worte.length) liste = liste.filter(p => worte.every(w => (p.name + ' ' + p.typ + ' ' + p.gruppe + ' ' + (p.lieferant || '') + ' ' + (p.hersteller || '')).toLowerCase().includes(w)));
    if (this.gruppe === 'Alle' && !worte.length) liste = liste.filter(p => p.gruppe !== 'Raumelemente').concat(RAUMELEMENTE);
    // nach Typ gruppiert
    const nachTyp = new Map();
    for (const p of liste) { if (!nachTyp.has(p.typ)) nachTyp.set(p.typ, []); nachTyp.get(p.typ).push(p); }
    let html = '';
    for (const [typ, ps] of nachTyp) {
      html += `<h3 class="typ-titel">${esc(typ)} <span>${ps.length}</span></h3>`;
      html += ps.map(p => `
        <div class="produkt" draggable="true" data-id="${esc(p.id)}" title="Klicken zum Einfügen oder in den Plan ziehen">
          <div class="produkt-bild">${p.bild ? `<img loading="lazy" src="${esc(p.bild)}" alt="" referrerpolicy="no-referrer">` : symbolSvg(p.form)}</div>
          <div class="produkt-text">
            <div class="produkt-name">${esc(p.name)}</div>
            <div class="produkt-masse">${massText(p)}${masseUnsicher(p) ? ' <abbr class="geschaetzt" title="' + esc(p.masseQuelle) + '">ca.</abbr>' : ''}</div>
            <div class="produkt-zeile">
              ${p.lieferant ? `<span class="lieferant-chip l-${esc(p.lieferant.toLowerCase())}">${esc(p.lieferant)}${p.hersteller && p.hersteller !== p.lieferant ? ' · ' + esc(p.hersteller) : ''}</span>` : ''}
              ${p.preis ? `<span class="produkt-preis">ab ${euro(p.preis)}</span>` : (p.lieferant === 'coneon' ? '<span class="produkt-preis">Preis auf Anfrage</span>' : '')}
            </div>
          </div>
        </div>`).join('');
    }
    $('#produktliste').innerHTML = html || '<p class="leer">Keine Treffer.</p>';
    $('#produktliste').querySelectorAll('.produkt').forEach(el => {
      el.addEventListener('click', () => this.hinzufuegen(el.dataset.id));
      el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/inwerk-id', el.dataset.id); e.dataTransfer.effectAllowed = 'copy'; });
    });
  }

  // ---------- Eigenschaften ----------
  panelZeichnen() {
    const box = $('#tab-eigenschaften');
    const g = this.gewaehlt();
    $('#leerhinweis').hidden = this.projekt.items.length > 0;
    if (g.length === 0) box.innerHTML = this.raumPanel();
    else if (g.length === 1) box.innerHTML = this.itemPanel(g[0]);
    else box.innerHTML = this.mehrfachPanel(g);
    this.panelBinden(box, g);
  }

  raumPanel() {
    const r = this.projekt.raum, p = this.projekt;
    const flaeche = raumFlaeche(r) / 1e6;
    const ap = arbeitsplaetze(p);
    const minFl = ap ? 8 + (ap - 1) * 6 : 0;
    const ok = flaeche >= minFl;
    const pk = raumPunkte(r);
    const modus = this.plan.raumModus;
    return `
      <section class="block">
        <h2>Raum</h2>
        <div class="raumformen" role="group" aria-label="Raumform">
          ${Object.entries(RAUMFORMEN).map(([k, f]) => `<button data-raumform="${k}" title="${f.name}">${formIcon(k)}<span>${f.name}</span></button>`).join('')}
        </div>
        <div class="feldreihe drei">
          <label>Breite<span class="einheit-feld"><input type="number" data-raum="b" value="${(r.b / 1000).toFixed(2)}" step="0.05" min="1" max="60"><i>m</i></span></label>
          <label>Tiefe<span class="einheit-feld"><input type="number" data-raum="t" value="${(r.t / 1000).toFixed(2)}" step="0.05" min="1" max="60"><i>m</i></span></label>
          <label>Höhe<span class="einheit-feld"><input type="number" data-raum="h" value="${(r.h / 1000).toFixed(2)}" step="0.05" min="2" max="8"><i>m</i></span></label>
        </div>
        <button data-akt-raum="modus" class="${modus ? 'primaer' : ''} breit">${modus ? 'Ecken bearbeiten beenden' : 'Ecken und Wände bearbeiten'}</button>
        ${modus ? `<p class="hinweis">Quadrat ziehen = Ecke verschieben · ＋ auf einer Wand = neue Ecke · Doppelklick auf Ecke = löschen · Alt = ohne Einrasten.</p>` : ''}
        <details class="ecken" ${modus ? 'open' : ''}>
          <summary>Ecken (${pk.length}) – Maße in cm</summary>
          <table class="eckliste"><thead><tr><th>#</th><th>X</th><th>Y</th><th></th></tr></thead><tbody>
          ${pk.map(([x, y], i) => `<tr><td>${i + 1}</td>
            <td><input type="number" data-ecke="${i}" data-achse="0" value="${mmInCm(x)}" step="5" aria-label="Ecke ${i + 1} X"></td>
            <td><input type="number" data-ecke="${i}" data-achse="1" value="${mmInCm(y)}" step="5" aria-label="Ecke ${i + 1} Y"></td>
            <td>${pk.length > 3 ? `<button class="klein gefahr" data-ecke-weg="${i}" aria-label="Ecke ${i + 1} löschen">×</button>` : ''}</td></tr>`).join('')}
          </tbody></table>
        </details>
        <label>Bodenbelag
          <select data-raum="boden">${Object.keys(BOEDEN).map(k => `<option ${k === r.boden ? 'selected' : ''}>${k}</option>`).join('')}</select>
        </label>
        <label>Wandfarbe
          <select data-raum="wand">${Object.keys(WAENDE).map(k => `<option ${k === r.wand ? 'selected' : ''}>${k}</option>`).join('')}</select>
        </label>
      </section>
      <section class="block kennzahlen">
        <h2>Kennzahlen</h2>
        <dl>
          <dt>Grundfläche</dt><dd>${flaeche.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²</dd>
          <dt>Arbeitsplätze</dt><dd>${ap}</dd>
          ${ap ? `<dt>Fläche je Arbeitsplatz</dt><dd>${(flaeche / ap).toLocaleString('de-DE', { maximumFractionDigits: 1 })} m²</dd>` : ''}
          <dt>Möbel</dt><dd>${p.items.filter(i => !i.pid?.startsWith?.('r-')).length}</dd>
        </dl>
        ${ap ? `<p class="hinweis ${ok ? 'gut' : 'warn'}">${ok ? '✓' : '!'} Orientierung ASR A1.2: mind. 8 m² für den ersten und 6 m² für jeden weiteren Arbeitsplatz – hier ${minFl} m² nötig.</p>` : ''}
        ${this.konflikte.size ? `<p class="hinweis warn">! ${this.konflikte.size} Möbel überschneiden sich oder stehen außerhalb des Raums (rot markiert).</p>` : ''}
      </section>
      <section class="block">
        <h2>So geht’s</h2>
        <ul class="hilfe">
          <li>Möbel links anklicken oder in den Plan ziehen.</li>
          <li>Möbel ziehen zum Verschieben – sie rasten an Wänden und anderen Möbeln ein (Alt = frei).</li>
          <li>Runder Griff = drehen, blaue Quadrate = Breite/Tiefe ändern (bei konfigurierbaren Modellen).</li>
          <li>Rahmen aufziehen oder Umschalt+Klick für Mehrfachauswahl.</li>
          <li>Deko, Pflanzen oder Schränke auf Tische/Schränke ziehen = stapeln. Wer darunter steht, nimmt sie beim Verschieben mit.</li>
          <li>Zoom: Mausrad, ＋/− oder Tasten + − 0, „F“ = auf Auswahl.</li>
          <li>„3D“ oder „Geteilt“ oben für die räumliche Ansicht.</li>
        </ul>
      </section>`;
  }

  itemPanel(it) {
    const pal = palettenFuer(it.form);
    const konfig = it.bMax > it.bMin || it.tMax > it.tMin;
    const wand = WANDFORMEN.has(it.form);
    const swatches = (art, tab, aktuell) => `<div class="farben" data-art="${art}">${Object.entries(tab).map(([n, c]) =>
      `<button class="farbe ${n === aktuell ? 'aktiv' : ''}" style="--c:${c}" data-farbe="${esc(n)}" title="${esc(n)}" aria-label="${esc(n)}"></button>`).join('')}</div>`;
    const quelle = produktNachId.get(String(it.pid));
    return `
      <section class="block">
        <div class="item-kopf">
          <span class="typ-chip">${esc(it.typ)}</span>
          ${this.konflikte.has(it.uid) ? '<span class="typ-chip warn">Kollision</span>' : ''}
        </div>
        <h2 class="item-name">${esc(it.name)}</h2>
        ${it.lieferant ? `<p class="lieferant-info">Lieferant: <strong>${esc(it.lieferant)}</strong>${it.hersteller && it.hersteller !== it.lieferant ? ` · Hersteller: ${esc(it.hersteller)}` : ''}${quelleSeite(it)}</p>` : ''}
        ${it.url ? `<a class="extern" href="${esc(it.url)}" target="_blank" rel="noopener">${it.lieferant === 'coneon' ? 'coneon.de – Angebot anfragen' : 'Im Inwerk-Shop ansehen'} ↗</a>` : ''}
        ${!it.preis && it.lieferant === 'coneon' ? '<p class="preis"><small>Preis auf Anfrage bei coneon</small></p>' : ''}
        ${it.preis ? `<p class="preis">ab ${euro(it.preis)} <small>netto, laut Shop</small></p>` : ''}
      </section>
      <section class="block">
        <h3>Maße</h3>
        <div class="feldreihe drei">
          <label>Breite<span class="einheit-feld"><input type="number" data-feld="b" value="${mmInCm(it.b)}" step="1"><i>cm</i></span></label>
          <label>Tiefe<span class="einheit-feld"><input type="number" data-feld="t" value="${mmInCm(it.t)}" step="1"><i>cm</i></span></label>
          <label>Höhe<span class="einheit-feld"><input type="number" data-feld="h" value="${mmInCm(it.h)}" step="1"><i>cm</i></span></label>
        </div>
        ${konfig ? `<p class="hinweis">Konfigurierbar: Breite ${fmtCm(it.bMin)}–${fmtCm(it.bMax)}, Tiefe ${fmtCm(it.tMin)}–${fmtCm(it.tMax)}.</p>` : ''}
        ${quelle?.masseText ? `<details class="masse-quelle"><summary>Maßangabe ${it.lieferant === 'coneon' ? 'im Katalog' : 'im Shop'}</summary><p>${esc(quelle.masseText)}</p></details>` : ''}
        ${quelle && masseUnsicher(quelle) ? `<p class="hinweis warn">${esc(quelle.masseQuelle)} – bitte prüfen.</p>` : ''}
      </section>
      <section class="block">
        <h3>Position</h3>
        <div class="feldreihe drei">
          <label>X (Mitte)<span class="einheit-feld"><input type="number" data-feld="x" value="${mmInCm(it.x)}" step="1"><i>cm</i></span></label>
          <label>Y (Mitte)<span class="einheit-feld"><input type="number" data-feld="y" value="${mmInCm(it.y)}" step="1"><i>cm</i></span></label>
          ${wand ? `<label>${it.form === 'window' || it.form === 'radiator' ? 'Brüstung' : 'Höhe ü. Boden'}<span class="einheit-feld"><input type="number" data-feld="z" value="${mmInCm(it.z || 0)}" step="1"><i>cm</i></span></label>`
            : `<label>Drehung<span class="einheit-feld"><input type="number" data-feld="rot" value="${Math.round(it.rot)}" step="15"><i>°</i></span></label>`}
        </div>
        ${wand ? '' : `<div class="knopfreihe">
          <button data-akt="links">⟲ 90°</button><button data-akt="rechts">⟳ 90°</button>
          ${it.form === 'cornerdesk' ? `<button data-akt="spiegeln">${it.gespiegelt ? 'Ecke rechts' : 'Ecke links'} ⇄</button>` : ''}
        </div>`}
        ${wand ? '' : `<div class="feldreihe zwei-knopf">
          <label>Höhe über Boden<span class="einheit-feld"><input type="number" data-feld="z" value="${mmInCm(it.z || 0)}" step="1"><i>cm</i></span></label>
          ${(it.z || 0) > 0 ? '<button data-akt="boden">Auf den Boden</button>' : (STAPELBAR.has(it.form) ? '<span class="hinweis-klein">Auf Tisch/Schrank ziehen zum Stapeln</span>' : '')}
        </div>`}
        ${it.gestapelt ? '<p class="hinweis gut">Steht auf einem anderen Möbel und wandert mit ihm mit.</p>' : ''}
      </section>
      ${this.bauteilOptionen(it)}
      <section class="block">
        <h3>${esc(pal.haupt[0])} <small>${esc(it.farbe)}</small></h3>
        ${swatches('farbe', pal.haupt[1], it.farbe)}
        ${pal.neben ? `<h3>${esc(pal.neben[0])} <small>${esc(it.gestell)}</small></h3>${swatches('gestell', pal.neben[1], it.gestell)}` : ''}
        ${it.url ? '<p class="hinweis">Farbdarstellung angenähert. Verfügbare Dekore laut Shop-Konfigurator.</p>' : ''}
      </section>
      <section class="block knopfreihe">
        <button data-akt="duplizieren">Duplizieren</button>
        <button data-akt="loeschen" class="gefahr">Entfernen</button>
      </section>`;
  }

  bauteilOptionen(it) {
    if (it.form === 'door') return `
      <section class="block">
        <h3>Tür</h3>
        <label>Art
          <select data-opt="variante">${[['', 'Drehtür'], ['glas', 'Glastür'], ['schiebe', 'Schiebetür'], ['offen', 'Durchgang ohne Tür']]
            .map(([v, n]) => `<option value="${v}" ${(it.variante || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <div class="knopfreihe">
          <button data-opt-schalter="zweifl" class="${it.zweifl ? 'aktiv' : ''}">2-flüglig</button>
          <button data-opt-schalter="gespiegelt">Anschlag ${it.gespiegelt ? 'rechts' : 'links'} ⇄</button>
          <button data-opt-schalter="aussen">Öffnet nach ${it.aussen ? 'außen' : 'innen'} ⇅</button>
        </div>
      </section>`;
    if (it.form === 'window') return `
      <section class="block">
        <h3>Fenster</h3>
        <div class="feldreihe drei">
          <label>Flügel<input type="number" data-opt="fluegel" value="${it.fluegel || Math.max(1, Math.round(it.b / 1000))}" min="1" max="12" step="1"></label>
        </div>
        <div class="knopfreihe">
          <button data-opt-schalter="tuerFenster" class="${it.tuerFenster ? 'aktiv' : ''}">Als Fenstertür</button>
          <button data-opt-preset="bodentief">Bodentief</button>
          <button data-opt-preset="normal">Brüstung 85 cm</button>
          <button data-opt-preset="oberlicht">Oberlicht</button>
        </div>
      </section>`;
    if (it.form === 'column') return `
      <section class="block"><h3>Stütze</h3><div class="knopfreihe">
        <button data-opt-schalter="rund" class="${it.rund ? 'aktiv' : ''}">Rund</button>
        <button data-opt-schalter="raumhoch" class="${it.raumhoch ? 'aktiv' : ''}">Raumhoch</button>
      </div></section>`;
    return '';
  }

  mehrfachPanel(g) {
    const summe = g.reduce((s, i) => s + (i.preis || 0), 0);
    return `
      <section class="block">
        <h2>${g.length} Elemente ausgewählt</h2>
        <p class="preis">${summe ? 'ab ' + euro(summe) + ' <small>netto</small>' : ''}</p>
        <div class="knopfreihe">
          <button data-akt="links">⟲ 90°</button><button data-akt="rechts">⟳ 90°</button>
          <button data-akt="duplizieren">Duplizieren</button>
          <button data-akt="loeschen" class="gefahr">Entfernen</button>
        </div>
        <ul class="auswahl-liste">${g.map(i => `<li><span>${esc(i.typ)}</span> ${esc(i.name)}</li>`).join('')}</ul>
      </section>`;
  }

  panelBinden(box, g) {
    box.querySelectorAll('[data-raum]').forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.raum, r = this.projekt.raum;
      if (['b', 't', 'h'].includes(k)) {
        const v = parseFloat(el.value); if (!(v > 0)) return;
        const neu = Math.round(klemme(v, k === 'h' ? 2 : 1, 60) * 1000);
        if (k === 'h') { r.h = neu; for (const it of this.projekt.items) if (it.raumhoch) it.h = neu - (it.z || 0); this.geaendert(true); return; }
        // Breite/Tiefe: Raumform proportional strecken
        const f = neu / (r[k] || neu), achse = k === 'b' ? 0 : 1;
        r.punkte = raumPunkte(r).map(q => { const n = [...q]; n[achse] = q[achse] * f; return n; });
        this.raumGeaendert();
        this.plan.einpassen();
        return;
      } else r[k] = el.value;
      this.geaendert(true);
    }));
    box.querySelectorAll('[data-raumform]').forEach(b => b.addEventListener('click', () => this.raumFormSetzen(b.dataset.raumform)));
    box.querySelector('[data-akt-raum="modus"]')?.addEventListener('click', () => this.raumModusSetzen(!this.plan.raumModus));
    box.querySelectorAll('[data-ecke]').forEach(el => el.addEventListener('change', () => {
      const v = parseFloat(el.value); if (Number.isNaN(v)) return;
      raumPunkte(this.projekt.raum)[+el.dataset.ecke][+el.dataset.achse] = v * 10;
      this.raumGeaendert(); this.plan.einpassen();
    }));
    box.querySelectorAll('[data-ecke-weg]').forEach(b => b.addEventListener('click', () => {
      const pk = raumPunkte(this.projekt.raum); if (pk.length <= 3) return;
      pk.splice(+b.dataset.eckeWeg, 1); this.raumGeaendert(); this.plan.einpassen();
    }));
    const it = g.length === 1 ? g[0] : null;
    box.querySelectorAll('[data-feld]').forEach(el => el.addEventListener('change', () => {
      if (!it) return;
      const k = el.dataset.feld; let v = parseFloat(el.value);
      if (Number.isNaN(v)) return;
      if (k === 'rot') v = ((v % 360) + 360) % 360;
      else v = v * 10;
      if (k === 'b' || k === 't' || k === 'h') v = Math.max(v, 10);
      it[k] = v;
      if (k === 'z') { it.gestapelt = false; if (it.raumhoch) it.h = Math.max(100, this.projekt.raum.h - v); }
      if (k === 'h' && it.raumhoch) it.raumhoch = false;
      if (WANDFORMEN.has(it.form) && (k === 'x' || k === 'y' || k === 'b')) anWandAusrichten(it, this.projekt.raum);
      this.geaendert(true);
    }));
    box.querySelectorAll('.farben').forEach(f => f.addEventListener('click', e => {
      const b = e.target.closest('[data-farbe]'); if (!b || !it) return;
      it[f.dataset.art] = b.dataset.farbe; this.geaendert(true);
    }));
    box.querySelectorAll('[data-akt]').forEach(b => b.addEventListener('click', () => {
      ({
        links: () => this.drehen(-90), rechts: () => this.drehen(90),
        duplizieren: () => this.duplizieren(), loeschen: () => this.loeschen(),
        spiegeln: () => { it.gespiegelt = !it.gespiegelt; this.geaendert(true); },
        boden: () => { it.z = 0; it.gestapelt = false; this.geaendert(true); },
      })[b.dataset.akt]();
    }));
    box.querySelectorAll('[data-opt]').forEach(el => el.addEventListener('change', () => {
      if (!it) return;
      it[el.dataset.opt] = el.type === 'number' ? Math.max(1, parseInt(el.value, 10) || 1) : (el.value || null);
      this.geaendert(true);
    }));
    box.querySelectorAll('[data-opt-schalter]').forEach(b => b.addEventListener('click', () => {
      if (!it) return;
      const k = b.dataset.optSchalter; it[k] = !it[k];
      if (k === 'zweifl' && it.zweifl && it.b < 1400) it.b = 1760;
      if (k === 'raumhoch' && it.raumhoch) it.h = this.projekt.raum.h - (it.z || 0);
      if (WANDFORMEN.has(it.form)) anWandAusrichten(it, this.projekt.raum);
      this.geaendert(true);
    }));
    box.querySelectorAll('[data-opt-preset]').forEach(b => b.addEventListener('click', () => {
      if (!it) return;
      const rh = this.projekt.raum.h;
      ({ bodentief: () => { it.z = 50; it.h = Math.min(2250, rh - 200); },
         normal: () => { it.z = 850; it.h = Math.min(1400, rh - 1100); },
         oberlicht: () => { it.h = 500; it.z = Math.max(0, Math.min(2050, rh - 700)); } })[b.dataset.optPreset]();
      this.geaendert(true);
    }));
  }

  panelWerteAktualisieren() {
    const g = this.gewaehlt();
    if (g.length !== 1) return;
    const it = g[0];
    for (const el of document.querySelectorAll('#tab-eigenschaften [data-feld]')) {
      if (el === document.activeElement) continue;
      const k = el.dataset.feld;
      el.value = k === 'rot' ? Math.round(it.rot) : mmInCm(it[k] || 0);
    }
  }

  // ---------- KI-Assistent ----------
  kiZeichnen() {
    const e = kiEinstellungen();
    const box = $('#tab-ki');
    const beispiele = [
      'Richte ein Teambüro für 6 Personen mit Schränken an der Wand ein',
      'Mach daraus einen L-förmigen Raum, 8 × 6 m, mit Fensterfront oben',
      'Besprechungsecke für 4 Personen am Fenster, dazu eine Pflanze',
      'Stell auf jeden Schreibtisch einen Monitor und eine kleine Pflanze',
      'Nimm nur coneon-Möbel und plane zwei Steh-Sitz-Arbeitsplätze',
    ];
    const lf = this.lieferanten.size ? [...this.lieferanten].join(', ') : 'alle Lieferanten';
    const st = this.kiStatus;
    const server = e.verbindung !== 'eigen';
    let statusHtml;
    if (!server) statusHtml = e.schluessel ? '<p class="ki-status ok">● Eigener API-Schlüssel</p>' : '<p class="hinweis warn">Noch kein API-Schlüssel hinterlegt – bitte unten bei „Einstellungen“ eintragen.</p>';
    else if (!st) statusHtml = '<p class="ki-status">○ Verbindung zum KI-Dienst wird geprüft …</p>';
    else if (!st.erreichbar) statusHtml = `<p class="hinweis warn">Der KI-Dienst (${esc(e.server)}) ist nicht erreichbar. Läuft er in Coolify, und ist die Adresse richtig?</p>`;
    else if (!st.bereit) statusHtml = '<p class="hinweis warn">Der KI-Dienst läuft, aber auf dem Server ist noch kein Anthropic-Schlüssel (ANTHROPIC_API_KEY) hinterlegt.</p>';
    else if (st.passwort && !e.passwort) statusHtml = '<p class="hinweis warn">Der KI-Dienst ist passwortgeschützt – bitte unten bei „Einstellungen“ das Zugangspasswort eintragen.</p>';
    else statusHtml = '<p class="ki-status ok">● Verbunden mit dem Raumplaner-KI-Dienst</p>';
    box.innerHTML = `
      <section class="block ki-kopf">
        <h2>KI-Assistent</h2>
        <p class="hinweis">Beschreiben Sie, wie der Raum aussehen soll – Form, Größe, Fenster, Arbeitsplätze, Möbel oder Deko. Die KI plant mit dem Katalog (${esc(lf)}) und setzt es im Plan um. Jede KI-Änderung lässt sich mit ↶ rückgängig machen.</p>
        ${statusHtml}
      </section>
      <section class="block ki-chat" id="kiChat">
        ${this.kiVerlauf.length ? this.kiVerlauf.map(v => `
          <div class="ki-frage">${esc(v.frage)}${v.bildName ? `<small>📎 ${esc(v.bildName)}</small>` : ''}</div>
          <div class="ki-antwort ${v.fehler ? 'fehler' : ''}">${esc(v.antwort || '')}${v.info ? `<small>${esc(v.info)}</small>` : ''}</div>`).join('')
        : `<div class="ki-beispiele"><span>Beispiele</span>${beispiele.map(b => `<button data-ki-beispiel="${esc(b)}">${esc(b)}</button>`).join('')}</div>`}
        ${this.kiLaeuft ? '<div class="ki-antwort laeuft"><span class="punkte"><i></i><i></i><i></i></span> Die KI plant … (das kann bis zu einer Minute dauern)</div>' : ''}
      </section>
      <section class="block ki-eingabe">
        <textarea id="kiText" rows="4" placeholder="z. B. „Großraumbüro für 8 Personen in zwei Tischreihen, Drucker-Ecke und Garderobe an der Tür“" ${this.kiLaeuft ? 'disabled' : ''}></textarea>
        <div class="knopfreihe">
          ${this.kiLaeuft ? '<button id="kiStopp" class="gefahr">Abbrechen</button>'
            : `<button id="kiSenden" class="primaer">Umsetzen</button>
               <label class="datei-knopf"><input type="file" id="kiBild" accept="image/png,image/jpeg,image/webp" hidden>${this.kiBild ? '📎 ' + esc(this.kiBild.name) : 'Grundriss-Bild anhängen'}</label>
               ${this.kiBild ? '<button id="kiBildWeg" class="klein">×</button>' : ''}`}
        </div>
        <p class="hinweis-klein">Strg+Enter sendet. Ein Foto oder Scan eines Grundrisses hilft der KI, die Raumform zu übernehmen.</p>
      </section>
      <section class="block">
        <details class="ki-einstellungen" ${(server ? (st && st.erreichbar && (!st.passwort || e.passwort)) : e.schluessel) ? '' : 'open'}>
          <summary>Einstellungen</summary>
          <label>Verbindung
            <select id="kiVerbindung">
              <option value="server" ${server ? 'selected' : ''}>Raumplaner-KI-Dienst (eigener Server)</option>
              <option value="eigen" ${server ? '' : 'selected'}>Eigener Anthropic-API-Schlüssel</option>
            </select>
          </label>
          ${server ? `
          <label>Adresse des KI-Dienstes
            <input type="url" id="kiServer" value="${esc(e.server)}" placeholder="${KI_SERVER_STANDARD}" spellcheck="false">
          </label>
          ${st?.passwort || e.passwort ? `<label>Zugangspasswort
            <input type="password" id="kiPasswort" value="${esc(e.passwort)}" autocomplete="off">
          </label>` : ''}` : `
          <label>Anthropic API-Schlüssel
            <input type="password" id="kiSchluessel" value="${esc(e.schluessel)}" placeholder="sk-ant-…" autocomplete="off" spellcheck="false">
          </label>`}
          <label>Modell
            <select id="kiModell">${Object.entries(MODELLE).map(([k, n]) => `<option value="${k}" ${k === e.modell ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
          </label>
          <label class="schalter"><input type="checkbox" id="kiGruendlich" ${e.gruendlich ? 'checked' : ''}> Gründlicher planen (langsamer, etwas teurer)</label>
          <p class="hinweis">${server
            ? 'Der Anthropic-Schlüssel liegt nur auf Ihrem Server. Die Kosten laufen über das dort hinterlegte Anthropic-Konto.'
            : 'Der Schlüssel bleibt nur in diesem Browser gespeichert und wird ausschließlich an die Anthropic-API gesendet. Die Kosten laufen über Ihr Anthropic-Konto.'}</p>
          ${!server && e.schluessel ? '<button id="kiSchluesselWeg" class="klein gefahr">Schlüssel löschen</button>' : ''}
        </details>
      </section>`;
    if (this.kiVerlauf.length) $('#kiText').scrollIntoView({ block: 'nearest' });
    box.querySelectorAll('[data-ki-beispiel]').forEach(b => b.addEventListener('click', () => { $('#kiText').value = b.dataset.kiBeispiel; $('#kiText').focus(); }));
    $('#kiSenden')?.addEventListener('click', () => this.kiSenden());
    $('#kiStopp')?.addEventListener('click', () => this.kiLaeuft?.abort());
    $('#kiText').addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') this.kiSenden(); });
    $('#kiBild')?.addEventListener('change', ev => this.kiBildLaden(ev.target.files[0]));
    $('#kiBildWeg')?.addEventListener('click', () => { this.kiBild = null; this.kiZeichnen(); });
    const speichern = () => {
      const alt = kiEinstellungen();
      const neu = {
        ...alt, verbindung: $('#kiVerbindung').value, modell: $('#kiModell').value, gruendlich: $('#kiGruendlich').checked,
        ...($('#kiSchluessel') ? { schluessel: $('#kiSchluessel').value.trim() } : {}),
        ...($('#kiServer') ? { server: $('#kiServer').value.trim() || KI_SERVER_STANDARD } : {}),
        ...($('#kiPasswort') ? { passwort: $('#kiPasswort').value } : {}),
      };
      kiEinstellungenSpeichern(neu);
      return alt.server !== neu.server || alt.verbindung !== neu.verbindung;
    };
    ['kiVerbindung', 'kiSchluessel', 'kiServer', 'kiPasswort', 'kiModell', 'kiGruendlich'].forEach(id => $('#' + id)?.addEventListener('change', () => {
      const neuPruefen = speichern(); this.kiZeichnen(); if (neuPruefen) this.kiStatusPruefen();
    }));
    $('#kiSchluesselWeg')?.addEventListener('click', () => { kiEinstellungenSpeichern({ ...kiEinstellungen(), schluessel: '' }); this.kiZeichnen(); });
  }

  async kiStatusPruefen() {
    const e = kiEinstellungen();
    if (e.verbindung === 'eigen') return;
    this.kiStatus = null; this.kiZeichnen();
    this.kiStatus = await kiServerStatus(e.server);
    if (!$('#tab-ki').hidden) this.kiZeichnen();
  }

  kiBildLaden(datei) {
    if (!datei) return;
    if (datei.size > 4.5 * 1024 * 1024) { this.toast('Bild ist zu groß (max. 4,5 MB).'); return; }
    const leser = new FileReader();
    leser.onload = () => {
      const [kopf, daten] = String(leser.result).split(',');
      this.kiBild = { name: datei.name, typ: kopf.match(/data:([^;]+)/)[1], daten };
      this.kiZeichnen();
    };
    leser.readAsDataURL(datei);
  }

  async kiSenden() {
    const text = $('#kiText')?.value.trim();
    if (!text || this.kiLaeuft) return;
    const e = kiEinstellungen();
    if (e.verbindung === 'eigen' && !e.schluessel) { this.toast('Bitte zuerst den API-Schlüssel in den Einstellungen eintragen.'); return; }
    const eintrag = { frage: text, bildName: this.kiBild?.name };
    this.kiVerlauf.push(eintrag);
    const abbruch = new AbortController();
    this.kiLaeuft = abbruch;
    const bild = this.kiBild; this.kiBild = null;
    this.kiZeichnen();
    try {
      const produkte = [...KATALOG.produkte.filter(p => this.passtFilter(p)), ...RAUMELEMENTE];
      const verlauf = this.kiVerlauf.slice(0, -1).filter(v => !v.fehler);
      const erg = await kiAnfrage({ einstellungen: e, projekt: this.projekt, produkte, verlauf, text, bild, signal: abbruch.signal });
      const raumVorher = JSON.stringify(this.projekt.raum.punkte);
      const bericht = aktionenAnwenden(this.projekt, erg.aktionen, produktNachId);
      this.auswahl.clear();
      this.geaendert(true); this.knoepfe();
      if (JSON.stringify(this.projekt.raum.punkte) !== raumVorher) this.plan.einpassen();
      const teile = [];
      if (bericht.raum) teile.push('Raum angepasst');
      if (bericht.neu) teile.push(`${bericht.neu} hinzugefügt`);
      if (bericht.geaendert) teile.push(`${bericht.geaendert} geändert`);
      if (bericht.entfernt) teile.push(`${bericht.entfernt} entfernt`);
      if (this.konflikte.size) teile.push(`${this.konflikte.size} Kollision(en) – rot markiert`);
      if (bericht.uebersprungen.length) teile.push(`${bericht.uebersprungen.length} Schritt(e) übersprungen`);
      eintrag.antwort = erg.erklaerung;
      eintrag.info = (teile.join(' · ') || 'Keine Änderungen') + ` · ${erg.modell}`;
    } catch (err) {
      eintrag.fehler = true;
      eintrag.antwort = kiFehlertext(err);
    } finally {
      this.kiLaeuft = null;
      this.kiZeichnen();
    }
  }

  // ---------- Stückliste ----------
  stueckliste() {
    const m = new Map();
    for (const it of this.projekt.items) {
      if (String(it.pid).startsWith('r-')) continue;
      const key = [it.pid, it.b, it.t, it.farbe, it.gestell].join('|');
      const p = produktNachId.get(String(it.pid));
      if (!m.has(key)) m.set(key, { ...it, lieferant: it.lieferant || p?.lieferant || 'Inwerk', hersteller: it.hersteller || p?.hersteller || '', anzahl: 0 });
      m.get(key).anzahl++;
    }
    return [...m.values()].sort((a, b) => a.lieferant.localeCompare(b.lieferant) || a.gruppe.localeCompare(b.gruppe) || a.typ.localeCompare(b.typ));
  }

  stuecklisteZeichnen() {
    const liste = this.stueckliste();
    const summe = liste.reduce((s, z) => s + (z.preis || 0) * z.anzahl, 0);
    const anzahl = liste.reduce((s, z) => s + z.anzahl, 0);
    const nachLieferant = new Map();
    for (const z of liste) { if (!nachLieferant.has(z.lieferant)) nachLieferant.set(z.lieferant, []); nachLieferant.get(z.lieferant).push(z); }
    const ohnePreis = liste.filter(z => !z.preis).reduce((s, z) => s + z.anzahl, 0);
    $('#anzahlBadge').textContent = anzahl;
    $('#tab-stueckliste').innerHTML = liste.length ? `
      <section class="block">
        <table class="stueckliste">
          <thead><tr><th>Anz.</th><th>Artikel</th><th class="zahl">Summe</th></tr></thead>
          ${[...nachLieferant].map(([lf, zs]) => {
            const teil = zs.reduce((s, z) => s + (z.preis || 0) * z.anzahl, 0);
            return `<tbody>
            <tr class="lieferant-zeile"><td colspan="2">${esc(lf)} <small>${zs.reduce((s, z) => s + z.anzahl, 0)} Teile</small></td><td class="zahl">${teil ? euro(teil) : 'auf Anfrage'}</td></tr>
            ${zs.map(z => `<tr>
            <td class="zahl">${z.anzahl}×</td>
            <td><a href="${esc(z.url || '#')}" target="_blank" rel="noopener">${esc(z.name)}</a>
              <small>${esc(z.typ)} · ${mmInCm(z.b)}×${mmInCm(z.t)}×${mmInCm(z.h)} cm · ${esc(z.farbe)}${z.gestell ? ' / ' + esc(z.gestell) : ''}${z.hersteller && z.hersteller !== z.lieferant ? ' · ' + esc(z.hersteller) : ''}</small></td>
            <td class="zahl">${z.preis ? euro(z.preis * z.anzahl) : '–'}</td></tr>`).join('')}</tbody>`;
          }).join('')}
          <tfoot><tr><td></td><td>Summe (ab-Preise, netto)${ohnePreis ? `<small>ohne ${ohnePreis} Teile mit Preis auf Anfrage</small>` : ''}</td><td class="zahl">${summe || !ohnePreis ? euro(summe) : 'auf Anfrage'}</td></tr></tfoot>
        </table>
        <p class="hinweis">Inwerk: „ab“-Preise aus dem Shop (Stand ${esc(new Date(KATALOG.stand || Date.now()).toLocaleDateString('de-DE'))}), verbindlich ist der Konfigurator auf inwerk-bueromoebel.de.${nachLieferant.has('coneon') ? ' coneon: Der Katalog enthält keine Preise – Angebot bei coneon anfragen.' : ''}</p>
        <div class="knopfreihe"><button data-cmd2="csv">CSV exportieren</button><button data-cmd2="druck">Druckansicht</button></div>
      </section>` : '<section class="block"><p class="leer">Noch keine Möbel im Raum.</p></section>';
    $('#tab-stueckliste').querySelectorAll('[data-cmd2]').forEach(b => b.addEventListener('click', () => this.befehl(b.dataset.cmd2)));
  }

  csvExport() {
    const zeilen = [['Lieferant', 'Hersteller', 'Anzahl', 'Artikel', 'Typ', 'Breite cm', 'Tiefe cm', 'Höhe cm', 'Farbe', 'Gestell', 'Einzelpreis ab (netto)', 'Summe', 'Link']];
    for (const z of this.stueckliste()) zeilen.push([z.lieferant, z.hersteller || '', z.anzahl, z.name, z.typ, mmInCm(z.b), mmInCm(z.t), mmInCm(z.h), z.farbe, z.gestell || '', z.preis ? z.preis.toFixed(2).replace('.', ',') : '', z.preis ? (z.preis * z.anzahl).toFixed(2).replace('.', ',') : '', z.url || '']);
    const csv = '﻿' + zeilen.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    this.herunterladen('data:text/csv;charset=utf-8,' + encodeURIComponent(csv), dateiname(this.projekt.name, 'stueckliste.csv'));
  }

  // ---------- Export ----------
  planBild(W = 1800, typ = 'image/png', qualitaet) {
    const p = this.plan, alt = { skala: p.skala, ox: p.ox, oy: p.oy, w: p.w, h: p.h, dpr: p.dpr, cv: p.cv, ctx: p.ctx, hover: p.hover };
    const cv = document.createElement('canvas');
    const { b, t } = this.projekt.raum;
    const H = Math.round(W * (t + 1200) / (b + 1200));
    cv.width = W; cv.height = H;
    Object.assign(p, { cv, ctx: cv.getContext('2d'), w: W, h: H, dpr: 1, hover: null });
    const auswahl = this.auswahl; this.auswahl = new Set();
    const rand = Math.round(W * 0.09);
    p.skala = Math.min((W - rand) / (b + 300), (H - rand) / (t + 300));
    p.ox = (W - b * p.skala) / 2; p.oy = (H - t * p.skala) / 2;
    p.zeichnen();
    const url = cv.toDataURL(typ, qualitaet);
    this.auswahl = auswahl; Object.assign(p, alt); p.zeichnen();
    return url;
  }

  bild3d(cb) {
    const vorher = this.ansicht;
    if (vorher === '2d') { this.ansichtSetzen('3d'); setTimeout(() => { cb(this.d3.screenshot()); this.ansichtSetzen(vorher); }, 400); }
    else cb(this.d3.screenshot());
  }

  druckansicht() {
    const plan = this.planBild();
    this.bild3d(bild3d => {
      const liste = this.stueckliste(), r = this.projekt.raum;
      const summe = liste.reduce((s, z) => s + (z.preis || 0) * z.anzahl, 0);
      const w = window.open('', '_blank');
      if (!w) { this.toast('Pop-up wurde blockiert – bitte Pop-ups erlauben.'); return; }
      w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(this.projekt.name)} – Raumplan</title>
        <style>body{font:13px/1.45 system-ui,sans-serif;color:#222;margin:24px}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 12px;color:#555}
        img{width:100%;border:1px solid #ddd;margin:8px 0 16px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:5px 6px;text-align:left;vertical-align:top}
        .z{text-align:right;white-space:nowrap}small{color:#666;display:block}tfoot td{font-weight:700}@media print{.seite{page-break-before:always}}</style></head><body>
        <h1>${esc(this.projekt.name)}</h1><p>Raum ${fmtM(r.b)} × ${fmtM(r.t)} (${(raumFlaeche(r) / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²), Raumhöhe ${fmtM(r.h)} · ${arbeitsplaetze(this.projekt)} Arbeitsplätze · erstellt ${new Date().toLocaleDateString('de-DE')}</p>
        <img src="${plan}" alt="Grundriss"><img src="${bild3d}" alt="3D-Ansicht">
        <h2 class="seite">Stückliste</h2><table><thead><tr><th>Anz.</th><th>Artikel</th><th class="z">Einzel ab</th><th class="z">Summe</th></tr></thead><tbody>
        ${liste.map(z => `<tr><td>${z.anzahl}×</td><td>${esc(z.name)}<small>${esc(z.lieferant)}${z.hersteller && z.hersteller !== z.lieferant ? ' / ' + esc(z.hersteller) : ''} · ${esc(z.typ)} · ${mmInCm(z.b)}×${mmInCm(z.t)}×${mmInCm(z.h)} cm · ${esc(z.farbe)}${z.gestell ? ' / ' + esc(z.gestell) : ''}${z.url ? ' · ' + esc(z.url) : ''}</small></td><td class="z">${z.preis ? euro(z.preis) : 'auf Anfrage'}</td><td class="z">${z.preis ? euro(z.preis * z.anzahl) : '–'}</td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td>Summe (ab-Preise, netto, ohne Gewähr)</td><td></td><td class="z">${euro(summe)}</td></tr></tfoot></table>
        <script>setTimeout(()=>print(),400)<\/script></body></html>`);
      w.document.close();
    });
  }

  herunterladen(url, name) {
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  importieren(datei) {
    if (!datei) return;
    datei.text().then(txt => {
      const p = JSON.parse(txt);
      if (!p.raum || !Array.isArray(p.items)) throw new Error('Keine Raumplaner-Datei');
      delete p.server;
      this.projektLaden(p); this.ungespeichert = true; this.knoepfe();
      this.toast(`„${p.name}“ geladen`);
    }).catch(e => this.toast('Datei konnte nicht gelesen werden: ' + e.message));
    $('#dateiwahl').value = '';
  }

  // ---------- Dialoge ----------
  dialogNeu() {
    const d = $('#dialog');
    d.innerHTML = `<form method="dialog" class="dlg">
      <h2>Neuen Raum anlegen</h2>
      <label>Name<input name="name" value="Büro ${new Date().toLocaleDateString('de-DE')}" required></label>
      <div class="feldreihe drei">
        <label>Breite<span class="einheit-feld"><input name="b" type="number" value="6" step="0.05" min="1" max="60" required><i>m</i></span></label>
        <label>Tiefe<span class="einheit-feld"><input name="t" type="number" value="4.5" step="0.05" min="1" max="60" required><i>m</i></span></label>
        <label>Höhe<span class="einheit-feld"><input name="h" type="number" value="2.8" step="0.05" min="2" max="8" required><i>m</i></span></label>
      </div>
      <fieldset class="vorlagen raumform-wahl"><legend>Raumform</legend>
        ${Object.entries(RAUMFORMEN).map(([k, f], i) => `<label class="form-kachel"><input type="radio" name="form" value="${k}" ${i ? '' : 'checked'}>${formIcon(k)}<span>${f.name}</span></label>`).join('')}
      </fieldset>
      <fieldset class="vorlagen"><legend>Vorlage</legend>
        <label><input type="radio" name="vorlage" value="leer" checked> Leerer Raum mit Tür und Fenster</label>
        <label><input type="radio" name="vorlage" value="einzel"> Einzelbüro (1 Arbeitsplatz)</label>
        <label><input type="radio" name="vorlage" value="team"> Teambüro (4 Arbeitsplätze)</label>
        <label><input type="radio" name="vorlage" value="meeting"> Besprechungsraum</label>
      </fieldset>
      <p class="hinweis">Der aktuelle Raum bleibt erhalten, wenn Sie ihn vorher speichern.</p>
      <div class="knopfreihe rechts"><button value="abbrechen" formnovalidate>Abbrechen</button><button value="ok" class="primaer">Anlegen</button></div>
    </form>`;
    d.showModal();
    d.onclose = () => {
      if (d.returnValue !== 'ok') return;
      const f = new FormData(d.querySelector('form'));
      const b = Math.round(+f.get('b') * 1000), t = Math.round(+f.get('t') * 1000);
      const p = neuesProjekt(f.get('name'), b, t, Math.round(+f.get('h') * 1000), raumFormPunkte(f.get('form'), b, t));
      if (this.ungespeichert && !confirm('Der aktuelle Raum hat ungespeicherte Änderungen. Trotzdem neu anfangen?')) return;
      history.replaceState(null, '', location.pathname);
      this.projekt = p; this.auswahl.clear(); this.ungespeichert = false;
      this.vorlage(f.get('vorlage'));
      this.verlauf = new Verlauf(); this.verlauf.merken(this.projekt);
      this.alles(); autoSpeichern(this.projekt);
    };
  }

  vorlage(art) {
    const r = this.projekt.raum;
    const add = (id, x, y, rot = 0) => { const p = produktNachId.get(id); if (!p) return; const it = itemAusProdukt(p, x, y, rot); if (WANDFORMEN.has(it.form)) anWandAusrichten(it, r); this.projekt.items.push(it); return it; };
    add('r-tuer', 900, r.t, 180);
    add('r-fenster', r.b * 0.3, 0); if (r.b > 4500) add('r-fenster', r.b * 0.72, 0);
    add('r-heizkoerper', r.b * 0.3, 0);
    const finde = (form, wort) => this.findeProdukt(form, wort);
    const tisch = finde('desk', '^Schreibtisch'), stuhl = finde('chair'), cont = finde('container', 'rollcontainer');
    const schrank = finde('cabinet', 'aktenschrank');
    const platz = (x, y, rot) => {
      if (!tisch || !stuhl) return;
      const t = add(tisch.id, x, y, rot); t.b = klemme(1600, t.bMin, t.bMax); t.t = klemme(800, t.tMin, t.tMax);
      const rad = rot * Math.PI / 180, vx = -Math.sin(rad), vy = Math.cos(rad);
      add(stuhl.id, x + vx * (t.t / 2 + 150), y + vy * (t.t / 2 + 150), rot);
      if (cont) { const ux = Math.cos(rad), uy = Math.sin(rad); add(cont.id, x + ux * (t.b / 2 - 300) - vx * 0, y + uy * (t.b / 2 - 300), rot); }
    };
    if (art === 'einzel') {
      platz(r.b / 2, 1000, 0);
      if (schrank) add(schrank.id, r.b - schrank.b / 2 - 50, r.t - schrank.t / 2, 180);
    } else if (art === 'team') {
      const mx = r.b / 2, my = r.t / 2 + 100;
      // Abstände nach dem tatsächlichen Tischmaß (z. B. 2 m Chefschreibtisch)
      const tb = tisch ? klemme(1600, tisch.bMin ?? tisch.b, tisch.bMax ?? tisch.b) : 1600;
      const tt = tisch ? klemme(800, tisch.tMin ?? tisch.t, tisch.tMax ?? tisch.t) : 800;
      platz(mx - tb / 2, my - tt / 2, 180); platz(mx + tb / 2, my - tt / 2, 180);
      platz(mx - tb / 2, my + tt / 2, 0); platz(mx + tb / 2, my + tt / 2, 0);
      if (schrank) for (let i = 0; i < 2; i++) add(schrank.id, r.b - schrank.b / 2 - 50 - i * schrank.b, r.t - schrank.t / 2, 180);
    } else if (art === 'meeting') {
      const t = finde('table', 'konferenz') || finde('table'), s = finde('visitor');
      if (t && s) {
        const ti = add(t.id, r.b / 2, r.t / 2, 0); ti.b = Math.min(r.b - 2200, 3200); ti.t = 1200; ti.rund = false;
        const n = Math.max(2, Math.floor(ti.b / 700));
        for (let i = 0; i < n; i++) {
          const x = r.b / 2 - ti.b / 2 + ti.b / n * (i + 0.5);
          add(s.id, x, r.t / 2 - 600 - 220, 180); add(s.id, x, r.t / 2 + 600 + 220, 0);
        }
      }
      const wb = finde('board'); if (wb) add(wb.id, r.b - 400, r.t / 2, 90);
    }
    // Container sind unter dem Tisch – keine Kollisionsprüfung nötig
  }

  // ---------- Team-Entwürfe auf dem Server ----------
  async serverPruefen() {
    this.serverStatus = await kiServerStatus(kiEinstellungen().server);
    this.knoepfe();
    return this.serverStatus;
  }
  serverBereit() { return !!(this.serverStatus?.erreichbar && this.serverStatus.speicher); }

  projektLaden(p) {
    this.projekt = p; this.auswahl.clear();
    this.verlauf = new Verlauf(); this.verlauf.merken(this.projekt);
    this.ungespeichert = false;
    this.alles(); autoSpeichern(this.projekt); this.knoepfe();
  }

  async speichern(erzwingen = false, alsKopie = false) {
    if (!this.serverBereit()) await this.serverPruefen();
    if (!this.serverBereit()) {
      projektSpeichern(this.projekt); this.ungespeichert = false; this.knoepfe();
      this.toast(`Server nicht erreichbar – „${this.projekt.name}“ nur in diesem Browser gespeichert`);
      return false;
    }
    const daten = reineDaten(this.projekt), vorschau = this.planBild(480, 'image/jpeg', 0.75);
    const link = this.projekt.server;
    try {
      const erg = link && !alsKopie
        ? await entwuerfe.speichern(link.id, link.version, this.projekt.name, daten, vorschau, erzwingen)
        : await entwuerfe.anlegen(alsKopie ? `${this.projekt.name} (Kopie)` : this.projekt.name, daten, vorschau);
      if (alsKopie) { this.projekt.name = erg.name; $('#projektname').value = erg.name; }
      this.projekt.server = { id: erg.id, version: erg.version };
      history.replaceState(null, '', '#entwurf=' + erg.id);
      this.ungespeichert = false; autoSpeichern(this.projekt); this.knoepfe();
      this.toast(`„${erg.name}“ für das Team gespeichert`);
      return true;
    } catch (e) {
      this.serverFehler(e, () => this.speichern(erzwingen, alsKopie));
      return false;
    }
  }

  async serverOeffnen(id) {
    if (this.ungespeichert && this.projekt.server?.id !== id && !confirm('Der aktuelle Raum hat ungespeicherte Änderungen. Trotzdem den anderen Entwurf öffnen?')) return;
    try {
      const e = await entwuerfe.laden(id);
      this.projektLaden({ ...e.daten, name: e.name, server: { id: e.id, version: e.version } });
      history.replaceState(null, '', '#entwurf=' + e.id);
      this.toast(`„${e.name}“ geöffnet`);
    } catch (e) {
      this.serverFehler(e, () => this.serverOeffnen(id));
    }
  }

  async teilen() {
    if (!this.projekt.server || this.ungespeichert) { if (!(await this.speichern())) return; }
    if (!this.projekt.server) return;
    const link = entwurfsLink(this.projekt.server.id);
    try { await navigator.clipboard.writeText(link); this.toast('Link kopiert – wer ihn öffnet, sieht diesen Entwurf'); }
    catch { prompt('Link zum Entwurf:', link); }
  }

  serverFehler(e, wiederholen) {
    if (e.status === 401) { this.dialogPasswort(wiederholen); return; }
    if (e.status === 409) { this.dialogKonflikt(e.aktuell); return; }
    if (e.status === 404 && this.projekt.server) {
      delete this.projekt.server; history.replaceState(null, '', location.pathname); this.knoepfe();
      this.toast('Dieser Entwurf existiert auf dem Server nicht mehr. Beim nächsten Speichern wird er neu angelegt.');
      return;
    }
    if (e.status === 0) {
      projektSpeichern(this.projekt);
      this.toast('Server nicht erreichbar – vorerst nur in diesem Browser gespeichert');
      return;
    }
    this.toast(e.message);
  }

  dialogPasswort(wiederholen) {
    const d = $('#dialog');
    d.innerHTML = `<form method="dialog" class="dlg">
      <h2>Zugangspasswort</h2>
      <p class="hinweis">Der Raumplaner-Server ist geschützt. Das Passwort bekommen Sie von Ihrem Administrator; es wird in diesem Browser gespeichert.</p>
      <label>Passwort<input type="password" name="pw" required autocomplete="current-password"></label>
      <div class="knopfreihe rechts"><button value="abbrechen" formnovalidate>Abbrechen</button><button value="ok" class="primaer">Weiter</button></div>
    </form>`;
    d.showModal();
    d.onclose = () => {
      if (d.returnValue !== 'ok') return;
      kiEinstellungenSpeichern({ ...kiEinstellungen(), passwort: new FormData(d.querySelector('form')).get('pw') });
      wiederholen?.();
    };
  }

  dialogKonflikt(aktuell) {
    const d = $('#dialog');
    d.innerHTML = `<form method="dialog" class="dlg">
      <h2>Entwurf wurde inzwischen geändert</h2>
      <p>Jemand hat „${esc(aktuell?.name || this.projekt.name)}“ ${aktuell?.geaendert ? 'am ' + esc(new Date(aktuell.geaendert).toLocaleString('de-DE')) : ''} auf dem Server gespeichert, nachdem Sie ihn geöffnet haben.</p>
      <div class="konflikt-wahl">
        <button value="kopie" class="primaer">Meine Fassung als Kopie speichern</button>
        <button value="ueberschreiben">Meine Fassung speichern (überschreibt die andere)</button>
        <button value="laden">Neueste Fassung laden (meine Änderungen verwerfen)</button>
        <button value="">Abbrechen</button>
      </div>
    </form>`;
    d.showModal();
    d.onclose = () => {
      const w = d.returnValue;
      if (w === 'kopie') this.speichern(false, true);
      if (w === 'ueberschreiben') this.speichern(true);
      if (w === 'laden') { this.ungespeichert = false; this.serverOeffnen(this.projekt.server.id); }
    };
  }

  async dialogOeffnen() {
    const d = $('#dialog');
    const lokal = Object.values(alleProjekte()).sort((a, b) => (b.geaendert || '').localeCompare(a.geaendert || ''));
    d.innerHTML = `<form method="dialog" class="dlg dlg-breit">
      <h2>Entwürfe öffnen</h2>
      <h3 class="dlg-titel">Team-Entwürfe <small>auf dem Server, für alle sichtbar</small></h3>
      <div id="serverListe" class="entwurf-raster"><p class="leer">Lade …</p></div>
      ${lokal.length ? `<details class="lokal-liste"><summary>Nur in diesem Browser gespeichert (${lokal.length})</summary>
        <ul class="projektliste">${lokal.map(p => `<li>
          <button value="lokal:${esc(p.name)}" class="projekt-oeffnen"><strong>${esc(p.name)}</strong>
          <small>${fmtM(p.raum.b)} × ${fmtM(p.raum.t)} · ${p.items.length} Elemente · ${new Date(p.geaendert).toLocaleString('de-DE')}</small></button>
          <button type="button" class="klein" data-hochladen="${esc(p.name)}">Ins Team hochladen</button>
          <button type="button" class="gefahr klein" data-loeschen="${esc(p.name)}" aria-label="Löschen">Löschen</button></li>`).join('')}</ul>
      </details>` : ''}
      <div class="knopfreihe rechts"><button value="">Schließen</button></div>
    </form>`;
    d.showModal();
    d.querySelectorAll('[data-loeschen]').forEach(b => b.addEventListener('click', () => {
      if (confirm(`„${b.dataset.loeschen}“ aus diesem Browser löschen?`)) { projektLoeschen(b.dataset.loeschen); d.close(); this.dialogOeffnen(); }
    }));
    d.querySelectorAll('[data-hochladen]').forEach(b => b.addEventListener('click', async () => {
      const p = alleProjekte()[b.dataset.hochladen];
      try { await entwuerfe.anlegen(p.name, reineDaten(p), null); this.toast(`„${p.name}“ ins Team hochgeladen`); d.close(); this.dialogOeffnen(); }
      catch (e) { this.serverFehler(e, () => b.click()); }
    }));
    d.onclose = () => {
      const w = d.returnValue || '';
      if (w.startsWith('server:')) this.serverOeffnen(w.slice(7));
      if (w.startsWith('lokal:')) {
        const p = alleProjekte()[w.slice(6)];
        if (p) { delete p.server; this.projektLaden(JSON.parse(JSON.stringify(p))); history.replaceState(null, '', location.pathname); }
      }
    };
    // Server-Liste nachladen
    const box = d.querySelector('#serverListe');
    if (!this.serverBereit()) await this.serverPruefen();
    if (!this.serverBereit()) {
      box.innerHTML = `<p class="hinweis warn">Der Raumplaner-Server (${esc(kiEinstellungen().server)}) ist nicht erreichbar oder hat keinen Speicher. Team-Entwürfe sind gerade nicht verfügbar.</p>`;
      return;
    }
    try {
      const liste = await entwuerfe.liste();
      box.innerHTML = liste.length ? liste.map(e => `
        <div class="entwurf-karte ${e.id === this.projekt.server?.id ? 'aktiv' : ''}">
          <button value="server:${esc(e.id)}" class="entwurf-bild" aria-label="${esc(e.name)} öffnen">
            ${e.vorschau ? `<img src="${esc(e.vorschau)}" alt="">` : '<span>kein Vorschaubild</span>'}
          </button>
          <div class="entwurf-text"><strong>${esc(e.name)}</strong>
            <small>${(e.flaeche || 0).toLocaleString('de-DE', { maximumFractionDigits: 1 })} m² · ${e.elemente} Elemente<br>geändert ${esc(new Date(e.geaendert).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }))}</small></div>
          <div class="entwurf-knoepfe">
            <button type="button" class="klein" data-link="${esc(e.id)}">Link</button>
            <button type="button" class="klein gefahr" data-weg="${esc(e.id)}" data-name="${esc(e.name)}">Löschen</button>
          </div>
        </div>`).join('') : '<p class="leer">Noch keine Team-Entwürfe. „Speichern“ legt den aktuellen Raum auf dem Server ab.</p>';
      box.querySelectorAll('[data-link]').forEach(b => b.addEventListener('click', async () => {
        const link = entwurfsLink(b.dataset.link);
        try { await navigator.clipboard.writeText(link); this.toast('Link kopiert'); } catch { prompt('Link zum Entwurf:', link); }
      }));
      box.querySelectorAll('[data-weg]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm(`„${b.dataset.name}“ für alle löschen?`)) return;
        try {
          await entwuerfe.loeschen(b.dataset.weg);
          if (this.projekt.server?.id === b.dataset.weg) { delete this.projekt.server; history.replaceState(null, '', location.pathname); this.knoepfe(); }
          d.close(); this.dialogOeffnen();
        } catch (e) { this.serverFehler(e); }
      }));
    } catch (e) {
      if (e.status === 401) { d.close(); this.dialogPasswort(() => this.dialogOeffnen()); return; }
      box.innerHTML = `<p class="hinweis warn">${esc(e.message)}</p>`;
    }
  }

  toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.classList.add('weg'), 2400); setTimeout(() => t.remove(), 2900);
  }

  statusPos(x, y) {
    $('#statusPos').textContent = `x ${fmtCm(x)} · y ${fmtCm(y)}`;
  }
  statusInfo(text) {
    const r = this.projekt.raum;
    $('#statusInfo').textContent = text || `${fmtM(r.b)} × ${fmtM(r.t)} · ${(raumFlaeche(r) / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} m² · ${raumPunkte(r).length} Ecken · ${this.projekt.items.length} Elemente`;
    this.knoepfe();
  }
}

function kiFehlertext(err) {
  if (err?.name === 'AbortError' || /abort/i.test(err?.message || '')) return 'Abgebrochen.';
  const st = err?.status;
  const serverText = err?.error?.error?.type === 'raumplaner_server' ? err.error.error.message : null;
  if (serverText) return serverText;
  if (st === 401) return 'Der API-Schlüssel ist ungültig. Bitte in den Einstellungen prüfen.';
  if (st === 403) return 'Der API-Schlüssel hat keine Berechtigung für dieses Modell.';
  if (st === 429) return 'Zu viele Anfragen oder Guthaben aufgebraucht. Bitte kurz warten oder das Guthaben im Anthropic-Konto prüfen.';
  if (st === 400 && /credit|balance/i.test(err.message)) return 'Das Guthaben im Anthropic-Konto reicht nicht aus.';
  if (st >= 500) return 'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.';
  if (err?.name === 'APIConnectionError' || /fetch|network/i.test(err?.message || '')) return 'Keine Verbindung zur KI. Bitte Internetverbindung prüfen.';
  return err?.message || 'Unbekannter Fehler.';
}

function masseUnsicher(p) { return !!p.masseQuelle && !/^(Herstellerangabe|Katalogangabe)$/.test(p.masseQuelle); }
function quelleSeite(it) {
  const p = produktNachId.get(String(it.pid));
  return p?.seite ? ` · Katalog S. ${p.seite}` : '';
}

function massText(p) {
  const v = (a, b) => a === b ? mmInCm(a) : `${mmInCm(a)}–${mmInCm(b)}`;
  const b = p.bMax && p.bMax !== p.bMin ? v(p.bMin, p.bMax) : mmInCm(p.b);
  const t = p.tMax && p.tMax !== p.tMin ? v(p.tMin, p.tMax) : mmInCm(p.t);
  return `B ${b} × T ${t} × H ${mmInCm(p.h)} cm`;
}

function symbolSvg(form) {
  const s = {
    door: '<path d="M8 34V10h4M12 10a22 22 0 0 1 22 22" fill="none"/>',
    window: '<rect x="6" y="18" width="30" height="6"/><path d="M6 21h30"/>',
    radiator: '<rect x="6" y="14" width="30" height="14"/><path d="M11 14v14M16 14v14M21 14v14M26 14v14M31 14v14"/>',
    column: '<rect x="13" y="13" width="16" height="16" fill="currentColor"/>',
  }[form] || '<rect x="8" y="12" width="26" height="18"/>';
  return `<svg viewBox="0 0 42 42" width="42" height="42" stroke="currentColor" stroke-width="2" fill="none">${s}</svg>`;
}

function dateiname(name, endung) {
  return (name || 'raum').replace(/[^\wäöüÄÖÜß\- ]+/g, '').trim().replace(/\s+/g, '-') + '-' + endung;
}

window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
