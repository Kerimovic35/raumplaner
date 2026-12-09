// 3D-Ansicht mit Three.js – Möbel werden prozedural aus den Maßen erzeugt
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { farbwert, BOEDEN, WAENDE } from './farben.js';
import { WANDSTAERKE, kanten, raumPunkte, wandVon } from './zustand.js';

const M = 0.001; // mm -> m

export class Ansicht3D {
  constructor(container, app) {
    this.box = container; this.app = app;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.szene = new THREE.Scene();
    this.szene.background = new THREE.Color('#dfe3e7');
    this.kamera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
    this.steuerung = new OrbitControls(this.kamera, this.renderer.domElement);
    this.steuerung.enableDamping = true;
    this.steuerung.maxPolarAngle = Math.PI / 2 - 0.02;
    this.steuerung.zoomToCursor = true;      // Zoom zur Mausposition
    this.steuerung.minDistance = 0.4; this.steuerung.maxDistance = 80;
    this.steuerung.zoomSpeed = 1.15;

    this.szene.add(new THREE.HemisphereLight('#ffffff', '#b8b2a8', 1.6));
    const sonne = new THREE.DirectionalLight('#ffffff', 1.7);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    sonne.shadow.bias = -0.0004;
    sonne.shadow.normalBias = 0.02;
    this.sonne = sonne;
    this.szene.add(sonne, sonne.target);

    this.welt = new THREE.Group(); this.szene.add(this.welt);
    this.waende = [];
    this.raycaster = new THREE.Raycaster();
    this.matCache = new Map();
    this.sichtbar = false;

    new ResizeObserver(() => this.groesse()).observe(container);
    this.renderer.domElement.addEventListener('pointerdown', e => { this.down = [e.clientX, e.clientY]; });
    this.renderer.domElement.addEventListener('pointerup', e => {
      if (!this.down || Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) > 4) return;
      this.klick(e);
    });
    const loop = () => {
      requestAnimationFrame(loop);
      if (!this.sichtbar) return;
      this.steuerung.update();
      this.waendeAusblenden();
      this.renderer.render(this.szene, this.kamera);
    };
    loop();
  }

  groesse() {
    const r = this.box.getBoundingClientRect();
    if (r.width < 2) return;
    this.renderer.setSize(r.width, r.height);
    this.kamera.aspect = r.width / r.height; this.kamera.updateProjectionMatrix();
  }

  mat(farbe, opt = {}) {
    const key = farbe + JSON.stringify(opt);
    if (!this.matCache.has(key)) {
      this.matCache.set(key, new THREE.MeshStandardMaterial({ color: farbe, roughness: opt.rau ?? 0.7, metalness: opt.metall ?? 0, transparent: !!opt.transparent, opacity: opt.opacity ?? 1 }));
    }
    return this.matCache.get(key);
  }

  kameraStandard() {
    const { b, t } = this.app.projekt.raum;
    const cx = b * M / 2, cz = t * M / 2, d = Math.max(b, t) * M;
    this.kamera.position.set(cx + d * 0.25, d * 0.95 + 2, cz + d * 1.05);
    this.steuerung.target.set(cx, 0.6, cz);
    this.steuerung.update();
  }
  zoom(faktor) { // Kamera näher (faktor < 1) oder weiter weg
    const z = this.steuerung.target, k = this.kamera.position;
    const v = k.clone().sub(z).multiplyScalar(faktor);
    const l = Math.min(Math.max(v.length(), this.steuerung.minDistance), this.steuerung.maxDistance);
    k.copy(z).add(v.setLength(l)); this.steuerung.update();
  }
  kameraOben() {
    const { b, t } = this.app.projekt.raum;
    this.kamera.position.set(b * M / 2, Math.max(b, t) * M * 1.35, t * M / 2 + 0.01);
    this.steuerung.target.set(b * M / 2, 0, t * M / 2); this.steuerung.update();
  }
  kameraAugenhoehe() {
    const { b, t } = this.app.projekt.raum;
    this.kamera.position.set(b * M * 0.92, 1.6, t * M * 0.94);
    this.steuerung.target.set(b * M * 0.35, 1.1, t * M * 0.35); this.steuerung.update();
  }

  // ---------- Szene aufbauen ----------
  aufbauen() {
    const p = this.app.projekt;
    for (const w of this.waende) w.userData.mat?.dispose();
    for (const c of [...this.welt.children]) { this.welt.remove(c); entsorgen(c); }
    this.waende = [];
    const { b, t, h } = p.raum;
    void h;
    if (!this.kameraGesetzt || this.letzterRaum !== `${b}x${t}`) { this.kameraStandard(); this.kameraGesetzt = true; this.letzterRaum = `${b}x${t}`; }

    // Boden
    const form = new THREE.Shape(raumPunkte(p.raum).map(([x, y]) => new THREE.Vector2(x * M, -y * M)));
    const boden = new THREE.Mesh(new THREE.ShapeGeometry(form), this.mat(BOEDEN[p.raum.boden] || '#999', { rau: 0.95 }));
    boden.rotation.x = -Math.PI / 2; boden.receiveShadow = true;
    this.welt.add(boden);
    const umgebung = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), this.mat('#cfd4d9', { rau: 1 }));
    umgebung.rotation.x = -Math.PI / 2; umgebung.position.y = -0.002; this.welt.add(umgebung);

    // Licht passend zur Raumgröße
    const d = Math.max(b, t) * M;
    this.sonne.position.set(b * M * 0.2, d * 1.6 + 3, t * M * 0.1 - 1);
    this.sonne.target.position.set(b * M / 2, 0, t * M / 2);
    const sc = this.sonne.shadow.camera; sc.left = -d; sc.right = d; sc.top = d; sc.bottom = -d; sc.far = d * 4 + 10; sc.updateProjectionMatrix();

    this.waendeBauen(p);

    const konf = this.app.konflikte;
    for (const it of p.items) {
      if (it.form === 'door' || it.form === 'window') continue; // in Wände integriert
      const g = this.moebel(it);
      g.position.set(it.x * M, (it.z || 0) * M, it.y * M);
      g.rotation.y = -it.rot * Math.PI / 180;
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.uid = it.uid; } });
      if (this.app.auswahl.has(it.uid) || konf.has(it.uid)) {
        const hb = new THREE.Box3().setFromObject(g);
        const helfer = new THREE.Box3Helper(hb, konf.has(it.uid) ? 0xd23b2f : 0x1d6fd8);
        this.welt.add(helfer);
      }
      this.welt.add(g);
    }
  }

  waendeBauen(p) {
    const { h } = p.raum;
    const wf = WAENDE[p.raum.wand] || '#eee';
    const W = WANDSTAERKE;
    // Wand je Raumkante: Start auf der Außenlinie, an konvexen Ecken um die Wandstärke verlängert
    const defs = kanten(p.raum).map(k => {
      const s0 = k.startKonvex ? -W : 0, s1 = k.len + (k.endeKonvex ? W : 0);
      return {
        nr: k.i, s0, len: s1 - s0, dir: k.d, innen: k.innen,
        x0: k.a[0] + k.d[0] * s0 - k.innen[0] * W, z0: k.a[1] + k.d[1] * s0 - k.innen[1] * W,
        mitte: [(k.a[0] + k.b[0]) / 2 - k.innen[0] * W / 2, (k.a[1] + k.b[1]) / 2 - k.innen[1] * W / 2],
      };
    });
    for (const w of defs) {
      const gruppe = new THREE.Group();
      const matWand = new THREE.MeshStandardMaterial({ color: wf, roughness: 0.9 });
      // Öffnungen auf dieser Wand
      const oeff = p.items.filter(it => (it.form === 'door' || it.form === 'window') && wandVon(it, p.raum)?.k.i === w.nr).map(it => {
        const pos = wandVon(it, p.raum).s - w.s0; // Position entlang der Wand (vom Wandstart aus)
        const unten = it.form === 'window' ? (it.z ?? 850) : 0;
        return { it, a: pos - it.b / 2, e: pos + it.b / 2, unten, oben: Math.min(unten + it.h, h) };
      }).sort((x, y) => x.a - y.a);

      const stueck = (a, e, y0, y1) => {
        if (e - a < 1 || y1 - y0 < 1) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry((e - a) * M, (y1 - y0) * M, W * M), matWand);
        const mitte = (a + e) / 2;
        m.position.set((w.x0 + w.dir[0] * mitte + w.innen[0] * W / 2) * M, (y0 + y1) / 2 * M, (w.z0 + w.dir[1] * mitte + w.innen[1] * W / 2) * M);
        m.rotation.y = -Math.atan2(w.dir[1], w.dir[0]);
        m.castShadow = false; m.receiveShadow = true; m.userData.wand = true;
        gruppe.add(m);
      };
      let cursor = 0;
      for (const o of oeff) {
        const a = Math.max(o.a, cursor), e = Math.min(o.e, w.len);
        stueck(cursor, a, 0, h);
        stueck(a, e, o.oben, h);
        stueck(a, e, 0, o.unten);
        cursor = Math.max(cursor, e);
        // Tür-/Fensterfüllung
        const mitte = (o.a + o.e) / 2;
        const px = (w.x0 + w.dir[0] * mitte + w.innen[0] * W / 2) * M, pz = (w.z0 + w.dir[1] * mitte + w.innen[1] * W / 2) * M;
        const rotY = -Math.atan2(w.dir[1], w.dir[0]);
        if (o.it.form === 'window') {
          const glas = new THREE.Mesh(new THREE.BoxGeometry(o.it.b * M, (o.oben - o.unten) * M, 0.02),
            new THREE.MeshStandardMaterial({ color: '#bcdcf0', transparent: true, opacity: 0.35, roughness: 0.05 }));
          glas.position.set(px, (o.unten + o.oben) / 2 * M, pz); glas.rotation.y = rotY; gruppe.add(glas);
          const rahmenMat = this.mat(farbwert('window', 'haupt', o.it.farbe));
          const rb = 50;
          for (const [dx, dy, sw, sh] of [[0, (o.oben - o.unten) / 2 - rb / 2, o.it.b, rb], [0, -(o.oben - o.unten) / 2 + rb / 2, o.it.b, rb], [-o.it.b / 2 + rb / 2, 0, rb, o.oben - o.unten], [o.it.b / 2 - rb / 2, 0, rb, o.oben - o.unten],
            ...sprossen(o.it.fluegel || Math.max(1, Math.round(o.it.b / 1000))).map(f => [-o.it.b / 2 + o.it.b * f, 0, rb * 0.7, o.oben - o.unten])]) {
            const r = new THREE.Mesh(new THREE.BoxGeometry(sw * M, sh * M, 0.07), rahmenMat);
            r.position.set(px + w.dir[0] * dx * M, (o.unten + o.oben) / 2 * M + dy * M, pz + w.dir[1] * dx * M); r.rotation.y = rotY; gruppe.add(r);
          }
          // Fensterbank (nicht bei bodentiefen Fenstern)
          if (o.unten > 300) {
          const fb = new THREE.Mesh(new THREE.BoxGeometry((o.it.b + 60) * M, 0.025, (W * 0.5 + 40) * M), this.mat('#e6e6e2'));
          fb.position.set(px + w.innen[0] * (W * 0.3) * M, o.unten * M, pz + w.innen[1] * (W * 0.3) * M); fb.rotation.y = rotY; gruppe.add(fb);
          }
        } else {
          const v = o.it.variante;
          const blattMat = v === 'glas'
            ? new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.4, roughness: 0.05 })
            : this.mat(farbwert('door', 'haupt', o.it.farbe), { rau: 0.5 });
          const fl = v === 'offen' ? 0 : (o.it.zweifl ? 2 : 1), bw = (o.it.b - 80) / Math.max(fl, 1);
          const seite = o.it.aussen ? -1 : 1; // Türblatt auf der Aufschlagseite
          const versatz = v === 'schiebe' ? (o.it.b * 0.35) : 0;
          for (let i = 0; i < fl; i++) {
            const off = (fl === 1 ? 0 : (i === 0 ? -bw / 2 : bw / 2));
            const blatt = new THREE.Mesh(new THREE.BoxGeometry(bw * M - 0.004, (o.oben - 40) * M, 0.04), blattMat);
            const tiefe = (v === 'schiebe' ? 0.1 : 0.045) * seite;
            blatt.position.set(px + w.dir[0] * (off - versatz) * M + w.innen[0] * tiefe, (o.oben - 40) / 2 * M, pz + w.dir[1] * (off - versatz) * M + w.innen[1] * tiefe);
            blatt.rotation.y = rotY; gruppe.add(blatt);
            const griff = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.05), this.mat('#9aa0a6', { metall: 0.8, rau: 0.3 }));
            const gx = off + (i === 0 ? bw / 2 - 90 : -bw / 2 + 90) * (fl === 1 ? 1 : 1);
            const gs = o.it.gespiegelt ? -1 : 1;
            griff.position.set(px + w.dir[0] * (gx * gs - versatz) * M + w.innen[0] * 0.08 * seite, 1.05, pz + w.dir[1] * (gx * gs - versatz) * M + w.innen[1] * 0.08 * seite);
            griff.rotation.y = rotY; gruppe.add(griff);
          }
          const zarge = this.mat('#d9d9d5');
          for (const [dx, sw, sh, y] of [[-o.it.b / 2 + 20, 40, o.oben, o.oben / 2], [o.it.b / 2 - 20, 40, o.oben, o.oben / 2], [0, o.it.b, 40, o.oben - 20]]) {
            const z = new THREE.Mesh(new THREE.BoxGeometry(sw * M, sh * M, (W + 20) * M), zarge);
            z.position.set(px + w.dir[0] * dx * M, y * M, pz + w.dir[1] * dx * M); z.rotation.y = rotY; gruppe.add(z);
          }
        }
      }
      stueck(cursor, w.len, 0, h);
      gruppe.userData = { mitte: w.mitte, innen: w.innen, mat: matWand };
      this.waende.push(gruppe);
      this.welt.add(gruppe);
    }
  }

  waendeAusblenden() {
    // Wände zwischen Kamera und Raum werden auf einen niedrigen Sockel abgesenkt
    const cam = this.kamera.position;
    for (const w of this.waende) {
      const { mitte, innen } = w.userData;
      const vx = cam.x - mitte[0] * M, vz = cam.z - mitte[1] * M;
      const aussen = vx * innen[0] + vz * innen[1] < 0;
      const ziel = aussen && cam.y > 0.3 ? 0.05 : 1;
      w.scale.y += (ziel - w.scale.y) * 0.25;
      if (Math.abs(w.scale.y - ziel) < 0.002) w.scale.y = ziel;
      const voll = w.scale.y > 0.6;
      w.traverse(o => { if (o.isMesh && !o.userData.wand) o.visible = voll; });
    }
  }

  klick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.kamera);
    const treffer = this.raycaster.intersectObjects(this.welt.children, true).find(t => t.object.userData.uid);
    const app = this.app;
    if (!e.shiftKey) app.auswahl.clear();
    if (treffer) app.auswahl.add(treffer.object.userData.uid);
    app.auswahlGeaendert();
  }

  screenshot() {
    for (let i = 0; i < 40; i++) this.waendeAusblenden();
    this.renderer.render(this.szene, this.kamera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  // ---------- Möbel-Geometrie ----------
  moebel(it) {
    const g = new THREE.Group();
    const hm = this.mat(farbwert(it.form, 'haupt', it.farbe), { rau: 0.6 });
    const nm = this.mat(farbwert(it.form, 'neben', it.gestell || 'Silber'), { rau: 0.35, metall: 0.55 });
    const B = it.b, T = it.t, H = it.raumhoch ? Math.max(100, this.app.projekt.raum.h - (it.z || 0)) : it.h;
    const box = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 1) * M, Math.max(h, 1) * M, Math.max(d, 1) * M), mat);
      m.position.set(x * M, y * M, z * M); g.add(m); return m;
    };
    const polster = (w, h, d, x, y, z, mat, r = 30) => {
      const rr = Math.min(r, w / 2 - 1, h / 2 - 1, d / 2 - 1);
      const m = new THREE.Mesh(new RoundedBoxGeometry(Math.max(w, 1) * M, Math.max(h, 1) * M, Math.max(d, 1) * M, 3, Math.max(rr, 1) * M), mat);
      m.position.set(x * M, y * M, z * M); g.add(m); return m;
    };
    const zyl = (r1, r2, h, x, y, z, mat, seg = 20) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1 * M, r2 * M, h * M, seg), mat);
      m.position.set(x * M, y * M, z * M); g.add(m); return m;
    };
    const sx = it.gespiegelt ? -1 : 1;

    switch (it.form) {
      case 'desk': case 'table': case 'bench': {
        const platte = 25;
        if (it.rund) {
          const top = zyl(B / 2, B / 2, platte, 0, H - platte / 2, 0, hm, 48); top.scale.z = T / B;
          zyl(35, 35, H - platte, 0, (H - platte) / 2, 0, nm);
          const fuss = zyl(Math.min(B, T) * 0.3, Math.min(B, T) * 0.32, 20, 0, 10, 0, nm, 32); void fuss;
          break;
        }
        box(B, platte, T, 0, H - platte / 2, 0, hm);
        const hoch = H > 900 && it.form === 'table';
        if (it.form === 'table' && B < 1300 && T < 1300 && hoch) { // Stehtisch: Mittelsäule
          zyl(40, 40, H - platte, 0, (H - platte) / 2, 0, nm); zyl(B * 0.3, B * 0.32, 20, 0, 10, 0, nm, 32); break;
        }
        const ix = B / 2 - 70;
        if (it.form === 'table') {
          for (const x of [-ix, ix]) for (const z of [-(T / 2 - 70), T / 2 - 70]) box(50, H - platte, 50, x, (H - platte) / 2, z, nm);
          box(B - 140, 60, 25, 0, H - platte - 30, -(T / 2 - 70), nm);
        } else {
          // C-/T-Fuß-Gestell: Säule + Fußausleger je Seite, Zarge hinten
          const posts = it.form === 'bench' && B > 2400 ? [-ix, 0, ix] : [-ix, ix];
          for (const x of posts) {
            box(70, H - platte - 30, 70, x, (H - platte - 30) / 2 + 30, 0, nm);
            box(70, 30, T - 80, x, 15, 0, nm);
            box(60, 30, T - 120, x, H - platte - 15, 0, nm);
          }
          box(B - 160, 80, 20, 0, H - platte - 60, it.form === 'bench' ? 0 : -(T / 2 - 100), nm);
        }
        if (it.form === 'bench') box(B - 40, 380, 25, 0, H + 190, 0, this.mat('#8a8d90'));
        break;
      }
      case 'cornerdesk': {
        const platte = 25, tief = Math.min(800, T * 0.66), arm = Math.min(800, B * 0.45);
        box(B, platte, tief, 0, H - platte / 2, -T / 2 + tief / 2, hm);
        box(arm, platte, T - tief, sx * (-B / 2 + arm / 2), H - platte / 2, -T / 2 + tief + (T - tief) / 2, hm);
        for (const [x, z] of [[B / 2 - 70, -T / 2 + tief / 2], [sx * (-B / 2 + arm / 2), T / 2 - 150], [sx * (-B / 2 + 70), -T / 2 + tief / 2]]) {
          box(70, H - platte, 70, x, (H - platte) / 2, z, nm);
        }
        box(70, 30, tief - 80, B / 2 - 70, 15, -T / 2 + tief / 2, nm);
        break;
      }
      case 'chair': {
        const r = Math.min(B, T) / 2;
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          const arm = box(r * 0.95, 25, 40, Math.cos(a) * r * 0.47, 70, Math.sin(a) * r * 0.47, nm);
          arm.rotation.y = -a;
          zyl(25, 25, 40, Math.cos(a) * r * 0.92, 25, Math.sin(a) * r * 0.92, this.mat('#222'), 10);
        }
        const sitzH = Math.min(480, H * 0.42);
        zyl(25, 25, sitzH - 90, 0, (sitzH - 90) / 2 + 80, 0, nm, 12);
        polster(r * 1.35, 90, r * 1.25, 0, sitzH, -r * 0.05, hm, 40);
        const lehneH = H - sitzH - 60;
        const lehne = polster(r * 1.25, lehneH, 70, 0, sitzH + 60 + lehneH / 2, r * 0.62, hm, 35);
        box(40, 200, 30, 0, sitzH + 60, r * 0.58, nm);
        lehne.rotation.x = -0.12;
        box(60, 30, r * 0.75, -r * 0.76, sitzH + 230, 0, nm); box(60, 30, r * 0.75, r * 0.76, sitzH + 230, 0, nm);
        box(30, 230, 30, -r * 0.76, sitzH + 115, 0, nm); box(30, 230, 30, r * 0.76, sitzH + 115, 0, nm);
        break;
      }
      case 'visitor': {
        const sitzH = 460;
        for (const x of [-B / 2 + 40, B / 2 - 40]) for (const z of [-T / 2 + 40, T / 2 - 60]) box(25, sitzH, 25, x, sitzH / 2, z, nm);
        polster(B * 0.95, 70, T * 0.85, 0, sitzH, -T * 0.05, hm, 30);
        polster(B * 0.92, H - sitzH - 50, 50, 0, sitzH + (H - sitzH) / 2, T / 2 - 50, hm, 25);
        break;
      }
      case 'stool': {
        zyl(Math.min(B, T) * 0.36, Math.min(B, T) * 0.36, 60, 0, H - 30, 0, hm, 28);
        zyl(25, 25, H - 60, 0, (H - 60) / 2, 0, nm, 12);
        zyl(Math.min(B, T) * 0.4, Math.min(B, T) * 0.42, 15, 0, 8, 0, nm, 28);
        zyl(Math.min(B, T) * 0.32, Math.min(B, T) * 0.32, 15, 0, 300, 0, nm, 28);
        break;
      }
      case 'armchair': case 'sofa': {
        const sitzH = 420, lehne = Math.min(220, T * 0.25), arm = Math.min(200, B * 0.18);
        const dunkel = this.mat(farbwert(it.form, 'haupt', it.farbe), { rau: 0.9 });
        for (const x of [-B / 2 + 60, B / 2 - 60]) for (const z of [-T / 2 + 60, T / 2 - 60]) zyl(15, 12, 100, x, 50, z, nm, 8);
        box(B, sitzH - 100 - 120, T, 0, 100 + (sitzH - 220) / 2, 0, dunkel);
        const n = it.form === 'sofa' ? Math.max(2, Math.round((B - 2 * arm) / 650)) : 1, kw = (B - 2 * arm) / n;
        for (let i = 0; i < n; i++) {
          polster(kw - 10, 140, T - lehne - 10, -B / 2 + arm + kw * i + kw / 2, sitzH - 70, lehne / 2, hm, 45);
          polster(kw - 10, Math.max(H - sitzH - 40, 150), 140, -B / 2 + arm + kw * i + kw / 2, sitzH + (H - sitzH) / 2, -T / 2 + lehne + 60, hm, 45);
        }
        polster(B, H - 100, lehne, 0, 100 + (H - 100) / 2, -T / 2 + lehne / 2, dunkel, 50);
        polster(arm, 620 - 100, T, -B / 2 + arm / 2, 100 + 260, 0, dunkel, 50);
        polster(arm, 620 - 100, T, B / 2 - arm / 2, 100 + 260, 0, dunkel, 50);
        break;
      }
      case 'cabinet': case 'container': {
        const sockel = it.form === 'container' && H < 700 ? 0 : 40;
        if (sockel) box(B - 20, sockel, T - 40, 0, sockel / 2, -10, this.mat('#2d2d2d'));
        if (!sockel) for (const x of [-B / 2 + 50, B / 2 - 50]) for (const z of [-T / 2 + 50, T / 2 - 50]) zyl(22, 22, 40, x, 20, z, this.mat('#222'), 10);
        const y0 = sockel || 40;
        box(B, H - y0, T - 20, 0, y0 + (H - y0) / 2, -10, hm);
        const front = this.mat(mischHex(farbwert(it.form, 'haupt', it.farbe), 0.94), { rau: 0.5 });
        const schubladen = it.form === 'container' || /schublade|hängereg|kartei/i.test(it.name);
        const n = schubladen ? Math.max(2, Math.round((H - y0) / 280)) : (B > 650 ? 2 : 1);
        const fh = H - y0 - 10;
        if (schubladen) {
          for (let i = 0; i < n; i++) {
            const hh = fh / n;
            box(B - 8, hh - 8, 18, 0, y0 + 5 + hh * i + hh / 2, T / 2 - 9, front);
            box(Math.min(160, B * 0.4), 18, 25, 0, y0 + 5 + hh * i + hh - 50, T / 2 + 10, nm);
          }
        } else {
          for (let i = 0; i < n; i++) {
            const w = B / n;
            box(w - 6, fh, 18, -B / 2 + w * i + w / 2, y0 + 5 + fh / 2, T / 2 - 9, front);
            const gx = n === 2 ? (i === 0 ? -50 : 50) : B / 2 - 60;
            box(18, Math.min(180, fh * 0.3), 25, gx, y0 + fh * 0.55, T / 2 + 10, nm);
          }
          if (/sideboard/i.test(it.typ) || H < 900) box(B + 10, 25, T + 5, 0, H + 12, -7, hm);
        }
        break;
      }
      case 'shelf': {
        const sw = 25;
        box(sw, H, T, -B / 2 + sw / 2, H / 2, 0, hm); box(sw, H, T, B / 2 - sw / 2, H / 2, 0, hm);
        box(B, H, 12, 0, H / 2, -T / 2 + 6, hm);
        const n = Math.max(2, Math.round(H / 380));
        for (let i = 0; i <= n; i++) box(B - 2 * sw, sw, T - 12, 0, 40 + i * (H - 60) / n, 6, hm);
        // Ordner
        const farben = ['#2f4c7e', '#9a2f2d', '#4f6d4b', '#c8692b', '#55585c'];
        for (let i = 0; i < n; i++) {
          let x = -B / 2 + sw + 10, k = 0;
          while (x < B / 2 - sw - 80 && (i * 7 + k) % 9 !== 8) {
            box(75, 300, T * 0.8, x + 37, 40 + i * (H - 60) / n + sw / 2 + 150, 0, this.mat(farben[(i + k) % farben.length], { rau: 0.8 }));
            x += 80; k++;
          }
        }
        break;
      }
      case 'counter': {
        const arbeits = 740, front = Math.min(250, T * 0.3);
        box(B, arbeits, T - front, 0, arbeits / 2, -front / 2, hm);
        box(B, H, front, 0, H / 2, T / 2 - front / 2, this.mat(mischHex(farbwert(it.form, 'haupt', it.farbe), 0.9)));
        box(B + 40, 30, front + 120, 0, H + 15, T / 2 - front / 2 - 30, nm);
        break;
      }
      case 'panel': {
        const fuss = 30;
        box(B, H - fuss, Math.max(T, 40), 0, fuss + (H - fuss) / 2, 0, hm);
        box(B + 6, 25, Math.max(T, 40) + 6, 0, H, 0, nm);
        for (const x of [-B / 2 + 80, B / 2 - 80]) box(60, fuss, 400, x, fuss / 2, 0, nm);
        break;
      }
      case 'deskpanel': {
        box(B, H, Math.max(T, 25), 0, H / 2, 0, hm);
        break;
      }
      case 'booth': {
        const wand = 60, glas = new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.3, roughness: 0.05 });
        box(B, H, wand, 0, H / 2, -T / 2 + wand / 2, hm);
        box(wand, H, T, -B / 2 + wand / 2, H / 2, 0, hm);
        box(wand, H, T, B / 2 - wand / 2, H / 2, 0, hm);
        box(B, wand, T, 0, H - wand / 2, 0, hm);
        box(B, 40, T, 0, 20, 0, nm);
        const gl = new THREE.Mesh(new THREE.BoxGeometry((B - 2 * wand) * M, (H - wand - 40) * M, 0.012), glas);
        gl.position.set(0, (H + 40 - wand) / 2 * M, (T / 2 - 10) * M); g.add(gl);
        box(Math.min(700, B - 200), 25, 400, 0, 1050, -T / 2 + wand + 200, this.mat('#e6e6e2'));
        break;
      }
      case 'board': {
        const tafel = Math.min(1200, H * 0.6);
        box(B, tafel, 20, 0, H - tafel / 2, 0, this.mat('#fbfbfa', { rau: 0.2 }));
        box(B + 20, 25, 30, 0, H, 0, nm); box(B + 20, 25, 30, 0, H - tafel, 0, nm);
        for (const x of [-B / 2 - 20, B / 2 + 20]) { box(30, H, 30, x, H / 2, 0, nm); box(30, 30, Math.max(T, 500), x, 15, 0, nm); }
        break;
      }
      case 'coatstand': {
        zyl(Math.min(B, T) * 0.38, Math.min(B, T) * 0.4, 20, 0, 10, 0, hm, 28);
        zyl(18, 18, H, 0, H / 2, 0, hm, 10);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2, haken = box(140, 15, 15, Math.cos(a) * 70, H - 120, Math.sin(a) * 70, hm);
          haken.rotation.y = -a; haken.rotation.z = 0.5;
        }
        break;
      }
      case 'plant': {
        const r = Math.min(B, T) / 2, topf = Math.min(450, H * 0.3);
        zyl(r * 0.55, r * 0.45, topf, 0, topf / 2, 0, hm, 24);
        const gruen = this.mat('#4f7f43', { rau: 0.9 }), hell = this.mat('#6d9b58', { rau: 0.9 });
        const blatt = H - topf;
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * Math.PI * 2, rr = r * (0.3 + (i % 3) * 0.12);
          const k = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5 * M, 10, 8), i % 2 ? gruen : hell);
          k.position.set(Math.cos(a) * rr * M, (topf + blatt * (0.35 + (i % 4) * 0.15)) * M, Math.sin(a) * rr * M);
          k.scale.y = 1.4; g.add(k);
        }
        zyl(15, 20, blatt * 0.6, 0, topf + blatt * 0.3, 0, this.mat('#5b4632'), 6);
        break;
      }
      case 'pouf': {
        if (it.rund) { const m = zyl(B / 2, B / 2 * 0.95, H, 0, H / 2, 0, hm, 40); m.scale.z = T / B; }
        else {
          const n = Math.max(1, Math.round(B / T)), w = B / n;
          for (let i = 0; i < n; i++) polster(w - 8, H, T, -B / 2 + w * i + w / 2, H / 2, 0, hm, 50);
        }
        break;
      }
      case 'floorlamp': {
        const rund = Math.abs(B - T) < 5;
        if (rund) zyl(B / 2, B / 2, 20, 0, 10, 0, hm, 32); else box(B, 20, T, 0, 10, 0, hm);
        const kopfH = 40;
        zyl(16, 16, H - kopfH - 20, 0, 20 + (H - kopfH - 20) / 2, 0, hm, 12);
        const licht = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe9b0', emissiveIntensity: 1.2 });
        if (it.rundKopf || (!it.kopfL && !it.kopfB)) {
          const d = it.kopfL || Math.max(B, T) * 0.9;
          zyl(d / 2, d / 2 * 0.92, kopfH, 0, H - kopfH / 2, 0, hm, 32);
          zyl(d / 2 * 0.85, d / 2 * 0.85, 4, 0, H - kopfH - 1, 0, licht, 32);
          // Fluter: Lichtfläche nach oben
          const oben = zyl(d / 2 * 0.85, d / 2 * 0.85, 4, 0, H + 1, 0, licht, 32); void oben;
        } else {
          const kl = it.kopfL || 600, kb = it.kopfB || 300;
          box(kl, kopfH, kb, 0, H - kopfH / 2, 0, hm);
          box(kl - 30, 4, Math.max(kb - 30, 10), 0, H - kopfH - 1, 0, licht);
          box(kl - 30, 4, Math.max(kb - 30, 10), 0, H + 1, 0, licht);
        }
        break;
      }
      case 'radiator': {
        const z0 = 0;
        for (let x = -B / 2 + 25; x < B / 2; x += 50) box(40, H, T - 20, x, z0 + H / 2, 0, hm);
        break;
      }
      case 'column': {
        const m = this.mat(WAENDE[this.app.projekt.raum.wand] || '#d9d9d5', { rau: 0.9 });
        if (it.rund) { const c = zyl(B / 2, B / 2, H, 0, H / 2, 0, m, 40); c.scale.z = T / B; }
        else box(B, H, T, 0, H / 2, 0, m);
        break;
      }
      case 'innerwall': {
        box(B, H, T, 0, H / 2, 0, this.mat(WAENDE[this.app.projekt.raum.wand] || '#eee', { rau: 0.9 }));
        break;
      }
      case 'glasswall': {
        const glas = new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.28, roughness: 0.05 });
        const gl = new THREE.Mesh(new THREE.BoxGeometry(B * M, H * M, 0.012), glas); gl.position.y = H / 2 * M; g.add(gl);
        const rahmen = this.mat('#8a9198', { metall: 0.5, rau: 0.4 });
        box(B, 40, Math.max(T, 50), 0, 20, 0, rahmen); box(B, 40, Math.max(T, 50), 0, H - 20, 0, rahmen);
        for (let x = -B / 2 + 20; x <= B / 2 - 20 + 1; x += Math.max(600, (B - 40) / Math.max(1, Math.round((B - 40) / 1000)))) box(40, H, Math.max(T, 50), x, H / 2, 0, rahmen);
        box(40, H, Math.max(T, 50), B / 2 - 20, H / 2, 0, rahmen);
        break;
      }
      case 'vase': {
        const glas = new THREE.MeshStandardMaterial({ color: farbwert('vase', 'haupt', it.farbe), roughness: 0.2 });
        zyl(B * 0.28, B * 0.4, H * 0.55, 0, H * 0.275, 0, glas, 24);
        zyl(10, 10, H * 0.3, 0, H * 0.7, 0, this.mat('#4f7f43'), 6);
        const bl = ['#d4566b', '#f0c24b', '#e88a3c', '#c94b8a'];
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          const k = new THREE.Mesh(new THREE.SphereGeometry(B * 0.16 * M, 10, 8), this.mat(bl[i % 4], { rau: 0.8 }));
          k.position.set(Math.cos(a) * B * 0.22 * M, (H * 0.85 + (i % 2) * 30) * M, Math.sin(a) * B * 0.22 * M); g.add(k);
        }
        break;
      }
      case 'monitor': {
        const schwarz = this.mat('#222428', { rau: 0.4 });
        box(B, H * 0.72, 25, 0, H - H * 0.36, 0, schwarz);
        box(B - 30, H * 0.72 - 30, 4, 0, H - H * 0.36, 14, new THREE.MeshStandardMaterial({ color: '#1b2a3a', roughness: 0.15, emissive: '#0d1622' }));
        box(60, H * 0.35, 30, 0, H * 0.25, -40, this.mat('#6c7177', { metall: 0.6, rau: 0.3 }));
        box(240, 12, 180, 0, 6, -30, this.mat('#6c7177', { metall: 0.6, rau: 0.3 }));
        break;
      }
      case 'desklamp': {
        const m = this.mat('#6c7177', { metall: 0.6, rau: 0.35 });
        zyl(B * 0.45, B * 0.5, 20, 0, 10, T / 2 - B * 0.5, m, 24);
        const arm = box(20, H, 20, 0, H / 2, T / 2 - B * 0.5, m); arm.rotation.x = -0.35;
        box(B * 0.9, 25, T * 0.45, 0, H - 15, -T / 2 + T * 0.25, m);
        box(B * 0.8, 3, T * 0.4, 0, H - 29, -T / 2 + T * 0.25, new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe9b0', emissiveIntensity: 1.1 }));
        break;
      }
      case 'binders': {
        const farben = ['#2f4c7e', '#9a2f2d', '#4f6d4b', '#c8692b'];
        const n = Math.max(1, Math.round(B / 80)), w = B / n;
        for (let i = 0; i < n; i++) box(w - 6, H, T, -B / 2 + w * i + w / 2, H / 2, 0, this.mat(farben[i % 4], { rau: 0.8 }));
        break;
      }
      case 'rug': {
        box(B, Math.max(H, 6), T, 0, Math.max(H, 6) / 2, 0, this.mat(farbwert('rug', 'haupt', it.farbe), { rau: 1 }));
        break;
      }
      default:
        box(B, H, T, 0, H / 2, 0, hm);
    }
    return g;
  }
}

// relative Positionen der Pfosten zwischen n Fensterflügeln
function sprossen(n) { return Array.from({ length: Math.max(0, n - 1) }, (_, i) => (i + 1) / n); }

function mischHex(hex, f) {
  const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString();
}

function entsorgen(o) {
  o.traverse(c => { if (c.geometry) c.geometry.dispose(); });
}
