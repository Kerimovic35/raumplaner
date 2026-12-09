#!/usr/bin/env python3
"""Erzeugt data/coneon.json aus dem coneon-Möbelkatalog (PDF „Moebelkatalog.pdf“, Stand 12/2026).

Der Katalog nennt nur für einen Teil der Produkte Maße und keine Preise. Einträge mit Maßen aus dem
Katalog tragen das Zitat in `k` (masseText); alle übrigen bekommen typische Maße ihrer Produktart und
werden in der App als Richtwert markiert. Seitenzahlen = Seite im PDF.
"""
import json, re
from pathlib import Path

LIEFERANT = "coneon"
URL = "https://www.coneon.de"

# Standardmaße je Produktart (B, T, H in mm), wenn der Katalog keine nennt
STD = {
    "Schreibtisch": ("desk", "Tische", (1600, 800, 740), (1200, 2000, 600, 900)),
    "Höhenverstellbarer Schreibtisch": ("desk", "Tische", (1600, 800, 740), (1200, 2000, 600, 900)),
    "Konferenztisch": ("table", "Tische", (2400, 1100, 740), None),
    "Klapptisch": ("table", "Tische", (1600, 800, 740), None),
    "Stehtisch": ("table", "Tische", (1600, 700, 1050), None),
    "Loungetisch": ("table", "Tische", (800, 800, 400), None),
    "Bürodrehstuhl": ("chair", "Sitzmöbel", (680, 680, 1150), None),
    "Konferenzstuhl": ("visitor", "Sitzmöbel", (560, 580, 850), None),
    "Counterstuhl": ("stool", "Sitzmöbel", (500, 500, 1000), None),
    "Barhocker": ("stool", "Sitzmöbel", (450, 450, 1000), None),
    "Sitzhocker": ("pouf", "Sitzmöbel", (450, 450, 420), None),
    "Loungestuhl": ("armchair", "Sitzmöbel", (780, 780, 800), None),
    "Loungesofa": ("sofa", "Sitzmöbel", (1800, 800, 800), None),
    "Akustiksofa": ("sofa", "Akustik & Trennwände", (1900, 850, 1350), None),
    "Akustiksessel": ("armchair", "Akustik & Trennwände", (950, 950, 1400), None),
    "Akustikbox": ("booth", "Akustik & Trennwände", (1100, 1000, 2250), None),
    "Akustikelement": ("panel", "Akustik & Trennwände", (1200, 50, 1600), None),
    "Tischtrennwand": ("deskpanel", "Akustik & Trennwände", (1600, 33, 450), None),
    "Mobiles Board": ("board", "Akustik & Trennwände", (1200, 500, 1800), None),
    "Schrank": ("cabinet", "Schränke & Container", (800, 440, 1821), None),
    "Regal": ("shelf", "Schränke & Container", (800, 440, 1821), None),
    "Container": ("container", "Schränke & Container", (432, 800, 584), None),
    "Garderobenständer": ("coatstand", "Zubehör", (550, 550, 1750), None),
}

OH = {1: 430, 2: 775, 3: 1127, 4: 1479, 5: 1821, 6: 2186}  # Gesamthöhe inkl. 60 mm Sockel (Katalog S. 40)

# typ, name, seite, maße (b, t, h) oder None, Katalogzitat, Extras
P = []
def p(typ, name, seite, masse=None, zitat="", **extra):
    P.append((typ, name, seite, masse, zitat, extra))

# --- Garderobe (S. 9)
p("Garderobenständer", "Garderobenständer WOOD", 9, (580, 650, 1750), "HxBxT: 1750 x 580 x 650 mm")
p("Garderobenständer", "Garderobenständer EIGHT", 9, (510, 440, 1670), "HxBxT: 1670 x 510 x 440 mm")

# --- Schreibtische (S. 11–15)
p("Höhenverstellbarer Schreibtisch", "Schreibtisch LIFT ETOS", 11, None, "Elektromotorisch höhenverstellbar, T-Fuß, 650–1300 mm")
p("Höhenverstellbarer Schreibtisch", "Schreibtisch CLEVER", 12, None, "Elektromotorisch, 3 Hubsäulen, 635–1285 mm; Eck- und Bench-Lösungen")
p("Höhenverstellbarer Schreibtisch", "Schreibtisch FOLLOW TILTING", 13, (1600, 800, 740), "Breite: 1400 – 1800 mm, Tiefe: 700 – 800 mm, Höhe 700 – 1100 mm",
  bMin=1400, bMax=1800, tMin=700, tMax=800)
