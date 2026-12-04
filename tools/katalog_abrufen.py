#!/usr/bin/env python3
"""Liest Produkte inkl. Maße aus den öffentlichen Kategorieseiten von inwerk-bueromoebel.de.
Erzeugt data/katalog.json. Höflich: 1 Anfrage pro ~0,6 s, nur öffentliche Seiten."""
import json, re, sys, time, html, urllib.request
from pathlib import Path

BASE = "https://www.inwerk-bueromoebel.de"
UA = "Mozilla/5.0 (Raumplaner-Katalogabruf)"
PRO_KATEGORIE = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 12

# (Pfad, Gruppe, Typ, Standardmaße B,T,H in mm falls nichts gefunden)
KATEGORIEN = [
  ("/buerotische/buero-schreibtische/", "Tische", "Schreibtisch", "desk", (1600, 800, 740)),
  ("/buerotische/hoehenverstellbare-schreibtische/", "Tische", "Höhenverstellbarer Schreibtisch", "desk", (1600, 800, 740)),
  ("/buerotische/eckschreibtische/", "Tische", "Eckschreibtisch", "cornerdesk", (1800, 1200, 740)),
  ("/buerotische/hoehenverstellbare-eckschreibtische/", "Tische", "Höhenverst. Eckschreibtisch", "cornerdesk", (1800, 1200, 740)),
  ("/buerotische/team-schreibtische/", "Tische", "Team-Schreibtisch (Bench)", "bench", (3200, 1600, 740)),
  ("/buerotische/besprechungstische/", "Tische", "Besprechungstisch", "table", (1200, 800, 740)),
  ("/buerotische/konferenztische/", "Tische", "Konferenztisch", "table", (2400, 1200, 740)),
  ("/buerotische/stehtische/", "Tische", "Stehtisch", "table", (800, 800, 1100)),
  ("/buerotische/beistelltische/", "Tische", "Beistelltisch", "table", (600, 600, 450)),
  ("/sitzmoebel/buerodrehstuehle/", "Sitzmöbel", "Bürodrehstuhl", "chair", (650, 650, 1150)),
  ("/sitzmoebel/chefsessel/", "Sitzmöbel", "Chefsessel", "chair", (700, 700, 1250)),
  ("/sitzmoebel/besucherstuehle/", "Sitzmöbel", "Besucherstuhl", "visitor", (550, 560, 850)),
  ("/sitzmoebel/konferenzstuehle/", "Sitzmöbel", "Konferenzstuhl", "visitor", (580, 600, 900)),
  ("/sitzmoebel/lounge-sessel/", "Sitzmöbel", "Lounge-Sessel", "armchair", (800, 800, 800)),
  ("/sitzmoebel/lounge-sofa/", "Sitzmöbel", "Lounge-Sofa", "sofa", (1600, 800, 800)),
  ("/sitzmoebel/barhocker/", "Sitzmöbel", "Barhocker", "stool", (450, 450, 1000)),
  ("/bueroschraenke/aktenschraenke/", "Schränke & Container", "Aktenschrank", "cabinet", (800, 420, 1900)),
  ("/bueroschraenke/aktenregale/", "Schränke & Container", "Aktenregal", "shelf", (800, 420, 1900)),
  ("/bueroschraenke/buero-sideboards/", "Schränke & Container", "Sideboard", "cabinet", (1600, 420, 750)),
  ("/bueroschraenke/stahlschraenke/", "Schränke & Container", "Stahlschrank", "cabinet", (1000, 400, 1950)),
  ("/bueroschraenke/stahl-sideboards/", "Schränke & Container", "Stahl-Sideboard", "cabinet", (1200, 400, 750)),
  ("/bueroschraenke/haengeregistraturschraenke/", "Schränke & Container", "Hängeregistraturschrank", "cabinet", (800, 600, 1000)),
  ("/bueroschraenke/rollcontainer/", "Schränke & Container", "Rollcontainer", "container", (430, 600, 600)),
  ("/bueroschraenke/standcontainer/", "Schränke & Container", "Standcontainer", "container", (430, 800, 740)),
  ("/bueroschraenke/buero-caddys/", "Schränke & Container", "Caddy", "container", (430, 800, 1100)),
  ("/bueroschraenke/metallregale/", "Schränke & Container", "Metallregal", "shelf", (1000, 500, 2000)),
  ("/bueroschraenke/garderobenschraenke/", "Schränke & Container", "Garderobenschrank", "cabinet", (800, 420, 1900)),
  ("/spinde-umkleiden/spinde-umkleideschraenke/", "Schränke & Container", "Spind", "cabinet", (800, 500, 1800)),
  ("/empfangstheken/theken/", "Empfang", "Empfangstheke", "counter", (1800, 800, 1100)),
  ("/empfangstheken/ecktheken/", "Empfang", "Eckthеke", "counter", (2000, 1600, 1100)),
  ("/akustikelemente/stellwaende/", "Akustik & Trennwände", "Stellwand", "panel", (1200, 50, 1600)),
  ("/akustikelemente/tischtrennwaende/", "Akustik & Trennwände", "Tischtrennwand", "deskpanel", (1600, 30, 400)),
  ("/raumsysteme/telefonzellen/", "Akustik & Trennwände", "Telefonbox", "booth", (1100, 1100, 2200)),
  ("/bueroleuchten/buero-stehleuchten/", "Leuchten", "Stehleuchte", "floorlamp", (400, 400, 1900)),
  ("/buero-zubehoer/whiteboards/", "Zubehör", "Whiteboard", "board", (1500, 600, 1900)),
  ("/buero-zubehoer/garderobenstaender/", "Zubehör", "Garderobenständer", "coatstand", (500, 500, 1800)),
  ("/buero-zubehoer/kunstpflanzen/", "Zubehör", "Kunstpflanze", "plant", (500, 500, 1500)),
  ("/buero-zubehoer/medienmoebel/", "Zubehör", "Medienmöbel", "cabinet", (1200, 500, 1600)),
  ("/buero-zubehoer/stehpulte/", "Zubehör", "Stehpult", "table", (600, 500, 1100)),
  ("/kuechen/minikuechen/", "Zubehör", "Miniküche", "cabinet", (1200, 600, 900)),
]
# "Eckthеke" Tippfehler absichern
KATEGORIEN = [(p, g, t.replace("Eckthеke", "Ecktheke"), k, d) for p, g, t, k, d in KATEGORIEN]

