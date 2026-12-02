#!/usr/bin/env bash
# Génère les icônes, l'écran de démarrage et l'icône de notification Android à partir du logo officiel
# (assets/brand/guiggol-icon.svg). Outils : rsvg-convert et ImageMagick. Relancer après tout changement du logo.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
svg="$here/../../assets/brand/guiggol-icon.svg"
res="$here/android/app/src/main/res"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

# Logo sans le fond arrondi (cœur + deux têtes), pour l'icône adaptative et l'écran de démarrage.
sed -e 's#<rect width="512" height="512" rx="112" fill="url(\#g-bg)"/>##' "$svg" > "$tmp/mark.svg"
# Avant-plan adaptatif : 108 dp dont 72 dp visibles ; le dessin reste dans la zone sûre.
sed -e 's#viewBox="0 0 512 512"#viewBox="-128 -128 768 768"#' "$tmp/mark.svg" > "$tmp/fg.svg"
# Version pleine (carré) pour l'icône ronde.
sed -e 's#rx="112"#rx="0"#' "$svg" > "$tmp/square.svg"
# Silhouette blanche pour la barre d'état (notifications).
sed -e 's#fill="url(\#g-left)"#fill="\#FFFFFF"#g; s#fill="url(\#g-right)"#fill="\#FFFFFF"#g' "$tmp/mark.svg" \
  | sed -e 's#viewBox="0 0 512 512"#viewBox="40 40 432 432"#' > "$tmp/stat.svg"

declare -A LAUNCHER=( [mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192 )
declare -A STAT=( [mdpi]=24 [hdpi]=36 [xhdpi]=48 [xxhdpi]=72 [xxxhdpi]=96 )
for d in "${!LAUNCHER[@]}"; do
  s=${LAUNCHER[$d]}; f=$(( s * 108 / 48 ))
  mkdir -p "$res/mipmap-$d" "$res/drawable-$d"
  rsvg-convert -w "$s" -h "$s" "$svg" -o "$res/mipmap-$d/ic_launcher.png"
  rsvg-convert -w "$s" -h "$s" "$tmp/square.svg" -o "$tmp/sq.png"
  convert "$tmp/sq.png" \( -size "${s}x${s}" xc:none -fill white -draw "circle $((s/2)),$((s/2)) $((s/2)),0" \) -compose DstIn -composite "$res/mipmap-$d/ic_launcher_round.png"
  rsvg-convert -w "$f" -h "$f" "$tmp/fg.svg" -o "$res/mipmap-$d/ic_launcher_foreground.png"
  rsvg-convert -w "${STAT[$d]}" -h "${STAT[$d]}" "$tmp/stat.svg" -o "$res/drawable-$d/ic_stat_guiggol.png"
done

# Écrans de démarrage (Android 11 et moins ; Android 12+ utilise l'icône sur fond bordeaux).
splash() { # dossier largeur hauteur
  local m=$(( ($2 < $3 ? $2 : $3) * 2 / 5 ))
  rsvg-convert -w "$m" -h "$m" "$tmp/mark.svg" -o "$tmp/m.png"
  mkdir -p "$res/$1"
  convert -size "${2}x${3}" xc:'#4A1232' "$tmp/m.png" -gravity center -composite -strip "$res/$1/splash.png"
}
splash drawable 480 320
for p in "mdpi 320 480" "hdpi 480 800" "xhdpi 720 1280" "xxhdpi 960 1600" "xxxhdpi 1280 1920"; do
  set -- $p
  splash "drawable-port-$1" "$2" "$3"
  splash "drawable-land-$1" "$3" "$2"
done
echo "Icônes Android régénérées."
