/**
 * Cupra-Ziel — Apps Script (Web-Dienst)
 * Version 0.9.0 (30.12.2026)
 *
 * Nimmt einen geteilten Google-Maps-Link (oder Text mit Link) entgegen, löst ihn auf
 * und liefert Name, Koordinaten und eine Adresse, die in die Suche der myCupra-App passt.
 *
 * Aufrufe (doGet, Antwort immer JSON):
 *   ?link=<Maps-Link oder geteilter Text>   → { ok, version, name, lat, lon, adresse, varianten[], abstandM, … }
 *   ?test=1                                 → Diagnose mit den Testlinks aus TESTLINKS
 *   ?version=1                              → { ok, version }
 * doPost (Text-Körper mit JSON, braucht den Schlüssel aus einrichten()):
 *   { aktion: 'pruefen' | 'liste' | 'speichern' | 'loeschen', schluessel, fav?, id? }
 *   { aktion: 'webhookSetzen', schluessel, webhook }   (leer = entfernen)
 *   { aktion: 'senden', schluessel, ziel }             (ruft den MacroDroid-Webhook auf)
 *   { aktion: 'stationen' | 'stationNeu' | 'stationAendern' | 'stationLoeschen', schluessel, id?, werte?, trotzdem? }
 *                                                      (Google Sheet „Ladestationen" für die App Bornfahrt)
 *
 * Link auflösen braucht keinen Schlüssel (nur öffentliche Kartendaten). Favoriten (Adressen, z. B.
 * Familie) liegen im Google Sheet „Cupra-Ziel Favoriten" und gehen nur mit dem Schlüssel – das Repo
 * und damit die Web-App-Adresse sind öffentlich. Schlüssel und Sheet-ID stehen in den Script
 * Properties (SCHLUESSEL, FAVORITEN_SHEET_ID), angelegt von einrichten() im Editor.
 * Die MacroDroid-Webhook-Adresse (mit Geräte-ID) liegt ebenfalls nur in den Script Properties (WEBHOOK),
 * nicht auf dem Handy und nie im Repo.
 *
 * Versionen:
 *   0.1.0  erste Fassung: Link auflösen (aus ladeplanung übernommen), Rückwärts-Geokodierung,
 *          Diagnose ?test=1 und Editor-Funktion testeLinks()
 *   0.2.0  Links ohne Koordinaten (Suchtext q=…, Plus Code, nur Name) werden über den Geocoder
 *          gesucht; Plus Codes werden in eine Straßenadresse umgewandelt (myCupra kennt keine
 *          Plus Codes); Fehler enthalten die aufgelöste URL (Testlink 3 vom 19.10.2026)
 *   0.3.0  Favoriten im Google Sheet: einrichten() legt Sheet + Schlüssel an, doPost mit
 *          pruefen/liste/speichern/loeschen (Christof 19.10.2026: „b in google sheets")
 *   0.4.0  MacroDroid-Webhook in den Script Properties (Christof 4.11.2026: auf dem Handy ging die Adresse
 *          verloren): Aktionen webhookSetzen und senden; pruefen/liste melden, ob ein Webhook hinterlegt ist
 *   0.5.0  Orte ohne Koordinaten im Link (Haltestellen/Stadtteile: /maps/place/Beaulieu/data=!1s0x…, 9.12.2026
 *          „Beaulieu Lausanne" kam als England heraus): 1. Koordinaten von der Orts-Seite lesen
 *          (quelle „Koordinaten von der Orts-Seite"), 2. sonst Namenssuche mit Vorliebe Schweiz (Region ch),
 *          Antwort enthält nurName (true = nur über den Namen gesucht) und land
 *   0.5.1  Orts-Seite liefert ohne Standort die Standard-Kartenmitte der USA (37.0625,-95.677068 → „Beaulieu,
 *          Coffeyville KS"): nur noch die exakte Ortsposition (!3d!4d) von der Seite, Standard-Mitte verworfen;
 *          Namenssuche mit Region ch UND Suchgebiet Schweiz (setBounds, stärker als die Region allein)
 *   0.6.0  Standort aus der Orts-Kennung im Link (!1s0x478c2e263167c06d:0x…): der erste Teil ist eine S2-Zell-ID
 *          (Ebene 30, Face 2 = nördlich von ca. 45°) und wird offline in Breite/Länge umgerechnet
 *          (Beaulieu → 46.5281, 6.6236 = Lausanne; Namenssuche lieferte England, USA, Genf). Die Orts-Seite
 *          wird nicht mehr abgefragt (lieferte ohne Standort die Mitte der USA)
 *   0.7.0  Ladestationen lesen und ändern (Christof 29.12.2026: „alles in sheets lassen aber App soll darauf vollen
 *          Zugriff haben auch modifizieren"). Eine am PC angelegte Zeile nur mit Maps-Link wird beim Lesen ergänzt
 *   0.7.1  Bestand geprüft und vervollständigt (kW, Anzahl, 50/75/ab 100 kW, Adressen statt Plus Codes), einmalig
 *   0.8.0  Neue Stationsliste in eigenem Tab „Stationen", einmalig aus „Ladepunkte" (Christof 30.12.2026:
 *          „Neuen Tab anlegen")
 *   0.9.0  Spalte „Lader je kW" (z. B. „8×400, 2×50"), einmalig gefüllt (Christof 30.12.2026: „nachsehen und
 *          eintragen in tabelle. ist wichtig"); Lesen und Schreiben als Feld `lader` [[kW, Anzahl], …]
 */
const VERSION = '0.9.0';
const WEBHOOK_MUSTER = /^https:\/\/trigger\.macrodroid\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_-]+$/;
const ZIEL_MAX = 300;
const FAV_SPALTEN = ['id', 'Name', 'Adresse', 'Lat', 'Lon', 'Reihenfolge', 'Angelegt'];

/** Christofs Beispiel-Links vom 18.10.2026 (Hemer u. a.) für die Diagnose. */
const TESTLINKS = [
  'https://maps.app.goo.gl/53h3puNCPWGw6KsGA',
  'https://maps.app.goo.gl/i5bzsVVas1MLkhnMA',
  'https://maps.app.goo.gl/tnxVCVgAGfAzY39AA',
];

// ---------------------------------------------------------------------------
// Web-Zugriff
// ---------------------------------------------------------------------------

function doGet(e) {
  const p = (e && e.parameter) || {};
  let antwort;
  try {
    if (p.test) {
      antwort = { ok: true, version: VERSION, test: TESTLINKS.map(function (l) { return sicherAufloesen_(l); }) };
    } else if (p.link) {
      antwort = zielAusText_(p.link);
    } else {
      antwort = { ok: true, version: VERSION, hinweis: 'Parameter link=<Google-Maps-Link> fehlt' };
    }
  } catch (fehler) {
    antwort = { ok: false, version: VERSION, fehler: String(fehler && fehler.message || fehler) };
  }
  return ContentService.createTextOutput(JSON.stringify(antwort)).setMimeType(ContentService.MimeType.JSON);
}

/** Für den Editor: einmal ausführen → Google fragt nach den Berechtigungen, Ergebnis im Log. */
function testeLinks() {
  TESTLINKS.forEach(function (l) {
    Logger.log(JSON.stringify(sicherAufloesen_(l), null, 2));
  });
}

function sicherAufloesen_(link) {
  try { return zielAusText_(link); }
  catch (fehler) { return { ok: false, link: link, fehler: String(fehler && fehler.message || fehler) }; }
}

// ---------------------------------------------------------------------------
// Hauptablauf
// ---------------------------------------------------------------------------

/**
 * Text aus dem Teilen-Menü → Ziel.
 * Google Maps teilt je nach Ort „Name\nAdresse\nhttps://maps.app.goo.gl/…" oder nur den Link.
 */
