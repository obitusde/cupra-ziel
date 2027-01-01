#!/usr/bin/env python3
"""Baut macrodroid/Cupra-v10.macro: Huelle (Aktionen, Trigger) aus Cupra-v9.1.macro,
Shell-Skripte aus macrodroid/cupra-skripte/ (kopf.sh + <n>-name.sh).
Aufruf: python3 macrodroid/cupra-bauen.py   (im Repo-Hauptverzeichnis)"""
import json, copy, random, os
D = os.path.dirname(os.path.abspath(__file__))
S = os.path.join(D, 'cupra-skripte')
NAME, DATEI = 'Cupra v10.7', 'Cupra-v10.7.macro'
KATEGORIE = 'Auto & Vehicles'
sig = lambda: random.randint(-2**62, 2**62)
d = json.load(open(os.path.join(D, 'Cupra-v9.1.macro')))
m = d['macro']; A = m['m_actionList']
kopf = open(os.path.join(S, 'kopf.sh')).read()
vorlage = [a for a in A if a['m_classType'] == 'ShellScriptAction'][0]
def shell(nr, kommentar, timeout):
    a = copy.deepcopy(vorlage)
    a.update(m_script=kopf + open(os.path.join(S, nr)).read(), m_comment=kommentar,
             timeoutSeconds=timeout, m_SIGUID=sig())
    return a
ok = [a for a in A if a['m_classType'] == 'UIInteractionAction'][0]    # Text "OK"
suche = [a for a in A if a['m_classType'] == 'UIInteractionAction'][1]  # Text "Suche"
assert ok['uiInteractionConfiguration']['textContent'] == 'OK' and suche['uiInteractionConfiguration']['textContent'] == 'Suche'
clip, intent = A[1], A[2]
m['m_actionList'] = [
    shell('1-start.sh', 'Neuer Lauf, Protokoll der letzten 5 Laeufe', 20),
    clip, intent,
    shell('2-karte.sh', 'Warten bis myCupra bereit ist, Hinweis Parkposition quittieren', 30),
    ok, suche,
    shell('3-eingabe.sh', 'Ziel einfuegen, ersten Treffer tippen; bei Fehlschlag Bild und Zustand sichern', 50),
    shell('4-senden.sh', 'Senden-Knopf suchen, tippen, auf Bestaetigung warten, Startbildschirm, myCupra beenden, bei fehlendem Knopf Treffer einmal erneut', 80),
]
m['m_name'] = NAME; m['m_GUID'] = sig(); m['m_category'] = KATEGORIE
m['m_description'] = (
 "Ablauf: Der Webhook 'cupra' liefert das Ziel. Das Makro oeffnet myCupra, fuegt das Ziel aus der Zwischenablage ins Suchfeld ein, "
 "tippt den ersten Treffer und dann 'AN DAS FAHRZEUG SENDEN'. Nach jedem Schritt wartet es genau so lange, bis die App im Bild bereit ist "
 "(nicht laenger als noetig, nicht frueher als die App). Am Ende sieht es den gruenen Haken 'Sonderziel wurde zum Fahrzeug gesendet', "
 "geht zum Startbildschirm und beendet myCupra; bei Erfolg kommt keine Benachrichtigung. "
 "Du musst nur: Handy entsperrt und hochkant, Shizuku laeuft. "
 "Klappt ein Schritt nicht (Zeit um), tippt es nichts weiter, laesst myCupra offen und meldet es per Benachrichtigung; dann den Ort selbst waehlen und senden. "
 "Protokoll der letzten 3 Laeufe: Download/cupra/log.txt. Bei einem Fehler wird ein Bild Download/cupra/fehler-<Tag>-<Zeit>.png gespeichert (die letzten 3). "
 "v10.7 (1.1.2027): keine Benachrichtigung mehr nach erfolgreichem Senden (nur noch bei Fehlern). v10.6 (26.12.2026): Trefferliste wird am Listenhintergrund direkt unter dem Suchfeld erkannt (egal wie kurz sie ist); ist sie nach 4 s nicht erkannt, wird sofort ein Bild gesichert und weiter gewartet. v10.5 (24.12.2026): Trefferliste wird auch bei nur 1 Treffer erkannt (Fehler 23.12.: Liste war da, Pruefpunkt lag schon auf der Karte); kommt nach dem Treffer-Tipp kein Senden-Knopf, wird ein Bild gesichert und der Treffer einmal erneut getippt; mehr Fehlerbilder (5) und genaueres Protokoll. Normaler Ablauf und Tempo unveraendert. v10.4 (22.12.2026): normaler Ablauf und Tempo unveraendert; bei einem Fehler wird der Bildschirm im Moment des Ausbleibens gesichert (Bild, Zustand, Vordergrund-App) statt myCupra neu zu starten; der Hinweis Parkposition wird nur noch erkannt, wenn myCupra abgedunkelt ist. v10.3 (20.12.2026): Hinweis Parkposition wird in jedem Schritt quittiert (kam einmal erst nach dem Einfuegen), bei Fehlschlag der Eingabe startet myCupra einmal neu; Probe-Suchlauf entfernt (3 s gespart). v10.2 (19.12.2026): Knopfsuche ca. 3x schneller (Lauf 15:06 brauchte 25 s allein dafuer), ausfuehrlicheres Protokoll (Pruefungen, Bildabzug-Dauer, Zustand und Farben beim Fehler), 5 Laeufe. v10.1 (19.12.2026): quittiert den Hinweis Parkposition nicht verfuegbar (Zuendung an) selbst, erkennt die Karte unabhaengig vom Ausschnitt. v10 (17.12.2026): keine festen Pausen mehr, Bildpruefung vor jedem Schritt, keine Dauer-Bildschirmfotos, Kategorie Auto & Vehicles. "
 "v9.1: wartet auf die Trefferliste. v9: Knopf per Pixelsuche.")
for g in d['globalVariables']:
    if g['m_name'] == 'ziel': g['m_stringValue'] = ''
json.dump(d, open(os.path.join(D, DATEI), 'w'), ensure_ascii=False)
print(DATEI, [a['m_classType'][:5] for a in m['m_actionList']])
