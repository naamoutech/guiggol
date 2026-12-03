# Publication sur Google Play (D-088)

Tout ce qu'il faut pour publier GUIGGOL sur Google Play, dans l'ordre. Les images sont dans `assets/store/`.

## 1. Compte développeur

- Inscription : https://play.google.com/console/signup (25 USD, une seule fois).
- Paiement : carte Visa ou Mastercard **de débit ou de crédit**. Google n'accepte pas les cartes prépayées.
- Vérification d'identité : pièce d'identité au nom du titulaire du compte.
- Deux types de compte :
  - **Personnel** : rapide, mais il faut faire un test fermé (voir point 2) avant de publier pour tout le monde.
  - **Organisation** (Naamou Group, par exemple une LLC) : pas de test fermé obligatoire, mais il faut un numéro D-U-N-S (gratuit, jusqu'à 30 jours d'attente).
- Ventes plus tard : la Guinée peut recevoir les paiements de Google Play, par virement bancaire.

## 2. Test fermé obligatoire (compte personnel)

- Au moins **12 testeurs** inscrits au test **pendant 14 jours d'affilée**, puis demande d'accès à la production.
- Prévoir 15 à 20 testeurs : si l'un se désinscrit, le compte des 14 jours peut tomber sous 12.
- Les testeurs doivent vraiment utiliser l'appli (se connecter, écrire, ajouter un souvenir).
- Chaque testeur donne l'adresse e-mail de son compte Google. Elle est ajoutée dans Play Console → Tests → Test fermé → Testeurs.

## 3. Fichier à envoyer

- Le fichier **.aab** signé, produit par GitHub Actions → Android (il faut les secrets `ANDROID_KEYSTORE_*`, voir `docs/application-mobile.md`).
- Identifiant : `com.guiggol.app`. Version cible : Android 17 (API 37). Minimum : Android 8 (API 26).
- Activer la **signature d'applications par Google Play** (proposée à la première version).

## 4. Fiche du store

**Nom (30 caractères max)** : `GUIGGOL : l'espace du couple`
**Catégorie** : Style de vie. **Contact** : support@guiggol.com. **Site** : https://guiggol.com

**Description courte FR (80 max)** :
Un espace privé pour vous deux : messages, souvenirs, dates et projets à deux.

**Short description EN** :
A private space for the two of you: messages, memories, dates and plans.

**Description longue FR** :
GUIGGOL est un espace privé réservé à votre couple. Personne d'autre ne voit ce que vous partagez.

• Messages privés : textes, messages vocaux et photos, rien que pour vous deux.
• Souvenirs : gardez vos plus beaux moments et retrouvez-les en un instant.
• Dates importantes : anniversaire de rencontre, fêtes, rendez-vous… GUIGGOL vous les rappelle.
• Projets et tâches à deux : organisez votre vie commune, pas à pas.
• Apparences : choisissez l'ambiance de votre espace, avec une musique douce que vous activez seulement si vous le voulez.
• Trois langues : français, anglais et chinois.

Un compte par personne : chaque membre certifie son profil, pour qu'une personne déjà en couple ne puisse pas ouvrir un second espace avec quelqu'un d'autre.

GUIGGOL est réservé aux personnes de 18 ans et plus. Vous pouvez supprimer votre compte à tout moment depuis l'appli.

**Full description EN** :
GUIGGOL is a private space just for your couple. Nobody else sees what you share.

• Private messages: texts, voice messages and photos, just for the two of you.
• Memories: keep your best moments and find them again in seconds.
• Important dates: the day you met, birthdays, plans… GUIGGOL reminds you.
• Plans and tasks for two: organize your life together, step by step.
• Appearances: choose the mood of your space, with soft music you turn on only if you want.
• Three languages: English, French and Chinese.

One account per person: each partner verifies their profile, so someone already in a couple cannot open a second space with someone else.

GUIGGOL is for people aged 18 and over. You can delete your account at any time from the app.

**Images** :
- Icône 512 × 512 : `assets/store/guiggol-icon-512.png`
- Image principale 1024 × 500 : `assets/store/guiggol-feature-1024x500.png`
- Captures d'écran téléphone (1080 × 1920) : `assets/store/captures-fr/` (accueil, messages, souvenirs, tâches, dates, connexion), produites avec des comptes fictifs par `tools/store/captures.cjs`.

## 5. Contenu de l'appli (Play Console → Règles → Contenu de l'appli)

