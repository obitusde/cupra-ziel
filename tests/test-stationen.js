// Tests für die Ladestationen in apps-script/Code.js (v0.9.0) mit nachgebautem Sheet. Aufruf: node tests/test-stationen.js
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
        sort(nach) {
          const teil = zeilen.slice(r - 1, r - 1 + nr);
          teil.sort((a, b) => { for (const s of nach) {
            const x = a[s.column - 1] ?? '', y = b[s.column - 1] ?? '';
            if (x === y) continue;
            if (x === '' || y === '') return x === '' ? 1 : -1;
            return x < y ? -1 : 1;
          } return 0; });
          zeilen.splice(r - 1, nr, ...teil);
        },
        setValues(w) { w.forEach((z, i) => z.forEach((x, j) => { const ziel = zeilen[r - 1 + i]; while (ziel.length < c + j) ziel.push(''); ziel[c - 1 + j] = rein(x); })); },
        setValue(w) { while (zeilen[r - 1].length < c) zeilen[r - 1].push(''); zeilen[r - 1][c - 1] = rein(w); },
      };
    },
    deleteRow(r) { zeilen.splice(r - 1, 1); },
    deleteColumn(c) { zeilen.forEach(z => z.splice(c - 1, 1)); },
    copyTo() { const b = neuesBlatt('Kopie', zeilen.map(z => z.slice())); blaetter.push(b); return b; },
    setName(n) { this.name = n; return this; },
  };
}
const KOPF = ['id', 'Maps-Link', 'Name', 'Straße', 'Notiz', 'kW', 'Anzahl', 'Richtung', 'Favorit', 'Betreiber', 'Adresse', 'Lat', 'Lon', 'Status', 'Eigenes'];
const LINK = 'https://www.google.com/maps/place/EnBW+Ladestation/@50.7,8.2,17z/data=!3d50.7001!4d8.2001';
const punkte = neuesBlatt('Stationen', [KOPF.slice(),
  ['p001', 'x', 'AMAG Lausanne', '', 'Migrol', 43, 1, 'beide', '', 'AMAG', 'Av. de Provence 2, 1007 Lausanne, Schweiz', 46.52261, 6.61335, '', 'bleibt'],
  ['p007', 'x', 'E.ON West', 'A45', '', 150, 4, 'rueck', '', 'E.ON', 'Adr, Deutschland', 50.9, 8.0, '', '']]);
const blaetter = [punkte, neuesBlatt('Gelöscht', [['id', 'Name', 'gelöscht am'], ['p012', 'alt', 'x']])];
const datei = { getSheetByName: n => blaetter.find(b => b.name === n) || null, insertSheet(n) { const b = neuesBlatt(n, []); blaetter.push(b); return b; },
  deleteSheet(b) { blaetter.splice(blaetter.indexOf(b), 1); }, setActiveSheet() {}, moveActiveSheet() {} };
const SpreadsheetApp = { openById: () => datei, flush() {} };
const ablage = { SCHLUESSEL: 'S' };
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

// Einmaliger Umzug in den Tab „Stationen".
const zeileAlt = (id, name, notiz, lat) => [id, 'link-' + id, name, 'Weg', notiz, 150, 4, 'beide', '', 'X', 'Adr, Deutschland', lat, 8, 'ok', ''];
blaetter.length = 0;
const altes = neuesBlatt('Ladepunkte', [KOPF.slice(),
  zeileAlt('p001', 'fällt weg', '', 46.5), zeileAlt('p022', 'AMAG Crissier', 'Coop Restaurant', 46.544454),
  zeileAlt('p007', 'Zuchwil', 'von mir geändert', 47.2), zeileAlt('p200', 'selbst angelegt', 'neu', 45)]);
blaetter.push(altes);
const davor = JSON.stringify(altes.zeilen);
const u = post('stationen');
const neuer = blaetter.find(b => b.name === 'Stationen');
const hat = id => u.stationen.find(x => x.id === id);
pruefe(u.ok && neuer && JSON.stringify(altes.zeilen) === davor, 'Umzug: alter Tab unverändert');
pruefe(!hat('p001') && hat('p200') && hat('p022') && hat('p007'), 'Umzug: Gestrichene fehlen, Eigenes bleibt');
pruefe(/Einkaufszentrum/.test(hat('p022').notiz) && hat('p007').notiz === 'von mir geändert', 'Umzug: Notiz nur ersetzt, wenn unverändert');
const dazu = u.stationen.filter(x => Number(x.id.slice(1)) > 200);
pruefe(dazu.length === 16 && new Set(u.stationen.map(x => x.id)).size === u.stationen.length, 'Umzug: 16 neue mit freien Nummern');
pruefe(dazu.every(x => x.leistungen.join() === '100' && x.adresse && x.betreiber) && dazu.some(x => x.richtung === 'hin') && dazu.some(x => x.richtung === 'rueck'), 'Umzug: neue vollständig');
const k = neuer.zeilen[0];
pruefe(!k.includes('Straße') && !k.includes('Status') && k.includes('Favorit') && k.includes('Strecke') && k.includes('km'), 'Umzug: Spalten');
const lk = neuer.zeilen[0].indexOf('Lader je kW');
pruefe(lk >= 0 && neuer.zeilen.every((z, n) => !n || typeof z[lk] === 'string'), 'Lader: Spalte angelegt');
const lad = w => post('stationAendern', { id: 'p007', werte: w }).stationen.find(x => x.id === 'p007').lader;
pruefe(JSON.stringify(lad({ lader: [[50, 2], [300, 4]] })) === '[[300,4],[50,2]]', 'Lader: von der App, größte Leistung zuerst');
pruefe(neuer.zeilen.find(z => z[0] === 'p007')[lk] === '4×300, 2×50', 'Lader: lesbar im Sheet');
neuer.zeilen.find(z => z[0] === 'p007')[lk] = '1x150 ; 2 X 50 kW';
pruefe(JSON.stringify(lad({ notiz: 'n' })) === '[[150,1],[50,2]]', 'Lader: von Hand anders geschrieben, bleibt stehen');
pruefe(lad({ lader: [] }) === undefined && lad({ lader: ['Unsinn', [0, 3]] }) === undefined, 'Lader: leer und Unsinn');
pruefe(post('stationen').stationen.length === u.stationen.length && blaetter.filter(b => /^Stationen/.test(b.name)).length === 1, 'Umzug: nur einmal');

console.log(fehler ? '\n' + fehler + ' Fehler' : '\nAlle Tests bestanden');
process.exit(fehler ? 1 : 0);
