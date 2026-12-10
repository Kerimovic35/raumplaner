// KI-Dienst für den Raumplaner: hält den Anthropic-Schlüssel auf dem eigenen Server und leitet nur
// Raumplaner-Anfragen weiter (gleiche Anleitung, gleiches Antwortformat, erlaubte Modelle, Limits).
// Läuft mit Node 24 ohne weitere Pakete; wird mit esbuild zu server/dist/server.mjs gebündelt.
import http from 'node:http';
import { timingSafeEqual, createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ANLEITUNG, SCHEMA, ERLAUBTE_BETAS, MODELL_IDS } from '../src/ki-vorgaben.js';

const env = process.env;
const PORT = Number(env.PORT || 3000);
const SCHLUESSEL = env.ANTHROPIC_API_KEY || '';
const UPSTREAM = (env.ANTHROPIC_UPSTREAM || 'https://api.anthropic.com').replace(/\/$/, '');
const PASSWORT = env.ZUGANGSPASSWORT || '';
const URSPRUENGE = (env.ERLAUBTE_URSPRUENGE || 'https://buero.menteon.de').split(',').map(s => s.trim()).filter(Boolean);
const TAGESLIMIT = Number(env.TAGESLIMIT || 300);
const STUNDENLIMIT_IP = Number(env.STUNDENLIMIT_PRO_IP || 40);
const MAX_BYTES = 8 * 1024 * 1024; // Grundriss-Bilder bis ca. 5 MB
const DATA_DIR = env.DATA_DIR || '/data';
const MAX_ENTWUERFE = Number(env.MAX_ENTWUERFE || 2000);

if (!SCHLUESSEL) console.warn('WARNUNG: ANTHROPIC_API_KEY ist nicht gesetzt – KI-Anfragen schlagen fehl.');

const SCHEMA_HASH = hash(SCHEMA);
const ERLAUBTE_FELDER = new Set(['model', 'max_tokens', 'messages', 'system', 'output_config', 'stream', 'fallbacks', 'thinking']);

