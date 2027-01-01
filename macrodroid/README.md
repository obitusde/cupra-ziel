# MacroDroid-Makro „Cupra" – Ziel automatisch ans Auto senden

Stand 1.1.2027 · Makro **v10.7** (`Cupra-v10.7.macro`, braucht **Shizuku** wie die Stempel-Makros) · für **Pixel 8** (1080 × 2400), myCupra 2.15, Anzeige- und Schriftgröße Standard

Cupra-Ziel (und die Ladeplanung) rufen den Webhook `https://trigger.macrodroid.com/<Geräte-ID>/cupra?ziel=<Text>` auf.
Das Makro macht dann das, was man sonst von Hand tut:

| # | Aktion | Wert |
|---|---|---|
| 1 | Zwischenablage füllen | `{v=ziel}` |
| 2 | Intent (Activity) | `android.intent.action.VIEW`, Daten `cupra://map`, Paket `com.cupra.mycupra` |
| 3 | Warten | 3 s |
| 4 | UI-Interaktion Klick (Text) | `OK` → schließt „PARKPOSITION NICHT VERFÜGBAR" (kommt bei eingeschalteter Zündung); ohne Hinweis passiert nichts |
| 5 | Warten | 1 s |
| 6 | UI-Interaktion Klick (Text) | `Suche` → Suchfeld, Tastatur geht auf |
| 7 | Warten | 1 s |
| 8 | UI-Interaktion Klick (Text) | `OK` → falls der Hinweis erst später kam |
| 9 | Warten | 1 s |
| 10 | UI-Interaktion Klick (Text) | `Suche` noch einmal (Tastatur wieder öffnen, falls der Hinweis sie geschlossen hat) |
| 11 | Warten | 1 s |
| 12 | UI-Interaktion Klick (x,y) | **570, 1553** = Zwischenablage-Vorschlag über der Tastatur (Gboard) |
| 13 | Warten | 2 s |
| 14 | UI-Interaktion Klick (x,y) | **540, 470** = Mitte der ersten Trefferzeile |
| 15 | Warten | 2 s |
| 16 | Bildschirm prüfen (`CheckTextOnScreenAction`) | „Fahrzeug senden" sichtbar? → `cupra_knopf`; sonst bis 7× 1 s warten und erneut prüfen |
| 17 | Wenn nie gesehen | wie v7: Klick **540, 2260**, Startbildschirm, myCupra beenden, „Ziel gesendet? Knopf nicht erkannt …" |
| 18 | Wenn gesehen: a) Text-Klick | Regex `(?i).*fahrzeug senden.*` (Groß-/Kleinschreibung egal), 2 s, erneut prüfen |
| 19 | b) noch da | **Bildschirminhalt lesen** → `cupra_seite`, Shell (Shizuku) sucht „fahrzeug senden" und tippt `input tap` auf `centerX/centerY` (nicht gefunden → 540, 2260), 2 s, erneut prüfen |
| 20 | Knopf weg | 2 s, Startbildschirm, myCupra beenden, „Ziel gesendet: {v=ziel}" |
| 21 | Knopf immer noch da | myCupra bleibt offen, Meldung „Nicht gesendet – bitte selbst AN DAS FAHRZEUG SENDEN tippen" |

## Einrichten (neues Handy)

