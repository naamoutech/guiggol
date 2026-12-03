#!/usr/bin/env bash
# Saisie des secrets GUIGGOL sur le VPS (Google, Brevo, paiements Paddle et Google Play) sans les afficher. Installé dans /usr/local/bin/guiggol-secrets.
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
# ---------- Paiements (D-089, docs/paiements.md) ----------
read -rp 'Paddle : identifiant du prix pri_... (Entree pour passer) : ' pp; pp=$(printf %s "$pp" | tr -d '[:space:]')
if [[ "$pp" =~ ^pri_[a-z0-9]{10,60}$ ]]; then set_var PADDLE_PRICE_ID "$pp"; echo 'Prix Paddle enregistre.'; elif [ -n "$pp" ]; then echo 'Identifiant de prix non reconnu : ignore.'; fi
read -rsp 'Paddle : jeton client test_... ou live_... (Entree pour passer) : ' pt; pt=$(printf %s "$pt" | tr -d '[:space:]'); echo
if [[ "$pt" =~ ^(test|live)_[A-Za-z0-9]{10,80}$ ]]; then
  set_var PADDLE_CLIENT_TOKEN "$pt"
  [[ "$pt" == live_* ]] && set_var PADDLE_ENV production || set_var PADDLE_ENV sandbox
  echo "Jeton Paddle enregistre (mode $([[ "$pt" == live_* ]] && echo reel || echo test))."
elif [ -n "$pt" ]; then echo 'Jeton Paddle non reconnu : ignore.'; fi
read -rsp 'Paddle : secret des notifications pdl_ntfset_... (Entree pour passer) : ' ps; ps=$(printf %s "$ps" | tr -d '[:space:]'); echo
if [ ${#ps} -ge 20 ]; then set_var PADDLE_WEBHOOK_SECRET "$ps"; echo 'Secret Paddle enregistre.'; elif [ -n "$ps" ]; then echo 'Trop court : ignore.'; fi
echo 'Google Play : collez le contenu du fichier JSON du compte de service (il finit par une ligne « } »), ou Entree pour passer :'
json=''; while IFS= read -r line; do [ -z "$json" ] && [ -z "$line" ] && break; json+="$line"$'\n'; [ "$line" = '}' ] && break; done
if [ -n "$json" ]; then
  if printf %s "$json" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["client_email"] and d["private_key"]' 2>/dev/null; then
    set_var GOOGLE_PLAY_SERVICE_ACCOUNT "$(printf %s "$json" | base64 -w0)"; echo 'Compte de service Google Play enregistre.'
  else echo 'JSON non valide : ignore.'; fi
fi
systemctl restart guiggol-api && echo 'API redemarree.'