p("Schreibtisch", "Schreibtisch QUADRO", 14, None, "4-Fußgestell, Quadratrohr 50 x 50 mm, Höhe 720 – 840 mm")
p("Schreibtisch", "Schreibtisch RONDO", 14, None, "4-Fußgestell, Rundrohr Ø 60 mm, Höhe 720 – 840 mm")
p("Schreibtisch", "Schreibtisch AGUS (Chefbüro)", 15, (2000, 900, 760), "")
p("Höhenverstellbarer Schreibtisch", "Schreibtisch MOVE (Chefbüro)", 15, (1800, 900, 740), "Elektrisch höhenverstellbar 700 – 1200 mm")

# --- Konferenztische (S. 22–25)
p("Konferenztisch", "Konferenztisch SWIFT", 22, (2400, 1000, 740), "Tischbreiten 80 – 220 cm, Länge beliebig erweiterbar",
  bMin=1600, bMax=6000, tMin=800, tMax=2200)
p("Konferenztisch", "Konferenztisch BOTY", 22, None, "rund, oval und Racetrack-Form")
p("Konferenztisch", "Konferenztisch Tellerfuß rund", 23, (1200, 1200, 740), "", rund=True)
p("Konferenztisch", "Konferenztisch Tellerfuß quadratisch", 23, (900, 900, 740), "")
p("Konferenztisch", "Konferenztisch T-Fuß", 23, (1800, 900, 740), "")
p("Konferenztisch", "Konferenztisch AVON WOOD", 24, (2400, 1440, 740), "Tiefe: 1440-1640 mm, Breite: 1400-3200 mm, Tischhöhe: 740 mm",
  bMin=1400, bMax=3200, tMin=1440, tMax=1640)
p("Konferenztisch", "Konferenztisch ONWOOD", 24, (2400, 1200, 720), "Tischplatte max. Länge 2400 mm, Tiefe 2400 mm, Gestellhöhe 695 mm",
  bMin=1200, bMax=2400, tMin=800, tMax=2400)
p("Konferenztisch", "Konferenztisch CONNI", 25, None, "massive Eichenplatte, asymmetrisches Stahlgestell")
p("Konferenztisch", "Konferenztisch AGUS", 25, (2400, 1100, 760), "Tischhöhe: 760 mm")

# --- Klapptische (S. 26–28)
p("Klapptisch", "Klapptisch FOLLOW TILTING", 26, (1600, 800, 740), "Tischplatten-Breite 1400 bis 1800 mm, -Tiefe 700 bis 800 mm",
  bMin=1400, bMax=1800, tMin=700, tMax=800)
p("Klapptisch", "Klapptisch LEIPZIG", 26, (1200, 800, 740), "Gestellbreite: 60 x 90 cm")
p("Klapptisch", "Klapptisch MARLOW", 26, (1600, 800, 740), "Gesamt: 160 x 80 x 74 cm")
p("Klapptisch", "Klapptisch ARGO TILTING", 27, None, "")
p("Klapptisch", "Klapptisch FLIP-TOP", 27, (1600, 800, 740), "Tischbreiten 700–800 mm, Tischlängen 800–1800 mm",
  bMin=800, bMax=1800, tMin=700, tMax=800)
p("Klapptisch", "Klapptisch ARGO LIBRO", 28, (2800, 1200, 740), "Platz für bis zu 14 Personen")

