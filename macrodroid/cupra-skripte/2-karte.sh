[ -f $B/abbruch ] && exit 0
# Warten bis myCupra bereit ist; erscheint der Hinweis "Parkposition nicht verfuegbar" (Zuendung an), OK tippen
t0=$(ms); ok=0; n=0
while :; do
  n=$((n+1)); t1=$(ms)
  if roh; then
    [ $n -eq 1 ] && log "Bildabzug dauert $(( $(ms) - t1 )) ms (Bild ${W}x${H}, Kopf $HDR)"
    if hinweis_da; then
      if [ $ok -lt 3 ]; then ok=$((ok+1)); input tap 540 1497 </dev/null >/dev/null 2>&1; log "Hinweis Parkposition erkannt: OK getippt ($ok)"; sleep 0.6; continue; fi
    elif karte_da; then log "myCupra-Karte da nach $(( $(ms) - t0 )) ms ($n Pruefungen)"; break; fi
  fi
  [ $(( $(ms) - t0 )) -ge 15000 ] && fehler "myCupra-Karte nicht erschienen - nichts getippt"
  sleep 0.3
done
