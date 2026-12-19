[ -f $B/abbruch ] && exit 0
t1=$(ms); roh && knopf; log "Probe-Suchlauf Knopf dauert $(( $(ms) - t1 )) ms (Ergebnis y=${KY:-nein})"
warte stabil 15000 "Senden-Knopf" || fehler "Senden-Knopf nicht gefunden - nichts weiter getippt"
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
melde "Ziel ans Auto gesendet ($((GES/10)),$((GES%10)) s)."
