[ -f $B/abbruch ] && exit 0
warte liste_da 12000 "Trefferliste" || fehler "Trefferliste nicht erschienen - nichts weiter getippt"
sleep 0.5
input tap 540 470 </dev/null >/dev/null 2>&1
log "Ersten Treffer getippt"
