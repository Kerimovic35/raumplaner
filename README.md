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

## KI-Dienst auf dem eigenen Server (Coolify)

Damit niemand einen eigenen Anthropic-Schlüssel eintragen muss, läuft ein kleiner KI-Dienst (`server/`) auf dem eigenen Server. Er hält den Schlüssel, lässt nur Raumplaner-Anfragen durch (gleiche Anleitung, gleiches Antwortformat, erlaubte Modelle) und begrenzt die Anzahl der Anfragen.

**In Coolify:** neue Ressource → Repository `Kerimovic35/raumplaner` → Build Pack „Dockerfile“, Base Directory `/`, Dockerfile `/server/Dockerfile`, Port `3000`, Domain `https://raumplaner-ki.menteon.de`.

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `ANTHROPIC_API_KEY` | ja | Anthropic-Schlüssel (als Secret anlegen) |
| `ERLAUBTE_URSPRUENGE` | nein | Seiten, die den Dienst nutzen dürfen, Standard `https://buero.menteon.de` |
| `ZUGANGSPASSWORT` | nein | wenn gesetzt, fragt die App einmal pro Browser danach |
| `TAGESLIMIT` | nein | max. Anfragen pro Tag, Standard 300 |
| `STUNDENLIMIT_PRO_IP` | nein | max. Anfragen pro Stunde und IP, Standard 40 |

DNS bei Hostinger: A-Eintrag `raumplaner-ki` → IP des Servers. Test: `https://raumplaner-ki.menteon.de/status` muss `"bereit":true` zeigen. Eine andere Adresse lässt sich in der App unter KI → Einstellungen eintragen.
