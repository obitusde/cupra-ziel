# Neuer Lauf: Protokoll drehen (3 Laeufe), Ziel notieren, Reste von v9 loeschen
mkdir -p $L
rm -f $B/abbruch $B/aktuell
rm -f $L/lauf.2; mv $L/lauf.1 $L/lauf.2 2>/dev/null; mv $L/lauf.0 $L/lauf.1 2>/dev/null
cat > $L/ziel.tmp <<'ENDE_ZIEL'
{v=ziel}
ENDE_ZIEL
echo "=== $(date '+%d.%m.%Y %T') Ziel: $(cat $L/ziel.tmp)" > $L/lauf.0
rm -f $L/ziel.tmp; ms > $L/t0
find $B -mindepth 1 -maxdepth 1 -type d ! -name protokoll -exec rm -rf {} + </dev/null >/dev/null 2>&1
log "Start (v10.1)"
