# Mettre en ligne les pages publiques sur guiggol.com (Hostinger)

Les pages légales doivent être accessibles publiquement : Google Play et l'App Store demandent leurs adresses.

## Générer le site
`node tools/build-site.cjs` → dossier `dist-site/` (aussi fourni en zip : `GUIGGOL_site_public.zip`).

## Déposer sur Hostinger (5 minutes)
1. hPanel → **Sites web** → guiggol.com → **Gestionnaire de fichiers**.
2. Ouvrir le dossier **public_html** (le vider s'il contient la page par défaut d'Hostinger).
3. **Téléverser** `GUIGGOL_site_public.zip` dans `public_html`, clic droit → **Extraire** ici : `index.html` doit être directement dans `public_html`. Les pages fonctionnent aussi en local et dans un sous-dossier (styles intégrés, liens relatifs).
4. hPanel → **Sécurité → SSL** : vérifier que le certificat SSL gratuit est actif (adresse en https).

## Adresses à déclarer dans les stores
| Usage | Adresse |
| --- | --- |
| Politique de confidentialité | https://guiggol.com/confidentialite/ (EN : /en/privacy/) |
| Suppression du compte (Google Play) | https://guiggol.com/supprimer-compte/ (EN : /en/delete-account/) |
| Normes de sécurité des enfants (Google Play) | https://guiggol.com/securite-enfants/ (EN : /en/child-safety/) |
| Conditions d'utilisation | https://guiggol.com/conditions/ (EN : /en/terms/) |
| Mentions légales | https://guiggol.com/mentions-legales/ (EN : /en/legal-notice/) |
| Contact | support@guiggol.com |

Plus tard, l'application elle-même sera servie sur app.guiggol.com et l'API sur api.guiggol.com (enregistrements DNS à ajouter au moment du déploiement Render).
