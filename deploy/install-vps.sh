#!/usr/bin/env bash
# GUIGGOL — installation / mise à jour sur un VPS Ubuntu (Hostinger KVM). Relançable sans risque.
# Usage (root) : curl -fsSL https://raw.githubusercontent.com/naamoutech/guiggol/main/deploy/install-vps.sh | bash
# Journal : /root/guiggol-install.log. Secrets Google et Brevo ensuite : guiggol-secrets
set -euo pipefail
exec > >(tee -a /root/guiggol-install.log) 2>&1
echo "=== GUIGGOL install $(date -u +%FT%TZ) ==="

DOMAIN="${GUIGGOL_DOMAIN:-app.guiggol.com}"
REPO="${GUIGGOL_REPO:-https://github.com/naamoutech/guiggol.git}"
APP=/opt/guiggol
ENVF=/etc/guiggol/guiggol.env
export DEBIAN_FRONTEND=noninteractive NEXT_TELEMETRY_DISABLED=1

# 1. Paquets système
while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1; do echo "apt occupé, attente…"; sleep 5; done
if [ "${1:-}" != "--update" ]; then
apt-get update
apt-get -y -o Dpkg::Options::=--force-confold upgrade
fi
[ "${1:-}" = "--update" ] && command -v certbot >/dev/null && command -v nginx >/dev/null || apt-get install -y nginx postgresql git build-essential certbot python3-certbot-nginx ufw curl ca-certificates openssl

# 2. Node.js 22 ou plus (NodeSource si la version d'Ubuntu est trop ancienne)
need_node=1
if command -v node >/dev/null; then v=$(node -p 'process.versions.node.split(".")[0]'); [ "$v" -ge 22 ] && need_node=0; fi
if [ $need_node = 1 ]; then apt-get install -y nodejs npm || true; fi
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs
fi
command -v npm >/dev/null || apt-get install -y npm
echo "Node $(node -v), npm $(npm -v)"

# 3. Mémoire de secours (2 Go) pour la construction
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 4. Utilisateur système et code
id guiggol >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/guiggol --shell /usr/sbin/nologin guiggol
if [ -d "$APP/.git" ]; then
  chown -R guiggol:guiggol "$APP"
  runuser -u guiggol -- git -C "$APP" fetch --depth 1 origin main
  runuser -u guiggol -- git -C "$APP" reset --hard origin/main
else git clone --depth 1 "$REPO" "$APP"; fi
chown -R guiggol:guiggol "$APP"
echo "Version : $(runuser -u guiggol -- git -C "$APP" log --oneline -1)"
mkdir -p /var/lib/guiggol/media && chown -R guiggol:guiggol /var/lib/guiggol

