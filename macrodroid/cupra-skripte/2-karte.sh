[ -f $B/abbruch ] && exit 0
karte_warten 15000 || fehler "myCupra-Karte nicht erschienen - nichts getippt"
