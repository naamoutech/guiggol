#!/usr/bin/env bash
# GUIGGOL : vérifie GitHub (branche main) et déploie la nouvelle version s'il y en a une. Lancé toutes les 3 minutes.
set -euo pipefail
APP=/opt/guiggol
exec 9>/run/guiggol-update.lock
flock -n 9 || exit 0
runuser -u guiggol -- git -C "$APP" fetch -q --depth 1 origin main
[ "$(runuser -u guiggol -- git -C "$APP" rev-parse HEAD)" = "$(runuser -u guiggol -- git -C "$APP" rev-parse origin/main)" ] && exit 0
echo "Nouvelle version : $(runuser -u guiggol -- git -C "$APP" log --oneline -1 origin/main)"
# Le script à jour est lu depuis GitHub, puis lancé en mode mise à jour (sans mise à niveau du système).
runuser -u guiggol -- git -C "$APP" show origin/main:deploy/install-vps.sh > /root/install-vps.sh
bash /root/install-vps.sh --update