# --- Stehtische (S. 29–30)
p("Stehtisch", "Stehtisch SPIDER", 29, (1910, 700, 1080), "HxBxT: 1080 x 1910 x 700 mm")
p("Stehtisch", "Stehtisch ORT", 29, (1350, 675, 1100), "HxBxT: 1100 x 1350 x 675 mm")
p("Stehtisch", "Stehtisch SPIDER ROUND", 29, (600, 600, 1100), "HxB: 1100 x Ø 600 mm", rund=True)
p("Stehtisch", "Stehtisch AVON WOOD", 30, (1800, 700, 1050), "HxBxT: 900/1050 x 1600/1800 x 700 mm", bMin=1600, bMax=1800)
p("Stehtisch", "Stehtisch AVON", 30, (1800, 700, 1050), "HxBxT: 900/1050 x 1600/1800 x 700 mm", bMin=1600, bMax=1800)
p("Stehtisch", "Stehtisch TITHE", 30, (1600, 700, 1050), "HxBxT: 900/1050 x 1200-1800 x 700 mm", bMin=1200, bMax=1800)
p("Stehtisch", "Stehtisch JACK", 30, (1800, 700, 1030), "HxBxT: 900/1030 x 1800 x 700 mm")

# --- Lounge- und Beistelltische (S. 34–38)
p("Loungetisch", "Loungetisch TABO RUND", 34, (540, 540, 400), "Tisch rund: Ø 410 oder 540 mm, H: 400 mm", rund=True)
p("Loungetisch", "Loungetisch TABO", 34, (540, 540, 400), "Tisch eckig: 410x410 oder 540x540 mm, H: 400 mm")
p("Loungetisch", "Loungetisch TOM", 34, (540, 540, 400), "", rund=True)
p("Loungetisch", "Loungetisch VESTA ROTO", 34, (540, 540, 450), "", rund=True)
p("Loungetisch", "Loungetisch TABLET", 34, (450, 450, 600), "", rund=True)
p("Loungetisch", "Loungetisch SPIDER", 35, (800, 800, 740), "HxB: 740 x Ø 800 mm", rund=True)
p("Loungetisch", "Loungetisch STYLE", 35, (800, 800, 250), "800 x 800 x 250 mm oder 1200 x 1200 x 250 mm", bMin=800, bMax=1200, tMin=800, tMax=1200)
p("Loungetisch", "Loungetisch SAPHIR", 36, (800, 800, 445), "Großer Tisch 800 x 800 x 445 mm, kleiner Tisch 750 x 800 x 375 mm")
p("Loungetisch", "Loungetisch VIVI", 36, None, "")
p("Loungetisch", "Loungetisch ULF", 36, None, "")
p("Loungetisch", "Laptoptisch REVOLUTION", 37, (650, 350, 665), "Laptoptisch, 650 x 350 mm, H: 665 mm")
p("Loungetisch", "Beistelltisch REVOLUTION", 37, (480, 480, 665), "runder Tisch, Ø 480 mm, H: 665 mm", rund=True)
p("Loungetisch", "Cafétisch REVOLUTION breit", 37, (1500, 750, 450), "niedriger Tisch, 1500 x 750 mm")
p("Loungetisch", "4-Personen-Tisch REVOLUTION", 37, (1500, 750, 740), "1500 x 750 mm, H: 740 mm")
p("Loungetisch", "6-Personen-Tisch REVOLUTION", 37, (1800, 850, 740), "1800 x 850 mm, H: 740 mm")
p("Loungetisch", "Loungetisch CLAP", 38, (480, 320, 615), "B x T x H: 480 x 320 x 615 mm (groß: 715 mm)")
p("Loungetisch", "Loungetisch FLOWS", 38, (900, 900, 445), "B x H: 650 x 375 mm / 900 x 445 mm", rund=True)
p("Loungetisch", "Loungetisch OVA", 38, None, "", rund=True)

# --- Stauraum (S. 40–47); Höhen nach Ordnerhöhen-Tabelle S. 40
SCHRANK_ZITAT = "Breiten 430/600/800/1000/1200 mm, Tiefen 350/440/600 mm; Gesamthöhe 1 OH 430, 2 OH 775, 3 OH 1127, 4 OH 1479, 5 OH 1821, 6 OH 2186 mm"
for oh in (2, 3, 4, 5, 6):
    p("Schrank", f"Flügeltürenschrank {oh} OH", 40, (800, 440, OH[oh]), SCHRANK_ZITAT, bMin=430, bMax=1200, tMin=350, tMax=600)
for oh in (2, 3, 5, 6):
    p("Regal", f"Regal {oh} OH", 40, (800, 440, OH[oh]), SCHRANK_ZITAT, bMin=430, bMax=1200, tMin=350, tMax=600)
