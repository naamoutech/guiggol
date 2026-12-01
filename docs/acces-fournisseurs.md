# Accès aux fournisseurs (Google, Facebook, Apple, hébergement, envois)

Registre des comptes et identifiants créés pour GUIGGOL. Il sera repris dans le cahier des charges final.
**Aucun secret ici** (codes secrets, clés .p8, mots de passe) : ils sont gardés par le porteur du projet
et seront collés directement dans les variables de l'hébergeur à la mise en ligne.

Adresse de retour commune : `https://app.guiggol.com/api/auth/oauth/<google|facebook|apple>/callback`

## Google (connexion « Continuer avec Google ») — fait le 01/12/2026

| Élément | Valeur |
| --- | --- |
| Compte Google propriétaire | naamoutech1@gmail.com |
| Projet Google Cloud | GUIGGOL (ID `guiggol`, numéro 1076617145201) |
| Fiche de l'application (Branding) | Nom GUIGGOL ; accueil `https://guiggol.com/` ; confidentialité `https://guiggol.com/confidentialite/` ; conditions `https://guiggol.com/conditions/` ; domaine autorisé `guiggol.com` |
| Audience | Externe, **En production** |
| Client OAuth | « GUIGGOL Web » (application Web) |
| Variable `GOOGLE_CLIENT_ID` | `1076617145201-gam301pph34t22samhdakqnbpt47evpe.apps.googleusercontent.com` |
| Variable `GOOGLE_CLIENT_SECRET` | Gardée par le porteur (fichier JSON téléchargé). **À remplacer avant la mise en ligne** : le premier secret a été affiché dans une capture. Clients → GUIGGOL Web → Ajouter un code secret, puis désactiver l'ancien |
| Origine JavaScript | `https://app.guiggol.com` |
| URI de redirection | `https://app.guiggol.com/api/auth/oauth/google/callback` |

À faire plus tard :
- Mettre les pages publiques en ligne sur Hostinger (`docs/deploiement-site-public.md`).
- Puis importer le logo (`assets/brand`, version 120 × 120) et demander la validation du branding (Centre de validation), avec la propriété de guiggol.com prouvée dans la Search Console. Sans cette validation, l'écran Google n'affiche pas le nom GUIGGOL ; la connexion fonctionne quand même.

## Facebook — à faire

## Apple — à faire (adhésion Apple Developer Program nécessaire)

## Hébergement (Render ou VPS Hostinger) — à décider

## Stockage des photos (Cloudflare R2) — à faire

- Bucket `guiggol-media-private`, emplacement restreint à l'UE, **sans accès public ni domaine public**.
- Règle CORS : origine `https://app.guiggol.com`, méthodes `PUT` et `GET`, en-tête `content-type`.
- Jeton d'API R2 limité à ce bucket (lecture + écriture) → variables `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.

## E-mails (Brevo) — domaine et expéditeur faits le 01/12/2026 (D-040)

Fait : compte Brevo gratuit (Naamou Group), téléphone vérifié, double authentification, domaine `guiggol.com` authentifié (code Brevo, DKIM brevo1/brevo2, DMARC avec rua), expéditeur « GUIGGOL » `no-reply@guiggol.com`. Reste : la clé API (étape 4), à créer au moment de la mise en ligne du serveur.


1. Créer un compte gratuit sur brevo.com (300 e-mails par jour offerts) avec contact@naamougroup.com ou naamoutech1@gmail.com.
2. Expéditeurs, domaines et IP dédiées → Domaines → Ajouter `guiggol.com` (sans sous-domaine personnalisé) → Brevo donne 3 ou 4 enregistrements DNS (code Brevo, DKIM, DMARC) → les ajouter dans la zone DNS de guiggol.com (Hostinger) → « Authentifier ».
3. Expéditeurs → Ajouter `no-reply@guiggol.com`, nom « GUIGGOL ».
4. SMTP et API → Clés API → Générer une clé « guiggol-api » → la garder (jamais dans le dépôt, jamais en capture).
5. Variables du serveur : `EMAIL_PROVIDER_API_KEY=<clé>`, `EMAIL_FROM=no-reply@guiggol.com`, `CODE_DELIVERY=providers` (automatique en production).

## WhatsApp Business — désactivé pour l'instant (D-040)

Laisser `WHATSAPP_ENABLED` vide. Pour réactiver plus tard : modèles « guiggol_code » (authentification) approuvés par Meta, puis `WHATSAPP_ENABLED=1`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`.

## Certification d'identité (Didit) — à faire