1. **MacroDroid** installieren, Bedienungshilfe für MacroDroid erlauben (fragt beim ersten UI-Klick).
2. Einmalig am PC (USB-Debugging an, Handy angesteckt), adb liegt z. B. unter `D:\Coding\geraete-pc-sync\tools\platform-tools\`:
   ```
   adb shell pm grant com.arlosoft.macrodroid android.permission.WRITE_SECURE_SETTINGS
   ```
3. `Cupra-v10.7.macro` aufs Handy laden → MacroDroid → ⋮ → **Import**. Ältere Fassungen ausschalten (alle hören auf `cupra`).
4. Im Makro beim Auslöser „Webhook (URL)" die Adresse kopieren und in **Cupra-Ziel → Einstellungen → MacroDroid-Webhook** eintragen.
   Die Adresse enthält die Geräte-ID → **nie ins Repo, nicht teilen.**
5. Test: Cupra-Ziel → Favorit antippen. Handy muss entsperrt sein, Bildschirm an, hochkant.

## Was gelernt wurde (19.10.2026)

- „Paste" von MacroDroid nimmt das myCupra-Suchfeld nicht an (läuft ohne Fehler, Feld bleibt leer).
- Klick per Text findet „Einfügen" (System-Popup nach Langdruck) und „AN DAS FAHRZEUG SENDEN" nicht → Koordinaten.
  Das Log meldet das nicht als Fehler; erkennen nur am Bildschirm (Tippstellen sind eingeblendet: `showTouchLocation`).
- Treffer-Klick bei y = 650 traf bei zweizeiligen Treffern („Beuler Weg 35" / „58809 Neuenrade") die **zweite** Zeile → 470.
- Koordinaten gelten nur für dieses Handy und dieses myCupra-Layout. Nach einem myCupra-Update oder bei anderer
  Anzeigegröße: Screenshot an der hängenden Stelle machen, Werte neu bestimmen (Screenshot-Pixel × 1,2 bei 900 px breiten Bildern).
- Datei-Format: JSON, Aktionen in `macro.m_actionList` (`m_classType`, `uiInteractionConfiguration.clickOption` 1 = Text,
  2 = Koordinaten `xyPoint`). Beim Ändern neue `m_GUID`/`m_SIGUID` vergeben und `m_name` hochzählen.

## Hinweis „PARKPOSITION NICHT VERFÜGBAR" (26.10.2026, v6)

- myCupra zeigt auf der Karte den Parkplatz des Autos. Bei eingeschalteter Zündung gibt es keinen Standort →
  Hinweis mit „OK", der die Karte verdeckt. Kommt also fast immer, wenn man im Auto sitzt.
- Der „OK"-Knopf liegt bei ca. **540, 1527**, fast auf dem Zwischenablage-Vorschlag (570, 1553): kam der Hinweis
  erst nach „Suche", traf v5 „OK" statt Einfügen → Suchfeld blieb leer.
- v6 klickt „OK" per Text (wie „Suche") vor und nach „Suche" und tippt danach „Suche" noch einmal.
  **Noch nicht getestet:** ob der Text-Klick „OK" findet. Wenn nicht: Screenshot mit Hinweis → auf Koordinaten umstellen.

## Senden-Knopf (26.10.2026, v7)

- Bei Zündung an (Detailblatt mit „0 min (0.0 km)", darunter weitere Knöpfe) reicht der Knopf von y ≈ 2172 bis 2296.
  v6 tippte mit 2296 genau auf den unteren Rand → nichts passierte. v7: **2260**, liegt auch noch im Bereich der
  ursprünglichen Einmessung (v3, Knopf um 2296), falls das Blatt ohne Zündung tiefer sitzt.

## Senden-Knopf dort tippen, wo er ist (4.11.2026, v8)

- 4.11.: Einmal tippte v7 daneben, kurz danach klappte es (Screenshot 19:53: Knopf y ≈ 2172–2296, also genau wo v7 tippt).
  Vermutung: Detailblatt noch nicht oben (Strecke wird berechnet) oder anders hoch → feste Stelle unzuverlässig.
- v8 wartet, bis „Fahrzeug senden" zu sehen ist (bis ca. 10 s), versucht a) Text-Klick ohne Groß-/Kleinschreibung
  (Verdacht: am 19.10. scheiterte der Text-Klick an „AN DAS FAHRZEUG SENDEN", weil der Knopf intern anders geschrieben ist),
  dann b) Position aus „Bildschirminhalt lesen" + Shizuku-`input tap` (gleicher Parser wie `stempeln/skripte/kopf.sh`).
  Ob gesendet wurde, zeigt die erneute Prüfung: Knopf weg = gesendet.
- **Ungetestet:** ob MacroDroid den Knopftext in myCupra sieht (`Suche`/`OK` sieht es). Wenn nicht → v8 tippt wie v7 auf
  die feste Stelle und meldet „Knopf nicht erkannt". Neue globale Variablen: `cupra_knopf` (Ja/Nein), `cupra_seite` (Wörterbuch).

## v9 (10.12.2026): Bild nach jedem Schritt + Knopf per Pixelsuche

- Anlass: v8 erkannte den Knopftext nie und tippte per Rückfall (540,2260) auf „Service Partner"; die Läufe waren nie gleich.
- Jeder Lauf legt `Download/cupra/<Tag-Uhrzeit>/` an: Bilder `00-start` … `07-treffer-getippt`, `08-blatt`, `09-vor-tipp`, `10-nach-tipp`, `11-ende` + `log.txt` (Ziel, Zeiten, gefundene Streifen). Ältere als 3 Tage werden gelöscht.
- Knopfsuche (`screencap` roh, Shizuku): Spalte x=100 ab y=1400, weißer Streifen 80–180 px hoch, zusätzlich weiß bei x=980 → Mitte antippen. Nichts gefunden (10 Versuche): **nichts tippen**, myCupra bleibt offen, Benachrichtigung.
- Danach: kein zweiter Tipp; Log meldet, ob der Knopf noch sichtbar ist. Benachrichtigung „Getippt bei y=…".
- **Ungetestet auf dem Handy** (lokal nur mit künstlichen Bildern geprüft). Rückmeldung: Bilder + `log.txt` eines misslungenen Laufs.

## v9.1 (10.12.2026): auf die Trefferliste warten

- v9 klappte zweimal (Beaulieu, Golden Mango). Ursache des alten Fehlers vermutlich: der Treffer-Tipp (540,470) kam, bevor die Liste da war, und traf die Schaltfläche „Service Partner" der Karte (liegt genau dort).
- v9.1 tippt den ersten Treffer erst, wenn im Bild die Liste steht (Punkte bei x=1000, y=500/540/580 neutral dunkel; Karte ist bläulich), bis 12 s. Sonst: nichts tippen, Bild `07-keine-liste`, Benachrichtigung, Knopfsuche entfällt (Marker `abbruch` im Laufordner).
- Benachrichtigung zeigt wieder y (Fehler in v9: Wert wurde beim Nachprüfen überschrieben).
- Gegen echte Handy-Bilder des Laufs vom 10.12. geprüft (Liste erkannt, Karte nicht, Knopf Mitte y≈2234, danach weg). Auf dem Handy ungetestet.

## v10 (17.12.2026): ohne feste Pausen, kleines Protokoll, ein Fehlerbild

- v9/v9.1 liefen auf dem Pixel mehrfach ok (Christof 10.12.). Wunsch: Bilder raus, Protokoll der letzten 3 Läufe, schnell *und* robust = nur so lange warten wie nötig, nie schneller als die App.
- **Bildprüfung statt Pausen** (`screencap` roh im Speicher, nichts wird gespeichert): Karte da → [Text „OK", „Suche"] → Tastatur + Zwischenablage-Chip da (sonst Tipp ins Suchfeld 540,246) → Chip tippen → Trefferliste da → ersten Treffer tippen → Senden-Knopf da und **stabil** (2× gleiche Stelle) → tippen → **grüner Haken „Sonderziel … gesendet"** abwarten → Startbildschirm, myCupra beenden. Höchstzeiten: Karte 12 s, Tastatur 3+5 s, Chip 5 s, Liste 12 s, Knopf 15 s, Haken 10 s.
- Farben/Punkte stammen aus echten Läufen (Pixel 8, dunkler Modus, myCupra 2.15): Karte (36,47,62), Tastatur (51,43,31), Liste (21,22,23). Ändert sich Aussehen/Modus/myCupra → `kopf.sh` anpassen.
- **Fehler:** Zeit um → nichts weiter tippen, myCupra offen lassen, Benachrichtigung, ein Bild `Download/cupra/fehler-<Tag>-<Zeit>.png` (die letzten 3), Marker `abbruch` (Folgeschritte machen nichts). Kein Haken nach dem Senden: „Gesendet? … bitte in myCupra prüfen", myCupra bleibt offen.
- **Protokoll:** `Download/cupra/log.txt` = die letzten 3 Läufe (neuester oben), je Zeile Uhrzeit + „X da nach N ms", Tipp-Positionen, Gesamtdauer. Rohdaten `protokoll/lauf.0..2`.
- Quellen: `macrodroid/cupra-skripte/*.sh`; bauen mit `python3 macrodroid/cupra-bauen.py` (nimmt die Hülle aus `Cupra-v9.1.macro`, setzt Kategorie „Auto & Vehicles").
- Lokal gegen echte Handy-Bilder beider Läufe vom 10.12. geprüft (Normalfall, Karte nie da, Tastatur nur per Fallback-Tipp, keine Bestätigung). **Auf dem Handy ungetestet.**

## v10.1 (19.12.2026): Hinweis „Parkposition nicht verfügbar" selbst quittieren

- Fehler im ersten v10-Lauf (Zündung an, `fehler-19-151056.png`): der Hinweis „PARKPOSITION NICHT VERFÜGBAR" dunkelt die Karte ab → v10 wartete auf die Karte und brach nach 12 s ab. v7–v9 klickten den Text „OK" ohne Wartebedingung; v10 hatte das zwar noch, aber erst *nach* dem Warten.
- `2-karte.sh`: Schleife bis 15 s – erkennt den weißen OK-Knopf (Punkte 200/1500, 540/1450, 900/1500) und tippt 540,1497 (bis 3×), danach „Karte da".
- **Karte-da-Prüfung neu, unabhängig vom Kartenausschnitt** (mit Zündung an zeigt myCupra Europa statt Straßenkarte): Suchleiste neutral dunkel (540,246) + Knopf „Ebenen" Farbe (21,24,30) bei 948,660/700. Abgedunkelt (Hinweis) zählt nicht.
- Lokal gegen das echte Fehlerbild geprüft (Hinweis erkannt, OK getippt, danach Karte erkannt; Hinweis bleibt → Fehler nach 15 s). Auf dem Handy ungetestet.

## v10.2 (19.12.2026): schnellere Knopfsuche, ausführliches Protokoll

- Protokoll vom ersten v10-Lauf (15:06, Zündung aus, ok, **37,2 s**): Karte 4,5 s (inkl. App-Start), Tastatur 1,0 s, Chip 0,5 s, Liste 1,1 s, **Senden-Knopf 24,8 s**, Haken 1,5 s. Das Makro wartete auf sich selbst: `knopf()` las ~250 Bildpunkte einzeln (je `od`-Aufruf), `stabil()` machte das zweimal.
- Jetzt: Raster 12 px statt 4 (~75 Lesevorgänge, Streifen 72–180 px), `stabil()` prüft nur 4 Punkte. Erwartung ≈ 15 s pro Lauf (Schätzung, am Handy zu bestätigen: Zeile „Probe-Suchlauf Knopf dauert … ms").
- **Mehr Protokoll** (`Download/cupra/log.txt`, jetzt 5 Läufe): Anzahl Prüfungen je Schritt, „Bildabzug dauert … ms", Probe-Suchlauf Knopf, Hinweis-Quittierungen; **bei jedem Fehler** zusätzlich „Zustand: karte/hinweis/tastatur/pille/liste/knopf = ja/nein" und die Farben (r,g,b) an allen Prüfpunkten – damit lässt sich ohne Bild sehen, was die Prüfung gesehen hat.
- Die Dateien-App zeigt `.txt` in der Ansicht „Downloads" nicht; Christof hat die Datei trotzdem geschickt (über „Interner Speicher" bzw. Teilen).
- Lokal gegen echte Handy-Bilder geprüft (Normalfall beider Läufe, Hinweis, Hinweis bleibt, Liste nie, Rotation). Auf dem Handy ungetestet.

## v10.3 (20.12.2026): Hinweis „Parkposition" kann auch später kommen

- Protokoll 20.12.: v10.2 lief ok bei Abfahrt (06:44, 15,9 s; 19.12. 16,9–17,5 s). Fehler 06:52: Karte da → Tastatur → Chip getippt (Text eingefügt) → **erst dann** kam der Hinweis „PARKPOSITION NICHT VERFÜGBAR" (Zündung an), schloss die Tastatur und verdeckte alles → Trefferliste nie, Abbruch nach 12 s. Zustand im Protokoll: `hinweis=ja`, `tastatur=nein`, OK-Stelle (250,250,250). Der Hinweis erscheint also nicht immer gleich früh (19.12. 17:02: schon nach 1 s).
- Jetzt **in jedem Wartepunkt** (`warte`, `karte_warten` in `kopf.sh`): Hinweis erkannt → OK (540,1497) tippen, danach 5 s Restzeit; bis 5× je Skript.
- Kommt danach trotzdem keine Trefferliste (Eingabe evtl. verloren): `3-eingabe.sh` startet myCupra **einmal neu** (`am force-stop` + `am start -a VIEW -d cupra://map -p com.cupra.mycupra`), wartet auf die Karte, tippt ins Suchfeld und macht Chip → Liste → Treffer noch einmal. Erst dann Fehler (Zustand + Farben + Bild).
- Probe-Suchlauf des Senden-Knopfs entfernt (kostete 2,5–3 s je Lauf); Suchbereich ab y=1700 (~58 statt ~75 Lesevorgänge).
- Skripte: `1-start`, `2-karte`, `3-eingabe` (ersetzt `3-suche` + `4-treffer`), `4-senden`. Makro hat jetzt 8 Aktionen.
- Lokal mit Szenen-Simulation (echte Handy-Bilder, Hinweis spät → Liste kommt / kommt nie / Neustart / wieder Hinweis) geprüft. Der Neustart per `am start` am Handy **ungetestet**.

## v10.4 (22.12.2026): Diagnose statt Neustart

- Protokoll 21.12. früh: v10.3 scheiterte zweimal (07:16, 07:23) nach dem Chip-Tipp (Trefferliste kam nicht, bei 07:23 auch kein Hinweis), danach zwei Läufe ohne Änderung ✅ („flüssig und schnell"). Fehler also sporadisch, Ursache offen (Verdacht: myCupra morgens direkt nach dem Start träge – unbelegt).
- Der Neustart-Versuch half nie: nach dem Neustart fehlte der Zwischenablage-Chip (Gboard bietet ihn nur einmal an, Fehlerbild 07:23 zeigte leeres Suchfeld). → **entfernt**; bei Fehler bleibt der Bildschirm wie er ist und wird als Fehlerbild gesichert (zeigt endlich den Moment des Ausbleibens).
- Zusätzlich im Fehlerprotokoll: `Vordergrund:` (welche App vorne ist, per `dumpsys window`; ob das über Shizuku antwortet, ist ungetestet).
- Hinweis-Erkennung (`hinweis_da`) verlangt jetzt abgedunkelte myCupra-Suchleiste (≤ 14) – ein weißer Fremdschirm (Google Maps am 21.12. 07:16:27) löste vorher fälschlich „OK" aus. Lokal an den echten Bildern geprüft (nur Hinweisbild = ja).
- Normaler Ablauf und Tempo unverändert, keine zusätzlichen Bilder bei erfolgreichen Läufen.

## v10.5 (24.12.2026): Trefferliste auch bei nur einem Treffer, Wiederholung bei fehlendem Senden-Knopf

- Protokoll 23./24.12.: v10.4 ✅ 24.12. 11:56 (Hinweis 2× quittiert, 19,5 s) und 23.12. 22:40 (Hinweis erst nach der Karte, Tastatur zu → Suchfeld getippt, 19,4 s). ❌ 23.12. 17:48: Ziel „Carrefour de Villereuse 2A": Fehlerbild zeigt Text korrekt eingefügt und **einen** Treffer („Parking de Villereuse SA"), aber `Liste=…` fiel durch.
- **Ursache:** `liste_da` prüfte x=1000 bei y=500/540/580; bei nur 1 Treffer endet die Liste bei y≈575, der dritte Punkt lag auf der Karte (36,47,62) → „Liste nicht da". Neue Punkte **y=400/470/540**; an allen echten Bildern geprüft (1 Treffer, 2 Treffer, lange Listen = ja; leere Karte mit Tastatur, Weltkarte, App-Start = nein). Erklärt sehr wahrscheinlich auch die Früh-Ausfälle vom 21.12. (07:16/07:23, dort ohne Bild nicht belegt).
- **Zweiter Fall (21.12. 16:26, v10.3):** nach dem Treffer-Tipp zeigte myCupra die Weltkarte mit dem Suchtext, kein Detailblatt → Senden-Knopf nie da. Jetzt: nach 8 s ohne Knopf Bild + Zustand sichern, Suchfeld antippen (Text steht noch, kein Chip nötig), Liste abwarten, Treffer **einmal erneut** tippen, dann noch 12 s auf den Knopf. Einzelfall, ob die Wiederholung dort hilft: ungetestet.
- Debug: Fehlerbilder jetzt die letzten 5 (statt 3), Farbwerte der drei Listen-Punkte einzeln im Protokoll, Eingabe-Schritte als `eingeben()`/`treffer_nochmal()` in `kopf.sh` (3-eingabe und 4-senden rufen sie).
- Lokal in Szenen geprüft: lange Liste, 1-Treffer-Liste (echtes Bild vom 23.12.), Weltkarte → Wiederholung → Senden. Normaler Ablauf und Tempo unverändert.

## v10.6 (26.12.2026): Liste am oberen Rand erkennen, frühes Fehlerbild

- 25.12. 12:02 ✅ v10.5 (18,6 s). ❌ 26.12. 14:31 („P5 Wiesbaden Hauptbahnhof, Salzbachstraße, …"): Liste nicht erkannt; Christof tippte während des Wartens den (einzigen) Treffer und „Senden" selbst. Das Fehlerbild kam erst nach dem Senden und zeigt die Liste nicht → Ursache nicht belegt (Vermutung: niedriger Eintrag, unterster Prüfpunkt auf der Karte).
- `liste_da` = Listenhintergrund (21,22,23) bei x=1000, y=420 und 450 (direkt unter dem Suchfeld). An allen echten Bildern geprüft: 1 Treffer, 2 Treffer, lange Listen = ja; Karte, leere Suche mit Tastatur, Weltkarte, fremde App, Hinweis, Detailblatt = nein. Sehr langer Suchtext (3 Zeilen im Feld) ungeprüft.
- Ist nach 4 s keine Liste erkannt: sofort Bild + Farbwerte, dann noch 8 s warten. Normale Läufe (~1,5 s) unverändert.

## v10.7 (1.1.2027): keine Erfolgsmeldung mehr

- Christof: v10.6 „geht jetzt". Die Benachrichtigung „Ziel ans Auto gesendet (x s)" entfällt; Fehler werden weiter per Benachrichtigung gemeldet, die Dauer steht in `log.txt`. Ablauf sonst unverändert.
