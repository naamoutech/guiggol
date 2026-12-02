# Applications Android et iOS (D-087)

L'appli du store est une coque native (Capacitor) qui ouvre `https://app.guiggol.com`. Le code de l'interface est celui de `apps/web` : chaque mise à jour du site arrive aussitôt dans l'appli.

## Obtenir l'APK Android

1. GitHub → dépôt `naamoutech/guiggol` → onglet **Actions** → **Android**.
2. Ouvrir la dernière compilation réussie → en bas, **Artifacts** → télécharger `GUIGGOL-android-…` (zip).
3. Sur le téléphone Android : ouvrir le fichier `.apk` (autoriser l'installation depuis cette source si le téléphone le demande).

Relancer une compilation à la main : Actions → Android → **Run workflow**.

## Secrets GitHub (Settings → Secrets and variables → Actions)

| Secret | Rôle | Obligatoire |
| --- | --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Clé d'envoi Google Play (fichier `.jks` en base64) | Pour publier sur Google Play |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Mots de passe et alias de cette clé | Avec la clé |
| `GOOGLE_SERVICES_JSON` | Fichier Firebase `google-services.json` (texte ou base64) | Pour les notifications natives |

Côté serveur (`/etc/guiggol/guiggol.env` sur le VPS) : `FCM_SERVICE_ACCOUNT` = compte de service Firebase (JSON ou base64).

La clé d'envoi ne doit jamais être perdue ni mise dans le dépôt : garder une copie hors ligne. Avec la signature d'applications Google Play, une clé d'envoi perdue peut être remplacée par Google.

## Développement local (optionnel)

```bash
cd apps/mobile && npm ci && npx cap sync android && npx cap open android   # Node 24 et Android Studio
bash scripts/android-assets.sh   # régénère icônes et écran de démarrage depuis assets/brand/guiggol-icon.svg
```

## iPhone (étape suivante)

Même dossier `apps/mobile` : `npx cap add ios`, compilation sur un Mac dans le cloud (GitHub Actions macOS), compte Apple Developer (99 USD/an). L'App Store exige des fonctions natives réelles : notifications, partage et connexion Apple sont déjà prévus.
