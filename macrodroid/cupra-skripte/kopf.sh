# Cupra v10 - gemeinsamer Kopf: Protokoll (letzte 3 Laeufe), Bildpruefung, Warten, Fehlerbild
B=/sdcard/Download/cupra; R=/data/local/tmp/cupra.raw; L=$B/protokoll
ms() { t=$(date +%s%N); case "$t" in ""|*[!0-9]*) t=$(date +%s)000;; *) t=${t%??????};; esac; echo $t; }
log() { echo "$(date +%T) $*" >> $L/lauf.0; cat $L/lauf.0 $L/lauf.1 $L/lauf.2 > $B/log.txt 2>/dev/null; return 0; }
melde() { cmd notification post -S bigtext -t "Cupra-Ziel" cupra "$1" </dev/null >/dev/null 2>&1; }
# Fehler: Protokoll, EIN Bild (nur die letzten 3 bleiben), Marker fuer die Folgeschritte, Meldung, Ende
fehler() { log "FEHLER: $1"; screencap -p $B/fehler-$(date +%d-%H%M%S).png </dev/null >/dev/null 2>&1
  ls -1t $B/fehler-*.png 2>/dev/null | tail -n +4 | while read f; do rm -f "$f"; done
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
hinweis_da() { weiss 200 1500 && weiss 540 1450 && weiss 900 1500; }
tastatur_da() { nah 60 1700 51 43 31 6 && nah 540 1700 31 25 16 8; }
pille_da() { tastatur_da && nah 700 1553 51 43 31 6; }
liste_da() { dunkel 1000 500 && dunkel 1000 540 && dunkel 1000 580; }
weiss() { px $1 $2; [ $P1 -ge 235 ] && [ $P2 -ge 235 ] && [ $P3 -ge 235 ]; }
# Weissen Senden-Knopf suchen (Spalte x=100 ab y=1400, Streifen 80-180 px, auch weiss bei x=980): setzt KY = Mitte
knopf() { KY=""; y=1400; lauf=0; start=0
  while [ $y -lt $((H-4)) ]; do
    if weiss 100 $y; then [ $lauf -eq 0 ] && start=$y; lauf=$((lauf+1))
    else
      if [ $lauf -ge 20 ]; then
        ende=$((y-4)); mitte=$(( (start + ende) / 2 ))
        if [ $lauf -le 45 ] && weiss 100 $mitte && weiss 980 $mitte; then KY=$mitte; return 0; fi
      fi
      lauf=0
    fi
    y=$((y+4))
  done; return 1; }
# Knopf muss zweimal an derselben Stelle stehen (Blatt faehrt sonst noch hoch)
stabil() { knopf || return 1; a=$KY; sleep 0.25; roh && knopf || return 1; d=$((KY-a)); [ ${d#-} -le 3 ]; }
# Gruener Haken der Bestaetigung "Das Sonderziel wurde zum Fahrzeug gesendet"
gruen_da() { n=0; for y in 2212 2220 2232; do o=$((HDR + (y*W + 90)*4)); set -- $(od -An -v -tu1 -j $o -N 200 $R)
    while [ $# -ge 4 ]; do [ $2 -gt 150 ] && [ $1 -lt 120 ] && [ $3 -lt 120 ] && n=$((n+1)); shift 4; done; done; [ $n -ge 6 ]; }
# warte <Pruefung> <max ms> <Name>: so kurz wie moeglich, so lange wie noetig; 0 = da, 1 = Zeit um
warte() { t0=$(ms)
  while :; do
    if roh && $1; then log "$3 da nach $(( $(ms) - t0 )) ms"; return 0; fi
    [ $(( $(ms) - t0 )) -ge $2 ] && { log "$3: nach $2 ms nicht da"; return 1; }
    sleep 0.3
  done; }
