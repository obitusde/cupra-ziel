# Cupra v10 - gemeinsamer Kopf: Protokoll (letzte 3 Laeufe), Bildpruefung, Warten, Fehlerbild
B=/sdcard/Download/cupra; R=/data/local/tmp/cupra.raw; L=$B/protokoll
ms() { t=$(date +%s%N); case "$t" in ""|*[!0-9]*) t=$(date +%s)000;; *) t=${t%??????};; esac; echo $t; }
log() { echo "$(date +%T) $*" >> $L/lauf.0; cat $L/lauf.0 $L/lauf.1 $L/lauf.2 $L/lauf.3 $L/lauf.4 > $B/log.txt 2>/dev/null; return 0; }
melde() { cmd notification post -S bigtext -t "Cupra-Ziel" cupra "$1" </dev/null >/dev/null 2>&1; }
# Zustand beim Fehler ins Protokoll: welche Pruefungen stimmen, Farben an den Pruefpunkten
zustand() { roh || { log "Zustand: Bildabzug fehlgeschlagen (Datei leer oder Format unbekannt)"; return 0; }
  z=""; for f in karte_da hinweis_da tastatur_da pille_da liste_da; do if $f; then z="$z ${f%_da}=ja"; else z="$z ${f%_da}=nein"; fi; done
  if knopf; then z="$z knopf=y$KY"; else z="$z knopf=nein"; fi
  log "Zustand:$z"
  log "Vordergrund: $(dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | cut -c1-120)"
  c=""; for p in "540 246 Suchleiste" "948 660 Ebenen" "540 1497 OK-Stelle" "60 1700 Tastatur" "700 1553 Chip" "1000 420 Liste1" "1000 450 Liste2" "1000 540 Liste3" "100 2230 Knopf"; do set -- $p; px $1 $2; c="$c $3=$P1,$P2,$P3"; done
  log "Farben (r,g,b):$c (Bild ${W}x${H}, Kopf $HDR)"; return 0; }
# Fehler: Protokoll, Bild (die letzten 5 bleiben), Marker fuer die Folgeschritte, Meldung, Ende
# Bild sichern (nur im Fehlerfall, normale Laeufe machen keine Bilder); es bleiben die letzten 5
bild() { screencap -p $B/fehler-$(date +%d-%H%M%S).png </dev/null >/dev/null 2>&1
  ls -1t $B/fehler-*.png 2>/dev/null | tail -n +6 | while read f; do rm -f "$f"; done; }
fehler() { log "FEHLER: $1"; zustand; bild
  echo 1 > $B/abbruch; rm -f $R; melde "$1 (Bild: Download/cupra)"; exit 0; }
# Bildschirm als Rohdaten lesen: setzt W H HDR (Kopf 16 oder 12 Byte)
roh() { screencap $R </dev/null >/dev/null 2>&1; [ -s $R ] || return 1
  set -- $(od -An -tu4 -N 8 $R); W=$1; H=$2; G=$(wc -c < $R)
  if [ "$G" -eq $((16 + W*H*4)) ]; then HDR=16; elif [ "$G" -eq $((12 + W*H*4)) ]; then HDR=12; else return 1; fi; return 0; }