// ---------- Entwurfs-Speicher (SQLite im Volume /data) ----------
let db = null;
try {
  mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(`${DATA_DIR}/raumplaner.db`);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS entwuerfe (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, daten TEXT NOT NULL, vorschau TEXT,
      version INTEGER NOT NULL DEFAULT 1, erstellt TEXT NOT NULL, geaendert TEXT NOT NULL,
      flaeche REAL, elemente INTEGER, geloescht TEXT
    );
    CREATE INDEX IF NOT EXISTS entwuerfe_geaendert ON entwuerfe(geaendert);`);
  console.log(`Entwurfs-Speicher: ${DATA_DIR}/raumplaner.db`);
} catch (e) {
  console.warn('WARNUNG: Entwurfs-Speicher nicht verfügbar:', e.message);
}
const neueId = () => randomBytes(9).toString('base64url');
function kennzahlen(daten) {
  const p = daten?.raum?.punkte;
  let a = 0;
  if (Array.isArray(p)) for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return { flaeche: Math.abs(a / 2) / 1e6 || (daten?.raum?.b * daten?.raum?.t / 1e6) || 0, elemente: Array.isArray(daten?.items) ? daten.items.length : 0 };
}
function entwurfPruefen(b) {
  if (!b || typeof b !== 'object') return 'Ungültige Daten';
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 200) return 'Name fehlt oder ist zu lang';
  if (!b.daten?.raum || !Array.isArray(b.daten.items)) return 'Das ist kein Raumplaner-Entwurf';
  if (b.vorschau != null && (typeof b.vorschau !== 'string' || !b.vorschau.startsWith('data:image/') || b.vorschau.length > 400_000)) return 'Vorschaubild ungültig';
  return null;
}
const zeile = r => r && ({ id: r.id, name: r.name, version: r.version, erstellt: r.erstellt, geaendert: r.geaendert, flaeche: r.flaeche, elemente: r.elemente });

async function entwuerfeApi(req, res, pfad, h) {
  if (!db) { fehler(res, 503, 'Der Entwurfs-Speicher ist auf dem Server nicht eingerichtet (Volume /data fehlt?)', h); return; }
  const json = (status, daten) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(daten)); };
  const id = pfad.split('/')[3];
  const jetzt = new Date().toISOString();
  if (req.method === 'GET' && !id) {
    const liste = db.prepare('SELECT id, name, version, erstellt, geaendert, flaeche, elemente, vorschau FROM entwuerfe WHERE geloescht IS NULL ORDER BY geaendert DESC LIMIT 1000').all();
    json(200, liste.map(r => ({ ...zeile(r), vorschau: r.vorschau })));
    return;
  }
  if (req.method === 'GET') {
    const r = db.prepare('SELECT * FROM entwuerfe WHERE id = ? AND geloescht IS NULL').get(id);
    if (!r) { fehler(res, 404, 'Entwurf nicht gefunden (gelöscht?)', h); return; }
    json(200, { ...zeile(r), daten: JSON.parse(r.daten) });
    return;
  }
  if (schreibLimit(clientIp(req))) { fehler(res, 429, 'Zu viele Speichervorgänge in kurzer Zeit', h); return; }
  if (req.method === 'POST' && !id) {
    const b = await koerperLesen(req), problem = entwurfPruefen(b);
    if (problem) { fehler(res, 400, problem, h); return; }
    if (db.prepare('SELECT COUNT(*) AS n FROM entwuerfe WHERE geloescht IS NULL').get().n >= MAX_ENTWUERFE) { fehler(res, 507, 'Der Speicher ist voll – bitte alte Entwürfe löschen', h); return; }
    const neu = neueId(), k = kennzahlen(b.daten);
    db.prepare('INSERT INTO entwuerfe (id, name, daten, vorschau, version, erstellt, geaendert, flaeche, elemente) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)')
      .run(neu, b.name.trim(), JSON.stringify(b.daten), b.vorschau || null, jetzt, jetzt, k.flaeche, k.elemente);
    json(201, zeile(db.prepare('SELECT * FROM entwuerfe WHERE id = ?').get(neu)));
    return;
  }
  if (req.method === 'PUT' && id) {
    const b = await koerperLesen(req), problem = entwurfPruefen(b);
    if (problem) { fehler(res, 400, problem, h); return; }
    const alt = db.prepare('SELECT * FROM entwuerfe WHERE id = ? AND geloescht IS NULL').get(id);
    if (!alt) { fehler(res, 404, 'Entwurf nicht gefunden (gelöscht?)', h); return; }
    // Schutz vor gegenseitigem Überschreiben: nur speichern, wenn die geladene Version noch aktuell ist
    if (!b.erzwingen && Number(b.version) !== alt.version) {
      json(409, { type: 'error', error: { type: 'konflikt', message: 'Der Entwurf wurde inzwischen geändert' }, aktuell: zeile(alt) });
      return;
    }
    const k = kennzahlen(b.daten);
    db.prepare('UPDATE entwuerfe SET name = ?, daten = ?, vorschau = COALESCE(?, vorschau), version = version + 1, geaendert = ?, flaeche = ?, elemente = ? WHERE id = ?')
      .run(b.name.trim(), JSON.stringify(b.daten), b.vorschau || null, jetzt, k.flaeche, k.elemente, id);
    json(200, zeile(db.prepare('SELECT * FROM entwuerfe WHERE id = ?').get(id)));
    return;
  }
  if (req.method === 'DELETE' && id) {
    // weiches Löschen: bleibt 30 Tage in der Datenbank (Wiederherstellung durch Admin möglich)
    const r = db.prepare('UPDATE entwuerfe SET geloescht = ? WHERE id = ? AND geloescht IS NULL').run(jetzt, id);
    if (!r.changes) { fehler(res, 404, 'Entwurf nicht gefunden', h); return; }
    json(200, { geloescht: id });
    return;
  }
  fehler(res, 405, 'Nicht erlaubt', h);
}
// endgültig löschen, was seit 30 Tagen im Papierkorb liegt
if (db) setInterval(() => { try { db.prepare('DELETE FROM entwuerfe WHERE geloescht IS NOT NULL AND geloescht < ?').run(new Date(Date.now() - 30 * 86400_000).toISOString()); } catch { /* egal */ } }, 6 * 3600_000).unref();

const schreibVorgaenge = new Map();
function schreibLimit(ip) {
  const j = Date.now(), l = (schreibVorgaenge.get(ip) || []).filter(t => j - t < 60_000);
  l.push(j); schreibVorgaenge.set(ip, l);
  return l.length > 60;
}

// ---------- Limits (im Speicher; Neustart setzt zurück) ----------
let tag = heute(), heuteAnzahl = 0;
const proIp = new Map(); // ip -> [zeitstempel]
function heute() { return new Date().toISOString().slice(0, 10); }
function limitPruefen(ip) {
  if (heute() !== tag) { tag = heute(); heuteAnzahl = 0; }
  if (heuteAnzahl >= TAGESLIMIT) return 'Das Tageslimit für KI-Anfragen ist erreicht. Morgen geht es weiter.';
  const jetzt = Date.now(), liste = (proIp.get(ip) || []).filter(t => jetzt - t < 3600_000);
  if (liste.length >= STUNDENLIMIT_IP) return 'Zu viele KI-Anfragen in kurzer Zeit. Bitte etwas später erneut versuchen.';
  liste.push(jetzt); proIp.set(ip, liste); heuteAnzahl++;
  return null;
}
setInterval(() => { const j = Date.now(); for (const [ip, l] of proIp) if (!l.some(t => j - t < 3600_000)) proIp.delete(ip); }, 600_000).unref();

// ---------- Hilfen ----------
function hash(o) { return createHash('sha256').update(JSON.stringify(o)).digest('hex'); }
function gleich(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
function cors(req) {
  const o = req.headers.origin;
  const h = { Vary: 'Origin' };
  if (o && URSPRUENGE.includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Headers'] = req.headers['access-control-request-headers'] || '*';
    h['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
    h['Access-Control-Max-Age'] = '600';
  }
  return h;
}
function fehler(res, status, text, h = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...h });
  res.end(JSON.stringify({ type: 'error', error: { type: 'raumplaner_server', message: text } }));
}
function clientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
}
async function koerperLesen(req) {
  const teile = []; let n = 0;
  for await (const t of req) { n += t.length; if (n > MAX_BYTES) throw Object.assign(new Error('Anfrage zu groß'), { status: 413 }); teile.push(t); }
  return JSON.parse(Buffer.concat(teile).toString('utf8'));
}

// Nur Raumplaner-Anfragen durchlassen
function anfragePruefen(b) {
  if (!b || typeof b !== 'object') return 'Ungültige Anfrage';
  for (const k of Object.keys(b)) if (!ERLAUBTE_FELDER.has(k)) return `Feld „${k}“ ist nicht erlaubt`;
  if (!MODELL_IDS.includes(b.model)) return 'Modell nicht erlaubt';
  if (!(b.max_tokens > 0 && b.max_tokens <= 64000)) return 'max_tokens nicht erlaubt';
  if (!Array.isArray(b.system) || b.system[0]?.text !== ANLEITUNG) return 'Unbekannte Anleitung – bitte die Seite neu laden';
  if (b.output_config?.format?.type !== 'json_schema' || hash(b.output_config.format.schema) !== SCHEMA_HASH) return 'Unbekanntes Antwortformat – bitte die Seite neu laden';
  if (!['low', 'medium', 'high', undefined].includes(b.output_config.effort)) return 'Effort nicht erlaubt';
  if (!Array.isArray(b.messages) || b.messages.length > 14) return 'Zu viele Nachrichten';
  return null;
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  const h = cors(req);
  const pfad = (req.url || '').split('?')[0];
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, h); res.end(); return; }
    if (req.method === 'GET' && (pfad === '/status' || pfad === '/')) {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h });
      res.end(JSON.stringify({ dienst: 'raumplaner-ki', bereit: !!SCHLUESSEL, passwort: !!PASSWORT, speicher: !!db, modelle: MODELL_IDS }));
      return;
    }
    if (pfad.startsWith('/api/entwuerfe')) {
      if (!h['Access-Control-Allow-Origin'] && req.headers.origin) { fehler(res, 403, 'Diese Seite darf den Dienst nicht nutzen', h); return; }
      if (PASSWORT && !gleich(req.headers['x-raumplaner-zugang'] || '', PASSWORT)) { fehler(res, 401, 'Zugangspasswort fehlt oder ist falsch', h); return; }
      await entwuerfeApi(req, res, pfad, h);
      return;
    }
    if (req.method !== 'POST' || pfad !== '/v1/messages') { fehler(res, 404, 'Nicht gefunden', h); return; }
    if (!h['Access-Control-Allow-Origin'] && req.headers.origin) { fehler(res, 403, 'Diese Seite darf den KI-Dienst nicht nutzen', h); return; }
    if (PASSWORT && !gleich(req.headers['x-raumplaner-zugang'] || '', PASSWORT)) { fehler(res, 401, 'Zugangspasswort fehlt oder ist falsch', h); return; }
    if (!SCHLUESSEL) { fehler(res, 503, 'Auf dem Server ist kein Anthropic-Schlüssel hinterlegt', h); return; }

    const body = await koerperLesen(req);
    const problem = anfragePruefen(body);
    if (problem) { fehler(res, 400, problem, h); return; }
    const limit = limitPruefen(clientIp(req));
    if (limit) { fehler(res, 429, limit, h); return; }

    const betas = String(req.headers['anthropic-beta'] || '').split(',').map(s => s.trim()).filter(b => ERLAUBTE_BETAS.includes(b));
    const antwort = await fetch(`${UPSTREAM}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': SCHLUESSEL,
        'anthropic-version': String(req.headers['anthropic-version'] || '2023-06-01'),
        ...(betas.length ? { 'anthropic-beta': betas.join(',') } : {}),
      },
      body: JSON.stringify(body),
    });
    const kopf = { 'Content-Type': antwort.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store', ...h };
    const rid = antwort.headers.get('request-id'); if (rid) kopf['request-id'] = rid;
    res.writeHead(antwort.status, kopf);
    if (!antwort.body) { res.end(); return; }
    // Antwort (auch Streaming) unverändert durchreichen
    for await (const stueck of antwort.body) { if (!res.write(stueck)) await new Promise(r => res.once('drain', r)); }
    res.end();
    console.log(`${new Date().toISOString()} ${clientIp(req)} ${body.model} -> ${antwort.status} (heute ${heuteAnzahl}/${TAGESLIMIT})`);
  } catch (e) {
    console.error('Fehler:', e.message);
    if (!res.headersSent) fehler(res, e.status || 502, e.status === 413 ? 'Anfrage zu groß (Bild verkleinern)' : 'KI-Dienst nicht erreichbar', h);
    else res.end();
  }
});
server.requestTimeout = 10 * 60_000;
server.listen(PORT, () => console.log(`Raumplaner-KI-Dienst auf Port ${PORT}; erlaubte Seiten: ${URSPRUENGE.join(', ')}; Passwort ${PASSWORT ? 'aktiv' : 'aus'}; Tageslimit ${TAGESLIMIT}`));
