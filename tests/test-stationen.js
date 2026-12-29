// Tests für die Ladestationen in apps-script/Code.js (v0.7.0) mit nachgebautem Sheet. Aufruf: node tests/test-stationen.js
const fs = require('fs');
const path = require('path');
const quelle = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.js'), 'utf8');

function neuesBlatt(name, zeilen) {
  const breite = () => Math.max(1, ...zeilen.map(z => z.length));
  // Wie im echten Sheet: Ein Apostroph am Anfang markiert Text und gehört nicht zum Wert.
  const rein = w => (typeof w === 'string' && w[0] === "'" ? w.slice(1) : w);
  return {
    name, zeilen,
    getLastRow: () => zeilen.length, getLastColumn: breite, getMaxColumns: breite, insertColumnsAfter() {},
    appendRow(z) { zeilen.push(z.map(rein)); },
    getDataRange() { return { getValues: () => zeilen.map(z => { const v = z.slice(); while (v.length < breite()) v.push(''); return v; }) }; },
    getRange(r, c, nr, nc) {
      return {
        getValues: () => [Array.from({ length: nc }, (_, i) => zeilen[r - 1][c - 1 + i] ?? '')],
        setValue(w) { while (zeilen[r - 1].length < c) zeilen[r - 1].push(''); zeilen[r - 1][c - 1] = rein(w); },
      };
    },
    deleteRow(r) { zeilen.splice(r - 1, 1); },
  };
}
const KOPF = ['id', 'Maps-Link', 'Name', 'Straße', 'Notiz', 'kW', 'Anzahl', 'Richtung', 'Favorit', 'Betreiber', 'Adresse', 'Lat', 'Lon', 'Status', 'Eigenes'];
const LINK = 'https://www.google.com/maps/place/EnBW+Ladestation/@50.7,8.2,17z/data=!3d50.7001!4d8.2001';
const punkte = neuesBlatt('Ladepunkte', [KOPF.slice(),
  ['p001', 'x', 'AMAG Lausanne', '', 'Migrol', 43, 1, 'beide', '', 'AMAG', 'Av. de Provence 2, 1007 Lausanne, Schweiz', 46.52261, 6.61335, '', 'bleibt'],
  ['p007', 'x', 'E.ON West', 'A45', '', 150, 4, 'rueck', '', 'E.ON', 'Adr, Deutschland', 50.9, 8.0, '', '']]);
const blaetter = [punkte, neuesBlatt('Gelöscht', [['id', 'Name', 'gelöscht am'], ['p012', 'alt', 'x']])];
const datei = { getSheetByName: n => blaetter.find(b => b.name === n) || null, insertSheet(n) { const b = neuesBlatt(n, []); blaetter.push(b); return b; } };
const SpreadsheetApp = { openById: () => datei, flush() {} };
const ablage = { SCHLUESSEL: 'S', STATIONEN_PRUEFUNG: '2026-12-29' };
const eigenschaften = { getProperty: k => ablage[k] || null, setProperty(k, v) { ablage[k] = v; } };
const PropertiesService = { getScriptProperties: () => eigenschaften };
const LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
const ContentService = { createTextOutput: t => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } };
const Maps = { newGeocoder: () => ({ setLanguage() { return this; }, reverseGeocode: (lat, lon) => ({ status: 'OK', results: [{
  types: ['street_address'], formatted_address: 'Weg 3, 35708 Haiger, Deutschland', geometry: { location: { lat, lng: lon }, location_type: 'ROOFTOP' },
  address_components: [{ long_name: 'Haiger', types: ['locality'] }, { long_name: 'Deutschland', types: ['country'] }] }] }) }) };
const UrlFetchApp = { fetch: () => ({ getResponseCode: () => 200, getAllHeaders: () => ({}), getHeaders: () => ({}), getContentText: () => '' }) };
const gs = new Function('SpreadsheetApp', 'PropertiesService', 'LockService', 'ContentService', 'Maps', 'UrlFetchApp', 'Logger', 'Utilities',
  quelle + '; return { doPost };')(SpreadsheetApp, PropertiesService, LockService, ContentService, Maps, UrlFetchApp, { log() {} }, {});

let fehler = 0;
const pruefe = (ok, text) => { if (!ok) fehler++; console.log((ok ? 'ok    ' : 'FEHLER ') + text); };
const post = (aktion, mehr) => JSON.parse(gs.doPost({ postData: { contents: JSON.stringify({ schluessel: 'S', aktion, ...mehr }) } }).text);
const zelle = (z, n) => punkte.zeilen[z - 1][punkte.zeilen[0].indexOf(n)];

pruefe(post('stationen', { schluessel: 'falsch' }).fehler === 'Schlüssel falsch', 'Ohne richtigen Schlüssel nichts');
const a = post('stationen');
pruefe(a.ok && a.stationen.length === 2 && a.stationen[1].richtung === 'rueck' && a.stationen[0].anzahl === 1 && !('leistungen' in a.stationen[0]), 'Liste lesen');

