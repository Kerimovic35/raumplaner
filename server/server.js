// KI-Dienst für den Raumplaner: hält den Anthropic-Schlüssel auf dem eigenen Server und leitet nur
// Raumplaner-Anfragen weiter (gleiche Anleitung, gleiches Antwortformat, erlaubte Modelle, Limits).
// Läuft mit Node 24 ohne weitere Pakete; wird mit esbuild zu server/dist/server.mjs gebündelt.
import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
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

if (!SCHLUESSEL) console.warn('WARNUNG: ANTHROPIC_API_KEY ist nicht gesetzt – KI-Anfragen schlagen fehl.');

const SCHEMA_HASH = hash(SCHEMA);
const ERLAUBTE_FELDER = new Set(['model', 'max_tokens', 'messages', 'system', 'output_config', 'stream', 'fallbacks', 'thinking']);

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
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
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
      res.end(JSON.stringify({ dienst: 'raumplaner-ki', bereit: !!SCHLUESSEL, passwort: !!PASSWORT, modelle: MODELL_IDS }));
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
