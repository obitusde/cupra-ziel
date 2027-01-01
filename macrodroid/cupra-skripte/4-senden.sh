[ -f $B/abbruch ] && exit 0
# Senden-Knopf abwarten; kommt keiner (Treffer-Tipp griff nicht), Bild sichern und Treffer einmal erneut tippen
if ! warte stabil 8000 "Senden-Knopf"; then
  log "Kein Senden-Knopf nach 8 s - Bild gesichert, Treffer wird erneut getippt"; roh && zustand; bild
  treffer_nochmal || fehler "Treffer-Wiederholung fehlgeschlagen - nichts weiter getippt"
  warte stabil 12000 "Senden-Knopf (Wiederholung)" || fehler "Senden-Knopf nicht gefunden (auch nach Wiederholung) - nichts weiter getippt"
fi
TAP=$KY
input tap 540 $TAP </dev/null >/dev/null 2>&1
log "Senden-Knopf getippt bei y=$TAP"
warte gruen_da 10000 "Bestaetigung (gruener Haken)" || fehler "Gesendet? Keine Bestaetigung gesehen - bitte in myCupra pruefen"
rm -f $R
input keyevent 3 </dev/null >/dev/null 2>&1
sleep 0.5
am force-stop com.cupra.mycupra </dev/null >/dev/null 2>&1
GES=$(( ($(ms) - $(cat $L/t0)) / 100 ))
log "Fertig nach $((GES/10)),$((GES%10)) s, myCupra beendet"
# Erfolg ohne Benachrichtigung (v10.7, Christof); Dauer steht im Protokoll, Fehler werden weiter gemeldet