function zielAusText_(text) {
  const link = linkAusText_(text);
  if (!link) throw new Error('Kein Google-Maps-Link gefunden');

  let aufgeloest = '';
  const ergebnis = {
    ok: true,
    version: VERSION,
    link: link,
    aufgeloest: '',
    name: '',
    lat: null,
    lon: null,
    adresse: '',
    abstandM: null,
    genauigkeit: '',
    quelle: '',
    nurName: false,
    land: '',
    varianten: [],
  };
  try {
    aufgeloest = folgeWeiterleitungen_(link);
    ergebnis.aufgeloest = aufgeloest;
    const info = werteMapsUrlAus_(aufgeloest);
    ergebnis.name = info.name || '';
    ergebnis.lat = info.lat;
    ergebnis.lon = info.lon;
    ergebnis.quelle = info.lat !== null ? 'Koordinaten im Link' : '';

    // Ohne Koordinaten und ohne Adresse (Haltestelle, Stadtteil: /maps/place/<Name>/data=!1s0x…:0x…): die Orts-Kennung
    // enthält die Position (S2-Zelle) – genauer als jede Namenssuche über die ganze Welt
    if (info.lat === null && !info.adresse && !info.suche) {
      const kennung = koordinatenAusKennung_(aufgeloest);
      if (kennung) {
        ergebnis.lat = kennung.lat; ergebnis.lon = kennung.lon;
        ergebnis.quelle = 'Standort-Kennung im Link';
      }
    }

    // Ohne Koordinaten: Adresse, Suchtext (q=…) oder Name über den Geocoder suchen
    if (ergebnis.lat === null) {
      const suche = info.adresse || info.suche || info.name;
      if (suche) {
        // Reiner Name (kein Plus Code, keine Adresse) ist weltweit mehrdeutig → Schweiz bevorzugen
        const nurName = !info.adresse && !istPlusCode_(suche);
        const vor = geokodiere_(suche, nurName ? 'ch' : '');
        if (vor) {
          ergebnis.lat = vor.lat; ergebnis.lon = vor.lon;
          ergebnis.quelle = 'gesucht: ' + suche;
          ergebnis.nurName = nurName;
        }
        // Eine echte Adresse behalten; Plus Codes kennt myCupra nicht → später Straßenadresse suchen
        if (info.adresse && !istPlusCode_(info.adresse)) ergebnis.adresse = info.adresse;
        if (!ergebnis.name && info.suche && !istPlusCode_(info.suche)) ergebnis.name = info.suche;
      }
    }

    // Mit Koordinaten: nächste Adresse suchen
    if (ergebnis.lat !== null && !ergebnis.adresse) {
      const rueck = rueckwaerts_(ergebnis.lat, ergebnis.lon);
      if (rueck) {
        ergebnis.adresse = rueck.adresse;
        ergebnis.abstandM = Math.round(haversineM_(ergebnis.lat, ergebnis.lon, rueck.lat, rueck.lon));
        ergebnis.genauigkeit = rueck.genauigkeit;
        ergebnis.ort = rueck.ort;
        ergebnis.land = rueck.land;
      }
    }
  } catch (fehler) {
    return { ok: false, version: VERSION, link: link, aufgeloest: aufgeloest, fehler: String(fehler && fehler.message || fehler) };
  }

  ergebnis.varianten = varianten_(ergebnis);
  if (!ergebnis.varianten.length) {
    return { ok: false, version: VERSION, link: link, aufgeloest: aufgeloest, fehler: 'Keine Adresse gefunden' };
  }
  return ergebnis;
}

