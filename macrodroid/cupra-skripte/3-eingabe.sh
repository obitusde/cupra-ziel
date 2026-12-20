[ -f $B/abbruch ] && exit 0
# Ziel einfuegen und ersten Treffer tippen. Gelingt das nicht (z.B. Hinweis kam erst nach dem Einfuegen), myCupra einmal neu starten.
eingabe() {
  [ $versuch -gt 1 ] && input tap 540 246 </dev/null >/dev/null 2>&1
  if ! warte tastatur_da 3000 "Tastatur"; then
    log "Tastatur nicht oben, tippe ins Suchfeld"; input tap 540 246 </dev/null >/dev/null 2>&1
    warte tastatur_da 5000 "Tastatur (2. Versuch)" || return 1
  fi
  warte pille_da 5000 "Zwischenablage-Chip" || return 1
  input tap 570 1553 </dev/null >/dev/null 2>&1; log "Chip getippt"
  warte liste_da 12000 "Trefferliste" || return 1
  sleep 0.5; input tap 540 470 </dev/null >/dev/null 2>&1; log "Ersten Treffer getippt"; return 0; }
versuch=0
while :; do
  versuch=$((versuch+1))
  if eingabe; then break; fi
  [ $versuch -ge 2 ] && fehler "Ziel konnte nicht eingegeben werden (auch nach Neustart von myCupra) - nichts weiter getippt"
  log "Eingabe nicht gelungen - 2. Versuch"; neustart
  karte_warten 15000 || fehler "myCupra-Karte nach Neustart nicht erschienen - nichts weiter getippt"
done