def holen(url):
    for versuch in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "de-DE"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            print("  Fehler", url, e, file=sys.stderr); time.sleep(2 + versuch * 3)
    return ""

def text(s):
    s = re.sub(r"<br\s*/?>", " ", s); s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()

def zahlen(s):
    return [int(x.replace(".", "")) for x in re.findall(r"\d{1,2}\.\d{3}|\d{2,4}", s)]

def massblock(h):
    """Liefert Text des Akkordeons 'Maße' (bzw. 'Abmessungen')."""
    for m in re.finditer(r'<h3>\s*(Ma&szlig;e|Maße|Abmessungen)[^<]*</h3>', h):
        i = h.find('accordion-content', m.end())
        j = h.find('accordion-item', i)
        j = h.rfind('<', i, j) if j > 0 else i + 4000
        return text(h[i:j].split('>', 1)[-1])
    return ""

def wert(block, schluessel):
    m = re.search(r"(?:" + schluessel + r")[^:]{0,40}:\s*([^:]{1,120}?)(?=\s+[A-ZÄÖÜ][a-zäöüß\-/ ]{2,30}:|$)", block)
    return m.group(1) if m else ""

def masse_aus_titel(titel):
    m = re.search(r"(\d{2,4})\s*[x×]\s*(\d{2,4})(?:\s*[x×]\s*(\d{2,4}))?\s*(mm|cm)?", titel)
    if not m: return None
    f = 10 if (m.group(4) == "cm" or int(m.group(1)) < 300) else 1
    a = [int(m.group(1)) * f, int(m.group(2)) * f]
    if m.group(3): a.append(int(m.group(3)) * f)
    return a


ZAHL = r"\d{1,2}\.\d{3}|\d{2,4}"
LISTE = rf"(?:{ZAHL})(?:\s*(?:/|–|-|bis|oder|und|,)\s*(?:{ZAHL}))*"

def _werte(txt):
    """'800 – 2000' -> ([800,2000], True=Bereich); '1600 / 1800' -> ([1600,1800], False)"""
    z = [int(x.replace(".", "")) for x in re.findall(ZAHL, txt)]
    return z, bool(re.search(r"–|-|bis", txt)) and len(z) == 2