p("Schrank", "Kombischrank 6 OH", 40, (800, 440, OH[6]), "Breiten 800/1000 mm, Tiefen 350/440/600 mm, 2–6 OH", bMin=800, bMax=1000, tMin=350, tMax=600)
p("Schrank", "Kombischrank mit Schubladen 5 OH", 40, (800, 440, OH[5]), "Breiten 430/800 mm, Tiefe 440 mm, 2–6 OH", bMin=430, bMax=800)
p("Schrank", "Hängeregistraturschrank 3 OH", 40, (800, 440, OH[3]), "Breiten 800/1000 mm, Tiefen 350/440/600 mm, 2–4 OH", bMin=800, bMax=1000, tMin=350, tMax=600)
p("Schrank", "Schiebetürenschrank 3 OH", 40, (1600, 440, OH[3]), "Breiten 800/1000/1200/1600 mm, Tiefe 440 mm, 2–3 OH", bMin=800, bMax=1600)
p("Schrank", "Schiebetürenschrank 2 OH (Sideboard)", 40, (1600, 440, OH[2]), "Breiten 800/1000/1200/1600 mm, Tiefe 440 mm, 2–3 OH", bMin=800, bMax=1600)
p("Schrank", "Rollladenschrank 3 OH", 40, (1200, 440, OH[3]), "Breiten 800–1600 mm, Tiefe 440 mm", bMin=800, bMax=1600)
p("Schrank", "Lockerschrank (frei konfigurierbar)", 43, (1200, 440, OH[5]), "Maße ergeben sich aus der Kombination (inkl. 7 cm Sockel), Schranktiefen 35, 44 oder 60 cm",
  bMin=400, bMax=3600, tMin=350, tMax=600)
p("Schrank", "Spind / Stahlschrank", 44, None, "")
p("Regal", "Regalsystem SAPHIR", 45, (1800, 400, 1800), "")
p("Regal", "Regalsystem COLUMBUS", 46, (1600, 400, 1800), "")
p("Container", "Rollcontainer 1-3-3-3", 47, (432, 800, 584), "BxH: 432 x 584 mm, T: 800 oder 600 mm", tMin=600, tMax=800)
p("Container", "Rollcontainer 1-3-6", 47, (432, 800, 584), "BxH: 432 x 584 mm, T: 800 oder 600 mm", tMin=600, tMax=800)
p("Container", "Standcontainer 1-3-3-6", 47, (432, 800, 720), "BxH: 432 x 720 mm, T: 800 oder 600 mm", tMin=600, tMax=800)
p("Container", "Standcontainer 1-3-3-3-3", 47, (432, 800, 720), "BxH: 432 x 720 mm, T: 800 oder 600 mm", tMin=600, tMax=800)
p("Container", "Hochcontainer (beidseitig nutzbar)", 47, (430, 800, 1100), "BxTxH: 43 x 80 x 110 cm")
p("Container", "Hochcontainer (einseitig nutzbar)", 47, (460, 800, 1100), "BxTxH: 46 x 80 x 110 cm")
p("Container", "Hochcontainer Doppelauszug mit Sitzpolster", 47, (440, 800, 1200), "BxTxH: 44 x 80 x 120 cm")

# --- Bürodrehstühle (S. 50–59)
for n, s in [("VIENNA", 50), ("ACCADIS", 52), ("ARCADE", 52), ("XENIA", 53), ("XENIA NET", 53), ("MONOPOLY", 54), ("LIGHTNING", 54),
             ("KOOL", 55), ("ELEMENTO", 55), ("WESTFIELD", 56), ("SINFONY", 57), ("SLOGAN", 57), ("MOTION", 58), ("SPACE", 58),
             ("RICHMOND", 59), ("SAN DIEGO", 59)]:
    p("Bürodrehstuhl", f"Bürodrehstuhl {n}", s)

