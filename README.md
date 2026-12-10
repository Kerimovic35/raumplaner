# Raumplaner – Büroräume mit Inwerk-Möbeln

Browser-App zum Planen von Büroräumen in 2D und 3D. Die Möbelbibliothek kommt aus dem Sortiment von inwerk-bueromoebel.de (435 Produkte mit Maßen, ab-Preisen und Shop-Links).

## Benutzen
`dist/Raumplaner.html` per Doppelklick im Browser öffnen (Chrome, Edge oder Firefox am Rechner). Die Datei braucht keinen Server und keine Installation.

## Entwickeln
```
npm install
node tools/build.mjs              # baut dist/app.js, data/katalog.js, dist/Raumplaner.html
python3 tools/katalog_abrufen.py 12        # Katalog neu abrufen (12 Produkte je Kategorie, ca. 8 Min.)
python3 tools/katalog_abrufen.py --neu-parsen   # Maße neu auswerten + Vorschaubilder
```
Quellcode in `src/` (Vanilla JS + Three.js). Maße und Preise stammen aus dem Shop und sind ohne Gewähr. Wo der Shop keine Maße angibt, sind sie als „Richtwert“ markiert.

## Raumplaner-Dienst auf dem eigenen Server (Coolify): KI + Team-Entwürfe

Ein kleiner Dienst (`server/`) auf dem eigenen Server übernimmt zwei Aufgaben:

- **KI:** Er hält den Anthropic-Schlüssel, lässt nur Raumplaner-Anfragen durch (gleiche Anleitung, gleiches Antwortformat, erlaubte Modelle) und begrenzt die Anzahl.
- **Team-Entwürfe:** Er speichert Entwürfe zentral (SQLite in `/data`). Alle sehen dieselben Entwürfe, jeder Entwurf hat einen Link (`#entwurf=…`). Gleichzeitiges Bearbeiten wird erkannt (Kopie / Überschreiben / Neu laden). Gelöschte Entwürfe bleiben 30 Tage in der Datenbank.

**In Coolify:** neue Ressource → Repository `Kerimovic35/raumplaner` → Build Pack „Dockerfile“, Base Directory `/`, Dockerfile `/server/Dockerfile`, Port `3000`, Domain `https://raumplaner-ki.menteon.de`.

**Wichtig – dauerhafter Speicher:** In Coolify unter „Persistent Storage“ ein Volume mit Ziel `/data` anlegen. Ohne Volume gehen die Entwürfe bei jedem Neustart verloren.

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `ANTHROPIC_API_KEY` | ja | Anthropic-Schlüssel (als Secret anlegen) |
| `ERLAUBTE_URSPRUENGE` | nein | Seiten, die den Dienst nutzen dürfen, Standard `https://buero.menteon.de` |
| `ZUGANGSPASSWORT` | dringend empfohlen | schützt KI **und** Entwürfe; die App fragt einmal pro Browser danach. Ohne Passwort kann jeder mit der Adresse Entwürfe lesen und löschen |
| `MAX_ENTWUERFE` | nein | Höchstzahl gespeicherter Entwürfe, Standard 2000 |
| `TAGESLIMIT` | nein | max. Anfragen pro Tag, Standard 300 |
| `STUNDENLIMIT_PRO_IP` | nein | max. Anfragen pro Stunde und IP, Standard 40 |

DNS bei Hostinger: A-Eintrag `raumplaner-ki` → IP des Servers. Test: `https://raumplaner-ki.menteon.de/status` muss `"bereit":true` zeigen. Eine andere Adresse lässt sich in der App unter KI → Einstellungen eintragen.