def _suche(text, labels):
    for lab in labels:
        m = re.search(lab + r"(?:(?:\s+[A-Za-zÄÖÜäöüß\-]+){1,6}\s*[:=]|\s*[:=]?)\s*(?:ca\.\s*)?(" + LISTE + r")", text)
        if m:
            z, bereich = _werte(m.group(1))
            z = [v for v in z if v >= 10]
            if z: return z, bereich
    return [], False

def _waehle(z, bereich, std):
    if not z: return None
    if bereich: return min(max(std, min(z)), max(z))
    return min(z, key=lambda v: abs(v - std))

def masse_parsen(block, titel, std):
    """Liefert dict b,t,h,bMin,bMax,tMin,tMax,quelle aus dem Maßtext."""
    t = block.replace("×", "x").replace("Ø", "Ø")
    erg = {}
    m = re.search(r"\(\s*H\s*x\s*B\s*x\s*T\s*\)\s*:?\s*(\d{3,4})\s*x\s*(\d{3,4})\s*x\s*(\d{3,4})", t)
    if m:
        erg = {"b": [int(m.group(2))], "t": [int(m.group(3))], "h": [int(m.group(1))]}
    t2 = re.sub(r"\([^)]*\)", " ", t)  # Klammerzusätze („nur in Tiefe …“, Gewichte) entfernen
    if not erg:
        B, bb = _suche(t2, [r"Gesamtbreite", r"Breite gesamt", r"Außenbreite", r"Korpusbreite", r"Breite (?:der )?Basis-?[Ss]eite",
                            r"Breite Basistisch", r"Breite Theke", r"Breite mit? AL", r"Breite Tischplatte", r"Breiten?", r"\bB\b"])
        T, tb = _suche(t2, [r"Gesamttiefe", r"Tiefe gesamt", r"Außentiefe", r"Tiefe Außen", r"Korpustiefe", r"Tiefe (?:der )?Basis-?[Ss]eite",
                            r"Tiefe ohne Schrank", r"Tiefe Tischplatte", r"Tiefen?", r"\bT\b"])
        H, hb = _suche(t2, [r"Gesamthöhe", r"Höhe Theke", r"Korpushöhe", r"Außenhöhe", r"Tischhöhe", r"Höhen?(?: manuell| mit HPL-Platte)?", r"\bH\b"])
        D, _ = _suche(t2, [r"Durchmesser (?:Tisch)?[Pp]latte", r"Durchmesser Fußkreuz", r"Durchmesser", r"Ø"])
        if D and not B: B, bb = D, False
        if D and not T: T, tb = D, False
        if not B or not T:
            paare = re.findall(r"(\d{3,4})\s*x\s*(\d{3,4})", t2)
            if paare:
                B = B or [int(a) for a, _ in paare]; T = T or [int(b) for _, b in paare]; bb = tb = False
        erg = {"b": B, "t": T, "h": H, "bb": bb, "tb": tb, "hb": hb}
    tm = masse_aus_titel(titel)
    quelle = "Herstellerangabe"
    B, T, H = erg.get("b") or [], erg.get("t") or [], erg.get("h") or []
    if (not B or not T) and tm:
        B, T = B or [tm[0]], T or [tm[1]]
        if len(tm) > 2 and not H: H = [tm[2]]
    if B and not T and len(B) == 1 and re.search(r"Ø|Durchmesser|rund", t + titel): T = B
    if B and not T and std[1] <= 60: T = [std[1]]  # dünne Elemente (Trennwände): Tiefe unkritisch
    if B and not T:
        quelle = "Tiefe geschätzt (im Shop nicht angegeben)"; T = [std[1]]
    elif not B or not T:
        quelle = "Richtwert (keine Maßangabe gefunden)"
        B, T = B or [std[0]], T or [std[1]]
    if not H: H = [std[2]]
    b0 = _waehle(B, erg.get("bb"), std[0]); t0 = _waehle(T, erg.get("tb"), std[1]); h0 = _waehle(H, erg.get("hb"), std[2])
    if tm and min(B) <= tm[0] <= max(B) and len(B) > 1: b0, t0 = tm[0], (tm[1] if min(T) <= tm[1] <= max(T) else t0)
    return {"b": b0, "t": t0, "h": h0, "bMin": min(B), "bMax": max(B), "tMin": min(T), "tMax": max(T), "masseQuelle": quelle}