# --- Konferenzstühle (S. 61–72)
for n, s in [("ENDLESS", 61), ("ARCADE", 61), ("TRELO", 62), ("OLIVIO", 62), ("LOUISIANA", 62), ("HIGH", 62), ("KOOL", 63), ("BOSTON", 63),
             ("YOUR TURN", 63), ("ELEMENTO", 64), ("SINFONY", 64), ("MILU", 64), ("ALABAMA PRO", 64), ("FLOWS", 65), ("POLLY-L", 66),
             ("POLLY-O", 66), ("GEO", 66), ("TOGO", 66), ("EPIC", 67), ("JENS", 67), ("MARA", 67), ("TARO", 68), ("VIVA", 68),
             ("TRIVIO", 69), ("SOLIT", 69), ("LOTTA", 69), ("ORT", 70), ("MARC", 71), ("MOCI", 71), ("KOSY", 72), ("SKY LITE", 72),
             ("ARIZONA", 72), ("LEXI LIGHT", 72), ("NORA", 37)]:
    p("Konferenzstuhl", f"Konferenzstuhl {n}", s)

# --- Counterstühle und Barhocker (S. 73–80)
p("Counterstuhl", "Counterstuhl COCO SMALL", 73, (700, 700, 1050), "Fußkreuz Ø 700")
p("Counterstuhl", "Counterstuhl LUPY", 73, (610, 610, 1050), "Fußkreuz Ø 610, für Tische bis 1100 mm")
p("Counterstuhl", "Counterstuhl TRELLO", 73)
p("Counterstuhl", "Counterstuhl STORM", 74, (460, 460, 1000), "Fußring Ø 460 mm")
p("Counterstuhl", "Counterstuhl STORM LOW", 74, (460, 460, 900), "Fußring Ø 460 mm")
p("Counterstuhl", "Counterstuhl LIGHTNING", 74)
p("Counterstuhl", "Counterstuhl SINFONY", 74)
for n, s, h in [("SPIDER", 77, None), ("PLUTO", 77, None), ("DOT", 77, None), ("PEN", 77, None), ("SKY LITE", 78, 760), ("MOCI", 78, 760),
                ("LOTTA", 78, None), ("FLOWS", 78, None), ("NONO", 79, None), ("TOGO", 79, None), ("STYLE", 79, 745), ("ORT", 79, 745),
                ("MARA", 80, None), ("TRIVIO", 80, None), ("EPIC", 80, None), ("POLLY-L", 80, None)]:
    if h: p("Barhocker", f"Barhocker {n}", s, (450, 450, h + 300), f"Höhe Sitzfläche: {h} mm")
    else: p("Barhocker", f"Barhocker {n}", s)

# --- Sitzhocker (S. 82–83)
p("Sitzhocker", "Sitzhocker CUBO (1er Würfel)", 82, (425, 425, 410), "1er Würfel: 425 x 425 x 410 mm")
p("Sitzhocker", "Sitzhocker CUBO (2er)", 82, (695, 425, 410), "2er Würfel: 695 x 425 x 410 mm")
p("Sitzhocker", "Sitzhocker CUBO (3er)", 82, (965, 425, 410), "3er Würfel: 965 x 425 x 410 mm")
p("Sitzhocker", "Sitzhocker DROP klein", 82, (450, 450, 410), "Kleine Variante: 410 x Ø 450 mm", rund=True)
p("Sitzhocker", "Sitzhocker DROP mittel", 82, (900, 900, 410), "Mittlere Variante: 410 x Ø 900 mm", rund=True)
p("Sitzhocker", "Sitzhocker DROP groß", 82, (1200, 1200, 410), "Große Variante: 410 x Ø 1200 mm", rund=True)
p("Sitzhocker", "Sitzhocker FUNGI", 82, (500, 500, 460), "Größe 1: Ø 400 mm, H 500 mm; Größe 2: Ø 500 mm, H 460 mm", rund=True)
p("Sitzhocker", "Sitzhocker SHIP", 83, (470, 935, 817), "Breite: 470 mm, Tiefe: 935 mm, Höhe: 817 mm")
p("Sitzhocker", "Sitzhocker BASALT", 83, (522, 663, 440), "BxTxH: 522 x 663 x 740 / 440 mm")

