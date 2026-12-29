/**
 * Cupra-Ziel — Apps Script (Web-Dienst)
 * Version 0.7.1 (29.12.2026)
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
 */
const VERSION = '0.7.1';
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
// Ladestationen (Google Sheet der Ladeplanung, Blatt „Ladepunkte") für die App Bornfahrt. Gelesen und geschrieben
// wird nach Spaltennamen und immer nur die einzelne Zelle: Christof kann gleichzeitig am PC im Blatt arbeiten.
// ---------------------------------------------------------------------------

/** Steht auch öffentlich in obitusde/ladeplanung; der Zugriff bleibt an Christofs Konto gebunden. */
const STATIONEN_SHEET_ID = '1t7mFq1DEODDg_8TQ3rWCGfjkNyJXm0jL5kZSI2AWeaE';
const STATIONEN_BLATT = 'Ladepunkte';
const STATIONEN_GELOESCHT = 'Gelöscht';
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

function stationenAktion_(aktion, anfrage) {
  const datei = SpreadsheetApp.openById(STATIONEN_SHEET_ID);
  const blatt = datei.getSheetByName(STATIONEN_BLATT);
  if (!blatt) throw new Error('Blatt „' + STATIONEN_BLATT + '" fehlt');
  const id = String(anfrage.id || '');
  const werte = anfrage.werte || {};
  let neueId;
  if (aktion === 'stationen') { stationenPruefungEintragen_(blatt); stationenErgaenzen_(datei, blatt); }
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

/**
 * Prüfung aller Stationen am 29.12.2026: Ladesäulenregister der Bundesnetzagentur (Stand 08.12.2026), BFE
 * (ich-tanke-strom.ch), TomTom und die Tesla-Standortseiten. Je Spalte [bisher, geprüft]. Geschrieben wird nur, wenn in der
 * Zelle noch der bisherige Wert steht oder sie leer ist; Leistungen nur, wenn noch keine eingetragen sind.
 */
const STATIONEN_PRUEFUNG_STAND = '2026-12-29';
const STATIONEN_PRUEFUNG = {
  p001: { leistungen: [50] },
  p002: { leistungen: [50] },
  p004: { leistungen: [100] },
  p005: { leistungen: [100] },
  p006: { leistungen: [100], kW: [150, 400] },
  p007: { leistungen: [100], kW: [180, 400] },
  p008: { leistungen: [100] },
  p009: { leistungen: [100] },
  p010: { leistungen: [100] },
  p011: { leistungen: [50, 75, 100], kW: ['', 150], Adresse: ['HX74+58 Appenweier, Deutschland', 'Raststätte Renchtal West, 77767 Appenweier, Deutschland'] },
  p012: { leistungen: [50, 75, 100], kW: ['', 150], Anzahl: [2, 3] },
  p013: { leistungen: [100], kW: [150, 300] },
  p014: { leistungen: [100] },
  p015: { leistungen: [100] },
  p016: { leistungen: [50, 100], kW: ['', 300] },
  p017: { leistungen: [100], kW: [150, 300] },
  p018: { leistungen: [100] },
  p019: { leistungen: [100], kW: [150, 300], Anzahl: [4, 6] },
  p022: { leistungen: [100] },
  p023: { leistungen: [50, 100], Adresse: ['JHV2+5W, 64653 Lorsch, Deutschland', 'Raststätte Lorsch West, 64653 Lorsch, Deutschland'] },
  p024: { leistungen: [100] },
  p025: { leistungen: [75] },
  p026: { leistungen: [100], Anzahl: [4, 6] },
  p027: { leistungen: [100], kW: [150, 400], Anzahl: [7, 10] },
  p028: { leistungen: [100], kW: [200, 400] },
  p029: { leistungen: [50, 100], kW: ['', 150] },
  p030: { leistungen: [100], kW: [150, 300] },
  p031: { leistungen: [50, 100], kW: ['', 300], Anzahl: ['', 3], Adresse: ['J9C7+48 Ehringshausen, Deutschland', 'Raststätte Katzenfurt Süd, 35630 Ehringshausen, Deutschland'] },
  p033: { leistungen: [50, 100], kW: ['', 300], Anzahl: ['', 3] },
  p036: { leistungen: [50, 75, 100], kW: ['', 150], Anzahl: ['', 3] },
  p037: { leistungen: [50, 75, 100], kW: ['', 150], Anzahl: ['', 3], Adresse: ['8H8G+R9 Hockenheim, Deutschland', 'Raststätte Am Hockenheimring Ost, 68766 Hockenheim, Deutschland'] },
  p038: { leistungen: [50, 100], kW: ['', 300], Anzahl: ['', 3] },
  p039: { leistungen: [50, 75, 100] },
  p040: { leistungen: [50, 75, 100], kW: ['', 150], Anzahl: ['', 3] },
  p041: { leistungen: [50, 75, 100], kW: ['', 150], Anzahl: ['', 2] },
  p042: { leistungen: [50, 75, 100] },
  p043: { leistungen: [50, 100], kW: ['', 300], Anzahl: ['', 3], Adresse: ['M7QW+98 Herborn, Deutschland', 'Raststätte Dollenberg Ost, 35745 Herborn, Deutschland'] },
  p044: { leistungen: [100] },
  p045: { leistungen: [100], kW: ['', 250], Anzahl: ['', 12] },
  p046: { leistungen: [100], kW: ['', 125], Anzahl: ['', 8] },
  p047: { leistungen: [100], kW: ['', 250], Anzahl: ['', 12] },
  p048: { leistungen: [100] },
  p049: { leistungen: [100] },
  p050: { leistungen: [100] },
  p051: { leistungen: [100] },
  p052: { leistungen: [100] },
  p053: { leistungen: [100], kW: [150, 300] },
  p054: { leistungen: [100], kW: [300, 320] },
  p055: { leistungen: [100] },
  p056: { leistungen: [100], kW: [200, 400] },
  p058: { leistungen: [100] },
  p059: { leistungen: [100] },
  p060: { leistungen: [100] },
  p061: { leistungen: [100] },
  p062: { leistungen: [100] },
  p063: { leistungen: [100] },
  p064: { leistungen: [100] },
  p065: { leistungen: [100] },
  p066: { leistungen: [100] },
  p067: { leistungen: [50], Anzahl: [7, 8] },
  p068: { leistungen: [100] },
  p069: { leistungen: [100], kW: [150, 300], Anzahl: [3, 4] },
  p070: { leistungen: [100], kW: [75, 150] },
  p071: { leistungen: [75] },
  p072: { leistungen: [100], kW: [150, 300] },
  p073: { leistungen: [100], Anzahl: [18, 20] },
  p074: { leistungen: [100], kW: [150, 300] },
  p075: { leistungen: [100] },
  p076: { leistungen: [100] },
  p077: { leistungen: [100] },
  p078: { leistungen: [100] },
  p079: { leistungen: [100] },
  p080: { leistungen: [100] },
  p081: { leistungen: [100] },
  p082: { leistungen: [100] },
  p083: { leistungen: [100] },
  p084: { leistungen: [100] },
  p085: { leistungen: [100] },
  p086: { leistungen: [100] },
  p087: { leistungen: [100] },
  p088: { leistungen: [100] },
  p089: { leistungen: [100] },
  p090: { leistungen: [100] },
  p091: { leistungen: [75] },
  p092: { leistungen: [50, 100] },
  p093: { leistungen: [100] },
};

/** Trägt die geprüften Angaben genau einmal ein. */
function stationenPruefungEintragen_(blatt) {
  const eig = PropertiesService.getScriptProperties();
  if (eig.getProperty('STATIONEN_PRUEFUNG') === STATIONEN_PRUEFUNG_STAND) return;
  const namen = STATIONEN_LEISTUNGEN.map(function (p) { return p[0]; });
  // Fehlende Spalten einmal rechts anlegen, danach nur noch schreiben.
  const kopf = stationenTabelle_(blatt).kopf;
  namen.forEach(function (n) {
    if (kopf.indexOf(n) >= 0) return;
    kopf.push(n);
    if (blatt.getMaxColumns() < kopf.length) blatt.insertColumnsAfter(kopf.length - 1, 1);
    blatt.getRange(1, kopf.length).setValue(n);
  });
  stationenTabelle_(blatt).zeilen.forEach(function (z) {
    const id = String(z.wert('id')).trim();
    if (!Object.prototype.hasOwnProperty.call(STATIONEN_PRUEFUNG, id)) return;
    const p = STATIONEN_PRUEFUNG[id];
    const setze = function (spalte, wert) { blatt.getRange(z.zeile, kopf.indexOf(spalte) + 1).setValue(wert); };
    ['kW', 'Anzahl', 'Adresse'].forEach(function (s) {
      if (!p[s] || kopf.indexOf(s) < 0) return;
      const jetzt = String(z.wert(s)).trim();
      if (jetzt === '' || jetzt === String(p[s][0])) setze(s, p[s][1]);
    });
    if (!namen.some(function (n) { return stationJa_(z.wert(n)); })) {
      STATIONEN_LEISTUNGEN.forEach(function (l) { if (p.leistungen.indexOf(l[1]) >= 0) setze(l[0], 'ja'); });
    }
  });
  SpreadsheetApp.flush();
  eig.setProperty('STATIONEN_PRUEFUNG', STATIONEN_PRUEFUNG_STAND);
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