def detail(url, standard):
    h = holen(url)
    if not h: return None
    titel = text((re.search(r'<h1[^>]*class="product--title"[^>]*>(.*?)</h1>', h, re.S) or re.search(r"<title>(.*?)</title>", h, re.S)).group(1))
    block = massblock(h)
    masse = masse_parsen(block, titel, standard)
    preis = re.search(r'itemprop="price"\s+content="([\d.]+)"', h)
    bild = re.search(r'<meta property="og:image" content="([^"]+)"', h)
    return {
        "name": titel, "url": url,
        **masse, "masseText": block[:600],
        "preis": float(preis.group(1)) if preis else None,
        "bild": bild.group(1) if bild else None,
    }

def listen_bilder(h):
    """url -> 300px-Vorschaubild aus einer Kategorieseite (Reihenfolge bleibt erhalten)"""
    erg = {}
    for teil in h.split('class="product--box')[1:]:
        m = re.search(r'<a class="box--link" href="([^"]+)"', teil)
        if not m or m.group(1) in erg: continue
        img = re.search(r'<img[^>]+src="([^"]+_300x300\.(?:jpg|png|webp))"', teil)
        erg[m.group(1)] = img.group(1) if img else None
    return erg

def _zahl(text, muster):
    m = re.search(muster + r"[^:\d]{0,25}:?\s*(\d{1,2}\.\d{3}|\d{2,4})", text)
    return int(m.group(1).replace(".", "")) if m else None

def _erst(t, *muster):
    for m in muster:
        v = _zahl(t, m)
        if v: return v
    return None

def _paar(t, muster):
    """'Fuß: B 470 x T 500' oder 'Fuß: 500 x 225' -> (470, 500)"""
    m = re.search(muster + r"\s*:?\s*(?:B\s*)?(\d{2,4})\s*x\s*(?:T\s*)?(\d{2,4})", t)
    return (int(m.group(1)), int(m.group(2))) if m else (None, None)

FUSS = r"(?:Stand)?[Ff]u(?:ß|ss)"
def leuchte_masse(p):
    """Stehleuchten: Grundfläche = Standfuß, Leuchtenkopf/Ausleger für die 3D-Darstellung."""
    t = p.get("masseText", "")
    fd = _erst(t, FUSS + r"-?\s*Durchmesser", r"Durchmesser (?:des )?" + FUSS, FUSS + r"\s*Ø", r"Bodenplatte\s*:?\s*Ø", r"Durchmesser Bodenplatte")
    fb, ft = _paar(t, r"\b" + FUSS)
    fb = fb or _erst(t, FUSS + r"-?[Bb]reite", r"Breite (?:Leuchten)?" + FUSS.replace("(?:Stand)?", "(?:Stand|Leuchten)?"))
    ft = ft or _erst(t, FUSS + r"-?[Tt]iefe", r"Tiefe (?:Leuchten)?" + FUSS.replace("(?:Stand)?", "(?:Stand|Leuchten)?"))
    h = _erst(t, r"Gesamthöhe", r"Höhe der Leuchte", r"Höhe Lampe", r"Höhe")
    kl, kb = _paar(t, r"(?:Leuchten)?[Kk]opf")
    kd = _erst(t, r"Leuchtenkopf-?\s*Durchmesser", r"Durchmesser Leuchtenkopf", r"Durchmesser Kopf", r"Lampenschirm\s*:?\s*Ø", r"Durchmesser Schirm")
    kl = kl or _erst(t, r"Leuchtenkopf-?\s*Länge", r"Tiefe Leuchtenkopf", r"Ausleger(?:-|\s)Länge", r"Ausladung")
    kb = kb or _erst(t, r"Leuchtenkopf-?\s*Breite", r"Breite Leuchtenkopf", r"Ausleger(?:-|\s)Breite")
    if fd: fb = ft = fd
    quelle = "Herstellerangabe"
    if not fb:
        fb = ft = 400; quelle = "Standfuß geschätzt (im Shop nicht angegeben)"
    ft = ft or fb
    p.update({"b": fb, "t": ft, "bMin": fb, "bMax": fb, "tMin": ft, "tMax": ft, "masseQuelle": quelle})
    if h and h >= 800: p["h"] = h
    p["rundKopf"] = bool(kd) and not kl
    if kd and not kl: kl = kb = kd
    p["kopfL"] = kl if kl and kl >= 80 else None
    p["kopfB"] = kb if kb and kb >= 30 else None

