[ -f $B/abbruch ] && exit 0
# Warten bis myCupra bereit ist; erscheint der Hinweis "Parkposition nicht verfuegbar" (Zuendung an), OK tippen
t0=$(ms); ok=0
while :; do
  if roh; then
    if hinweis_da; then
      if [ $ok -lt 3 ]; then ok=$((ok+1)); input tap 540 1497 </dev/null >/dev/null 2>&1; log "Hinweis Parkposition: OK getippt"; sleep 0.6; continue; fi
    elif karte_da; then log "myCupra-Karte da nach $(( $(ms) - t0 )) ms"; break; fi
  fi
  [ $(( $(ms) - t0 )) -ge 15000 ] && fehler "myCupra-Karte nicht erschienen - nichts getippt"
  sleep 0.3
done
