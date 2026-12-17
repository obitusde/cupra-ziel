[ -f $B/abbruch ] && exit 0
if ! warte tastatur_da 3000 "Tastatur"; then
  log "Tastatur nicht oben, tippe ins Suchfeld"; input tap 540 246 </dev/null >/dev/null 2>&1
  warte tastatur_da 5000 "Tastatur (2. Versuch)" || fehler "Tastatur nicht erschienen - nichts weiter getippt"
fi
warte pille_da 5000 "Zwischenablage-Chip" || fehler "Zwischenablage-Chip nicht erschienen - nichts weiter getippt"
input tap 570 1553 </dev/null >/dev/null 2>&1
log "Chip getippt"
