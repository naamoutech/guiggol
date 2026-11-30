# Certification du profil : un seul compte par personne

*Version 0.2, 30 novembre 2026 (décision D-034 : photo de la pièce seule). Statut : retenu pour la première version publique. Règles en base de données écrites et testées (migration 0002) ; prestataire de vérification à brancher en Phase 1.*

## Problème
Une personne déjà en couple sur GUIGGOL pourrait créer un second compte avec quelqu'un d'autre que son partenaire. L'appli doit l'en empêcher.

## Règle
- **Une personne = un compte certifié = un seul couple actif à la fois.**
- Chaque utilisateur certifie son profil **dans les 10 jours** après l'inscription.
- Passé ce délai sans certification, il ne peut plus écrire ni rejoindre un couple. Il garde l'accès en lecture et l'export de ses données : rien n'est supprimé.
- Quand les deux partenaires sont certifiés, le couple est affiché comme certifié.

## Comment on certifie (D-034)
- La personne envoie **seulement une photo de sa pièce** : carte nationale d'identité, passeport, permis de conduire ou titre de séjour. Elle peut **la prendre sur le moment** (appareil photo) ou **la choisir sur son appareil** (photo JPG, PNG, HEIC, WebP ou PDF, 10 Mo maximum ; format et taille contrôlés avant l'envoi).
- **Pas de selfie, pas de reconnaissance du visage**, aucune donnée biométrique.
- La pièce est lue automatiquement par le prestataire (lecture du texte et contrôle d'authenticité). En cas de doute, l'équipe la vérifie, sous 48 heures.
- On garde un code tiré du numéro, puis **la photo est supprimée** chez nous et chez le prestataire. La base refuse d'enregistrer une décision tant que la suppression n'est pas notée.
- Message affiché à l'utilisateur : c'est uniquement pour empêcher qu'une personne crée un autre compte pour avoir une relation avec quelqu'un d'autre.

## Ce qui empêche le second compte
1. **Même pièce** : une empreinte du numéro de la pièce (HMAC avec un secret serveur) est enregistrée. Une pièce déjà utilisée ne peut pas certifier un autre compte.
2. **Même personne, autre pièce** (par exemple le passeport après la carte d'identité) : une seconde empreinte (nom normalisé, date de naissance, pays) bloque la certification. L'équipe examine les cas litigieux, car deux homonymes nés le même jour peuvent exister.

## Ce que GUIGGOL garde, et ne garde pas
- Gardé : le résultat (certifié, refusé, révoqué), qui a vérifié (prestataire ou équipe), le type et le pays de la pièce, les deux empreintes, la référence du prestataire, la date de suppression de la photo.
- **Pas gardé** : la photo de la pièce, le numéro en clair, aucune donnée du visage.

## Pourquoi pas les autres idées
- **Empreinte digitale** : une appli web ou mobile ne peut pas lire l'empreinte. Le téléphone garde le doigt pour lui et répond seulement « oui, c'est le propriétaire ». Ça ne prouve pas qu'une personne n'a qu'un compte.
- **Simple code** : un code par e-mail ou par WhatsApp prouve qu'on a une adresse ou un numéro, pas qu'on est une seule personne. On peut en avoir plusieurs.
- **Selfie et reconnaissance du visage** : écartés (D-034). Beaucoup de gens sont réticents, et en Europe ces données sont sensibles (RGPD, article 9).
- **Deux téléphones et deux numéros** : un verrou « un numéro, un téléphone » ne suffit pas, on peut le contourner. Seule la pièce prouve qu'il s'agit d'une seule personne.

## Prestataires étudiés (prix publics relevés le 30/11/2026)
- **Didit** : couvre la carte nationale d'identité et le passeport guinéens. Lecture de pièce comprise dans l'offre gratuite (500 par mois), détection des doublons gratuite, puis environ 0,15 USD par lecture de pièce. On n'utilise que la lecture de pièce, sans les modules visage.
- **Smile ID** : spécialiste de l'Afrique. Couvre la carte d'identité, la carte d'électeur, le passeport, le permis et la carte CEDEAO de Guinée. Prix sur devis.
- Choix proposé : Didit pour le pilote (coût nul au départ), Smile ID en solution de repli si la qualité est insuffisante sur les pièces guinéennes.

## Limites, dites honnêtement
- Sans selfie, une personne peut envoyer **la pièce d'un proche** (frère, sœur, ami) pour son second compte. Ce proche ne pourra alors plus s'inscrire lui-même. Le partenaire peut signaler un doute ; l'équipe peut alors demander une vérification complémentaire.
- Une personne qui possède deux vraies identités peut encore tricher.
- GUIGGOL ne peut agir que sur GUIGGOL : rien n'empêche d'utiliser une autre application.
- Certains utilisateurs n'ont pas de pièce d'identité. Il faudra décider avec le pilote s'il existe une solution pour eux.

## Avant l'ouverture
- Mettre à jour la politique de confidentialité (finalité, données gardées, prestataire, suppression de la photo) et les conditions d'utilisation (un compte par personne, sanction).
- Faire relire ce traitement par un juriste (RGPD en France, loi L/2016/037/AN en Guinée).
- Signer le contrat du prestataire (sous-traitant) et vérifier où il stocke les données.

## Où c'est dans le code
- Base de données : `apps/api/db/migrations/0002_identity_verification.sql`, tests dans `apps/api/db/tests/0002_identity.test.sql`.
- Règles partagées : `packages/shared/src/identity.ts`.
- Prototype : bandeau « Certifiez votre profil » sur l'accueil, fenêtre « photo de la pièce » simulée, badge dans le Profil.
