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

## E-mails (Brevo) et WhatsApp Business — à faire

## Certification d'identité (Didit) — à faire