px() { o=$((HDR + ($2*W + $1)*4)); set -- $(od -An -tu1 -j $o -N 3 $R); P1=$1; P2=$2; P3=$3; }
# Pixel (x,y) liegt bei Farbe (r,g,b) +- Toleranz?
nah() { px $1 $2; a=$((P1-$3)); b=$((P2-$4)); c=$((P3-$5)); a=${a#-}; b=${b#-}; c=${c#-}
  [ $a -le $6 ] && [ $b -le $6 ] && [ $c -le $6 ]; }
# Pruefungen (Pixel 8, 1080x2400, dunkler Modus, myCupra 2.15; Farben aus echten Laeufen)
dunkel() { px $1 $2; mx=$P1; mn=$P1; for v in $P2 $P3; do [ $v -gt $mx ] && mx=$v; [ $v -lt $mn ] && mn=$v; done
  [ $mx -le 45 ] && [ $((mx-mn)) -le 8 ]; }
# myCupra-Oberflaeche da (unabhaengig vom Kartenausschnitt): Suchleiste dunkel + Knopf "Ebenen" (21,24,30); abgedunkelt (Hinweis) = nein
karte_da() { dunkel 540 246 && nah 948 660 21 24 30 6 && nah 948 700 21 24 30 6; }
# Hinweis "PARKPOSITION NICHT VERFUEGBAR" (Zuendung an): weisser OK-Knopf
# nur wenn myCupra abgedunkelt ist (Suchleiste (8,9,9) statt (21,22,23)); eine weisse Fremd-App (z.B. Google Maps) zaehlt nicht
hinweis_da() { px 540 246; [ $P1 -le 14 ] && [ $P2 -le 14 ] && [ $P3 -le 14 ] && weiss 200 1500 && weiss 540 1450 && weiss 900 1500; }
tastatur_da() { nah 60 1700 51 43 31 6 && nah 540 1700 31 25 16 8; }
pille_da() { tastatur_da && nah 700 1553 51 43 31 6; }
# Trefferliste: Listenhintergrund (21,22,23) direkt unter dem Suchfeld, egal wie kurz die Liste ist; ohne Liste ist dort die Karte
liste_da() { nah 1000 420 21 22 23 4 && nah 1000 450 21 22 23 4; }
weiss() { px $1 $2; [ $P1 -ge 235 ] && [ $P2 -ge 235 ] && [ $P3 -ge 235 ]; }
# Weissen Senden-Knopf suchen: Spalte x=100 ab y=1700 in Schritten von 12 px (ca. 58 Lesevorgaenge),
# weisser Streifen 72-180 px hoch, in der Mitte auch weiss bei x=980: setzt KY = Mitte
knopf() { KY=""; y=1700; lauf=0; start=0
  while [ $y -lt $((H-12)) ]; do
    if weiss 100 $y; then [ $lauf -eq 0 ] && start=$y; lauf=$((lauf+1))
    else
      if [ $lauf -ge 6 ]; then
        ende=$((y-12)); mitte=$(( (start + ende) / 2 ))
        if [ $lauf -le 15 ] && weiss 100 $mitte && weiss 980 $mitte; then KY=$mitte; return 0; fi
      fi
      lauf=0
    fi
    y=$((y+12))
  done; return 1; }
# Knopf muss nach kurzer Pause noch an derselben Stelle stehen (Blatt faehrt sonst noch hoch): nur 4 Punkte pruefen
stabil() { knopf || return 1; a=$KY; sleep 0.25; roh || return 1
  weiss 100 $a && weiss 980 $a && weiss 100 $((a-40)) && weiss 100 $((a+40)); }
# Gruener Haken der Bestaetigung "Das Sonderziel wurde zum Fahrzeug gesendet"
gruen_da() { n=0; for y in 2212 2220 2232; do o=$((HDR + (y*W + 90)*4)); set -- $(od -An -v -tu1 -j $o -N 200 $R)
    while [ $# -ge 4 ]; do [ $2 -gt 150 ] && [ $1 -lt 120 ] && [ $3 -lt 120 ] && n=$((n+1)); shift 4; done; done; [ $n -ge 6 ]; }
# Hinweis "Parkposition nicht verfuegbar" kann (Zuendung an) auch spaeter aufpoppen: dann OK tippen und 5 s Restzeit geben
hinweis_quittieren() { [ ${HINW:-0} -lt 5 ] || return 1; hinweis_da || return 1
  HINW=$(( ${HINW:-0} + 1 )); input tap 540 1497 </dev/null >/dev/null 2>&1
  log "Hinweis Parkposition erkannt waehrend '$1': OK getippt ($HINW)"; sleep 0.6; return 0; }
# warte <Pruefung> <max ms> <Name>: so kurz wie moeglich, so lange wie noetig; 0 = da, 1 = Zeit um
warte() { t0=$(ms); n=0
  while :; do
    n=$((n+1))
    if roh; then
      if hinweis_quittieren "$3"; then m=$2; [ $m -gt 5000 ] && m=5000; t0=$(( $(ms) - $2 + m )); continue; fi
      if $1; then log "$3 da nach $(( $(ms) - t0 )) ms ($n Pruefungen)"; return 0; fi
    fi
    [ $(( $(ms) - t0 )) -ge $2 ] && { log "$3: nach $(( $(ms) - t0 )) ms nicht da ($n Pruefungen)"; return 1; }
    sleep 0.3
  done; }
# Warten bis myCupra bereit ist (Hinweis wird quittiert); 0 = Karte da, 1 = Zeit um
karte_warten() { t0=$(ms); n=0
  while :; do
    n=$((n+1)); t1=$(ms)
    if roh; then
      [ $n -eq 1 ] && log "Bildabzug dauert $(( $(ms) - t1 )) ms (Bild ${W}x${H}, Kopf $HDR)"
      if hinweis_quittieren "Karte"; then continue; fi
      if karte_da; then log "myCupra-Karte da nach $(( $(ms) - t0 )) ms ($n Pruefungen)"; return 0; fi
    fi
    [ $(( $(ms) - t0 )) -ge $1 ] && { log "myCupra-Karte: nach $1 ms nicht da ($n Pruefungen)"; return 1; }
    sleep 0.3
  done; }
neustart() { log "Starte myCupra neu"; am force-stop com.cupra.mycupra </dev/null >/dev/null 2>&1; sleep 1
  am start -a android.intent.action.VIEW -d cupra://map -p com.cupra.mycupra </dev/null >/dev/null 2>&1; }

# Suchtext einfuegen und ersten Treffer tippen (ohne Abbruch): 0 = Treffer getippt, 1 = Schritt fehlgeschlagen (Name in FEHLSCHRITT)
eingeben() { FEHLSCHRITT=""
  if ! warte tastatur_da 3000 "Tastatur"; then
    log "Tastatur nicht oben, tippe ins Suchfeld"; input tap 540 246 </dev/null >/dev/null 2>&1
    warte tastatur_da 5000 "Tastatur (2. Versuch)" || { FEHLSCHRITT="Tastatur nicht erschienen"; return 1; }
  fi
  warte pille_da 5000 "Zwischenablage-Chip" || { FEHLSCHRITT="Zwischenablage-Chip nicht erschienen"; return 1; }
  input tap 570 1553 </dev/null >/dev/null 2>&1; log "Chip getippt"
  if ! warte liste_da 4000 "Trefferliste"; then
    # frueh festhalten, was auf dem Schirm ist (bevor man von Hand eingreift), dann weiter warten
    log "Noch keine Trefferliste nach 4 s - Bild gesichert, warte weiter"; bild; zustand
    warte liste_da 8000 "Trefferliste (spaet)" || { FEHLSCHRITT="Trefferliste nicht erschienen"; return 1; }
  fi
  sleep 0.5; input tap 540 470 </dev/null >/dev/null 2>&1; log "Ersten Treffer getippt"; return 0; }
# Zweiter Anlauf, wenn nach dem Treffer-Tipp kein Senden-Knopf kam (z.B. Weltkarte ohne Detailblatt, 21.12. 16:26):
# der Suchtext steht noch im Feld, also nur Feld antippen, Liste abwarten, Treffer erneut tippen (kein Chip noetig)
treffer_nochmal() { input tap 540 246 </dev/null >/dev/null 2>&1
  warte tastatur_da 4000 "Tastatur (Wiederholung)" || return 1
  warte liste_da 8000 "Trefferliste (Wiederholung)" || return 1
  sleep 0.5; input tap 540 470 </dev/null >/dev/null 2>&1; log "Ersten Treffer erneut getippt"; return 0; }
