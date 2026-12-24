# Neuer Lauf: Protokoll drehen (5 Laeufe), Ziel notieren, Reste von v9 loeschen
mkdir -p $L
rm -f $B/abbruch $B/aktuell
rm -f $L/lauf.4; for i in 3 2 1 0; do mv $L/lauf.$i $L/lauf.$((i+1)) 2>/dev/null; done
cat > $L/ziel.tmp <<'ENDE_ZIEL'
{v=ziel}
ENDE_ZIEL
echo "=== $(date '+%d.%m.%Y %T') Ziel: $(cat $L/ziel.tmp)" > $L/lauf.0
rm -f $L/ziel.tmp; ms > $L/t0
find $B -mindepth 1 -maxdepth 1 -type d ! -name protokoll -exec rm -rf {} + </dev/null >/dev/null 2>&1
log "Start (v10.5)"