# 5. PostgreSQL : rôle et base « guiggol » (connexion par socket, sans mot de passe), migrations suivies
systemctl enable --now postgresql
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='guiggol'" | grep -q 1 || runuser -u postgres -- createuser guiggol
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='guiggol'" | grep -q 1 || runuser -u postgres -- createdb -O guiggol guiggol
PSQL=(runuser -u guiggol -- psql -d guiggol -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for f in "$APP"/apps/api/db/migrations/*.sql; do
  n=$(basename "$f")
  if ! "${PSQL[@]}" -tAc "SELECT 1 FROM schema_migrations WHERE name='$n'" | grep -q 1; then
    echo "migration $n"; "${PSQL[@]}" -f "$f"; "${PSQL[@]}" -c "INSERT INTO schema_migrations(name) VALUES ('$n')"
  fi
done

# 6. Variables d'environnement (secrets générés une seule fois, jamais dans le dépôt)
mkdir -p /etc/guiggol && chmod 750 /etc/guiggol && chgrp guiggol /etc/guiggol
if [ ! -f "$ENVF" ]; then
  r() { openssl rand -hex 32; }
  cat > "$ENVF" <<EOF
# Généré par install-vps.sh le $(date -u +%F). Secrets Google et Brevo : lancer « guiggol-secrets ».
DATABASE_URL=postgresql://guiggol@/guiggol?host=/var/run/postgresql
APP_ORIGIN=https://$DOMAIN
PORT=4000
API_URL=http://127.0.0.1:4000
# Pilote : stockage des photos sur le disque du VPS (R2 plus tard), donc pas NODE_ENV=production pour l'API.
LOCAL_STORE_DIR=/var/lib/guiggol/media
CODE_DELIVERY=providers
# Nginx place l'adresse réelle du visiteur dans cet en-tête (limites de tentatives par adresse).
TRUST_PROXY=cloudflare
CODE_SECRET=$(r)
OAUTH_STATE_SECRET=$(r)
IDV_FINGERPRINT_SECRET=$(r)
STORAGE_SIGNING_SECRET=$(r)
EMAIL_FROM=no-reply@guiggol.com
EMAIL_PROVIDER_API_KEY=
GOOGLE_CLIENT_ID=1076617145201-gam301pph34t22samhdakqnbpt47evpe.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=
WHATSAPP_ENABLED=
SUPPORT_EMAIL=support@guiggol.com
EOF
fi
chown root:guiggol "$ENVF" && chmod 640 "$ENVF"

# 7. Dépendances et construction
runuser -u guiggol -- bash -c "cd $APP/apps/api && npm ci --no-audit --no-fund"
# Clés des notifications (Web Push, D-059) : générées une seule fois sur le serveur, jamais dans le dépôt.
if ! grep -q '^VAPID_PUBLIC_KEY=.' "$ENVF"; then
  read -r VPUB VPRIV <<< "$(runuser -u guiggol -- bash -c "cd $APP/apps/api && node -e \"const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey+' '+k.privateKey)\"")"
  if [ -n "${VPUB:-}" ] && [ -n "${VPRIV:-}" ]; then
    sed -i '/^VAPID_/d' "$ENVF"
    printf 'VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\nVAPID_SUBJECT=mailto:support@guiggol.com\n' "$VPUB" "$VPRIV" >> "$ENVF"
  fi
fi
runuser -u guiggol -- bash -c "cd $APP/apps/web && npm ci --no-audit --no-fund && NEXT_TELEMETRY_DISABLED=1 npm run build"
# Nouvelle version du service worker à chaque mise à jour : tous les appareils (téléphone, appli installée, ordinateur) la reçoivent.
VER=$(runuser -u guiggol -- git -C "$APP" rev-parse --short HEAD)
sed -i "s/^const CACHE = .*/const CACHE = 'guiggol-web-$VER';/" "$APP/apps/web/public/sw.js"

# 8. Services
cat > /etc/systemd/system/guiggol-api.service <<EOF
[Unit]
Description=GUIGGOL API
After=network.target postgresql.service
[Service]
User=guiggol
WorkingDirectory=$APP/apps/api
EnvironmentFile=$ENVF
ExecStart=$APP/apps/api/node_modules/.bin/tsx src/nest/main.ts
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/guiggol-web.service <<EOF
[Unit]
Description=GUIGGOL web (Next.js)
After=network.target guiggol-api.service
[Service]
User=guiggol
WorkingDirectory=$APP/apps/web
Environment=NODE_ENV=production
Environment=NEXT_TELEMETRY_DISABLED=1
Environment=API_URL=http://127.0.0.1:4000
ExecStart=$APP/apps/web/node_modules/.bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable guiggol-api guiggol-web
systemctl restart guiggol-api guiggol-web

# 9. Nginx + HTTPS
# Limite de débit sur l'API (anti-abus) : large pour un usage normal, bloque les rafales automatisées (D-086).
cat > /etc/nginx/conf.d/guiggol-limits.conf <<'EOF'
limit_req_zone $binary_remote_addr zone=guiggol_api:10m rate=20r/s;
limit_req_status 429;
EOF
cat > /etc/nginx/sites-available/guiggol <<EOF
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 20m;
  location = /sw.js {
    proxy_pass http://127.0.0.1:3000;
    add_header Cache-Control "no-cache, no-store, must-revalidate" always;
  }
  # Fichiers versionnés : gardés en cache longtemps (leur nom change à chaque version).
  location /_next/static/ {
    proxy_pass http://127.0.0.1:3000;
  }
  location /api/ {
    limit_req zone=guiggol_api burst=60 nodelay;
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header CF-Connecting-IP \$remote_addr;
  }
  # Pages : toujours revérifiées, pour que le lien et le QR code ouvrent la dernière version (D-080).
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_hide_header Cache-Control;
    add_header Cache-Control "no-cache" always;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header CF-Connecting-IP \$remote_addr;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
EOF
ln -sf /etc/nginx/sites-available/guiggol /etc/nginx/sites-enabled/guiggol
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable
# À chaque passage : le site Nginx vient d'être réécrit, certbot y remet HTTPS (sans redemander de certificat s'il est valide).
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect --keep-until-expiring \
  || echo "ATTENTION : HTTPS non installé (DNS pas encore propagé ?) — relancer le script plus tard"

# 10. Sauvegarde de la base chaque nuit (14 jours gardés)
mkdir -p /var/backups/guiggol && chown postgres /var/backups/guiggol
cat > /etc/cron.d/guiggol-backup <<'EOF'
30 2 * * * postgres pg_dump -Fc guiggol > /var/backups/guiggol/guiggol-$(date +\%F).dump && find /var/backups/guiggol -name '*.dump' -mtime +14 -delete
EOF

# 10b. Mise à jour automatique : toutes les 3 minutes, si GitHub (branche main) a une nouvelle version, on la déploie.
install -m 700 "$APP/deploy/guiggol-autoupdate.sh" /usr/local/bin/guiggol-autoupdate
cat > /etc/systemd/system/guiggol-autoupdate.service <<'UNIT'
[Unit]
Description=GUIGGOL : déploiement automatique depuis GitHub
[Service]
Type=oneshot
ExecStart=/usr/local/bin/guiggol-autoupdate
UNIT
cat > /etc/systemd/system/guiggol-autoupdate.timer <<'UNIT'
[Unit]
Description=GUIGGOL : vérifier GitHub toutes les 3 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=3min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload && systemctl enable --now guiggol-autoupdate.timer

# 11. Outil pour saisir les secrets (Google, Brevo) sans les afficher ; la clé Brevo est vérifiée auprès de Brevo
install -m 700 "$APP/deploy/guiggol-secrets.sh" /usr/local/bin/guiggol-secrets

sleep 5
curl -fsS http://127.0.0.1:4000/api/health && echo " API_OK" || { echo "API_KO"; journalctl -u guiggol-api -n 30 --no-pager; }
curl -fsS -o /dev/null -w "WEB %{http_code}\n" http://127.0.0.1:3000/ || journalctl -u guiggol-web -n 30 --no-pager
curl -fsS -o /dev/null -w "HTTPS %{http_code}\n" "https://$DOMAIN/" || echo "HTTPS_KO"
echo "=== GUIGGOL_INSTALL_DONE ==="
