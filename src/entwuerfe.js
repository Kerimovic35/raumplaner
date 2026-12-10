// Team-Entwürfe auf dem eigenen Server (gleicher Dienst wie die KI, siehe server/)
import { kiEinstellungen } from './ki.js';

export class ServerFehler extends Error {
  constructor(status, text, extra = {}) { super(text); this.status = status; Object.assign(this, extra); }
}

function basis() {
  const e = kiEinstellungen();
  return { url: e.server.replace(/\/$/, ''), passwort: e.passwort };
}

async function anfrage(methode, pfad, koerper) {
  const { url, passwort } = basis();
  let r;
  try {
    r = await fetch(url + pfad, {
      method: methode,
      headers: { ...(koerper ? { 'content-type': 'application/json' } : {}), ...(passwort ? { 'x-raumplaner-zugang': passwort } : {}) },
      body: koerper ? JSON.stringify(koerper) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new ServerFehler(0, 'Der Server ist nicht erreichbar.');
  }
  let daten = null;
  try { daten = await r.json(); } catch { /* leer */ }
  if (!r.ok) throw new ServerFehler(r.status, daten?.error?.message || `Serverfehler ${r.status}`, { aktuell: daten?.aktuell, art: daten?.error?.type });
  return daten;
}

export const entwuerfe = {
  liste: () => anfrage('GET', '/api/entwuerfe'),
  laden: id => anfrage('GET', `/api/entwuerfe/${encodeURIComponent(id)}`),
  anlegen: (name, daten, vorschau) => anfrage('POST', '/api/entwuerfe', { name, daten, vorschau }),
  speichern: (id, version, name, daten, vorschau, erzwingen = false) =>
    anfrage('PUT', `/api/entwuerfe/${encodeURIComponent(id)}`, { name, daten, vorschau, version, erzwingen }),
  loeschen: id => anfrage('DELETE', `/api/entwuerfe/${encodeURIComponent(id)}`),
};

// Projektdaten ohne Server-Verknüpfung (die steht nicht im gespeicherten Entwurf selbst)
export function reineDaten(projekt) {
  const { server, ...rest } = projekt;
  return rest;
}

export function entwurfsLink(id) {
  const basis = location.protocol === 'file:' ? 'https://buero.menteon.de/' : location.origin + location.pathname;
  return `${basis}#entwurf=${encodeURIComponent(id)}`;
}
export function entwurfAusLink() {
  const m = location.hash.match(/entwurf=([\w-]+)/);
  return m ? m[1] : null;
}