# --- Loungestühle (S. 85–90)
for n, s in [("FLORIDA", 85), ("NOON", 85), ("SARI", 85), ("LITTLE PERILLO", 85), ("MOONLIGHT", 86), ("STYLE", 87), ("SPLIT", 87),
             ("BIBO", 88), ("SINFONY", 89), ("ZUMM", 89), ("WINNI", 90), ("COCO", 90), ("LILLY", 37), ("STYLE LOUNGE", 37)]:
    p("Loungestuhl", f"Loungestuhl {n}", s)
p("Akustiksessel", "Loungestuhl BIBO POD", 88, (900, 900, 1350))

# --- Loungesofas (S. 36–38, 92–99)
for n, s in [("DORA", 92), ("FLOWS", 93), ("CUBI", 94), ("AMY", 96), ("ADRIA WAVE", 97), ("ADRIA", 97), ("VESTA LITE", 98),
             ("NOVEMBER", 99), ("YOUR TURN", 99), ("PLINO", 36), ("VIVI", 36), ("ULF", 36), ("REVOLUTION", 37), ("DORA CARE", 38), ("CLAP", 38)]:
    p("Loungesofa", f"Loungesofa {n}", s)
p("Loungesofa", "Loungesofa OLYMPIA", 95)
p("Loungesofa", "Loungesofa FLORIDA (2-Sitzer)", 95, (1050, 620, 850), "Kufengestell, für 2 Personen, BxTxH: 1050 x 620 x 850 mm")

# --- Akustik-Sitzmöbel (S. 101–106)
for n, s in [("DORA", 101), ("DORA CARE", 101), ("PLINO", 102), ("ADRIA", 102), ("VESTA LITE", 103), ("VIVI", 103), ("NINO", 104),
             ("SOFT", 104), ("BEACH", 106)]:
    p("Akustiksofa", f"Akustiksofa {n}", s)
p("Akustikbox", "Akustiksofa LEAN POD", 105, (1400, 1000, 1500))
p("Akustiksessel", "Akustiksessel SPACE CAPSULE", 106, (1000, 1100, 1600))
p("Akustiksessel", "Akustiksessel ADRIA KABINE", 106, (1000, 1000, 1500))

# --- Akustikboxen (S. 108–116)
p("Akustikbox", "Akustikbox MARCO PRO XS", 113, (1060, 900, 2300), "1060 mm Breite, 900 mm Tiefe, 2300 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO S", 113, (1244, 900, 2300), "1244 mm Breite, 900 mm Tiefe, 2300 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO S CONFERENCE", 114, (1244, 900, 2300), "1244 mm Breite, 900 mm Tiefe, 2300 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO XM", 114, (2210, 900, 2300), "2210 mm Breite, 900 mm Tiefe, 2300 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO M", 115, (2210, 1390, 2300), "2210 mm Breite, 1390 mm Tiefe, 2300 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO M barrierefrei", 115, (2210, 1390, 2300), "Abmaße wie MARCO PRO M")
p("Akustikbox", "Akustikbox MARCO PRO L", 116, (2210, 2780, 2280), "2210 mm Breite, 2780 mm Tiefe, 2280 mm Höhe")
p("Akustikbox", "Akustikbox MARCO PRO L barrierefrei", 116, (2210, 2780, 2280), "Abmaße wie MARCO PRO L")
p("Akustikbox", "Akustikbox ADRIA WORK", 110, (1120, 850, 2360), "Breite: 1120 mm, Tiefe: 850 mm, Höhe: 2360 mm")
p("Akustikbox", "Akustikbox ADRIA PHONE", 110, (1000, 850, 2360))
p("Akustikbox", "Akustikbox TIMELESS S", 108, (1100, 1000, 2250))
p("Akustikbox", "Akustikbox TIMELESS S SIT", 108, (1100, 1000, 2250))
p("Akustikbox", "Akustikbox TIMELESS STAND", 108, (1100, 1000, 2250))
p("Akustikbox", "Akustikbox TIMELESS WORK", 108, (1300, 1000, 2250))
p("Akustikbox", "Akustikbox TIMELESS M", 109, (2000, 1300, 2250))
p("Akustikbox", "Akustikbox TIMELESS XL", 109, (2600, 1800, 2250), "Modulares System, Grundmodul 0,9 m tief")
p("Akustikbox", "Akustikbox TIMELESS ORGANIC", 109, (1100, 1000, 2250), "wie TIMELESS S (Varianten DOME, HOUSE, ROUND)")
p("Akustikbox", "Akustikbox HOUSE 1P", 111, (1000, 1000, 2250))
p("Akustikbox", "Akustikbox HOUSE 2P", 111, (2000, 1300, 2250))
p("Akustikbox", "Akustikbox HOUSE 4P", 112, (2500, 2000, 2300))
p("Akustikbox", "Akustikbox HOUSE 6P", 112, (3200, 2400, 2300))

