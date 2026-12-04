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
