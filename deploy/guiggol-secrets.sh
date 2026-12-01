#!/usr/bin/env bash
# Saisie des secrets GUIGGOL sur le VPS (Google, Brevo) sans les afficher. Installé dans /usr/local/bin/guiggol-secrets.
set -uo pipefail
ENVF=/etc/guiggol/guiggol.env
set_var() { local k=$1 v=$2; grep -q "^$k=" "$ENVF" && sed -i "s|^$k=.*|$k=$v|" "$ENVF" || echo "$k=$v" >> "$ENVF"; }
read -rsp 'Secret client Google (Entree pour passer) : ' g; g=$(printf %s "$g" | tr -d '[:space:]'); echo " -> recu ${#g} caracteres"
if [ ${#g} -ge 20 ]; then set_var GOOGLE_CLIENT_SECRET "$g"; echo 'Secret Google enregistre.'
elif [ -n "$g" ]; then echo 'Trop court pour un secret Google : ignore.'; fi
read -rsp 'Cle API Brevo xkeysib-... (clic droit > Coller, puis Entree) : ' b; n=$(printf %s "$b" | tr -d '[:space:]' | wc -c)
# Garde la première clé reconnue (un collage en double ou des caractères parasites ne gênent plus).
b=$(printf %s "$b" | grep -oE 'xkeysib-[0-9a-f]{64}-[A-Za-z0-9]{16}' | head -1); echo " -> recu $n caracteres, cle reconnue : $([ -n "$b" ] && echo oui || echo non)"
if [ -n "$b" ]; then
  # Une clé restreinte aux e-mails transactionnels n'a pas accès à /account : on teste une route d'envoi.
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "api-key: $b" 'https://api.brevo.com/v3/smtp/statistics/aggregatedReport?days=1')
  if [ "$code" != 401 ] && [ "$code" != 000 ]; then set_var EMAIL_PROVIDER_API_KEY "$b"; echo "Cle Brevo VALIDE et enregistree (code $code)."
  else echo "Cle Brevo REFUSEE par Brevo (code $code) : non enregistree."; fi
fi
systemctl restart guiggol-api && echo 'API redemarree.'