| Rubrique | Réponse |
| --- | --- |
| Règles de confidentialité | https://guiggol.com/confidentialite/ |
| Suppression du compte | Oui, dans l'appli (Profil → Réglages → Supprimer mon compte) et sur https://guiggol.com/supprimer-compte/ |
| Normes de sécurité des enfants | https://guiggol.com/securite-enfants/ · contact : support@guiggol.com |
| Public cible | 18 ans et plus uniquement |
| Publicités | Non |
| Accès à l'appli | Connexion obligatoire : donner 2 comptes de test déjà réunis en couple (voir point 6) |
| Classification du contenu | Questionnaire IARC : catégorie « Réseaux sociaux / communication » ; les utilisateurs échangent entre eux ; partage de photos ; pas de violence, pas de jeux d'argent |
| Appli d'actualités, santé, finance, VPN | Non |
| Pièce d'identité | Collectée pour la certification du profil (anti-doublon), photo supprimée après lecture |

**Sécurité des données** (Data safety) :

| Données | Collectées | Partagées | Pourquoi | Facultatif |
| --- | --- | --- | --- | --- |
| Nom, e-mail, identifiants | Oui | Non | Compte | Non |
| Téléphone | Oui | Non | Compte, assistance | Oui |
| Date de naissance (autres infos personnelles) | Oui | Non | Vérifier 18 ans et plus | Non |
| Pièce d'identité (autres infos personnelles) | Oui, traitée puis supprimée | Prestataire de lecture, pour notre compte | Sécurité, anti-fraude | Oui |
| Messages | Oui | Non | Fonction de l'appli | — |
| Photos | Oui | Non | Fonction de l'appli | Oui |
| Enregistrements vocaux | Oui | Non | Fonction de l'appli | Oui |
| Identifiant d'appareil (jeton de notifications) | Oui | Non | Notifications | Oui |

Chiffrement en transit : oui. Suppression sur demande : oui. Pas de publicité, pas de vente de données.

## 6. Comptes pour l'examen de Google

Google doit pouvoir tester l'appli sans blocage :
- Sur le VPS : `cd /opt/guiggol/apps/api && set -a && . /etc/guiggol/guiggol.env && set +a && node_modules/.bin/tsx scripts/review-accounts.ts` crée review1@guiggol.com et review2@guiggol.com, réunis en couple, avec quelques messages, un souvenir et une tâche, et affiche le mot de passe une seule fois.
- Mettre leurs identifiants dans Play Console → Accès à l'appli, avec la phrase : « Connectez-vous avec l'un des deux comptes ; ils forment déjà un couple. »
- La certification du profil n'est pas encore ouverte (`CERTIFICATION_OPEN` absent) : aucun compte n'est bloqué après 10 jours, ni ceux des testeurs ni ceux de Google.

## 7. Abonnement GUIGGOL Pro (Google Play Billing, D-089)

Dans l'appli Android, l'abonnement passe **uniquement** par Google Play Billing : l'appli n'affiche ni la carte ni Orange Money (règle de Google). Ces moyens restent sur le site web. Étapes complètes : `docs/paiements.md`, partie Google Play.
- Play Console → Monétiser → Produits → **Abonnements** → créer `guiggol_pro`, offre de base `mensuel`, renouvellement automatique tous les mois, prix **4,99 USD** (Google convertit pour chaque pays).
- Compte de service Google Cloud invité dans Play Console (Utilisateurs et autorisations) avec « Voir les données financières » et « Gérer les commandes et les abonnements » ; sa clé JSON va dans `GOOGLE_PLAY_SERVICE_ACCOUNT` sur le serveur.
- Testeurs de licence (Paramètres → Test de licence) : naamoutech1@gmail.com et docteurdiallo3@gmail.com, pour acheter sans être débité.

## 8. Avant chaque envoi

- [ ] La compilation Android est réussie dans GitHub Actions, avec l'AAB signé.
- [ ] L'APK installé sur un vrai téléphone : connexion par e-mail, connexion Google, messages, vocal, photo, notifications, bouton Retour, « Quitter », écran « Pas de connexion ».
- [ ] Les pages publiques s'ouvrent : confidentialité, suppression du compte, sécurité des enfants.
- [ ] Les 2 comptes de test fonctionnent.
- [ ] Aucun nom d'appli concurrente dans la fiche, les captures ou l'appli.
