[ -f $B/abbruch ] && exit 0
# Ziel einfuegen und ersten Treffer tippen (Schritte in kopf.sh: eingeben)
eingeben || fehler "$FEHLSCHRITT - nichts weiter getippt"
