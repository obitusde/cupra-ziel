[ -f $B/abbruch ] && exit 0
warte karte_da 12000 "myCupra-Karte" || fehler "myCupra-Karte nicht erschienen - nichts getippt"