/** Plus Code wie „9QPH+FCP" oder „9QPH+FCP Hemer". */
function istPlusCode_(text) {
  return /(^|\s)[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(\s|,|$)/i.test(String(text || ''));
}

/** Suchtexte für myCupra, beste zuerst. Welche myCupra annimmt, klärt der Handy-Test. */
function varianten_(z) {
  const liste = [];
  const dazu = function (art, text) {
    text = String(text || '').trim();
    if (text && !liste.some(function (v) { return v.text === text; })) liste.push({ art: art, text: text });
  };
  dazu('Adresse', ohneLand_(z.adresse));
  if (z.name && z.ort && !/^\d/.test(z.name) && z.name.indexOf(z.ort) < 0) dazu('Name + Ort', z.name + ', ' + z.ort);
  dazu('Adresse mit Land', z.adresse);
  if (z.lat !== null) dazu('Koordinaten', z.lat.toFixed(6) + ', ' + z.lon.toFixed(6));
  return liste;
}

function ohneLand_(adresse) {
  return String(adresse || '').replace(/,\s*(Deutschland|Schweiz|Suisse|Svizzera|Frankreich|France|Italien|Italia|Österreich|Germany|Switzerland)$/i, '');
}

// ---------------------------------------------------------------------------
// Link erkennen und auflösen (aus ladeplanung v0.23.0 übernommen)
// ---------------------------------------------------------------------------

function istMapsLink_(text) {
  return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i.test(text);
}

/** Erster Maps-Link in einem geteilten Text. */
function linkAusText_(text) {
  const kandidaten = String(text || '').match(/https?:\/\/[^\s"'<>]+/g) || [];
  for (let i = 0; i < kandidaten.length; i++) {
    if (istMapsLink_(kandidaten[i])) return kandidaten[i];
  }
  return '';
}

/**
 * Folgt Weiterleitungen einzeln (followRedirects: false) bis zu einer Maps-URL mit Inhalt.
 * Eine Zustimmungsseite von Google wird über ihren continue-Parameter übersprungen.
 */
function folgeWeiterleitungen_(url) {
  let aktuell = url;
  for (let schritt = 0; schritt < 6; schritt++) {
    if (/consent\.google\./.test(aktuell)) {
      const weiter = aktuell.match(/[?&]continue=([^&]+)/);
      if (!weiter) throw new Error('Google-Zustimmungsseite ohne Weiterleitung');
      aktuell = decodeURIComponent(weiter[1]);
      continue;
    }
    if (/\/maps\/(place|dir|search)\//.test(aktuell) || /!3d-?\d/.test(aktuell) || /[?&](q|query)=/.test(aktuell)) return aktuell;

    const antwort = UrlFetchApp.fetch(aktuell, { followRedirects: false, muteHttpExceptions: true });
    const code = antwort.getResponseCode();
    if (code < 300 || code >= 400) return aktuell;
    const kopf = antwort.getAllHeaders();
    const ziel = kopf.Location || kopf.location;
    if (!ziel) return aktuell;
    aktuell = Array.isArray(ziel) ? ziel[0] : ziel;
  }
  return aktuell;
}

/**
 * Position aus der Orts-Kennung einer Maps-URL: „!1s0x478c2e263167c06d:0xd0fe…" (oder ftid=0x…). Der erste Teil ist die
 * S2-Zell-ID des Ortes (Ebene 30 = Blatt, ca. 1 cm). Gibt { lat, lon } oder null (keine Kennung / kein Blatt / ungültig).
 */
function koordinatenAusKennung_(url) {
  const m = String(url).match(/(?:!1s|ftid=)(0x[0-9a-f]{1,16}):0x[0-9a-f]+/i);
  if (!m) return null;
  return s2ZelleZuPunkt_(m[1]);
}

/**
 * S2-Zell-ID (Hex) → Mittelpunkt { lat, lon }; nur Blattzellen (niedrigstes gesetztes Bit = Bit 0).
 * Ohne BigInt (Apps Script lehnt Literale wie 1n beim Hochladen ab): 64 Bit als zwei 32-Bit-Hälften.
 */
function s2ZelleZuPunkt_(hex) {
  const m = String(hex).match(/^0x([0-9a-f]{1,16})$/i);
  if (!m) return null;
  const voll = ('0000000000000000' + m[1]).slice(-16);
  const hoch = parseInt(voll.slice(0, 8), 16), tief = parseInt(voll.slice(8), 16);
  if ((tief & 1) === 0) return null;
  const flaeche = hoch >>> 29;
  if (flaeche > 5) return null;
  const bit = function (n) { return n >= 32 ? (hoch >>> (n - 32)) & 1 : (tief >>> n) & 1; };
  const posZuIj = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]];
  const posZuAusrichtung = [1, 0, 0, 3];
  let ausrichtung = flaeche & 1, i = 0, j = 0;
  for (let ebene = 1; ebene <= 30; ebene++) {
    const schritt = 2 * (30 - ebene) + 1;
    const pos = (bit(schritt + 1) << 1) | bit(schritt);
    const ij = posZuIj[ausrichtung][pos];
    i = i * 2 + (ij >> 1); j = j * 2 + (ij & 1);
    ausrichtung ^= posZuAusrichtung[pos];
  }
  const nachUv = function (s) { return s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) * (1 - s)) / 3; };
  const u = nachUv((i + 0.5) / 1073741824), v = nachUv((j + 0.5) / 1073741824);
  const xyz = [[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]][flaeche];
  const lat = Math.atan2(xyz[2], Math.hypot(xyz[0], xyz[1])) * 180 / Math.PI;
  const lon = Math.atan2(xyz[1], xyz[0]) * 180 / Math.PI;
  if (!isFinite(lat) || !isFinite(lon)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}

/**
 * Liest Name und Koordinaten aus einer aufgelösten Maps-URL.
 * Vorrang: !3d<lat>!4d<lon> (exakter Ort), dann /maps/search/lat,lon, dann q=/query=, dann @lat,lon.
 * Ergebnis { name, lat, lon, adresse? }; lat/lon null, wenn nichts gefunden wurde.
 */
function werteMapsUrlAus_(url) {
  const u = String(url);
  let name = '';
  const mName = u.match(/\/maps\/place\/([^\/@?]+)/);
  if (mName) {
    try { name = decodeURIComponent(mName[1].replace(/\+/g, ' ')).trim(); } catch (e) { name = ''; }
  }
  // Abgelegte Markierung: Name ist nur eine Koordinate (51°23'10.4"N 7°46'42.9"E) → kein Name
  if (/^\d+°/.test(name) || /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(name)) name = '';

  const paare = [];
  const muster = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g;
  let treffer;
  while ((treffer = muster.exec(u)) !== null) paare.push(treffer);
  if (paare.length > 0) {
    const letztes = paare[paare.length - 1];
    return { name: name, lat: Number(letztes[1]), lon: Number(letztes[2]) };
  }

  const ersatz = u.match(/\/maps\/search\/(-?\d+\.\d+)(?:,|%2C)\s*(?:\+|%20)?(-?\d+\.\d+)/i)
    || u.match(/[?&](?:q|query)=(-?\d+\.\d+)(?:,|%2C)\s*(?:\+|%20)?(-?\d+\.\d+)/i)
    || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (ersatz) return { name: name, lat: Number(ersatz[1]), lon: Number(ersatz[2]) };

  // Suchtext statt Koordinaten: ?q=9QPH%2BFCP+Hemer oder ?q=Bahnhof+Morges
  const mSuche = u.match(/[?&](?:q|query)=([^&#]+)/i);
  if (mSuche) {
    let suche = '';
    try { suche = decodeURIComponent(mSuche[1].replace(/\+/g, ' ')).trim(); } catch (e) { suche = ''; }
    if (suche) return { name: name, lat: null, lon: null, suche: suche };
  }

  // Neueres Teilen-Format ohne Koordinaten: „Name, Straße Nr, PLZ Ort, Land"
  const teile = name.split(',');
  if (teile.length >= 2 && /\d/.test(name)) {
    const ersterIstAdresse = /\d/.test(teile[0]);
    return {
      name: ersterIstAdresse ? '' : teile[0].trim(),
      lat: null, lon: null,
      adresse: ersterIstAdresse ? name : teile.slice(1).join(',').trim(),
    };
  }
  return { name: name, lat: null, lon: null };
}

// ---------------------------------------------------------------------------
// Geokodierung (eingebauter Maps-Dienst, kein API-Schlüssel)
// ---------------------------------------------------------------------------

/** Nächste Adresse zu einem Punkt. Bevorzugt Ergebnisse mit Hausnummer bzw. Straße. */
function rueckwaerts_(lat, lon) {
  const antwort = Maps.newGeocoder().setLanguage('de').reverseGeocode(lat, lon);
  if (antwort.status !== 'OK' || !antwort.results || !antwort.results.length) return null;
  const bevorzugt = ['street_address', 'premise', 'subpremise', 'route', 'establishment', 'point_of_interest'];
  let bestes = null;
  for (let i = 0; i < bevorzugt.length && !bestes; i++) {
    bestes = antwort.results.find(function (r) { return r.types.indexOf(bevorzugt[i]) >= 0; }) || null;
  }
  bestes = bestes || antwort.results[0];
  return {
    adresse: bestes.formatted_address,
    lat: bestes.geometry.location.lat,
    lon: bestes.geometry.location.lng,
    genauigkeit: bestes.geometry.location_type,
    ort: ortAus_(bestes),
    land: landAus_(bestes),
  };
}

/** region: Länderkürzel (z. B. 'ch') als Vorliebe bei mehrdeutigen Namen, leer = weltweit. */
function geokodiere_(adresse, region) {
  const geocoder = Maps.newGeocoder().setLanguage('de');
  if (region) geocoder.setRegion(region);
  // Schweiz als Suchgebiet (Vorliebe, kein Verbot): „Beaulieu" → Lausanne statt England/USA
  if (region === 'ch') geocoder.setBounds(45.8, 5.9, 47.9, 10.6);
  const antwort = geocoder.geocode(adresse);
  const erstes = antwort.status === 'OK' && antwort.results && antwort.results[0];
  if (!erstes) return null;
  return { lat: erstes.geometry.location.lat, lon: erstes.geometry.location.lng };
}

function landAus_(ergebnis) {
  const teil = (ergebnis.address_components || []).find(function (c) { return c.types.indexOf('country') >= 0; });
  return teil ? teil.long_name : '';
}

function ortAus_(ergebnis) {
  const teil = (ergebnis.address_components || []).find(function (c) {
    return c.types.indexOf('locality') >= 0 || c.types.indexOf('postal_town') >= 0;
  });
  return teil ? teil.long_name : '';
}

function haversineM_(lat1, lon1, lat2, lon2) {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * r * Math.asin(Math.sqrt(a));
}


// ---------------------------------------------------------------------------
// Favoriten (Google Sheet, nur mit Schlüssel)
// ---------------------------------------------------------------------------

/**
 * Einmal im Editor ausführen: legt das Sheet „Cupra-Ziel Favoriten" und den Schlüssel an (falls noch
 * nicht vorhanden) und schreibt beides ins Log. Den Schlüssel in der App unter Einstellungen eintragen.
 */
function einrichten() {
  const eig = PropertiesService.getScriptProperties();
  let id = eig.getProperty('FAVORITEN_SHEET_ID');
  let datei = null;
  if (id) { try { datei = SpreadsheetApp.openById(id); } catch (e) { datei = null; } }
  if (!datei) {
    datei = SpreadsheetApp.create('Cupra-Ziel Favoriten');
    id = datei.getId();
    eig.setProperty('FAVORITEN_SHEET_ID', id);
  }
  favBlatt_(datei);
  let schluessel = eig.getProperty('SCHLUESSEL');
  if (!schluessel) {
    schluessel = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    eig.setProperty('SCHLUESSEL', schluessel);
  }
  Logger.log('Sheet: ' + datei.getUrl());
  Logger.log('Schlüssel für die App (Einstellungen): ' + schluessel);
  return { sheet: datei.getUrl(), schluessel: schluessel };
}

function doPost(e) {
  let antwort;
  try {
    const anfrage = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    antwort = favoritenAktion_(anfrage);
  } catch (fehler) {
    antwort = { ok: false, version: VERSION, fehler: String(fehler && fehler.message || fehler) };
  }
  return ContentService.createTextOutput(JSON.stringify(antwort)).setMimeType(ContentService.MimeType.JSON);
}

function favoritenAktion_(anfrage) {
  const eig = PropertiesService.getScriptProperties();
  const soll = eig.getProperty('SCHLUESSEL');
  if (!soll) return { ok: false, version: VERSION, fehler: 'Favoriten noch nicht eingerichtet (im Editor einrichten() ausführen)' };
  if (String(anfrage.schluessel || '') !== soll) return { ok: false, version: VERSION, fehler: 'Schlüssel falsch' };

  const aktion = anfrage.aktion;
  const webhook = eig.getProperty('WEBHOOK') || '';
  if (aktion === 'pruefen') return { ok: true, version: VERSION, webhook: !!webhook };
  if (aktion === 'webhookSetzen') return webhookSetzen_(eig, anfrage.webhook);
  if (aktion === 'senden') return senden_(webhook, anfrage.ziel);

  const sperre = LockService.getScriptLock();
  sperre.waitLock(10000);
  try {
    if (/^station/.test(String(aktion))) return stationenAktion_(aktion, anfrage);
    const blatt = favBlatt_(SpreadsheetApp.openById(eig.getProperty('FAVORITEN_SHEET_ID')));
    if (aktion === 'liste') return { ok: true, version: VERSION, webhook: !!webhook, favoriten: favoritenLesen_(blatt) };
    if (aktion === 'speichern') {
      const fav = favSpeichern_(blatt, anfrage.fav || {});
      return { ok: true, version: VERSION, fav: fav, favoriten: favoritenLesen_(blatt) };
    }
    if (aktion === 'loeschen') {
      favLoeschen_(blatt, String(anfrage.id || ''));
      return { ok: true, version: VERSION, favoriten: favoritenLesen_(blatt) };
    }
    return { ok: false, version: VERSION, fehler: 'Unbekannte Aktion: ' + aktion };
  } finally {
    sperre.releaseLock();
  }
}

/** Webhook-Adresse speichern (leer = entfernen). Nur das erwartete MacroDroid-Format. */
function webhookSetzen_(eig, adresse) {
  const w = String(adresse || '').trim().replace(/\?.*$/, '').replace(/\/+$/, '');
  if (!w) { eig.deleteProperty('WEBHOOK'); return { ok: true, version: VERSION, webhook: false }; }
  if (!WEBHOOK_MUSTER.test(w)) return { ok: false, version: VERSION, fehler: 'Sieht nicht aus wie https://trigger.macrodroid.com/<Geräte-ID>/cupra' };
  eig.setProperty('WEBHOOK', w);
  return { ok: true, version: VERSION, webhook: true };
}

/** Ziel an MacroDroid schicken: GET <Webhook>?ziel=<Text>, wie vorher die App im Browser. */
function senden_(webhook, ziel) {
  if (!webhook) return { ok: false, version: VERSION, fehler: 'Kein Webhook hinterlegt', webhook: false };
  const text = String(ziel || '').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, version: VERSION, fehler: 'Ziel fehlt' };
  if (text.length > ZIEL_MAX) return { ok: false, version: VERSION, fehler: 'Ziel zu lang' };
  const antwort = UrlFetchApp.fetch(webhook + '?ziel=' + encodeURIComponent(text), { muteHttpExceptions: true, followRedirects: false });
  const status = antwort.getResponseCode();
  if (status >= 400) return { ok: false, version: VERSION, fehler: 'MacroDroid antwortet mit Status ' + status, status: status };
  return { ok: true, version: VERSION, gesendet: true, status: status };
}

/** Blatt „Favoriten" mit Kopfzeile (legt es bei Bedarf an). */
function favBlatt_(datei) {
  let blatt = datei.getSheetByName('Favoriten');
  if (!blatt) {
    const erstes = datei.getSheets()[0];
    if (erstes && erstes.getLastRow() === 0) { erstes.setName('Favoriten'); blatt = erstes; }
    else blatt = datei.insertSheet('Favoriten');
  }
  if (blatt.getLastRow() === 0) {
    blatt.appendRow(FAV_SPALTEN);
    blatt.setFrozenRows(1);
  }
  return blatt;
}

/** Zeilen → [{ id, name, adresse, lat, lon, reihenfolge }], sortiert nach Reihenfolge, dann Name. */
function favoritenLesen_(blatt) {
  const werte = blatt.getDataRange().getValues();
  const kopf = werte[0] || [];
  const sp = function (n) { return kopf.indexOf(n); };
  const liste = [];
  for (let i = 1; i < werte.length; i++) {
    const z = werte[i];
    const adresse = String(z[sp('Adresse')] || '').trim();
    if (!adresse) continue;
    const lat = Number(z[sp('Lat')]), lon = Number(z[sp('Lon')]);
    liste.push({
      id: String(z[sp('id')] || ('z' + (i + 1))),
      name: String(z[sp('Name')] || '').trim() || adresse,
      adresse: adresse,
      lat: isFinite(lat) && z[sp('Lat')] !== '' ? lat : null,
      lon: isFinite(lon) && z[sp('Lon')] !== '' ? lon : null,
      reihenfolge: z[sp('Reihenfolge')] === '' || !isFinite(Number(z[sp('Reihenfolge')])) ? 999 : Number(z[sp('Reihenfolge')]),
    });
  }
  liste.sort(function (a, b) { return a.reihenfolge - b.reihenfolge || a.name.localeCompare(b.name, 'de'); });
  return liste;
}

/** Neuer Favorit oder Änderung (gleiche id). Gibt den gespeicherten Favoriten zurück. */
function favSpeichern_(blatt, fav) {
  const name = alsText_(fav.name);
  const adresse = alsText_(fav.adresse);
  if (!adresse) throw new Error('Adresse fehlt');
  const werte = blatt.getDataRange().getValues();
  const kopf = werte[0];
  const sp = function (n) { return kopf.indexOf(n); };
  const lat = fav.lat === null || fav.lat === undefined || fav.lat === '' ? '' : Number(fav.lat);
  const lon = fav.lon === null || fav.lon === undefined || fav.lon === '' ? '' : Number(fav.lon);

  for (let i = 1; i < werte.length; i++) {
    if (fav.id && String(werte[i][sp('id')]) === String(fav.id)) {
      const zeile = werte[i].slice();
      zeile[sp('Name')] = name || adresse;
      zeile[sp('Adresse')] = adresse;
      if (lat !== '') zeile[sp('Lat')] = lat;
      if (lon !== '') zeile[sp('Lon')] = lon;
      if (fav.reihenfolge !== undefined && fav.reihenfolge !== null && fav.reihenfolge !== '') zeile[sp('Reihenfolge')] = Number(fav.reihenfolge);
      blatt.getRange(i + 1, 1, 1, zeile.length).setValues([zeile]);
      return { id: String(fav.id), name: name || adresse, adresse: adresse };
    }
  }
  let hoechste = 0;
  for (let i = 1; i < werte.length; i++) hoechste = Math.max(hoechste, Number(werte[i][sp('Reihenfolge')]) || 0);
  const id = 'f' + Date.now().toString(36);
  const neu = [];
  neu[sp('id')] = id;
  neu[sp('Name')] = name || adresse;
  neu[sp('Adresse')] = adresse;
  neu[sp('Lat')] = lat;
  neu[sp('Lon')] = lon;
  neu[sp('Reihenfolge')] = hoechste + 1;
  neu[sp('Angelegt')] = new Date();
  for (let k = 0; k < kopf.length; k++) if (neu[k] === undefined) neu[k] = '';
  blatt.appendRow(neu);
  return { id: id, name: name || adresse, adresse: adresse };
}

function favLoeschen_(blatt, id) {
  const werte = blatt.getDataRange().getValues();
  const sp = werte[0].indexOf('id');
  for (let i = werte.length - 1; i >= 1; i--) {
    if (String(werte[i][sp]) === id) { blatt.deleteRow(i + 1); return true; }
  }
  throw new Error('Favorit nicht gefunden');
}

/** Text fürs Sheet: gekürzt, Formel-Zeichen am Anfang entschärft. */
function alsText_(wert) {
  let t = String(wert === undefined || wert === null ? '' : wert).replace(/\s+/g, ' ').trim().slice(0, 200);
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}

// ---------------------------------------------------------------------------
// Ladestationen (Google Sheet der Ladeplanung, Blatt „Stationen") für die App Bornfahrt. Gelesen und geschrieben
// wird nach Spaltennamen und immer nur die einzelne Zelle: Christof kann gleichzeitig am PC im Blatt arbeiten.
// ---------------------------------------------------------------------------

/** Steht auch öffentlich in obitusde/ladeplanung; der Zugriff bleibt an Christofs Konto gebunden. */
const STATIONEN_SHEET_ID = '1t7mFq1DEODDg_8TQ3rWCGfjkNyJXm0jL5kZSI2AWeaE';
const STATIONEN_ALT = 'Ladepunkte';
const STATIONEN_BLATT = 'Stationen';
const STATIONEN_GELOESCHT = 'Gelöscht';
const LADER_SPALTE = 'Lader je kW';
const STATIONEN_LEISTUNGEN = [['50 kW', 50], ['75 kW', 75], ['ab 100 kW', 100]];
/** So viele neue Zeilen je Aufruf ergänzen (jede braucht einige Sekunden). */
const STATIONEN_ERGAENZEN_MAX = 3;
const STATION_DOPPELT_M = 25;
const STATION_NAHE_M = 300;
const STATION_FEHLER = 'nicht auflösbar';
const STATION_BETREIBER = [
  ['enbw', 'EnBW'], ['ionity', 'Ionity'], ['tesla', 'Tesla'], ['amag', 'AMAG'], ['porsche', 'Porsche'],
  ['fastned', 'Fastned'], ['allego', 'Allego'], ['aral', 'Aral pulse'], ['shell', 'Shell Recharge'],
  ['gofast', 'GOFAST'], ['swisscharge', 'Swisscharge'], ['electra', 'Electra'], ['atlante', 'Atlante'],
  ['free to x', 'Free To X'], ['ewiva', 'Ewiva'], ['be charge', 'Be Charge'], ['e.on', 'E.ON'],
  ['totalenergies', 'TotalEnergies'], ['lidl', 'Lidl'], ['kaufland', 'Kaufland'], ['ewe go', 'EWE Go'], ['migrol', 'Migrol'],
];

// Christofs Auswahl vom 30.12.2026, Strecke für Strecke. Einmalig entsteht daraus der Tab „Stationen" als Kopie von
// „Ladepunkte" (der bleibt als Sicherung und gehört weiter der Ladeplanung-Webseite).
/** Diese Stationen kommen nicht mit. */
const UMZUG_RAUS = ['p001', 'p002', 'p011', 'p012', 'p014', 'p018', 'p025', 'p026', 'p029', 'p030', 'p031', 'p036', 'p037', 'p038', 'p040', 'p042', 'p043', 'p045', 'p047', 'p051', 'p052', 'p059', 'p061', 'p067', 'p069', 'p072', 'p074', 'p075', 'p076', 'p077', 'p078', 'p079', 'p080', 'p081', 'p082', 'p083', 'p084', 'p085', 'p086', 'p087', 'p088', 'p089', 'p090', 'p058', 'p024'];
/** id: [Strecke, km, Notiz bisher, Notiz neu]; die Notiz wird nur ersetzt, wenn sie noch wie bisher lautet. */
const UMZUG_BLEIBT = {
  p022: ['Morges–Neuenrade', 9, 'Coop Restaurant', 'Coop-Restaurant, Kebab, McDo, Einkaufszentrum, Jumbo'],
  p091: ['Morges–Neuenrade', 56, 'Raststätte, Migros Partner', 'Raststätte, Migros Partner, McDo'],
  p006: ['Morges–Neuenrade', 110, 'Migrolino. Graue Lader auch Amag.', 'Migrolino, Migros mit Restaurant, Bistro. Graue Lader auch Amag'],
  p063: ['Morges–Neuenrade', 137, '2 Restaurants, Coop', '2 Restaurants, Café, Coop'],
  p007: ['Morges–Neuenrade', 140],
  p064: ['Morges–Neuenrade', 162, 'Mövenpick Restaurant', 'Mövenpick Restaurant, Aldi, McDo, Subway'],
  p008: ['Morges–Neuenrade', 165, 'Coop Pronto, Aldi, Sitzgelegenheit', 'Coop Pronto, Aldi, Migros Restaurant, Sitzgelegenheit'],
  p005: ['Morges–Neuenrade', 187],
  p041: ['Morges–Neuenrade', 205, 'Raststätte Grenze', 'Raststätte Grenze, McDo, Lidl, Aldi'],
  p093: ['Morges–Neuenrade', 205, 'Aldi, McDo, Lidl. Noch andere Stationen nah', 'Aldi, Lidl, McDo, Grill. Weitere Stationen nah'],
  p019: ['Morges–Neuenrade', 206],
  p092: ['Morges–Neuenrade', 233, 'Aldi. 2x50, 2x150', 'Aldi, Gasthof. 2x50, 2x150'],
  p062: ['Morges–Neuenrade', 288],
  p027: ['Morges–Neuenrade', 369, 'Aldi, Kebab', 'Aldi, Kebab, Bäckerei, Bauhaus'],
  p013: ['Morges–Neuenrade', 393, 'McDo, Grill', 'McDo, Grill, Kaufland, dm'],
  p039: ['Morges–Neuenrade', 435, 'Raststätte. 1x150, 1x75, 1x50 kwh', 'Raststätte, Burger King. 1x150, 1x75, 1x50 kW'],
  p023: ['Morges–Neuenrade', 468],
  p028: ['Morges–Neuenrade', 472, 'McDo, KFC, China Imbiss, US Restaurant', 'McDo, KFC, China Imbiss, US Restaurant, Bäckerei, Baumarkt'],
  p094: ['Morges–Neuenrade', 472, 'McDo', 'McDo, KFC, Pizza Hut, Bäckerei'],
  p017: ['Morges–Neuenrade', 526, 'Lidl, DM, Globus', 'Globus, Lidl, Aldi, dm, Café'],
  p015: ['Morges–Neuenrade', 579, 'Bäckerei, Rewe', 'Bäckerei, Rewe, Aldi, dm'],
  p010: ['Morges–Neuenrade', 626, 'Tankstelle, Pommesbude, Shell', 'Tankstelle, Pommesbude, Shell, Bäckerei'],
  p033: ['Morges–Neuenrade', 648, 'Raststätte', 'Raststätte, Burger King, Nordsee, Café'],
  p016: ['Morges–Neuenrade', 649, 'Raststätte', 'Raststätte, Café'],
  p004: ['Morges–Ingolstadt', 247, 'Nichts', 'Lidl, TopCC, Café, Restaurant'],
  p054: ['Morges–Ingolstadt', 296, 'McDo, Migrolino', 'McDo, Migrolino, Subway, Aldi'],
  p055: ['Morges–Ingolstadt', 302],
  p049: ['Morges–Ingolstadt', 367, 'McDo', 'McDo, Imbiss, Bäckerei'],
  p048: ['Morges–Ingolstadt', 393, 'HOFGUT FARNY', 'Restaurant Hofgut Farny'],
  p050: ['Morges–Ingolstadt', 422, 'Bäckereiy Edeka', 'Bäckerei, Edeka'],
  p060: ['Morges–Ingolstadt', 440, 'McDo', 'McDo, McCafé'],
  p056: ['Morges–Ingolstadt', 530, 'Hornbach, Steakhaus, Burger King (weiter)', 'Steakhaus, Burger King (weiter), Hornbach'],
  p053: ['Morges–Ingolstadt', 534],
  p046: ['Morges–Savona', 143, 'Nichts', 'ein Imbiss'],
  p065: ['Morges–Savona', 163],
  p044: ['Morges–Savona', 236],
  p066: ['Morges–Savona', 477],
  p068: ['Neuenrade–Ingolstadt', 195],
  p071: ['Neuenrade–Ingolstadt', 275],
  p070: ['Neuenrade–Ingolstadt', 276],
  p073: ['Neuenrade–Ingolstadt', 386],
};
const UMZUG_NEU = [
  { name: 'Fastned Bühl', betreiber: 'Fastned', kw: 400, anzahl: 12, adresse: 'Vimbucher Str. 75, 77815 Bühl, Deutschland',
    lat: 48.724077, lon: 8.110292, richtung: 'beide', strecke: 'Morges–Neuenrade', km: 351, notiz: 'Rewe, Penny, Rossmann, Subway, Bäckerei' },
  { name: 'EWE Go Hirschberg', betreiber: 'EWE Go', kw: 300, anzahl: 6, adresse: 'Goldbeckstr. 3, 69493 Hirschberg an der Bergstraße, Deutschland',
    lat: 49.506743, lon: 8.637679, richtung: 'beide', strecke: 'Morges–Neuenrade', km: 452, notiz: 'McDo, Restaurant' },
  { name: 'Migrol Spreitenbach', betreiber: 'Migrol', kw: 320, anzahl: 4, adresse: 'Industriestrasse 160, 8957 Spreitenbach, Schweiz',
    lat: 47.425059, lon: 8.368848, richtung: 'beide', strecke: 'Morges–Ingolstadt', km: 212, notiz: 'Migros Restaurant, Vapiano, Starbucks, Migros' },
  { name: 'Ionity Aichstetten', betreiber: 'Ionity', kw: 350, anzahl: 12, adresse: 'Am Waizenhof 12, 88317 Aichstetten, Deutschland',
    lat: 47.88068, lon: 10.04109, richtung: 'beide', strecke: 'Morges–Ingolstadt', km: 414, notiz: 'McDo, Subway' },
  { name: 'EWE Go Türkheim', betreiber: 'EWE Go', kw: 300, anzahl: 4, adresse: 'Schützenstr. 2, 86842 Türkheim, Deutschland',
    lat: 48.043443, lon: 10.622475, richtung: 'beide', strecke: 'Morges–Ingolstadt', km: 467, notiz: 'McDo, Burger King, Italiener' },
  { name: 'Ionity Schweitenkirchen', betreiber: 'Ionity', kw: 350, anzahl: 18, adresse: 'Robert-Koch-Str. 1, 85301 Schweitenkirchen, Deutschland',
    lat: 48.51093, lon: 11.58205, richtung: 'beide', strecke: 'Morges–Ingolstadt', km: 584, notiz: 'McDo, Subway, KFC' },
  { name: 'Free To X Monferrato Ost (Raststätte)', betreiber: 'Free To X', kw: 300, anzahl: 4, adresse: 'A26 Area di Servizio Monferrato Est, Italien',
    lat: 45.07487, lon: 8.50892, richtung: 'hin', strecke: 'Morges–Savona', km: 367, notiz: 'Autogrill, Chef Express' },
  { name: 'Free To X Monferrato West (Raststätte)', betreiber: 'Free To X', kw: 300, anzahl: 4, adresse: 'A26 Area di Servizio Monferrato Ovest, Italien',
    lat: 45.07463, lon: 8.51099, richtung: 'rueck', strecke: 'Morges–Savona', km: 367, notiz: 'Autogrill, Chef Express' },
  { name: 'Ewiva Ovada', betreiber: 'Ewiva', kw: 300, anzahl: 18, adresse: 'bei Ovada, Italien',
    lat: 44.626, lon: 8.65541, richtung: 'beide', strecke: 'Morges–Savona', km: 421, notiz: 'McDo, Bennet-Supermarkt' },
  { name: 'Gofast Lavaux (Raststätte)', betreiber: 'GOFAST', kw: 400, anzahl: 11, adresse: 'A9, 1091 Bourg-en-Lavaux, Schweiz',
    lat: 46.50538, lon: 6.70947, richtung: 'hin', strecke: 'Morges–Brig', km: 25, notiz: 'Spar, Burger King, Restaurant' },
  { name: 'Migrol Collombey', betreiber: 'Migrol', kw: 320, anzahl: 4, adresse: '1868 Collombey, Schweiz',
    lat: 46.26756, lon: 6.95329, richtung: 'beide', strecke: 'Morges–Brig', km: 63, notiz: 'McDo, KFC, Coop-Restaurant, Aldi' },
  { name: 'Tesla Martigny (Relais St-Bernard)', betreiber: 'Tesla', kw: '', anzahl: 12, adresse: 'A9 Relais du Grand-St-Bernard, 1920 Martigny, Schweiz',
    lat: 46.12782, lon: 7.05983, richtung: 'beide', strecke: 'Morges–Brig', km: 82, notiz: 'Marché, Coop, Migrolino' },
  { name: 'Migrol Sion Champsec', betreiber: 'Migrol', kw: 200, anzahl: 4, adresse: 'Chemin du Grand-Champsec 30, 1950 Sion, Schweiz',
    lat: 46.23155, lon: 7.38468, richtung: 'beide', strecke: 'Morges–Brig', km: 111, notiz: 'Migros, Denner' },
  { name: 'Tesla Kleinostheim', betreiber: 'Tesla', kw: 250, anzahl: 16, adresse: 'Saaläckerstraße 2A, 63801 Kleinostheim, Deutschland',
    lat: 49.994026, lon: 9.070627, richtung: 'beide', strecke: 'Neuenrade–Ingolstadt', km: 224, notiz: 'Rewe, McDo, dm, Bäckerei' },
  { name: 'Tesla Wertheim', betreiber: 'Tesla', kw: 250, anzahl: 6, adresse: 'Blättleinsäcker 1, 97877 Wertheim, Deutschland',
    lat: 49.770776, lon: 9.576252, richtung: 'beide', strecke: 'Neuenrade–Ingolstadt', km: 275, notiz: 'Burger King, Restaurant' },
  { name: 'Tesla Geiselwind', betreiber: 'Tesla', kw: 250, anzahl: 34, adresse: 'Scheinfelder Straße 15, 96160 Geiselwind, Deutschland',
    lat: 49.769609, lon: 10.470231, richtung: 'beide', strecke: 'Neuenrade–Ingolstadt', km: 345, notiz: 'McDo, KFC, Burger King, Gasthof' },
];

/**
 * Lader je Leistung („Anzahl×kW", größte zuerst), geprüft 30.12.2026 mit Ladesäulenregister und BFE; Tesla: alle gleich.
 * Was hier fehlt (AMAG, Tesla Martigny, Ewiva Ovada), trägt Bornfahrt nach, sobald TomTom es einzeln nennt.
 */
const STATIONEN_LADER = {
  p104: '8×400, 2×175, 1×50', p105: '2×320, 2×128', p097: '2×320, 2×128', p054: '2×320, 2×128',
  p107: '4×200', p055: '16×250', p049: '2×150', p048: '12×300',
  p098: '12×350', p050: '4×300', p060: '4×400', p099: '4×300',
  p056: '6×400, 6×200', p053: '2×300, 2×150', p100: '18×350', p091: '10×82',
  p063: '12×150', p064: '10×150', p041: '2×150', p093: '6×300',
  p019: '4×300, 2×150', p092: '2×150, 2×50', p062: '10×250', p095: '12×400',
  p027: '4×400, 2×300, 4×150', p013: '8×300, 4×150', p039: '1×150, 1×75, 1×50', p096: '6×300',
  p023: '2×300, 1×50', p028: '12×400, 12×200', p094: '2×150', p017: '20×300, 20×150',
  p015: '20×300', p010: '2×300', p033: '2×300, 1×50', p016: '2×300, 1×50',
  p046: '8×125', p065: '16×250', p044: '8×250', p101: '4×300',
  p102: '4×300', p066: '16×150', p068: '8×400', p108: '16×250',
  p071: '2×75', p109: '6×250', p070: '2×150', p110: '34×250',
  p073: '20×300',
};

/** Legt die Spalte „Lader je kW" einmal an und füllt sie; danach gehört sie Christof. */
function stationenLader_(blatt) {
  if (stationenTabelle_(blatt).kopf.indexOf(LADER_SPALTE) >= 0) return;
  const sperre = LockService.getScriptLock();
  sperre.waitLock(30000);
  try {
    const t = stationenTabelle_(blatt);
    if (t.kopf.indexOf(LADER_SPALTE) >= 0) return;
    const spalte = t.kopf.length + 1;
    if (blatt.getMaxColumns() < spalte) blatt.insertColumnsAfter(t.kopf.length, 1);
    // In einem Schritt, damit nie eine halb gefüllte Spalte stehen bleibt.
    blatt.getRange(1, spalte, t.zeilen.length + 1, 1).setValues([[LADER_SPALTE]].concat(t.zeilen.map(function (z) {
      const id = String(z.wert('id')).trim();
      const text = Object.prototype.hasOwnProperty.call(STATIONEN_LADER, id) ? STATIONEN_LADER[id] : '';
      // Hat Christof die Anzahl geändert, gilt die alte Aufteilung nicht mehr.
      const summe = laderAus_(text).reduce(function (s, l) { return s + l[1]; }, 0);
      return [summe && stationZahl_(z.wert('Anzahl')) === summe ? text : ''];
    })));
    SpreadsheetApp.flush();
  } finally { sperre.releaseLock(); }
}

/** „8×400, 2x50" → [[400, 8], [50, 2]], größte Leistung zuerst; Unlesbares fällt weg. */
function laderAus_(text) {
  const liste = [];
  const muster = /(\d{1,3})\s*[x×*]\s*(\d{1,4})/gi;
  let m;
  while ((m = muster.exec(String(text))) !== null) if (Number(m[1]) > 0 && Number(m[2]) > 0) liste.push([Number(m[2]), Number(m[1])]);
  return liste.sort(function (a, b) { return b[0] - a[0]; });
}

/** Legt den Tab „Stationen" einmal an. Erst unter vorläufigem Namen, damit ein Abbruch beim nächsten Mal neu beginnt. */
function stationenUmzug_(datei) {
  if (datei.getSheetByName(STATIONEN_BLATT)) return;
  const sperre = LockService.getScriptLock();
  sperre.waitLock(30000);
  try {
    if (datei.getSheetByName(STATIONEN_BLATT)) return;
    const alt = datei.getSheetByName(STATIONEN_ALT);
    if (!alt) throw new Error('Blatt „' + STATIONEN_ALT + '" fehlt');
    const rest = datei.getSheetByName(STATIONEN_BLATT + ' im Bau');
    if (rest) datei.deleteSheet(rest);
    const blatt = alt.copyTo(datei).setName(STATIONEN_BLATT + ' im Bau');
    // Von unten, damit die Zeilennummern darüber gleich bleiben.
    stationenTabelle_(blatt).zeilen.slice().reverse().forEach(function (z) {
      const id = String(z.wert('id')).trim();
      if (UMZUG_RAUS.indexOf(id) >= 0) { blatt.deleteRow(z.zeile); return; }
      if (!Object.prototype.hasOwnProperty.call(UMZUG_BLEIBT, id)) return;
      const u = UMZUG_BLEIBT[id];
      stationZelle_(blatt, z.zeile, 'Strecke', u[0]);
      stationZelle_(blatt, z.zeile, 'km', u[1]);
      if (u.length > 2 && String(z.wert('Notiz')).trim() === u[2]) stationZelle_(blatt, z.zeile, 'Notiz', u[3]);
    });
    UMZUG_NEU.forEach(function (n) {
      const tabelle = stationenTabelle_(blatt);
      // Inzwischen selbst angelegt: nicht doppelt.
      const schon = tabelle.zeilen.some(function (z) {
        const a = stationZahl_(z.wert('Lat')), o = stationZahl_(z.wert('Lon'));
        return a !== null && o !== null && haversineM_(a, o, n.lat, n.lon) <= STATION_DOPPELT_M;
      });
      if (schon) return;
      // Nummern hinter allen alten, auch den hier weggelassenen.
      const nummern = stationenTabelle_(alt).zeilen.concat(tabelle.zeilen);
      const werte = {
        id: stationNeueId_(datei, { zeilen: nummern }), Name: n.name, Betreiber: n.betreiber, kW: n.kw, Anzahl: n.anzahl,
        Adresse: n.adresse, Lat: n.lat, Lon: n.lon, Richtung: n.richtung, Notiz: n.notiz, Strecke: n.strecke, km: n.km,
        'Maps-Link': 'https://www.google.com/maps/search/?api=1&query=' + n.lat.toFixed(6) + '%2C' + n.lon.toFixed(6),
        'ab 100 kW': 'ja',
      };
      blatt.appendRow(tabelle.kopf.map(function (k) { return werte[k] === undefined ? '' : werte[k]; }));
      const zeile = blatt.getLastRow();
      Object.keys(werte).forEach(function (k) { if (tabelle.kopf.indexOf(k) < 0) stationZelle_(blatt, zeile, k, werte[k]); });
    });
    ['Straße', 'Status'].forEach(function (name) {
      const k = stationenTabelle_(blatt).kopf.indexOf(name);
      if (k >= 0) blatt.deleteColumn(k + 1);
    });
    const kopf = stationenTabelle_(blatt).kopf;
    if (blatt.getLastRow() > 2) {
      blatt.getRange(2, 1, blatt.getLastRow() - 1, kopf.length).sort([
        { column: kopf.indexOf('Strecke') + 1, ascending: true }, { column: kopf.indexOf('km') + 1, ascending: true }]);
    }
    blatt.setName(STATIONEN_BLATT);
    // Vorne ist er beim Öffnen gleich zu sehen; klappt das nicht, schadet es nicht.
    try { datei.setActiveSheet(blatt); datei.moveActiveSheet(1); } catch (e) { Logger.log('Tab nicht verschoben'); }
    SpreadsheetApp.flush();
  } finally { sperre.releaseLock(); }
}

function stationenAktion_(aktion, anfrage) {
  const datei = SpreadsheetApp.openById(STATIONEN_SHEET_ID);
  stationenUmzug_(datei);
  const blatt = datei.getSheetByName(STATIONEN_BLATT);
  if (!blatt) throw new Error('Blatt „' + STATIONEN_BLATT + '" fehlt');
  stationenLader_(blatt);
  const id = String(anfrage.id || '');
  const werte = anfrage.werte || {};
  let neueId;
  if (aktion === 'stationen') stationenErgaenzen_(datei, blatt);
  else if (aktion === 'stationNeu') {
    const e = stationNeu_(datei, blatt, werte, !!anfrage.trotzdem);
    if (e.nahe) return { ok: false, version: VERSION, fehler: 'Schon in der Liste: ' + e.nahe.name, nahe: e.nahe };
    neueId = e.id;
  } else if (aktion === 'stationAendern') stationAendern_(blatt, id, werte);
  else if (aktion === 'stationLoeschen') stationLoeschen_(datei, blatt, id);
  else return { ok: false, version: VERSION, fehler: 'Unbekannte Aktion: ' + aktion };
  SpreadsheetApp.flush();
  return { ok: true, version: VERSION, id: neueId || id, stationen: stationenLesen_(blatt) };
}

/** Alle Zellen mit Zugriff nach Spaltennamen; [zeile] ist die Zeile im Blatt. */
function stationenTabelle_(blatt) {
  const alle = blatt.getDataRange().getValues();
  const kopf = (alle[0] || []).map(function (k) { return String(k).trim(); });
  if (kopf.indexOf('id') < 0 || kopf.indexOf('Lat') < 0) throw new Error('Kopfzeile im Blatt „' + STATIONEN_BLATT + '" nicht erkannt');
  return {
    kopf: kopf,
    zeilen: alle.slice(1).map(function (z, i) {
      return { zeile: i + 2, roh: z, wert: function (name) { const k = kopf.indexOf(name); return k < 0 ? '' : z[k]; } };
    }),
  };
}

function stationZahl_(wert) {
  if (wert === '' || wert === null || wert === undefined) return null;
  const n = Number(String(wert).replace(',', '.'));
  return isFinite(n) ? n : null;
}
function stationJa_(wert) { return ['', 'nein', '0', 'false'].indexOf(String(wert).trim().toLowerCase()) < 0; }

function stationenLesen_(blatt) {
  const liste = [];
  stationenTabelle_(blatt).zeilen.forEach(function (z) {
    const id = String(z.wert('id')).trim();
    const lat = stationZahl_(z.wert('Lat')), lon = stationZahl_(z.wert('Lon'));
    if (!id || lat === null || lon === null) return;
    const s = {
      id: id, name: String(z.wert('Name')).trim(), adresse: String(z.wert('Adresse')).trim(), lat: lat, lon: lon,
      betreiber: String(z.wert('Betreiber')).trim(), kw: stationZahl_(z.wert('kW')), anzahl: stationZahl_(z.wert('Anzahl')),
      notiz: String(z.wert('Notiz')).trim(), richtung: String(z.wert('Richtung')).trim(),
    };
    const l = STATIONEN_LEISTUNGEN.filter(function (p) { return stationJa_(z.wert(p[0])); }).map(function (p) { return p[1]; });
    if (l.length) s.leistungen = l;
    const lader = laderAus_(z.wert(LADER_SPALTE));
    if (lader.length) s.lader = lader;
    if (stationJa_(z.wert('Ausgeblendet'))) s.ausgeblendet = true;
    liste.push(s);
  });
  return liste;
}

/** Eine Zelle nach Spaltennamen schreiben; fehlt die Spalte, kommt sie rechts dazu. */
function stationZelle_(blatt, zeile, name, wert) {
  const kopf = blatt.getRange(1, 1, 1, blatt.getLastColumn()).getValues()[0].map(function (k) { return String(k).trim(); });
  let spalte = kopf.indexOf(name) + 1;
  if (!spalte) {
    if (wert === '') return;
    spalte = kopf.length + 1;
    if (blatt.getMaxColumns() < spalte) blatt.insertColumnsAfter(kopf.length, 1);
    blatt.getRange(1, spalte).setValue(name);
  }
  blatt.getRange(zeile, spalte).setValue(wert);
}

/** Eingaben der App → { Spalte: Wert }; nur was in [w] vorkommt. */
function stationWerte_(w) {
  const aus = {};
  const text = function (feld, spalte, max) {
    if (w[feld] === undefined) return;
    let t = String(w[feld] === null ? '' : w[feld]).trim().slice(0, max);
    if (/^[=+\-@]/.test(t)) t = "'" + t;
    aus[spalte] = t;
  };
  const zahl = function (feld, spalte, max) {
    if (w[feld] === undefined) return;
    const n = stationZahl_(w[feld]);
    if (n !== null && !(n > 0 && n <= max)) throw new Error(spalte + ' ungültig');
    aus[spalte] = n === null ? '' : Math.round(n);
  };
  text('name', 'Name', 120); text('notiz', 'Notiz', 500); text('betreiber', 'Betreiber', 60); text('adresse', 'Adresse', 200);
  zahl('kw', 'kW', 1000); zahl('anzahl', 'Anzahl', 99);
  if (Array.isArray(w.leistungen)) {
    STATIONEN_LEISTUNGEN.forEach(function (p) { aus[p[0]] = w.leistungen.map(Number).indexOf(p[1]) >= 0 ? 'ja' : ''; });
  }
  // Von der App als [[kW, Anzahl], …].
  if (Array.isArray(w.lader)) {
    aus[LADER_SPALTE] = laderAus_(w.lader.slice(0, 8).map(function (l) { return Array.isArray(l) ? Math.round(l[1]) + '×' + Math.round(l[0]) : ''; }).join(', '))
      .map(function (l) { return l[1] + '×' + l[0]; }).join(', ');
  }
  if (w.ausgeblendet !== undefined) aus.Ausgeblendet = w.ausgeblendet ? 'ja' : '';
  return aus;
}

function stationBetreiber_(name) {
  const n = String(name || '').toLowerCase();
  const treffer = STATION_BETREIBER.find(function (b) { return n.indexOf(b[0]) >= 0; });
  return treffer ? treffer[1] : '';
}

/** Nächste freie id; auch die gelöschter Stationen werden nicht neu vergeben. */
function stationNeueId_(datei, tabelle) {
  let hoechste = 0;
  const zaehle = function (id) { const m = String(id).trim().match(/^p(\d+)$/); if (m) hoechste = Math.max(hoechste, Number(m[1])); };
  tabelle.zeilen.forEach(function (z) { zaehle(z.wert('id')); });
  const archiv = datei.getSheetByName(STATIONEN_GELOESCHT);
  if (archiv && archiv.getLastRow() > 1) {
    const werte = archiv.getDataRange().getValues();
    const sp = Math.max(0, werte[0].indexOf('id'));
    werte.slice(1).forEach(function (z) { zaehle(z[sp]); });
  }
  return 'p' + String(hoechste + 1).padStart(3, '0');
}

function stationZeile_(tabelle, id) {
  const z = /^p\d{1,5}$/.test(id) ? tabelle.zeilen.find(function (x) { return String(x.wert('id')).trim() === id; }) : null;
  if (!z) throw new Error('Station nicht gefunden');
  return z;
}

/** Neue Station mit Position aus der App; { nahe } statt { id }, wenn dort schon eine steht. */
function stationNeu_(datei, blatt, w, trotzdem) {
  const lat = stationZahl_(w.lat), lon = stationZahl_(w.lon);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Position fehlt');
  const tabelle = stationenTabelle_(blatt);
  let nahe = null;
  tabelle.zeilen.forEach(function (z) {
    const a = stationZahl_(z.wert('Lat')), o = stationZahl_(z.wert('Lon'));
    if (a === null || o === null) return;
    const m = Math.round(haversineM_(a, o, lat, lon));
    if (!nahe || m < nahe.meter) nahe = { id: String(z.wert('id')).trim(), name: String(z.wert('Name')).trim(), meter: m };
  });
  if (nahe && (nahe.meter <= STATION_DOPPELT_M || (nahe.meter <= STATION_NAHE_M && !trotzdem))) return { nahe: nahe };
  const werte = stationWerte_(w);
  if (!werte.Adresse) { const r = rueckwaerts_(lat, lon); if (r) werte.Adresse = alsText_(r.adresse); }
  if (!werte.Name) werte.Name = 'Ladestation';
  if (!werte.Betreiber) werte.Betreiber = stationBetreiber_(w.name);
  werte.id = stationNeueId_(datei, tabelle);
  werte['Maps-Link'] = 'https://www.google.com/maps/search/?api=1&query=' + lat.toFixed(6) + '%2C' + lon.toFixed(6);
  werte.Lat = Math.round(lat * 1e6) / 1e6;
  werte.Lon = Math.round(lon * 1e6) / 1e6;
  werte.Richtung = 'beide';
  blatt.appendRow(tabelle.kopf.map(function (k) { return werte[k] === undefined ? '' : werte[k]; }));
  // Spalten, die es im Blatt noch nicht gibt (Leistungen), kommen einzeln dazu.
  const zeile = blatt.getLastRow();
  Object.keys(werte).forEach(function (k) { if (tabelle.kopf.indexOf(k) < 0) stationZelle_(blatt, zeile, k, werte[k]); });
  return { id: werte.id };
}

function stationAendern_(blatt, id, w) {
  const z = stationZeile_(stationenTabelle_(blatt), id);
  const werte = stationWerte_(w);
  Object.keys(werte).forEach(function (k) { stationZelle_(blatt, z.zeile, k, werte[k]); });
}

/** Verschiebt die Zeile ins Blatt „Gelöscht" (wie die Ladeplanung), von dort lässt sie sich zurückkopieren. */
function stationLoeschen_(datei, blatt, id) {
  const tabelle = stationenTabelle_(blatt);
  const z = stationZeile_(tabelle, id);
  let archiv = datei.getSheetByName(STATIONEN_GELOESCHT);
  if (!archiv) {
    archiv = datei.insertSheet(STATIONEN_GELOESCHT);
    archiv.appendRow(tabelle.kopf.concat(['gelöscht am']));
  }
  const kopf = archiv.getDataRange().getValues()[0].map(function (k) { return String(k).trim(); });
  tabelle.kopf.forEach(function (k) {
    if (!k || kopf.indexOf(k) >= 0) return;
    kopf.push(k);
    if (archiv.getMaxColumns() < kopf.length) archiv.insertColumnsAfter(kopf.length - 1, 1);
    archiv.getRange(1, kopf.length).setValue(k);
  });
  archiv.appendRow(kopf.map(function (k) { return k === 'gelöscht am' ? new Date() : z.wert(k); }));
  blatt.deleteRow(z.zeile);
}

/** Zeilen, in denen am PC nur Maps-Link (und Notiz) steht: id, Position, Name, Adresse und Betreiber ergänzen. */
function stationenErgaenzen_(datei, blatt) {
  let offen = STATIONEN_ERGAENZEN_MAX;
  const ids = [];
  stationenTabelle_(blatt).zeilen.forEach(function (z) {
    if (offen <= 0) return;
    const link = String(z.wert('Maps-Link')).trim();
    const ohneOrt = stationZahl_(z.wert('Lat')) === null || stationZahl_(z.wert('Lon')) === null;
    const status = String(z.wert('Status')).trim();
    if (ohneOrt ? (!linkAusText_(link) || status === STATION_FEHLER + ': ' + link) : String(z.wert('id')).trim()) return;
    offen--;
    const setze = function (spalte, wert) { if (wert !== '' && wert !== null && String(z.wert(spalte)).trim() === '') stationZelle_(blatt, z.zeile, spalte, wert); };
    if (ohneOrt) {
      const r = sicherAufloesen_(link);
      if (!r.ok || r.lat === null || r.nurName) {
        // Mit dem Link im Status: erst nach einer Korrektur des Links wird es nochmal versucht.
        stationZelle_(blatt, z.zeile, 'Status', STATION_FEHLER + ': ' + link);
        return;
      }
      stationZelle_(blatt, z.zeile, 'Lat', Math.round(r.lat * 1e6) / 1e6);
      stationZelle_(blatt, z.zeile, 'Lon', Math.round(r.lon * 1e6) / 1e6);
      const name = String(r.name || '').split(',')[0].trim() || 'Ladestation';
      setze('Name', alsText_(r.ort && name.indexOf(r.ort) < 0 ? name + ' ' + r.ort : name));
      setze('Adresse', alsText_(r.adresse));
      setze('Betreiber', stationBetreiber_(z.wert('Name') || name));
      setze('Richtung', 'beide');
      if (status) stationZelle_(blatt, z.zeile, 'Status', '');
    }
    if (!String(z.wert('id')).trim()) {
      const id = stationNeueId_(datei, stationenTabelle_(blatt));
      stationZelle_(blatt, z.zeile, 'id', id);
      ids.push(id);
    }
  });
  return ids;
}
