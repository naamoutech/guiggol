# GUIGGOL : dossier juridique et conformité stores (v1.0)

Projets de textes rédigés le 29/11/2026. **Je ne suis pas avocat : ces textes doivent être relus par un juriste avant publication**, en particulier pour la Guinée (loi L/2016/037/AN) et la France (RGPD).

## Contenu

| Fichier | Rôle | Exigé par |
| --- | --- | --- |
| `fr/politique-de-confidentialite.md` · `en/privacy-policy.md` | Politique de confidentialité | Google Play, App Store, RGPD |
| `fr/conditions-utilisation.md` · `en/terms-of-use.md` | Conditions d'utilisation (règles de conduite, signalement) | App Store (contenus d'utilisateurs), bonne pratique |
| `fr/supprimer-votre-compte.md` · `en/delete-your-account.md` | Page web publique de suppression du compte | Google Play (lien web obligatoire) |
| `fr/normes-securite-enfants.md` · `en/child-safety-standards.md` | Normes publiques contre l'exploitation des enfants | Google Play pour les applis déclarées « Social » ou « Rencontres » |
| `fr/mentions-legales.md` | Identité de l'éditeur et de l'hébergeur | Loi française (site accessible en France) |

Toutes les pages doivent être publiées sur guiggol.com, accessibles **sans connexion**, et liées depuis l'application (inscription + réglages).

## État (v1.0, 29/11/2026)

Textes complétés en français et en anglais, et intégrés dans l'application (Profil → Documents légaux).
Éditeur : Thierno Ousmane Diallo (Guinée). Contact et point de contact sécurité des enfants : support@guiggol.com.

Reste à faire :
1. **Adresse postale de l'éditeur** dans les mentions légales (seul champ restant).
2. **Configurer ce que les textes promettent** au moment du déploiement : stockage R2 restreint à l'Union européenne, région UE pour Sentry, clauses contractuelles types (DPA) acceptées chez Render, Cloudflare, Brevo, Twilio et Sentry.
3. **Relecture par un juriste** (droit guinéen et RGPD) avant l'ouverture au public. Si une société est créée plus tard, remplacer l'éditeur individuel par la société dans tous les documents.

## Exigences que l'application doit respecter (intégrées au backlog)

Ces textes promettent des fonctions : elles doivent exister le jour de la publication, sinon refus en revue.

| Exigence | Où | Phase |
| --- | --- | --- |
| Date de naissance et refus des moins de 18 ans à l'inscription, y compris après connexion Facebook, Google ou Apple | Inscription | 1 |
| « Continuer avec Apple » proposé dès que Google ou Facebook l'est (règle Apple 4.8) ; boutons officiels des trois services | Connexion | 1 |
| Liens vers CGU et politique, acceptation à l'inscription | Inscription, réglages | 1 |
| Suppression du compte dans l'appli, simple à trouver (Profil → Confidentialité) | Réglages | 2 |
| Page web de suppression accessible sans l'appli | guiggol.com | 2 |
| Export des données | Réglages | 2 |
| Bouton « Signaler » sur messages et contenus | Messagerie, souvenirs | 3 |
| « Quitter l'espace couple » (équivaut au blocage) | Réglages | 2 |
| Traitement des signalements sous 24 h (outil interne minimal + adresse surveillée) | Exploitation | 3 |
| Notifications discrètes par défaut, consentement explicite | Notifications | 4 |
| Purge des données locales après 30 jours hors ligne | PWA | 4 |
| Aucune mention « chiffré de bout en bout » nulle part | Textes, fiches stores | Continu |

## Points stores à préparer (au moment des applis natives)

- **Google Play** : formulaire « Sécurité des données » (cohérent avec la section 3 de la politique), lien de suppression, déclaration de conformité aux normes de sécurité des enfants si catégorie Social, questionnaire de classification du contenu (messagerie entre utilisateurs).
- **App Store** : étiquettes de confidentialité (cohérentes avec la politique), suppression du compte dans l'appli, signalement et blocage pour les contenus d'utilisateurs, coordonnées de contact publiées, compte de démonstration pour les testeurs Apple (qui ne doit pas pouvoir être supprimé par eux).
- **Catégorie** : éviter « Rencontres » (GUIGGOL n'est pas une appli de rencontre) ; « Style de vie » ou « Social » à décider.

## Nouvelles adresses e-mail recommandées

- `support@guiggol.com` : existe.
- `securite@guiggol.com` : signalements graves et point de contact stores.
- E-mails automatiques envoyés depuis un sous-domaine (ex. `no-reply@mail.guiggol.com`) pour protéger la réputation du domaine principal.