def nachbearbeiten(p):
    """Plausibilisierung nach Form"""
    if p["form"] == "floorlamp":
        leuchte_masse(p); return p
    if re.match(r"(Sideboard|Schrank|Regal)", p["name"]) and p["form"] in ("cornerdesk", "desk", "table"):
        p["form"] = "cabinet"; p["typ"] = "Sideboard"; p["gruppe"] = "Schränke & Container"
    if p["form"] == "cornerdesk" and p["t"] < 1000:
        p["t"] = 1200; p["tMax"] = max(p["tMax"], 1200); p["tMin"] = min(p["tMin"], 1200)
        p["masseQuelle"] = "Gesamttiefe geschätzt (Shop nennt nur Tiefe der Basisplatte)"
    return p

def neu_parsen():
    """Maße aus vorhandenem katalog.json neu auswerten und Vorschaubilder ergänzen (nur Kategorieseiten)."""
    ziel = Path(__file__).resolve().parent.parent / "data" / "katalog.json"
    k = json.loads(ziel.read_text())
    std = {typ: d for _, _, typ, _, d in KATEGORIEN}
    bilder = {}
    for pfad, *_ in KATEGORIEN:
        bilder.update({u: b for u, b in listen_bilder(holen(BASE + pfad + "?n=48")).items() if b})
        time.sleep(0.6)
    for p in k["produkte"]:
        p.update(masse_parsen(p.get("masseText", ""), p["name"], std.get(p["typ"], (1000, 600, 750))))
        if bilder.get(p["url"]): p["bild"] = bilder[p["url"]]
        nachbearbeiten(p)
    ziel.write_text(json.dumps(k, ensure_ascii=False, indent=1))
    print("neu ausgewertet:", len(k["produkte"]), file=sys.stderr)

def kategorie_nachladen(pfade):
    """Nur bestimmte Kategorien (alle Produkte) abrufen und in katalog.json einfügen/ersetzen."""
    ziel = Path(__file__).resolve().parent.parent / "data" / "katalog.json"
    k = json.loads(ziel.read_text())
    for pfad, gruppe, typ, form, std in [x for x in KATEGORIEN if x[0] in pfade]:
        vorschau = listen_bilder(holen(BASE + pfad + "?n=48"))
        k["produkte"] = [p for p in k["produkte"] if p["typ"] != typ]
        for url, bild in vorschau.items():
            time.sleep(0.6)
            d = detail(url, std)
            if not d: continue
            if bild: d["bild"] = bild
            m = re.search(r"/(\d+)/[^/]+$", url)
            d.update({"id": m.group(1) if m else url, "gruppe": gruppe, "typ": typ, "form": form})
            k["produkte"].append(nachbearbeiten(d))
            print(f"  {d['b']}x{d['t']}x{d['h']} Kopf {d.get('kopfL')}x{d.get('kopfB')} {d['name'][:60]}", file=sys.stderr)
    ziel.write_text(json.dumps(k, ensure_ascii=False, indent=1))

def main():
    katalog, gesehen = [], set()
    for pfad, gruppe, typ, form, std in KATEGORIEN:
        print(f"{gruppe} / {typ}", file=sys.stderr)
        h = holen(BASE + pfad + "?n=48")
        vorschau = listen_bilder(h)
        links = list(vorschau)
        for url in links[:PRO_KATEGORIE]:
            if url in gesehen: continue
            gesehen.add(url); time.sleep(0.6)
            d = detail(url, std)
            if not d: continue
            if vorschau.get(url): d["bild"] = vorschau[url]
            d.update({"id": re.search(r"/(\d+)/[^/]+$", url).group(1) if re.search(r"/(\d+)/[^/]+$", url) else str(len(katalog)),
                      "gruppe": gruppe, "typ": typ, "form": form})
            katalog.append(nachbearbeiten(d))
            print(f"  {d['b']}x{d['t']}x{d['h']}  {d['name'][:70]}", file=sys.stderr)
        time.sleep(0.6)
    ziel = Path(__file__).resolve().parent.parent / "data" / "katalog.json"
    ziel.write_text(json.dumps({"stand": time.strftime("%Y-%m-%d"), "quelle": BASE, "produkte": katalog}, ensure_ascii=False, indent=1))
    print(f"{len(katalog)} Produkte -> {ziel}", file=sys.stderr)

if __name__ == "__main__":
    if "--neu-parsen" in sys.argv: neu_parsen()
    elif "--kategorie" in sys.argv: kategorie_nachladen(sys.argv[sys.argv.index("--kategorie") + 1:])
    else: main()
