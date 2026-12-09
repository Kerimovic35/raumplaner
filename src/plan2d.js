// 2D-Grundriss-Editor auf Canvas
import { farbwert, BOEDEN } from './farben.js';
import { WANDSTAERKE, WANDFORMEN, STAPELBAR, trifft, huelle, anWandAusrichten, klemme, lokal, raumPunkte, kanten, imRaum,
  raumNormalisieren, aufsetzen, aufliegende } from './zustand.js';

const LINIE = '#2b2f33';

export class Plan2D {
  constructor(canvas, app) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.app = app;
    this.skala = 0.1; this.ox = 40; this.oy = 40; // px pro mm, Verschiebung
    this.raster = true; this.magnet = true; this.masse = true;
    this.aktion = null; this.hover = null; this.leertaste = false;
    this.raumModus = false; this.eckeHover = null; this.fitSkala = 0.1;
    this.bindEvents();
    new ResizeObserver(() => this.groesse()).observe(canvas.parentElement);
  }

  groesse() {
    const r = this.cv.parentElement.getBoundingClientRect();
    if (r.width < 2) return;
    const dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px';
    this.dpr = dpr; this.w = r.width; this.h = r.height;
    if (!this.eingepasst) { this.einpassen(); this.eingepasst = true; }
    this.zeichnen();
  }

  einpassen() {
    const { b, t } = this.app.projekt.raum;
    const rand = 70;
    this.skala = Math.min((this.w - 2 * rand) / (b + 2 * WANDSTAERKE), (this.h - 2 * rand) / (t + 2 * WANDSTAERKE));
    this.fitSkala = this.skala;
    this.ox = (this.w - b * this.skala) / 2; this.oy = (this.h - t * this.skala) / 2;
    this.zeichnen(); this.app.zoomAnzeige?.();
  }

  // ---------- Zoom ----------
  static MIN = 0.004; static MAX = 4;
  zoomAuf(skala, px = this.w / 2, py = this.h / 2, animiert = true) {
    const ziel = klemme(skala, Plan2D.MIN, Plan2D.MAX);
    const [wx, wy] = this.zuWelt(px, py);
    const start = this.skala, t0 = performance.now(), dauer = animiert ? 160 : 0;
    cancelAnimationFrame(this.zoomAnim);
    const schritt = jetzt => {
      const f = dauer ? Math.min(1, (jetzt - t0) / dauer) : 1;
      const e = 1 - Math.pow(1 - f, 3);
      this.skala = start * Math.pow(ziel / start, e);
      this.ox = px - wx * this.skala; this.oy = py - wy * this.skala;
      this.zeichnen(); this.app.zoomAnzeige?.();
      if (f < 1) this.zoomAnim = requestAnimationFrame(schritt);
    };
    if (dauer) this.zoomAnim = requestAnimationFrame(schritt); else schritt(t0);
  }
  zoomSchritt(richtung) { this.zoomAuf(this.skala * (richtung > 0 ? 1.4 : 1 / 1.4)); }
  zoomAufAuswahl() {
    const g = this.app.gewaehlt();
    if (!g.length) { this.einpassen(); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const it of g) { const h = huelle(it); x0 = Math.min(x0, h.x0); y0 = Math.min(y0, h.y0); x1 = Math.max(x1, h.x1); y1 = Math.max(y1, h.y1); }
    const rand = 600, ziel = Math.min(this.w / (x1 - x0 + 2 * rand), this.h / (y1 - y0 + 2 * rand));
    const sk = klemme(ziel, Plan2D.MIN, Math.min(Plan2D.MAX, 1.2));
    this.skala = sk; this.ox = this.w / 2 - (x0 + x1) / 2 * sk; this.oy = this.h / 2 - (y0 + y1) / 2 * sk;
    this.zeichnen(); this.app.zoomAnzeige?.();
  }
  zoomProzent() { return Math.round(this.skala / (this.fitSkala || this.skala) * 100); }

  zuWelt(px, py) { return [(px - this.ox) / this.skala, (py - this.oy) / this.skala]; }
  zuBild(wx, wy) { return [this.ox + wx * this.skala, this.oy + wy * this.skala]; }

  // ---------- Zeichnen ----------
  zeichnen() {
    if (!this.w) return;
    const c = this.ctx, p = this.app.projekt, s = this.skala;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#eceef0'; c.fillRect(0, 0, this.w, this.h);
    c.save();
    c.translate(this.ox, this.oy); c.scale(s, s);
    const { b, t } = p.raum;
    const pk = raumPunkte(p.raum);
    const pfad = () => { c.beginPath(); pk.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };

    // Boden
    pfad(); c.fillStyle = mischen(BOEDEN[p.raum.boden] || '#ccc', '#ffffff', 0.78); c.fill();
    // Raster (nur innerhalb des Raums)
    c.save(); pfad(); c.clip();
    if (this.raster) {
      c.lineWidth = 1 / s;
      const fein = s * 100 > 7;
      for (let x = 0; x <= b; x += 100) {
        if (!fein && x % 1000) continue;
        c.strokeStyle = x % 1000 ? 'rgba(40,60,80,.07)' : 'rgba(40,60,80,.17)';
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x, t); c.stroke();
      }
      for (let y = 0; y <= t; y += 100) {
        if (!fein && y % 1000) continue;
        c.strokeStyle = y % 1000 ? 'rgba(40,60,80,.07)' : 'rgba(40,60,80,.17)';
        c.beginPath(); c.moveTo(0, y); c.lineTo(b, y); c.stroke();
      }
    }
    c.restore();
    // Wände: Kontur doppelt so dick zeichnen und nur den Außenteil zeigen
    const W = WANDSTAERKE;
    c.save();
    c.beginPath(); c.rect(-1e6, -1e6, 2e6, 2e6); pk.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    c.clip('evenodd');
    pfad(); c.lineJoin = 'miter'; c.miterLimit = 20; c.lineWidth = 2 * W; c.strokeStyle = '#3a3f45'; c.stroke();
    c.restore();
    if (this.raumModus) c.globalAlpha = 0.35;

    const konf = this.app.konflikte;
    const sel = this.app.auswahl;
    // Wandelemente zuerst (Türen schneiden Wand optisch aus)
    const sortiert = [...p.items].sort((a, b2) => (WANDFORMEN.has(b2.form) - WANDFORMEN.has(a.form)) || ((a.z + a.h) - (b2.z + b2.h)));
    for (const it of sortiert) this.symbol(c, it, konf.has(it.uid), sel.has(it.uid), this.hover === it.uid);

    // Untergeschobene Container/Stühle gestrichelt sichtbar machen
    c.setLineDash([60, 40]); c.lineWidth = 1.2 / s; c.strokeStyle = 'rgba(40,47,54,.55)';
    for (const it of p.items) {
      if (it.form !== 'container') continue;
      c.save(); c.translate(it.x, it.y); c.rotate(it.rot * Math.PI / 180);
      c.strokeRect(-it.b / 2, -it.t / 2, it.b, it.t); c.restore();
    }
    c.setLineDash([]);
    // Auswahl-Hervorhebung + Griffe
    c.globalAlpha = 1;
    if (!this.raumModus) for (const it of p.items) if (sel.has(it.uid)) this.auswahlRahmen(c, it, sel.size === 1);
    if (this.raumModus) this.eckGriffe(c, pk);
    c.restore();

    if (this.masse) this.raumMasse(c);
    if (this.masse && sel.size === 1 && !this.raumModus) {
      const it = p.items.find(i => sel.has(i.uid));
      if (it && !WANDFORMEN.has(it.form)) this.abstaende(c, it);
    }
    if (this.aktion?.art === 'rahmen') {
      const a = this.aktion;
      c.strokeStyle = '#1d6fd8'; c.fillStyle = 'rgba(29,111,216,.08)'; c.lineWidth = 1;
      c.setLineDash([4, 3]);
      c.fillRect(a.sx, a.sy, a.ex - a.sx, a.ey - a.sy); c.strokeRect(a.sx, a.sy, a.ex - a.sx, a.ey - a.sy);
      c.setLineDash([]);
    }
    this.massstab(c);
  }

  symbol(c, it, konflikt, gewaehlt, hover) {
    const s = this.skala;
    c.save();
    c.translate(it.x, it.y); c.rotate(it.rot * Math.PI / 180);
    if ((it.z || 0) > 0 && STAPELBAR.has(it.form)) { c.shadowColor = 'rgba(20,30,40,.35)'; c.shadowBlur = 8; c.shadowOffsetY = 3; }
    if (it.gespiegelt) c.scale(-1, 1);
    const hb = it.b / 2, ht = it.t / 2;
    const fuell = farbwert(it.form, 'haupt', it.farbe);
    const lw = 1.3 / s;
    c.lineWidth = lw; c.strokeStyle = LINIE; c.fillStyle = fuell;
    const rect = (x, y, w, h, f = true) => { c.beginPath(); c.rect(x, y, w, h); if (f) c.fill(); c.stroke(); };
    const rrect = (x, y, w, h, r, f = true) => { c.beginPath(); c.roundRect(x, y, w, h, r); if (f) c.fill(); c.stroke(); };

    switch (it.form) {
      case 'desk': case 'table': case 'bench': {
        if (it.rund) { c.beginPath(); c.ellipse(0, 0, hb, ht, 0, 0, Math.PI * 2); c.fill(); c.stroke(); }
        else rrect(-hb, -ht, it.b, it.t, 15);
        if (it.form === 'bench') { c.setLineDash([60, 40]); c.beginPath(); c.moveTo(-hb, 0); c.lineTo(hb, 0); c.stroke(); c.setLineDash([]); }
        if (it.form === 'desk' && it.b >= 1000) { // Kabeldurchlass als Andeutung
          c.beginPath(); c.arc(hb - 250, -ht + 120, 40, 0, Math.PI * 2); c.stroke();
        }
        break;
      }
      case 'cornerdesk': {
        const tief = Math.min(800, it.t * 0.66), arm = Math.min(800, it.b * 0.45);
        c.beginPath();
        c.moveTo(-hb, -ht); c.lineTo(hb, -ht); c.lineTo(hb, -ht + tief); c.lineTo(-hb + arm, -ht + tief);
        c.lineTo(-hb + arm, ht); c.lineTo(-hb, ht); c.closePath(); c.fill(); c.stroke();
        break;
      }
      case 'chair': case 'stool': {
        const r = Math.min(hb, ht);
        c.fillStyle = farbwert(it.form, 'neben', it.gestell || 'Schwarz');
        c.globalAlpha = 0.35;
        for (let i = 0; i < 5; i++) { // Fußkreuz
          const a = i / 5 * Math.PI * 2 - Math.PI / 2;
          c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95); c.stroke();
        }
        c.globalAlpha = 1; c.fillStyle = fuell;
        if (it.form === 'stool') { c.beginPath(); c.arc(0, 0, r * 0.75, 0, Math.PI * 2); c.fill(); c.stroke(); break; }
        rrect(-r * 0.68, -r * 0.62, r * 1.36, r * 1.2, r * 0.25);
        // Rückenlehne hinten (+y)
        c.beginPath(); c.roundRect(-r * 0.66, r * 0.5, r * 1.32, r * 0.28, r * 0.1); c.fill(); c.stroke();
        // Armlehnen
        c.fillStyle = farbwert(it.form, 'neben', it.gestell || 'Schwarz');
        rect(-r * 0.86, -r * 0.3, r * 0.14, r * 0.7); rect(r * 0.72, -r * 0.3, r * 0.14, r * 0.7);
        break;
      }
      case 'visitor': {
        rrect(-hb * 0.9, -ht * 0.85, it.b * 0.9, it.t * 0.8, 40);
        c.beginPath(); c.roundRect(-hb * 0.9, ht * 0.6, it.b * 0.9, ht * 0.35, 20); c.fill(); c.stroke();
        break;
      }
      case 'armchair': case 'sofa': {
        const lehne = Math.min(220, it.t * 0.25), arm = Math.min(200, it.b * 0.18);
        rrect(-hb, -ht, it.b, it.t, 60);
        c.fillStyle = mischen(fuell, '#000', 0.15);
        rrect(-hb, -ht, it.b, lehne, 50); // Rücken hinten (-y)
        rrect(-hb, -ht, arm, it.t, 50); rrect(hb - arm, -ht, arm, it.t, 50);
        if (it.form === 'sofa') {
          const n = Math.max(2, Math.round((it.b - 2 * arm) / 650));
          const w = (it.b - 2 * arm) / n;
          c.fillStyle = fuell;
          for (let i = 0; i < n; i++) rrect(-hb + arm + i * w + 10, -ht + lehne, w - 20, it.t - lehne - 20, 40);
        }
        break;
      }
      case 'cabinet': case 'container': {
        rect(-hb, -ht, it.b, it.t);
        c.lineWidth = lw * 2.4; c.beginPath(); c.moveTo(-hb, ht); c.lineTo(hb, ht); c.stroke(); c.lineWidth = lw;
        c.globalAlpha = 0.35; c.beginPath(); c.moveTo(-hb, -ht); c.lineTo(hb, ht); c.moveTo(hb, -ht); c.lineTo(-hb, ht); c.stroke(); c.globalAlpha = 1;
        break;
      }
      case 'shelf': {
        rect(-hb, -ht, it.b, it.t);
        c.globalAlpha = 0.4;
        for (let x = -hb + 150; x < hb; x += 150) { c.beginPath(); c.moveTo(x, -ht); c.lineTo(x - 120, ht); c.stroke(); }
        c.globalAlpha = 1;
        break;
      }
      case 'counter': {
        rect(-hb, -ht, it.b, it.t);
        c.fillStyle = mischen(fuell, '#000', 0.12);
        rect(-hb, ht - Math.min(250, it.t * 0.3), it.b, Math.min(250, it.t * 0.3));
        break;
      }
      case 'panel': case 'deskpanel': case 'board': {
        rect(-hb, -Math.max(ht, 20), it.b, Math.max(it.t, 40));
        if (it.form === 'board') { c.fillStyle = '#888'; rect(-hb, -ht * 3, 60, ht * 6); rect(hb - 60, -ht * 3, 60, ht * 6); }
        break;
      }
      case 'booth': {
        rect(-hb, -ht, it.b, it.t);
        c.fillStyle = 'rgba(170,210,235,.6)'; rect(-hb + 60, ht - 60, it.b - 120, 60);
        c.fillStyle = mischen(fuell, '#fff', 0.4); rect(-hb + 120, -ht + 120, it.b - 240, it.t * 0.3);
        break;
      }
      case 'coatstand': {
        c.beginPath(); c.arc(0, 0, Math.min(hb, ht), 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,.05)'; c.fill(); c.stroke();
        c.fillStyle = fuell; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill(); c.stroke();
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 160, Math.sin(a) * 160); c.stroke(); }
        break;
      }
      case 'plant': {
        const r = Math.min(hb, ht);
        c.fillStyle = '#5e8a4f';
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2;
          c.beginPath(); c.ellipse(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.45, r * 0.22, a, 0, Math.PI * 2); c.fill(); c.stroke();
        }
        c.fillStyle = '#7aa866'; c.beginPath(); c.arc(0, 0, r * 0.3, 0, Math.PI * 2); c.fill(); c.stroke();
        break;
      }
      case 'pouf': {
        if (it.rund) { c.beginPath(); c.ellipse(0, 0, hb, ht, 0, 0, Math.PI * 2); c.fill(); c.stroke(); }
        else {
          rrect(-hb, -ht, it.b, it.t, Math.min(hb, ht) * 0.25);
          const n = Math.max(1, Math.round(it.b / it.t));
          for (let i = 1; i < n; i++) { const x = -hb + it.b / n * i; c.beginPath(); c.moveTo(x, -ht); c.lineTo(x, ht); c.stroke(); }
        }
        break;
      }
      case 'floorlamp': {
        // Standfuß, Leuchtensäule und Leuchtenkopf (gestrichelt, hängt oben)
        c.fillStyle = mischen(fuell, '#ffffff', 0.35);
        if (Math.abs(it.b - it.t) < 5) { c.beginPath(); c.arc(0, 0, hb, 0, Math.PI * 2); c.fill(); c.stroke(); }
        else rrect(-hb, -ht, it.b, it.t, 20);
        if (it.kopfL || it.kopfB) {
          const kl = it.kopfL || 300, kb = it.kopfB || kl;
          c.fillStyle = 'rgba(255,214,102,.28)'; c.setLineDash([40, 30]);
          c.beginPath();
          if (it.rundKopf) c.arc(0, 0, kl / 2, 0, Math.PI * 2); else c.rect(-kl / 2, -kb / 2, kl, kb);
          c.fill(); c.stroke(); c.setLineDash([]);
        } else {
          c.fillStyle = 'rgba(255,214,102,.25)'; c.beginPath(); c.arc(0, 0, Math.max(hb, ht) * 1.1, 0, Math.PI * 2); c.fill();
        }
        c.fillStyle = LINIE; c.beginPath(); c.arc(0, 0, 25, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'door': {
        // Wandöffnung, Türblatt + Aufschlag (Standard: in den Raum = +y)
        c.fillStyle = '#fff'; c.strokeStyle = 'transparent';
        c.fillRect(-hb, -WANDSTAERKE - 2, it.b, WANDSTAERKE + 4);
        c.strokeStyle = LINIE;
        c.lineWidth = lw; c.beginPath(); c.moveTo(-hb, -WANDSTAERKE); c.lineTo(-hb, 0); c.moveTo(hb, -WANDSTAERKE); c.lineTo(hb, 0); c.stroke();
        const v = it.variante;
        if (v === 'offen') break;
        if (v === 'schiebe') {
          c.lineWidth = lw * 2.2; c.beginPath(); c.moveTo(-hb, 40); c.lineTo(hb * 0.15, 40); c.stroke();
          c.lineWidth = lw; c.setLineDash([40, 30]); c.beginPath(); c.moveTo(hb * 0.15, 40); c.lineTo(hb + it.b * 0.55, 40); c.stroke(); c.setLineDash([]);
          c.beginPath(); c.moveTo(hb * 0.5, 0); c.lineTo(hb * 0.9, 0); c.lineTo(hb * 0.78, -40); c.stroke();
          break;
        }
        if (it.aussen) c.scale(1, -1);
        const fl = it.zweifl ? 2 : 1, w = it.b / fl;
        for (let i = 0; i < fl; i++) {
          const anschlag = i === 0 ? -hb : hb, dir = i === 0 ? 1 : -1;
          c.strokeStyle = v === 'glas' ? '#3c87c5' : LINIE;
          c.lineWidth = lw * 2; c.beginPath(); c.moveTo(anschlag, it.aussen ? WANDSTAERKE : 0); c.lineTo(anschlag, w); c.stroke();
          c.strokeStyle = LINIE; c.lineWidth = lw; c.setLineDash([40, 30]); c.beginPath();
          c.arc(anschlag, 0, w, Math.PI / 2, dir > 0 ? 0 : Math.PI, dir > 0); c.stroke(); c.setLineDash([]);
        }
        break;
      }
      case 'window': {
        const W = WANDSTAERKE;
        c.fillStyle = '#ffffff'; c.fillRect(-hb, -W, it.b, W);
        c.strokeStyle = LINIE; c.lineWidth = lw; c.strokeRect(-hb, -W, it.b, W);
        c.strokeStyle = '#3c87c5';
        c.beginPath(); c.moveTo(-hb, -W * 0.55); c.lineTo(hb, -W * 0.55); c.moveTo(-hb, -W * 0.45); c.lineTo(hb, -W * 0.45); c.stroke();
        const n = it.fluegel || Math.max(1, Math.round(it.b / 1000));
        c.strokeStyle = LINIE;
        for (let i = 1; i < n; i++) { const x = -hb + it.b / n * i; c.beginPath(); c.moveTo(x, -W); c.lineTo(x, 0); c.stroke(); }
        if ((it.z ?? 850) < 300) { // bodentief: Fensterbank fehlt, Schwelle andeuten
          c.setLineDash([30, 25]); c.beginPath(); c.moveTo(-hb, 25); c.lineTo(hb, 25); c.stroke(); c.setLineDash([]);
        }
        if (it.tuerFenster) { c.setLineDash([40, 30]); c.beginPath(); c.arc(-hb, 0, it.b, Math.PI / 2, 0, true); c.stroke(); c.setLineDash([]); }
        break;
      }
      case 'radiator': {
        c.fillStyle = '#fff'; rect(-hb, -ht, it.b, it.t);
        c.globalAlpha = 0.5; for (let x = -hb + 50; x < hb; x += 50) { c.beginPath(); c.moveTo(x, -ht); c.lineTo(x, ht); c.stroke(); } c.globalAlpha = 1;
        break;
      }
      case 'column': {
        c.fillStyle = '#5b6066';
        if (it.rund) { c.beginPath(); c.ellipse(0, 0, hb, ht, 0, 0, Math.PI * 2); c.fill(); c.stroke(); } else rect(-hb, -ht, it.b, it.t);
        break;
      }
      case 'innerwall': {
        c.fillStyle = '#3a3f45'; rect(-hb, -ht, it.b, it.t);
        break;
      }
      case 'glasswall': {
        c.fillStyle = 'rgba(170,210,235,.55)'; rect(-hb, -ht, it.b, it.t);
        c.strokeStyle = '#3c87c5'; c.beginPath(); c.moveTo(-hb, 0); c.lineTo(hb, 0); c.stroke();
        c.fillStyle = '#8a9198'; for (let x = -hb; x < hb - 10; x += 1000) rect(x, -ht, 40, it.t);
        rect(hb - 40, -ht, 40, it.t);
        break;
      }
      case 'vase': {
        c.beginPath(); c.arc(0, 0, Math.min(hb, ht), 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#d4566b'; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * hb * 0.45, Math.sin(a) * hb * 0.45, hb * 0.32, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = '#f0c24b'; c.beginPath(); c.arc(0, 0, hb * 0.25, 0, Math.PI * 2); c.fill();
        break;
      }
      case 'monitor': {
        c.fillStyle = '#2a2d31'; rect(-hb, -ht * 0.2, it.b, 30);
        c.fillStyle = '#6c7177'; rect(-90, -ht, 180, ht * 0.8);
        break;
      }
      case 'desklamp': {
        c.fillStyle = '#6c7177'; c.beginPath(); c.arc(0, ht * 0.55, Math.min(hb, 90), 0, Math.PI * 2); c.fill(); c.stroke();
        c.lineWidth = lw * 3; c.beginPath(); c.moveTo(0, ht * 0.55); c.lineTo(0, -ht * 0.6); c.stroke();
        c.lineWidth = lw; c.fillStyle = 'rgba(255,214,102,.5)'; rect(-hb * 0.8, -ht, it.b * 0.8, ht * 0.5);
        break;
      }
      case 'binders': {
        const farben = ['#2f4c7e', '#9a2f2d', '#4f6d4b', '#c8692b'];
        const n = Math.max(1, Math.round(it.b / 80));
        for (let i = 0; i < n; i++) { c.fillStyle = farben[i % 4]; rect(-hb + it.b / n * i, -ht, it.b / n, it.t); }
        break;
      }
      case 'rug': {
        c.fillStyle = mischen(fuell, '#ffffff', 0.15); rrect(-hb, -ht, it.b, it.t, 40);
        c.setLineDash([25, 20]); c.strokeStyle = mischen(fuell, '#000000', 0.25);
        c.strokeRect(-hb + 80, -ht + 80, it.b - 160, it.t - 160); c.setLineDash([]);
        break;
      }
      default: rect(-hb, -ht, it.b, it.t);
    }

    if (konflikt || hover) {
      c.lineWidth = (konflikt ? 2.5 : 2) / s;
      c.strokeStyle = konflikt ? '#d23b2f' : 'rgba(29,111,216,.6)';
      if (konflikt) { c.fillStyle = 'rgba(210,59,47,.12)'; c.fillRect(-hb, -ht, it.b, it.t); }
      c.strokeRect(-hb, -ht, it.b, it.t);
    }
    c.restore();
  }

  auswahlRahmen(c, it, griffe) {
    const s = this.skala;
    c.save(); c.translate(it.x, it.y); c.rotate(it.rot * Math.PI / 180);
    const hb = it.b / 2, ht = it.t / 2, pad = 4 / s;
    c.strokeStyle = '#1d6fd8'; c.lineWidth = 2 / s;
    c.strokeRect(-hb - pad, -ht - pad, it.b + 2 * pad, it.t + 2 * pad);
    if (griffe && !WANDFORMEN.has(it.form)) {
      const gy = -ht - 26 / s;
      c.beginPath(); c.moveTo(0, -ht - pad); c.lineTo(0, gy); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(0, gy, 7 / s, 0, Math.PI * 2); c.fill(); c.stroke();
      // Pfeil-Andeutung im Drehgriff
      c.beginPath(); c.arc(0, gy, 3.5 / s, -Math.PI * 0.9, Math.PI * 0.4); c.stroke();
      // Größengriffe, wenn Maße anpassbar
      if (it.bMax > it.bMin || it.tMax > it.tMin || it.form === 'column' || it.form === 'panel') {
        c.fillStyle = '#1d6fd8';
        for (const [gx, gyy] of [[hb + pad, 0], [0, ht + pad]]) { c.fillRect(gx - 5 / s, gyy - 5 / s, 10 / s, 10 / s); }
      }
    }
    c.restore();
  }

  raumMasse(c) {
    const W = WANDSTAERKE * this.skala;
    c.strokeStyle = '#5a6168'; c.fillStyle = '#2f353b'; c.lineWidth = 1;
    c.font = '600 12px "IBM Plex Sans", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const k of kanten(this.app.projekt.raum)) {
      if (k.len < 50) continue;
      const off = W + 20;
      const [ax, ay] = this.zuBild(...k.a), [bx, by] = this.zuBild(...k.b);
      const ox = -k.innen[0] * off, oy = -k.innen[1] * off;
      massLinieFrei(c, ax + ox, ay + oy, bx + ox, by + oy, fmtM(k.len), k.innen);
    }
  }

  abstaende(c, it) {
    const h = huelle(it), raum = this.app.projekt.raum;
    c.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = '#1d6fd8'; c.fillStyle = '#1d6fd8'; c.lineWidth = 1;
    const cy = (h.y0 + h.y1) / 2, cx = (h.x0 + h.x1) / 2;
    const linie = (wx0, wy0, wx1, wy1, wert) => {
      if (!(wert >= 1) || !isFinite(wert)) return;
      const [a, bq] = this.zuBild(wx0, wy0), [cq, d] = this.zuBild(wx1, wy1);
      c.setLineDash([3, 3]); c.beginPath(); c.moveTo(a, bq); c.lineTo(cq, d); c.stroke(); c.setLineDash([]);
      const txt = fmtCm(wert), mx = (a + cq) / 2, my = (bq + d) / 2;
      const tw = c.measureText(txt).width + 8;
      c.fillStyle = '#fff'; c.fillRect(mx - tw / 2, my - 8, tw, 16);
      c.fillStyle = '#1d6fd8'; c.fillText(txt, mx, my);
    };
    // Schnittpunkt eines achsparallelen Strahls mit den Wänden
    const ks = kanten(raum);
    const strahl = (x, y, dx, dy) => {
      let best = Infinity;
      for (const k of ks) {
        const [ax, ay] = k.a, [bx, by] = k.b;
        if (dx) { if ((ay - y) * (by - y) > 0 || ay === by) continue; const sx = ax + (bx - ax) * (y - ay) / (by - ay); const t = (sx - x) * dx; if (t >= -1 && t < best) best = t; }
        else { if ((ax - x) * (bx - x) > 0 || ax === bx) continue; const sy = ay + (by - ay) * (x - ax) / (bx - ax); const t = (sy - y) * dy; if (t >= -1 && t < best) best = t; }
      }
      return best;
    };
    let d;
    d = strahl(h.x0, cy, -1, 0); linie(h.x0 - d, cy, h.x0, cy, d);
    d = strahl(h.x1, cy, 1, 0); linie(h.x1, cy, h.x1 + d, cy, d);
    d = strahl(cx, h.y0, 0, -1); linie(cx, h.y0 - d, cx, h.y0, d);
    d = strahl(cx, h.y1, 0, 1); linie(cx, h.y1, cx, h.y1 + d, d);
  }

  // Ecken-Griffe im Raum-Bearbeitungsmodus
  eckGriffe(c, pk) {
    const s = this.skala;
    c.lineWidth = 2 / s;
    for (let i = 0; i < pk.length; i++) {
      const a = pk[i], b = pk[(i + 1) % pk.length];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      c.fillStyle = '#fff'; c.strokeStyle = '#1d6fd8';
      c.beginPath(); c.arc(mx, my, 6 / s, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(mx - 3.5 / s, my); c.lineTo(mx + 3.5 / s, my); c.moveTo(mx, my - 3.5 / s); c.lineTo(mx, my + 3.5 / s); c.stroke();
    }
    pk.forEach(([x, y], i) => {
      const aktiv = this.eckeHover === i || this.aktion?.index === i;
      c.fillStyle = aktiv ? '#1d6fd8' : '#fff'; c.strokeStyle = '#1d6fd8';
      c.beginPath(); c.rect(x - 7 / s, y - 7 / s, 14 / s, 14 / s); c.fill(); c.stroke();
      c.fillStyle = aktiv ? '#fff' : '#1d6fd8';
      c.font = `600 ${10 / s}px "IBM Plex Sans", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(i + 1), x, y + 0.5 / s);
    });
  }

  eckeAn(px, py) {
    const pk = raumPunkte(this.app.projekt.raum);
    for (let i = 0; i < pk.length; i++) {
      const [x, y] = this.zuBild(...pk[i]);
      if (Math.abs(px - x) < 10 && Math.abs(py - y) < 10) return { art: 'ecke', index: i };
    }
    for (let i = 0; i < pk.length; i++) {
      const a = pk[i], b = pk[(i + 1) % pk.length];
      const [x, y] = this.zuBild((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (Math.hypot(px - x, py - y) < 9) return { art: 'mitte', index: i };
    }
    return null;
  }

  massstab(c) {
    const ziel = 120, mmProPx = 1 / this.skala;
    const schritte = [100, 250, 500, 1000, 2000, 5000, 10000];
    const mm = schritte.find(v => v / mmProPx >= ziel * 0.6) || 10000;
    const px = mm * this.skala, x = 16, y = this.h - 18;
    c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(x - 6, y - 16, px + 60, 26);
    c.strokeStyle = '#2f353b'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x, y); c.lineTo(x + px, y); c.lineTo(x + px, y - 4); c.stroke();
    c.fillStyle = '#2f353b'; c.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(mm >= 1000 ? (mm / 1000) + ' m' : (mm / 10) + ' cm', x + px + 8, y - 2);
  }

  // ---------- Interaktion ----------
  itemAn(wx, wy) {
    const its = this.app.projekt.items;
    // oberste zuerst; kleine Elemente bevorzugen (Stuhl vor Tisch)
    const treffer = its.filter(it => trifft(it, wx, wy, WANDFORMEN.has(it.form) ? 120 : 0));
    treffer.sort((a, b) => ((b.z || 0) - (a.z || 0)) || ((a.b * a.t) - (b.b * b.t)));
    return treffer[0] || null;
  }

  griffAn(px, py) {
    const sel = this.app.auswahl;
    if (sel.size !== 1) return null;
    const it = this.app.projekt.items.find(i => sel.has(i.uid));
    if (!it || WANDFORMEN.has(it.form)) return null;
    const [lx, ly] = lokal(it, ...this.zuWelt(px, py));
    const s = this.skala, pad = 4 / s;
    const gy = -it.t / 2 - 26 / s;
    if (Math.hypot(lx, ly - gy) < 11 / s) return { art: 'drehen', it };
    const groesse = it.bMax > it.bMin || it.tMax > it.tMin || it.form === 'column' || it.form === 'panel';
    if (groesse) {
      if (Math.abs(lx - (it.b / 2 + pad)) < 8 / s && Math.abs(ly) < 8 / s) return { art: 'breite', it };
      if (Math.abs(ly - (it.t / 2 + pad)) < 8 / s && Math.abs(lx) < 8 / s) return { art: 'tiefe', it };
    }
    return null;
  }

  bindEvents() {
    const cv = this.cv;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      cancelAnimationFrame(this.zoomAnim);
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      let dy = e.deltaY, dx = e.deltaX;
      if (e.deltaMode === 1) { dy *= 16; dx *= 16; } else if (e.deltaMode === 2) { dy *= 400; dx *= 400; }
      if (e.shiftKey && !e.ctrlKey) { this.ox -= dy || dx; this.zeichnen(); return; } // Umschalt + Rad: seitlich schieben
      // Trackpad-Pinch kommt als Strg+Rad mit kleinen Werten
      const f = Math.exp(-klemme(dy, -150, 150) * (e.ctrlKey ? 0.01 : 0.0022));
      const neu = klemme(this.skala * f, Plan2D.MIN, Plan2D.MAX);
      const [wx, wy] = this.zuWelt(px, py);
      this.skala = neu; this.ox = px - wx * neu; this.oy = py - wy * neu;
      this.zeichnen(); this.app.zoomAnzeige?.();
    }, { passive: false });

    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      const [wx, wy] = this.zuWelt(px, py);
      if (e.button === 1 || e.button === 2 || this.leertaste) {
        this.aktion = { art: 'pan', px, py, ox: this.ox, oy: this.oy }; cv.style.cursor = 'grabbing'; return;
      }
      if (this.raumModus) {
        const g = this.eckeAn(px, py);
        const pk = raumPunkte(this.app.projekt.raum);
        if (g?.art === 'mitte') {
          const a = pk[g.index], b = pk[(g.index + 1) % pk.length];
          pk.splice(g.index + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
          this.aktion = { art: 'ecke', index: g.index + 1 };
        } else if (g) this.aktion = { art: 'ecke', index: g.index };
        else { this.aktion = { art: 'pan', px, py, ox: this.ox, oy: this.oy }; cv.style.cursor = 'grabbing'; }
        this.zeichnen();
        return;
      }
      const griff = this.griffAn(px, py);
      if (griff) { this.aktion = { ...griff, start: { ...griff.it } }; return; }
      const it = this.itemAn(wx, wy);
      const app = this.app;
      if (it) {
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          if (app.auswahl.has(it.uid)) app.auswahl.delete(it.uid); else app.auswahl.add(it.uid);
        } else if (!app.auswahl.has(it.uid)) { app.auswahl.clear(); app.auswahl.add(it.uid); }
        const gruppe = app.projekt.items.filter(i => app.auswahl.has(i.uid));
        const mit = aufliegende(gruppe, app.projekt.items); // was auf den Möbeln steht, wandert mit
        const start = gruppe.map(i => ({ uid: i.uid, x: i.x, y: i.y, z: i.z || 0 }));
        for (const o of app.projekt.items) if (mit.has(o.uid) && !app.auswahl.has(o.uid)) start.push({ uid: o.uid, x: o.x, y: o.y, z: o.z || 0, mitfahrer: true });
        this.aktion = { art: 'ziehen', wx, wy, start, bewegt: false, haupt: it.uid };
        app.auswahlGeaendert();
      } else {
        if (!e.shiftKey) app.auswahl.clear();
        this.aktion = { art: 'rahmen', sx: px, sy: py, ex: px, ey: py, vorher: new Set(app.auswahl) };
        app.auswahlGeaendert();
      }
    });

    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      const [wx, wy] = this.zuWelt(px, py);
      this.app.statusPos(wx, wy);
      const a = this.aktion;
      if (!a && this.raumModus) {
        const g = this.eckeAn(px, py);
        const h = g?.art === 'ecke' ? g.index : null;
        cv.style.cursor = g ? (g.art === 'ecke' ? 'move' : 'copy') : (this.leertaste ? 'grab' : 'default');
        if (h !== this.eckeHover) { this.eckeHover = h; this.zeichnen(); }
        return;
      }
      if (a?.art === 'ecke') {
        const pk = raumPunkte(this.app.projekt.raum), n = pk.length;
        let [x, y] = [wx, wy];
        if (this.raster && !e.altKey) { x = Math.round(x / 50) * 50; y = Math.round(y / 50) * 50; }
        if (!e.altKey) { // rechtwinklig an Nachbarecken ausrichten
          const gw = 14 / this.skala;
          for (const nb of [pk[(a.index - 1 + n) % n], pk[(a.index + 1) % n]]) {
            if (Math.abs(x - nb[0]) < gw) x = nb[0];
            if (Math.abs(y - nb[1]) < gw) y = nb[1];
          }
        }
        pk[a.index] = [x, y];
        this.app.statusInfo?.(`Ecke ${a.index + 1}: ${fmtCm(x)} / ${fmtCm(y)}`);
        this.zeichnen();
        return;
      }
      if (!a) {
        const g = this.griffAn(px, py);
        const it = g ? null : this.itemAn(wx, wy);
        cv.style.cursor = g ? (g.art === 'drehen' ? 'alias' : (g.art === 'breite' ? 'ew-resize' : 'ns-resize')) : (it ? 'move' : (this.leertaste ? 'grab' : 'default'));
        const h = it ? it.uid : null;
        if (h !== this.hover) { this.hover = h; this.zeichnen(); }
        return;
      }
      if (a.art === 'pan') { this.ox = a.ox + px - a.px; this.oy = a.oy + py - a.py; this.zeichnen(); return; }
      if (a.art === 'rahmen') {
        a.ex = px; a.ey = py;
        const [x0, y0] = this.zuWelt(Math.min(a.sx, a.ex), Math.min(a.sy, a.ey));
        const [x1, y1] = this.zuWelt(Math.max(a.sx, a.ex), Math.max(a.sy, a.ey));
        this.app.auswahl = new Set(a.vorher);
        for (const it of this.app.projekt.items) {
          const h = huelle(it);
          if (h.x0 >= x0 && h.x1 <= x1 && h.y0 >= y0 && h.y1 <= y1) this.app.auswahl.add(it.uid);
        }
        this.app.auswahlGeaendert(true);
        return;
      }
      if (a.art === 'ziehen') this.ziehen(a, wx, wy, e.altKey);
      if (a.art === 'drehen') {
        let w = Math.atan2(wx - a.it.x, -(wy - a.it.y)) * 180 / Math.PI;
        w = e.shiftKey ? Math.round(w) : Math.round(w / 15) * 15;
        a.it.rot = ((w % 360) + 360) % 360;
        this.app.geaendert(false);
      }
      if (a.art === 'breite' || a.art === 'tiefe') {
        const it = a.it, [lx, ly] = lokal(a.start, wx, wy);
        const rad = it.rot * Math.PI / 180;
        const raster = this.raster && !e.altKey ? 50 : 10;
        if (a.art === 'breite') {
          let nb = Math.round((lx + a.start.b / 2) / raster) * raster;
          nb = klemme(nb, Math.max(it.bMin, 100), it.bMax > it.bMin ? it.bMax : 20000);
          const d = (nb - a.start.b) / 2;
          it.b = nb; it.x = a.start.x + d * Math.cos(rad); it.y = a.start.y + d * Math.sin(rad);
        } else {
          let nt = Math.round((ly + a.start.t / 2) / raster) * raster;
          nt = klemme(nt, Math.max(it.tMin, 20), it.tMax > it.tMin ? it.tMax : 20000);
          const d = (nt - a.start.t) / 2;
          it.t = nt; it.x = a.start.x - d * Math.sin(rad); it.y = a.start.y + d * Math.cos(rad);
        }
        this.app.geaendert(false);
      }
    });

    const ende = () => {
      const a = this.aktion; this.aktion = null; this.cv.style.cursor = 'default';
      if (!a) return;
      if (a.art === 'rahmen') { this.zeichnen(); return; }
      if (a.art === 'pan') return;
      if (a.art === 'ecke') { this.app.raumGeaendert(); return; }
      if (a.art === 'ziehen' && !a.bewegt) return;
      this.app.geaendert(true);
    };
    cv.addEventListener('pointerup', ende);
    cv.addEventListener('pointercancel', ende);
    cv.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.zeichnen(); } });
    cv.addEventListener('dblclick', e => {
      const r = cv.getBoundingClientRect();
      if (this.raumModus) { // Ecke löschen
        const g = this.eckeAn(e.clientX - r.left, e.clientY - r.top);
        const pk = raumPunkte(this.app.projekt.raum);
        if (g?.art === 'ecke' && pk.length > 3) { pk.splice(g.index, 1); this.app.raumGeaendert(); }
        return;
      }
      const it = this.itemAn(...this.zuWelt(e.clientX - r.left, e.clientY - r.top));
      if (it && !WANDFORMEN.has(it.form)) { it.rot = (it.rot + 90) % 360; this.app.geaendert(true); }
    });

    // Drop aus dem Katalog
    cv.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    cv.addEventListener('drop', e => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/inwerk-id');
      if (!id) return;
      const r = cv.getBoundingClientRect();
      const [wx, wy] = this.zuWelt(e.clientX - r.left, e.clientY - r.top);
      this.app.hinzufuegen(id, wx, wy);
    });
  }

  ziehen(a, wx, wy, ohneFang) {
    const app = this.app, raum = app.projekt.raum;
    let dx = wx - a.wx, dy = wy - a.wy;
    if (!a.bewegt && Math.hypot(dx, dy) * this.skala < 3) return;
    a.bewegt = true;
    const haupt = app.projekt.items.find(i => i.uid === a.haupt);
    const st = a.start.find(s => s.uid === a.haupt);
    // Fang: Raster, Wände, andere Möbel (nur am Hauptelement berechnet)
    if (!ohneFang && haupt && !WANDFORMEN.has(haupt.form)) {
      haupt.x = st.x + dx; haupt.y = st.y + dy;
      const h = huelle(haupt);
      if (this.raster) {
        const r = 50;
        const sx = Math.round(h.x0 / r) * r - h.x0, sy = Math.round(h.y0 / r) * r - h.y0;
        dx += sx; dy += sy;
      }
      if (this.magnet) {
        haupt.x = st.x + dx; haupt.y = st.y + dy;
        const h2 = huelle(haupt);
        const gw = 12 / this.skala; // Fangweite in mm
        const kandX = [], kandY = [];
        for (const k of kanten(raum)) {
          if (Math.abs(k.d[0]) < 1e-6) kandX.push(k.a[0]);
          if (Math.abs(k.d[1]) < 1e-6) kandY.push(k.a[1]);
        }
        for (const o of app.projekt.items) {
          if (app.auswahl.has(o.uid) || WANDFORMEN.has(o.form)) continue;
          const ho = huelle(o);
          if (ho.y1 > h2.y0 - 400 && ho.y0 < h2.y1 + 400) kandX.push(ho.x0, ho.x1);
          if (ho.x1 > h2.x0 - 400 && ho.x0 < h2.x1 + 400) kandY.push(ho.y0, ho.y1);
        }
        let bx = null, by = null;
        for (const k of kandX) for (const kante of [h2.x0, h2.x1]) {
          const d = k - kante; if (Math.abs(d) < gw && (bx === null || Math.abs(d) < Math.abs(bx))) bx = d;
        }
        for (const k of kandY) for (const kante of [h2.y0, h2.y1]) {
          const d = k - kante; if (Math.abs(d) < gw && (by === null || Math.abs(d) < Math.abs(by))) by = d;
        }
        if (bx !== null) dx += bx;
        if (by !== null) dy += by;
      }
    }
    // Auswahl im Raum halten (Alt = frei)
    if (!ohneFang) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const st2 of a.start) {
        const it = app.projekt.items.find(i => i.uid === st2.uid);
        if (!it || WANDFORMEN.has(it.form)) continue;
        const h = huelle({ ...it, x: st2.x, y: st2.y });
        x0 = Math.min(x0, h.x0); y0 = Math.min(y0, h.y0); x1 = Math.max(x1, h.x1); y1 = Math.max(y1, h.y1);
      }
      if (x0 !== Infinity) {
        if (x1 - x0 <= raum.b) dx = klemme(dx, -x0, raum.b - x1);
        if (y1 - y0 <= raum.t) dy = klemme(dy, -y0, raum.t - y1);
      }
    }
    const bewegt = new Set(a.start.map(s => s.uid));
    for (const s of a.start) {
      const it = app.projekt.items.find(i => i.uid === s.uid);
      if (!it) continue;
      it.x = s.x + dx; it.y = s.y + dy;
      if (WANDFORMEN.has(it.form)) anWandAusrichten(it, raum);
    }
    // Stapeln: ausgewählte Teile setzen sich auf die oberste Ablage darunter (Alt = frei)
    if (!ohneFang) {
      const items = app.projekt.items;
      let dzHaupt = 0;
      for (const s of a.start) {
        if (s.mitfahrer) continue;
        const it = items.find(i => i.uid === s.uid);
        if (it && aufsetzen(it, items, bewegt) !== undefined && it.uid === a.haupt) dzHaupt = (it.z || 0) - s.z;
      }
      for (const s of a.start) if (s.mitfahrer) { const it = items.find(i => i.uid === s.uid); if (it) it.z = s.z + dzHaupt; }
    }
    app.geaendert(false);
  }
}

function massLinieFrei(c, x0, y0, x1, y1, txt, innen) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  const t = 5, nx = innen[0] * t, ny = innen[1] * t;
  c.beginPath(); c.moveTo(x0 - nx, y0 - ny); c.lineTo(x0 + nx, y0 + ny); c.moveTo(x1 - nx, y1 - ny); c.lineTo(x1 + nx, y1 + ny); c.stroke();
  let w = Math.atan2(y1 - y0, x1 - x0);
  if (w > Math.PI / 2) w -= Math.PI; if (w <= -Math.PI / 2) w += Math.PI; // Text nie kopfüber
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  if (Math.hypot(x1 - x0, y1 - y0) < c.measureText(txt).width + 14) return;
  c.save(); c.translate(mx, my); c.rotate(w);
  const bw = c.measureText(txt).width + 10;
  c.fillStyle = '#eceef0'; c.fillRect(-bw / 2, -8, bw, 16);
  c.fillStyle = '#2f353b'; c.fillText(txt, 0, 0); c.restore();
}

function massLinie(c, x0, y0, x1, y1, txt, senkrecht = false) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  const t = 5;
  c.beginPath();
  if (senkrecht) { c.moveTo(x0 - t, y0); c.lineTo(x0 + t, y0); c.moveTo(x1 - t, y1); c.lineTo(x1 + t, y1); }
  else { c.moveTo(x0, y0 - t); c.lineTo(x0, y0 + t); c.moveTo(x1, y1 - t); c.lineTo(x1, y1 + t); }
  c.stroke();
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  c.save(); c.translate(mx, my); if (senkrecht) c.rotate(-Math.PI / 2);
  const w = c.measureText(txt).width + 10;
  c.fillStyle = '#eceef0'; c.fillRect(-w / 2, -8, w, 16);
  c.fillStyle = '#2f353b'; c.fillText(txt, 0, 0); c.restore();
}

export const fmtM = mm => (mm / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m';
export const fmtCm = mm => Math.round(mm / 10).toLocaleString('de-DE') + ' cm';

export function mischen(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = p(a), [r2, g2, b2] = p(b);
  const m = (x, y) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return '#' + m(r1, r2) + m(g1, g2) + m(b1, b2);
}