const vorher = JSON.stringify(punkte.zeilen[1]);
const b = post('stationAendern', { id: 'p007', werte: { notiz: '=böse()', ausgeblendet: true, leistungen: [50, 100] } });
pruefe(b.ok && b.stationen[1].ausgeblendet && b.stationen[1].notiz === '=böse()' && b.stationen[1].leistungen.join() === '50,100', 'Kommentar, ausblenden, Leistungen');
pruefe(zelle(3, 'Straße') === 'A45' && zelle(3, 'kW') === 150 && zelle(3, 'Eigenes') === '', 'Andere Spalten unverändert');
pruefe(JSON.stringify(punkte.zeilen[1]) === vorher && punkte.zeilen[0].slice(0, KOPF.length).join() === KOPF.join(), 'Andere Zeilen und Kopf unverändert, neue Spalten rechts');
pruefe(!post('stationAendern', { id: 'p007', werte: { ausgeblendet: false } }).stationen[1].ausgeblendet, 'Wieder einblenden');
pruefe(/nicht gefunden/.test(post('stationAendern', { id: 'p999', werte: { notiz: 'x' } }).fehler), 'Unbekannte id');
pruefe(/ungültig/.test(post('stationAendern', { id: 'p007', werte: { anzahl: 500 } }).fehler) && zelle(3, 'Anzahl') === 4, 'Unsinnige Anzahl abgelehnt');

const neu = { name: 'EnBW Haiger', lat: 50.74, lon: 8.2, notiz: 'McDo', kw: 300, anzahl: 8, leistungen: [100] };
const c = post('stationNeu', { werte: neu });
pruefe(c.ok && c.id === 'p013' && c.stationen.length === 3, 'Neu: id nach der höchsten, auch gelöschten');
const s = c.stationen[2];
pruefe(s.betreiber === 'EnBW' && s.adresse.endsWith('Haiger, Deutschland') && s.kw === 300 && s.leistungen.join() === '100' && s.richtung === 'beide', 'Neu: Angaben vollständig');
pruefe(/^https:\/\/www\.google\.com\/maps\//.test(zelle(4, 'Maps-Link')), 'Neu: Maps-Link für die Ladeplanung');
pruefe(post('stationNeu', { werte: neu, trotzdem: true }).nahe.id === 'p013', 'Dieselbe Stelle nie doppelt');
const gegen = { ...neu, lat: 50.7415 };
pruefe(post('stationNeu', { werte: gegen }).nahe.meter > 100 && post('stationNeu', { werte: gegen, trotzdem: true }).id === 'p014', 'Gegenseite erst nach Bestätigung');
pruefe(/Position/.test(post('stationNeu', { werte: { name: 'x' } }).fehler), 'Ohne Position abgelehnt');

const d = post('stationLoeschen', { id: 'p007' });
const archiv = blaetter[1].zeilen;
pruefe(d.ok && !d.stationen.some(x => x.id === 'p007') && archiv.length === 3 && archiv[2][0] === 'p007' && archiv[2][archiv[0].indexOf('Notiz')] === '=böse()', 'Löschen verschiebt nach „Gelöscht"');

// Am PC angelegt: nur Link und Notiz.
const leer = () => KOPF.map(() => '');
const z1 = leer(); z1[1] = LINK; z1[4] = 'Aldi';
const z2 = leer(); z2[1] = 'https://example.com/x';
const z3 = leer(); z3[4] = 'nur Notiz';
punkte.zeilen.push(z1, z2, z3);
const e = post('stationen');
const pc = e.stationen.find(x => x.notiz === 'Aldi');
pruefe(pc && pc.id === 'p015' && pc.name === 'EnBW Ladestation Haiger' && pc.betreiber === 'EnBW' && Math.abs(pc.lat - 50.7001) < 1e-6, 'PC-Zeile nur mit Link wird ergänzt');
pruefe(e.stationen.length === 4 && z2.filter(Boolean).length === 1, 'Zeilen ohne Maps-Link bleiben unberührt');

// Einmalige Prüfung der Bestandsliste.
const zeile = (id, kw, anzahl, adresse) => { const z = leer(); z[0] = id; z[5] = kw; z[6] = anzahl; z[10] = adresse; z[11] = 48; z[12] = 8; punkte.zeilen.push(z); return punkte.zeilen.length; };
const n11 = zeile('p011', '', 3, 'HX74+58 Appenweier, Deutschland'), n28 = zeile('p028', 200, 24, 'A'), n27 = zeile('p027', 155, 7, 'B'), n25 = zeile('p025', 75, 2, 'C');
post('stationAendern', { id: 'p025', werte: { leistungen: [50] } });
delete ablage.STATIONEN_PRUEFUNG;
const g = post('stationen').stationen;
const st = id => g.find(x => x.id === id);
pruefe(st('p011').kw === 150 && st('p011').anzahl === 3 && st('p011').leistungen.join() === '50,75,100' && /Renchtal West/.test(st('p011').adresse), 'Prüfung: Lücken gefüllt');
pruefe(st('p028').kw === 400 && st('p028').adresse === 'A', 'Prüfung: überholter Wert ersetzt');
pruefe(st('p027').kw === 155 && st('p027').anzahl === 10 && st('p025').leistungen.join() === '50', 'Prüfung: eigene Änderungen bleiben');
post('stationAendern', { id: 'p028', werte: { kw: 200 } });
pruefe(post('stationen').stationen.find(x => x.id === 'p028').kw === 200, 'Prüfung: läuft nur einmal');

console.log(fehler ? '\n' + fehler + ' Fehler' : '\nAlle Tests bestanden');
process.exit(fehler ? 1 : 0);
