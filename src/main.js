// Raumplaner – Hauptlogik und Oberfläche
import { Plan2D, fmtM, fmtCm } from './plan2d.js';
import { Ansicht3D } from './ansicht3d.js';
import { palettenFuer, BOEDEN, WAENDE } from './farben.js';
import {
  RAUMELEMENTE, WANDFORMEN, neuesProjekt, itemAusProdukt, Verlauf, neueUid, konflikte, huelle, ueberlappen,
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
    this.katalogZeichnen();
    this.alles();
  }

  // ---------- Zustand ----------
  geaendert(dauerhaft = true) {
    this.konflikte = konflikte(this.projekt);
    this.plan.zeichnen();
    if (this.ansicht !== '2d') this.d3Planen();
    if (dauerhaft) {
      this.verlauf.merken(this.projekt);
      autoSpeichern(this.projekt);
      this.panelZeichnen();
      this.stuecklisteZeichnen();
    } else {
      this.panelWerteAktualisieren();
    }
    this.statusInfo();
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
    document.querySelector('[data-cmd=zurueck]').disabled = !this.verlauf.kannZurueck();
    document.querySelector('[data-cmd=vor]').disabled = !this.verlauf.kannVor();
  }

  // ---------- Aktionen ----------
  hinzufuegen(id, x, y, rot = 0, auswaehlen = true) {
    const p = produktNachId.get(String(id));
    if (!p) return null;
    const r = this.projekt.raum;
    if (x == null) { // freien Platz nahe der Mitte suchen
      [x, y] = this.freierPlatz(p);
    }
    const it = itemAusProdukt(p, x, y, rot);
    if (WANDFORMEN.has(it.form)) anWandAusrichten(it, r);
    else {
      const h = huelle(it);
      it.x += Math.max(0, -h.x0) - Math.max(0, h.x1 - r.b);
      it.y += Math.max(0, -h.y0) - Math.max(0, h.y1 - r.t);
    }
    this.projekt.items.push(it);
    if (auswaehlen) { this.auswahl = new Set([it.uid]); }
    this.geaendert(true);
    this.knoepfe();
    return it;
  }

  freierPlatz(p) {
    const r = this.projekt.raum;
    const probe = { b: p.b + 100, t: p.t + 100, rot: 0, z: 0, h: p.h, form: 'probe' };
    const andere = this.projekt.items.filter(i => !WANDFORMEN.has(i.form) || i.form === 'radiator');
    const kandidaten = [];
    for (let y = p.t / 2 + 200; y <= r.t - p.t / 2; y += 250) for (let x = p.b / 2 + 200; x <= r.b - p.b / 2; x += 250) kandidaten.push([x, y]);
    kandidaten.sort((a, b) => Math.hypot(a[0] - r.b / 2, a[1] - r.t / 2) - Math.hypot(b[0] - r.b / 2, b[1] - r.t / 2));
    for (const [x, y] of kandidaten) {
      Object.assign(probe, { x, y });
      if (!andere.some(o => ueberlappen(probe, o, 0))) return [x, y];
    }
    return [r.b / 2, r.t / 2];
  }

  loeschen() {
    if (!this.auswahl.size) return;
    this.projekt.items = this.projekt.items.filter(i => !this.auswahl.has(i.uid));
    this.auswahl.clear(); this.geaendert(true); this.knoepfe();
  }
  duplizieren() {
    const neu = this.gewaehlt().map(i => ({ ...i, uid: neueUid(), x: i.x + 300, y: i.y + 300 }));
    for (const n of neu) if (WANDFORMEN.has(n.form)) anWandAusrichten(n, this.projekt.raum);
    this.projekt.items.push(...neu);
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
    }));
    $('#projektname').addEventListener('change', e => { this.projekt.name = e.target.value.trim() || 'Unbenannt'; this.geaendert(true); });
    $('#suche').addEventListener('input', () => this.produkteZeichnen());
    $('#optRaster').addEventListener('change', e => { this.plan.raster = e.target.checked; this.plan.zeichnen(); });
    $('#optMagnet').addEventListener('change', e => { this.plan.magnet = e.target.checked; });
    $('#optMasse').addEventListener('change', e => { this.plan.masse = e.target.checked; this.plan.zeichnen(); });
    $('#einpassen').addEventListener('click', () => this.plan.einpassen());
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
      if (e.key === 'Escape') { this.auswahl.clear(); this.auswahlGeaendert(); return; }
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
      speichern: () => { projektSpeichern(this.projekt); this.toast(`„${this.projekt.name}“ im Browser gespeichert`); },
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
    const flaeche = r.b * r.t / 1e6;
    const ap = arbeitsplaetze(p);
    const minFl = ap ? 8 + (ap - 1) * 6 : 0;
    const ok = flaeche >= minFl;
    return `
      <section class="block">
        <h2>Raum</h2>
        <div class="feldreihe drei">
          <label>Breite<span class="einheit-feld"><input type="number" data-raum="b" value="${(r.b / 1000).toFixed(2)}" step="0.05" min="1" max="60"><i>m</i></span></label>
          <label>Tiefe<span class="einheit-feld"><input type="number" data-raum="t" value="${(r.t / 1000).toFixed(2)}" step="0.05" min="1" max="60"><i>m</i></span></label>
          <label>Höhe<span class="einheit-feld"><input type="number" data-raum="h" value="${(r.h / 1000).toFixed(2)}" step="0.05" min="2" max="8"><i>m</i></span></label>
        </div>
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
        ${it.form === 'deskpanel' || it.form === 'board' ? `<label>Höhe über Boden<span class="einheit-feld"><input type="number" data-feld="z" value="${mmInCm(it.z || 0)}" step="1"><i>cm</i></span></label>` : ''}
      </section>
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
        r[k] = Math.round(klemme(v, k === 'h' ? 2 : 1, 60) * 1000);
        for (const it of this.projekt.items) if (WANDFORMEN.has(it.form)) anWandAusrichten(it, r);
        this.plan.eingepasst = false; this.plan.groesse();
      } else r[k] = el.value;
      this.geaendert(true);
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
      })[b.dataset.akt]();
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
  planBild() {
    const p = this.plan, alt = { skala: p.skala, ox: p.ox, oy: p.oy, w: p.w, h: p.h, dpr: p.dpr, cv: p.cv, ctx: p.ctx, hover: p.hover };
    const cv = document.createElement('canvas');
    const { b, t } = this.projekt.raum;
    const W = 1800, H = Math.round(W * (t + 1200) / (b + 1200));
    cv.width = W; cv.height = H;
    Object.assign(p, { cv, ctx: cv.getContext('2d'), w: W, h: H, dpr: 1, hover: null });
    const auswahl = this.auswahl; this.auswahl = new Set();
    p.skala = Math.min((W - 160) / (b + 300), (H - 160) / (t + 300));
    p.ox = (W - b * p.skala) / 2; p.oy = (H - t * p.skala) / 2;
    p.zeichnen();
    const url = cv.toDataURL('image/png');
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
        <h1>${esc(this.projekt.name)}</h1><p>Raum ${fmtM(r.b)} × ${fmtM(r.t)} (${(r.b * r.t / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 2 })} m²), Raumhöhe ${fmtM(r.h)} · ${arbeitsplaetze(this.projekt)} Arbeitsplätze · erstellt ${new Date().toLocaleDateString('de-DE')}</p>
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
      this.projekt = p; this.auswahl.clear(); this.verlauf.merken(p); this.alles(); autoSpeichern(p);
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
      const p = neuesProjekt(f.get('name'), Math.round(+f.get('b') * 1000), Math.round(+f.get('t') * 1000), Math.round(+f.get('h') * 1000));
      this.projekt = p; this.auswahl.clear();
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

  dialogOeffnen() {
    const d = $('#dialog');
    const alle = Object.values(alleProjekte()).sort((a, b) => (b.geaendert || '').localeCompare(a.geaendert || ''));
    d.innerHTML = `<form method="dialog" class="dlg">
      <h2>Gespeicherte Räume</h2>
      ${alle.length ? `<ul class="projektliste">${alle.map(p => `<li>
        <button value="${esc(p.name)}" class="projekt-oeffnen"><strong>${esc(p.name)}</strong>
        <small>${fmtM(p.raum.b)} × ${fmtM(p.raum.t)} · ${p.items.length} Elemente · ${new Date(p.geaendert).toLocaleString('de-DE')}</small></button>
        <button type="button" class="gefahr klein" data-loeschen="${esc(p.name)}" aria-label="Löschen">Löschen</button></li>`).join('')}</ul>`
        : '<p class="leer">Noch nichts gespeichert. „Speichern“ legt den aktuellen Raum im Browser ab.</p>'}
      <p class="hinweis">Räume werden nur in diesem Browser gespeichert. Für Sicherungen oder zum Weitergeben: Export → Projektdatei.</p>
      <div class="knopfreihe rechts"><button value="">Schließen</button></div>
    </form>`;
    d.showModal();
    d.querySelectorAll('[data-loeschen]').forEach(b => b.addEventListener('click', () => {
      if (confirm(`„${b.dataset.loeschen}“ löschen?`)) { projektLoeschen(b.dataset.loeschen); d.close(); this.dialogOeffnen(); }
    }));
    d.onclose = () => {
      const p = alleProjekte()[d.returnValue];
      if (!p) return;
      this.projekt = JSON.parse(JSON.stringify(p)); this.auswahl.clear();
      this.verlauf = new Verlauf(); this.verlauf.merken(this.projekt);
      this.alles(); autoSpeichern(this.projekt);
    };
  }

  toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.classList.add('weg'), 2400); setTimeout(() => t.remove(), 2900);
  }

  statusPos(x, y) {
    $('#statusPos').textContent = `x ${fmtCm(x)} · y ${fmtCm(y)}`;
  }
  statusInfo() {
    const r = this.projekt.raum;
    $('#statusInfo').textContent = `${fmtM(r.b)} × ${fmtM(r.t)} · ${(r.b * r.t / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} m² · ${this.projekt.items.length} Elemente`;
    this.knoepfe();
  }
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