# --- Akustikelemente (S. 119–126), nur bodenstehende Elemente
p("Akustikelement", "Akustiksäule PILLAR", 119, (400, 400, 1600), "Akustiksäule in verschiedenen Größen, optional mit Tischplatte")
p("Akustikelement", "Stehtrennwand WALLOW", 119, (1200, 50, 1600), "Stehtrennwände mit Wandverbindern, alternativ auf Rollen, Stärke = 50 mm")
p("Tischtrennwand", "Tischtrennwand BLOCK", 119, (1600, 33, 450), "Tischtrennwand, Montage hinter oder auf der Tischplatte, Stärke = 33 mm")
p("Tischtrennwand", "Tischtrennwand ERGO-REIHE", 120, (1600, 50, 450), "Trennwandsystem mit Organisationsleisten")
p("Akustikelement", "Lärmschutzwand CUBI", 120, (1200, 60, 1500), "Freistehende Lärmschutzwände in 2 Größen")
p("Akustikelement", "Raumtrenner FLOWS", 120, (1200, 50, 1600), "")
p("Akustikelement", "Raumteiler SELA REIHE", 121, (1200, 50, 1600), "Stärke = 44-50 mm")
p("Tischtrennwand", "Tischtrennwand SELA REIHE", 121, (1600, 44, 450), "Stärke = 44-50 mm")
p("Mobiles Board", "Mobiles Board WALLOW BOARD", 126, None, "Schallabsorbierende Trennwand auf Rollen mit Whiteboardtafel")
p("Mobiles Board", "Mobiles Board MULTI BOARD", 126, None, "Mobile Trennwand mit magnethaftender Schreibtafel")
p("Mobiles Board", "Mobiles Board SELA BOARD", 126, None, "Freistehende Akustiktrennwand auf Rollen, optional Magnettafel")
p("Mobiles Board", "Mobiles Board MARCO BOARD", 126, None, "Konfigurierbare Trennwand auf Rollen, Whiteboard oder TV-Halterung")


def bauen():
    out = []
    for i, (typ, name, seite, masse, zitat, extra) in enumerate(P):
        form, gruppe, std, bereich = STD[typ]
        b, t, h = masse or std
        e = {
            "id": f"coneon-{i + 1:03d}", "name": name, "typ": typ, "form": form, "gruppe": gruppe,
            "lieferant": LIEFERANT, "hersteller": LIEFERANT, "url": URL, "preis": None, "bild": None,
            "b": b, "t": t, "h": h,
            "bMin": extra.get("bMin", b), "bMax": extra.get("bMax", b), "tMin": extra.get("tMin", t), "tMax": extra.get("tMax", t),
            "masseText": (f"Katalog S. {seite}: " + zitat) if zitat else f"Katalog S. {seite}",
            "masseQuelle": "Katalogangabe" if masse else "Richtwert (im Katalog keine Maße)",
            "seite": seite,
        }
        if not masse and bereich:
            e["bMin"], e["bMax"], e["tMin"], e["tMax"] = bereich
        if extra.get("rund") or re.search(r"\bRUND\b", name): e["rund"] = True
        out.append(e)
    ziel = Path(__file__).resolve().parent.parent / "data" / "coneon.json"
    ziel.write_text(json.dumps({"stand": "2026-12-09", "quelle": "coneon-Möbelkatalog (PDF)", "produkte": out}, ensure_ascii=False, indent=1))
    mit = sum(1 for e in out if e["masseQuelle"] == "Katalogangabe")
    print(f"{len(out)} coneon-Produkte, davon {mit} mit Katalogmaßen -> {ziel}")


if __name__ == "__main__":
    bauen()
