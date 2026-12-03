# Registre des décisions GUIGGOL

| ID | Date | Décision | Raison |
| --- | --- | --- | --- |
| D-001 | 29/11/2026 | Base produit commune FR/EN ; édition Chine séparée plus tard | Registre v1.1 |
| D-004 | 29/11/2026 | Inscription par e-mail et téléphone | Addendum v1.1 |
| D-005 | 29/11/2026 | Client initial : PWA responsive ; Android et iOS ensuite avec le même code | Addendum v1.1 + porteur |
| D-006 | 29/11/2026 | Services managés : Render (Francfort) + Cloudflare R2 ; le VPS Hostinger n'héberge pas la production | Moins d'administration et de risques |
| D-007 | 29/11/2026 | E2EE reporté ; TLS + chiffrement au repos ; aucune promesse E2EE | Addendum v1.1 |
| D-008 | 29/11/2026 | Pilote : Guinée et France | Porteur |
| D-009 | 29/11/2026 | Domaine guiggol.com ; support@guiggol.com ; e-mails automatiques depuis un sous-domaine | Porteur |
| D-010 | 29/11/2026 | 18 ans et plus, imposé jusque dans la base de données | Porteur |
| D-011 | 29/11/2026 | E-mail canal principal ; ~~SMS plafonné à 10 USD/mois~~ remplacé par D-026 | Porteur |
| D-012 | 29/11/2026 | Ouverture hors ligne 30 jours (proposée, à confirmer) | Phase 0 |
| D-013 | 29/11/2026 | Pas de lot maquettes séparé ; design system et écrans en Phase 1 | Porteur |
| D-014 | 29/11/2026 | Socket.IO comme accélérateur ; source de vérité = synchronisation par curseur | Phase 0, L3 |
| D-015 | 29/11/2026 | Files de tâches dans PostgreSQL (pg-boss), pas de Redis au MVP | Un service de moins |
| D-016 | 29/11/2026 | Schéma écrit en SQL d'abord, Prisma par introspection | Invariants de sécurité testables dans la base ; environnement sans npm |
| D-017 | 29/11/2026 | Le partage n'existe que par un ShareGrant actif ; la visibilité est calculée, jamais stockée en double | Évite toute incohérence privé/partagé |
| D-018 | 29/11/2026 | Gris mauve de la charte réservé aux fonds crème/blanc ; ton #6E6169 sur rose très clair | Contraste mesuré 4,33:1, sous le minimum WCAG AA |
| D-020 | 29/11/2026 | Connexion aussi avec Facebook, Google et Apple, en plus de l'e-mail et du téléphone ; date de naissance et acceptation des conditions toujours demandées | Porteur ; moins de SMS ; Apple exige une option équivalente (Se connecter avec Apple) dès qu'il y a Google ou Facebook |
| D-019 | 29/11/2026 | Documents juridiques et exigences stores rédigés avant le code | Porteur |

| D-022 | 29/11/2026 | Éditeur : Thierno Ousmane Diallo, entrepreneur individuel (Guinée) ; point de contact sécurité des enfants : support@guiggol.com | Délégation du porteur (« c'est toi qui dois tout faire ») |
| D-023 | 29/11/2026 | Suppression d'un compte : ses messages et médias disparaissent aussi chez le partenaire | Proposition adoptée par délégation |
| D-024 | 29/11/2026 | Séparation : chacun garde ce qu'il a créé ; les contenus de l'autre deviennent inaccessibles | Proposition adoptée par délégation |
| D-025 | 29/11/2026 | Prestataires : Brevo (e-mails, France), Twilio (SMS), Sentry région UE, R2 restreint à l'UE ; droit guinéen, protections des consommateurs de l'UE préservées | Données sensibles hébergées dans l'UE |

| D-026 | 29/11/2026 | Aucun SMS pour le moment : codes par e-mail, ou par WhatsApp pour un numéro de téléphone (plafond 10 USD/mois) ; assistance par e-mail (support@guiggol.com) et WhatsApp ; Twilio retiré | Porteur |
| D-027 | 29/11/2026 | Langues : français, anglais et chinois simplifié (interface) ; documents juridiques en chinois affichés en anglais en attendant une traduction professionnelle ; anglais américain harmonisé ; devise anglaise « Love is built together. » | Porteur ; précision juridique |
| D-028 | 29/11/2026 | Logo : concept n°3 (deux personnes qui forment un cœur), redessiné en vectoriel original aux couleurs GUIGGOL (framboise, prune, blanc rosé, or) ; lisible jusqu'à 32 px ; fichiers dans assets/brand | Choix délégué ; logos 1 et 2 = silhouettes de banque d'images courantes, illisibles en petite taille ; logo 4 trop proche des icônes concurrentes |

## Décisions en attente

- ~~Numéro WhatsApp de l'assistance~~ : fourni le 30/11/2026 (+86 177 8610 2215, compte WhatsApp Business « Online Company »).

- Adresse postale de l'éditeur (mentions légales).
- Budget mensuel maximum d'hébergement.
- Relecture des documents juridiques par un juriste avant l'ouverture au public.

## D-029 : Langue choisie à l'entrée, musique d'ambiance par apparence (29/11/2026)
- La langue (FR, EN, 中文) se choisit obligatoirement au premier lancement, avant l'inscription ou la connexion. Elle n'est pas modifiable dans l'appli ; on ne peut la changer que depuis l'écran d'accueil, avant de se connecter.
- Musique d'ambiance sans paroles, avec un seul bouton ♪ sur l'accueil. Elle ne démarre jamais seule, n'est pas mémorisée et repart coupée à chaque ouverture (D-030). Un morceau par apparence (voir D-031). Quand on change d'apparence, la musique passe à l'autre morceau en fondu.

## D-030 : Musique jamais automatique, FAQ publiée (29/11/2026)
- La musique ne démarre que si l'on touche le bouton ♪. Elle n'est pas mémorisée : à chaque ouverture, elle est coupée. Il n'y a plus d'interrupteur dans le Profil.
- Ajout d'une FAQ en français, en anglais et en chinois (docs/legal/*/faq.md). On la trouve dans l'appli (Profil, puis Questions fréquentes) et sur le site public (/faq/ et /en/faq/).

## D-031 : Morceaux fournis par le porteur du projet (29/11/2026)
- Les 5 morceaux fournis par Thierno Ousmane Diallo remplacent la musique générée : 1 = Jour, 2 = Nuit, 3 = Été, 4 = Hiver, 5 = Printemps. Fichiers dans `assets/music/<apparence>.mp3`, en MP3 96 kbit/s, volume harmonisé, lus en boucle avec fondu.
- Droits : le porteur du projet doit détenir le droit d'utiliser ces morceaux dans une application commerciale (par exemple, un abonnement payant s'ils ont été créés avec un outil d'IA comme Suno).

## D-032 : Cercle conseil, échanges entre couples (30/11/2026)
- Idée du porteur du projet : permettre aux couples d'échanger avec d'autres couples, pour des conseils ou simplement pour discuter.
- Règle fixe : jamais en tête-à-tête. Il faut au moins 3 personnes, dont un couple complet. Les deux partenaires doivent accepter d'ouvrir le Cercle, et le partenaire absent peut tout lire. Un rappel s'affiche en cas de ton de séduction, avec des boutons Signaler et Bloquer.
- Prévu après la première version publique (phase 7). Dans le prototype, une carte « Bientôt » présente les règles. Détails : docs/cercle-conseil.md. Registre : F-020, T-022, D-010.
- Les offres existantes entre couples servent surtout aux sorties. Le Cercle de GUIGGOL se distingue par le conseil, l'espace privé et la règle « jamais en tête-à-tête ».

## D-033 : Un seul compte par personne, certification sous 10 jours (30/11/2026)
- Demande du porteur du projet : empêcher une personne déjà en couple de créer un second compte avec quelqu'un d'autre que son partenaire.
- Règle : une personne, un compte certifié, un seul couple actif. La certification se fait dans les 10 jours après l'inscription. Passé ce délai sans certification, on ne peut plus écrire ni rejoindre un couple, mais tout reste lisible et exportable.
- Méthodes : pièce + selfie (consentement explicite) ou pièce vérifiée par l'équipe (sans biométrie). Une pièce ne certifie qu'un compte, et la même personne ne peut pas recommencer avec une autre pièce.
- GUIGGOL ne garde ni la photo de la pièce, ni le selfie, ni le numéro en clair : seulement le résultat et des empreintes HMAC.
- Empreinte digitale et simple code écartés : ils ne prouvent pas l'unicité.
- Écrit et testé : migration 0002 et ses tests, `packages/shared/src/identity.ts`, parcours simulé dans le prototype. Prestataire proposé pour le pilote : Didit (500 vérifications gratuites par mois, couvre les pièces guinéennes), Smile ID en repli. Détails : docs/verification-identite.md. Registre : F-021, T-023, D-011.
- À faire avant l'ouverture : textes juridiques à mettre à jour et à faire relire par un juriste, contrat du prestataire.
- Correction au passage : la base acceptait seulement fr et en comme langue de compte ; le chinois est ajouté.

## D-034 : Certification par la photo de la pièce seule (30/11/2026)
- Choix du porteur du projet, après discussion : pas de selfie ni de reconnaissance du visage, car beaucoup de gens sont réticents. L'empreinte digitale a été écartée (le téléphone ne la transmet jamais à une appli) ; le verrou « un numéro, un téléphone » aussi (on le contourne avec un second téléphone).
- La personne envoie seulement une photo de sa pièce. On lit la pièce, on garde un code tiré du numéro, puis on supprime la photo. Message affiché : c'est uniquement pour empêcher la triche.
- Remplace la partie « pièce + selfie » de D-033. Le reste de D-033 ne change pas (10 jours, une pièce = un compte, lecture seule après le délai).
- Limite acceptée : quelqu'un peut envoyer la pièce d'un proche. Le partenaire peut signaler un doute.
- Base : méthode unique « document », vérifiée par le prestataire ou l'équipe ; une décision ne s'enregistre pas sans la date de suppression de la photo. Tests SQL mis à jour.

## D-035 : Prix de GUIGGOL Premium (30/11/2026)
- **4,99 USD par mois, pour le couple entier.** Un seul abonnement par couple : l'un paie, les deux en profitent.
- Un seul prix, affiché en dollars américains ; Apple et Google le convertissent dans la monnaie de chaque pays. Pas de prix spécial par pays pour l'instant.
- **14 jours d'essai gratuit**, avec un rappel 2 jours avant la fin, et résiliation à tout moment depuis le store.
- Comparaison : les applications de couple payantes vont jusqu'à 14,99 USD par mois aux États-Unis. Prévisions (tableau « GUIGGOL – Prévisions de revenus ») : avec 15 % de commission et 150 USD de frais fixes par mois, il faut environ 27 200 utilisateurs pour 1 000 USD nets par mois si 2 % des couples paient, et 10 900 si 5 % paient.
- Encore à décider : le prix annuel, le contenu de la version gratuite et l'objectif de revenu réel. Les conditions d'utilisation doivent préciser le prix, l'essai et la résiliation avant l'ouverture.

## D-036 : Super administrateur de la plateforme (30/11/2026)
- Demande du porteur : accès super administrateur pour son compte **tontonreutcod@gmail.com**.
- Rôles : super administrateur, modérateur, assistance. Seul un super administrateur actif attribue les rôles ; le premier est désigné par `SUPER_ADMIN_EMAILS` au déploiement (fonction `bootstrap_super_admin`, compte avec e-mail vérifié). Le dernier super administrateur ne peut pas être retiré. Chaque attribution et chaque retrait sont journalisés.
- Le super administrateur gère la plateforme : chiffres agrégés, statut des comptes, suspension, signalements, dossiers de certification à vérifier, assistance, rôles, réglages (prix, plafonds, textes).
- **Il ne peut pas lire les messages, médias ni souvenirs privés** : aucune exception dans la politique d'accès, conformément à la promesse de confidentialité.
- Double authentification obligatoire pour tout rôle d'administration.
- Écrit et testé : migration 0003 (10 vérifications SQL), `packages/shared/src/admin-policy.ts` (4 tests). La console d'administration (écrans UI-51 à UI-56) viendra avec la Phase 6.

## D-037 (30/11/2026) : branchement réel de la Phase 1

- Serveur principal : NestJS. Il réutilise les services de `apps/api/src/app` sans les modifier ; un serveur node:http de secours expose exactement les mêmes routes, et les mêmes tests de bout en bout passent sur les deux.
- Accès à PostgreSQL : client natif `apps/api/src/infra/pg.ts` (requêtes paramétrées uniquement). Prisma n'est pas ajouté pour l'instant : le schéma SQL reste la référence (D-016) et ses déclencheurs portent les règles fortes.
- Interface : Next.js, l'API étant relayée sous `/api` sur la même origine (cookie `__Host-`, protection CSRF par origine + en-tête).
- Le lien d'invitation est `/rejoindre#jeton` : le jeton est retiré de la barre d'adresse dès l'ouverture, et gardé seulement pour l'onglet le temps de s'inscrire.
- Mots de passe : Argon2id (19 Mio, 2 passes, OWASP). En production, le serveur refuse de démarrer sans le paquet `argon2`.

## D-038 (30/11/2026) : fin du socle de la Phase 1

- **Apparence** : gardée sur chaque appareil (pas sur le compte) ; Jour par défaut. La langue, elle, se choisit au premier lancement et ne se change qu'avant la connexion (D-029).
- **Connexion Google, Facebook, Apple** : un compte externe déjà connu ouvre la session. Une adresse e-mail déjà inscrite n'est rattachée automatiquement que si le fournisseur garantit qu'elle est vérifiée (Google, Apple) ; avec Facebook, on demande de se connecter d'abord avec le mot de passe. Un nouveau compte donne toujours sa date de naissance et son accord. Aucun jeton du fournisseur n'est gardé.
- **Récupération** : changer de mot de passe ferme toutes les sessions et avertit tous les canaux vérifiés. Changer d'e-mail ou de numéro envoie le code au nouveau canal et un avis à l'ancien.
- **Journaux** : le journal d'audit refuse toute métadonnée qui ressemble à un e-mail, un numéro ou un texte libre ; les journaux du serveur masquent les adresses et numéros.
- **Avis WhatsApp** (mot de passe changé, numéro changé) : comptés dans le plafond de 10 USD par mois ; si le plafond est atteint, l'avis part seulement par e-mail.

## D-039 (01/12/2026) : Phase 2, souvenirs et confidentialité (lot 2a)

- **Photos seulement** dans ce lot (JPEG, PNG, WebP ; 15 Mo au plus). Les vidéos viendront avec la décision D-12 (durée, taille, coût de stockage).
- **Quota de départ : 1 Go de photos par compte** (≈ 0,015 USD par mois et par compte plein chez R2). À revoir avec l'offre Premium.
- **Position GPS** : la photo est réencodée sur le téléphone (2560 px au plus), ce qui retire toutes les métadonnées ; le serveur refuse en plus toute photo qui contiendrait encore une position. C'est la promesse de la politique de confidentialité (section 3).
- **Envoi direct vers R2** par URL signée (15 min) ; « Sauvegardé » seulement après vérification serveur (taille, SHA-256, vrai type d'après les octets, pas de GPS). Lecture par lien signé de 5 minutes, délivré après la politique d'accès. Bucket privé, sans domaine public.
- **Portée avant l'envoi** : « Personnel » coché par défaut. Partage et retrait par le seul propriétaire ; **le retrait reste possible même si la certification est en retard** (on peut toujours reprendre ce qu'on a donné).
- **Quitter l'espace couple** (D-024) : l'espace est dissous pour les deux ; chacun garde ce qu'il a créé ; plus rien n'est partagé ; chacun peut créer un nouvel espace.
- **Supprimer son compte** (D-023) : mot « SUPPRIMER » (dans la langue du compte) + mot de passe ; un compte sans mot de passe (Google, Facebook, Apple) doit s'être connecté il y a moins de 15 minutes. Accès coupé et contenus retirés tout de suite, photos effacées du stockage, ligne effacée après 30 jours (purge horaire). L'e-mail et le numéro redeviennent libres ; la certification du compte supprimé est annulée (la même pièce peut certifier un nouveau compte).
- **Export** (B-20) : fichier JSON documenté (profil, canaux vérifiés, appareils, espace couple, souvenirs) ; liens des photos valables 1 heure avec leur empreinte SHA-256 ; aucun contenu du partenaire.

## D-040 (01/12/2026) : connexion Google et codes par e-mail (Brevo) ; WhatsApp désactivé pour l'instant

- **Continuer avec Google** : seul fournisseur externe affiché pour le moment. Les boutons d'un fournisseur non configuré sur le serveur ne s'affichent plus (Facebook et Apple apparaîtront dès que leurs variables seront posées).
- **Codes par e-mail via Brevo** (inscription, mot de passe oublié, changement d'adresse) et avis de sécurité par e-mail.
- **WhatsApp désactivé** tant que `WHATSAPP_ENABLED` n'est pas à `1` : un numéro de téléphone est refusé (« Pour l'instant, utilisez une adresse e-mail »), aucun compte n'est créé, aucun code ni avis WhatsApp ne part. Les écrans demandent seulement un « E-mail ». Le code WhatsApp reste en place pour le réactiver plus tard.


## D-041 (01/12/2026) : messagerie du couple activée (Phase 3, première version)

- Onglet **Messages** (accueil, messages, souvenirs, profil) avec pastille du nombre de messages non lus.
- Envoi sans doublon (identifiant choisi par l'appareil), ordre stable, 50 messages par page, « Messages plus anciens ».
- Sans réseau : le message attend sur l'appareil et repart tout seul au retour du réseau ; « Non envoyé. Toucher pour réessayer » sinon.
- « Lu » sous mon dernier message quand le partenaire a ouvert la conversation. Désactiver « Lu » dans les réglages : à venir.
- Nouveaux messages vérifiés toutes les 3 secondes quand l'écran est ouvert ; le temps réel (WebSocket) et les notifications viendront ensuite.
- Écrire exige d'être certifié ou dans le délai de 10 jours, et d'avoir un partenaire dans l'espace couple ; un tiers ne voit jamais rien.

## D-042 (01/12/2026) : 3 apparences au lieu de 5, un seul bouton pour changer

- Remplacent Jour, Nuit, Été, Hiver et Printemps : **Lavande** (par défaut ; violet doux et pêche), **Lagon** (menthe et turquoise), **Velours** (nuit bordeaux et rose vif).
- Un seul bouton (en haut à droite, et dans Profil) : **deux touches rapides** passent à l'apparence suivante ; une seule touche affiche l'astuce. Choix gardé sur l'appareil ; les anciens choix sont convertis (Été → Lagon, Nuit → Velours, les autres → Lavande).
- Musique : Lavande → morceau « printemps », Lagon → « été », Velours → « nuit ».

## D-043 (01/12/2026) : écran Messages repensé, aux couleurs de chaque apparence

- Plein écran sur téléphone (sans la barre d'onglets) : en-tête avec retour, initiale et nom du partenaire ; fond à petits motifs (cœurs, bulles, étoiles) ; bulles à pointe, heure et coches dans la bulle (✓ envoyé, ✓✓ coloré = lu) ; barre de saisie arrondie et bouton d'envoi rond.
- Couleurs : voir D-044.
- Pas de boutons d'appel, d'emoji ou de pièce jointe tant que ces fonctions n'existent pas.

## D-044 (01/12/2026) : plus de bordure ; un fond propre à chaque apparence

- Bordure en dégradé retirée. Le contenu repose sur un voile clair (lisible sur les 3 fonds).
- Fonds dessinés pour GUIGGOL (aucune image externe) : **Lavande** = cœurs blancs en relief sur papier blanc ; **Lagon** = ciel bleu et nuages ; **Velours** = rose tendre et cœurs lumineux (Velours devient clair).
- Le même fond sert à l'écran Messages.

## D-045 (01/12/2026) : « Je pense à toi » sur l'accueil et Cercle conseil dans le menu

- **Je pense à toi** : un toucher envoie un geste au partenaire (table `pulses`, migration 0009). Sans doublon, touches répétées regroupées (au plus un geste toutes les 5 s). Hors ligne : gardé sur l'appareil, envoyé au retour du réseau. Le partenaire voit « 💛 X pense à toi » sur son accueil (vérifié toutes les 10 s) et répond « Merci » ; l'expéditeur voit « Envoyé » puis « Vu ».
- **Cercle conseil** : nouvel onglet du menu (Accueil, Messages, Cercle, Souvenirs, Profil) avec présentation, règles et « Ça nous intéresse » (enregistré au journal). Les échanges entre couples ouvriront après le lancement.

## D-046 (01/12/2026) : genre à l'inscription ; textes « Mon/Ma chéri(e) » et « Mon espace »

- Inscription (et fin d'inscription par Google) : choix **Femme / Homme** obligatoire dans le formulaire (colonne `users.gender`, migration 0010 ; facultative pour les comptes déjà créés).
- Souvenirs : « Voir comme mon partenaire » devient **Ma chérie** / **Mon chéri** selon le genre du partenaire (**Mon/Ma chéri(e)** s'il n'est pas connu) ; « Revenir à ma vue » devient **Mon espace**.

## D-047 (01/12/2026) : emojis et messages vocaux ; Souvenirs retiré du menu

- **Emojis** : bouton 🙂 dans la barre de saisie, 48 emojis insérés à l'endroit du curseur.
- **Vocal** : quand le champ est vide, le bouton rond devient un micro ; un toucher lance l'enregistrement (point rouge et minuteur, ✕ pour annuler), un second l'envoie. 2 minutes au plus. L'audio part directement au stockage privé ; le serveur vérifie taille et empreinte avant de le montrer au partenaire (table `message_voice`, migration 0011). Écoute dans la bulle (▶, progression, durée) par lien de 10 minutes. Fichiers supprimés avec le compte.
- Bulles de même largeur maximale des deux côtés, mieux espacées.
- **Souvenirs** n'est plus un onglet (menu : Accueil, Messages, Cercle, Profil) : accès par la carte « Nos souvenirs · Tout voir » de l'accueil.

## D-048 (01/12/2026) : Profil › Réglages

L'onglet Profil n'affiche plus que l'identité (initiales, nom, genre, partenaire) et une entrée « Réglages ». Apparence, e-mail et numéro, appareils, confidentialité, installation et déconnexion sont sur `/profil/reglages` (flèche ‹ pour revenir), pour ne rien modifier sans le vouloir en ouvrant l'onglet.

## D-049 (01/12/2026) : Réglages complets

Profil › Réglages reprend la maquette validée : compte (nom, badge Certifié, langue, e-mail masqué, connexion Google), carte Premium (4,99 $ par mois pour le couple, « Bientôt » : rien n'est facturé pendant le pilote), apparence, e-mail et numéro, appareils (Téléphone / Ordinateur / Tablette, Déconnecter), notifications (5 interrupteurs enregistrés sur le serveur, `users.prefs`, migration 0012 ; confirmations de lecture réciproques appliquées dès maintenant, les autres serviront aux notifications push), durée de session (90 jours), confidentialité (export direct, quitter l'espace couple, page complète), aide (support@guiggol.com, +86 177 8610 2215), questions fréquentes (`/aide`), documents légaux, installation, déconnexion, suppression du compte (confirmation sur la page Confidentialité).

## D-050 (01/12/2026) : micro autorisé pour les vocaux

La politique de sécurité de l'appli bloquait le micro (`microphone=()`) : elle l'autorise maintenant pour l'appli seule (`microphone=(self)`). Au premier vocal, le navigateur demande l'accord une seule fois et s'en souvient. S'il a été refusé, une fiche explique en 3 étapes comment l'autoriser (et pour l'appli installée), avec « Réessayer ».

## D-051 (01/12/2026) : Cercle conseil activé

Le Cercle est ouvert, avec les règles de docs/cercle-conseil.md appliquées par le serveur (migration 0013) :
1. Les deux partenaires acceptent (et peuvent écrire : certifiés ou dans les 10 jours) ; si l'un retire son accord, le couple quitte tous ses échanges et ses demandes se ferment.
2. Un échange réunit deux couples complets (4 personnes), jamais de tête-à-tête ; la base refuse toute écriture hors d'un échange ouvert.
3. Chaque partenaire lit tout l'échange.
4. Un thème par demande et par échange (communication, argent, belle-famille, enfants, distance, projets, libre).
5. Rappel des règles avant un message au ton de séduction (liste de mots FR/EN/ZH ; message marqué s'il est envoyé quand même) ; Signaler (séduction, insulte, publicité, danger, autre) et Bloquer sur chaque message des autres couples. Signalé par 2 couples différents : exclusion automatique du Cercle (en attendant la console de modération).
6. Mise en relation volontaire : un couple publie une demande, un autre propose, le premier accepte ; même langue, tri par thème et étape de vie ; jamais de photo.
- Prénoms seulement ; numéros, e-mails et liens refusés.
- Rappel affiché : conseils de couples, pas de professionnels ; services d'urgence en cas de danger.

## D-052 (01/12/2026) : suppression et archivage des conversations

- Messages : appui long (ou clic droit) sur un de ses messages → « Supprimer pour nous deux ». Menu ⋮ : « Archiver la conversation » (fichier texte sur l'appareil) et « Effacer l'historique » (plus de 30 jours, 3 mois, 1 an, ou tout), pour les deux, avec une trace visible « Historique effacé par … ». Vocaux supprimés du stockage tout de suite ; lignes effacées pour de bon après 30 jours (purge horaire), sauf signalement ouvert.
- Cercle : chaque couple peut archiver un échange (rangé dans « Archivés ») ou le supprimer de sa liste ; un échange fermé supprimé par tous les couples est effacé de la base, sauf signalement ouvert.

## D-053 (01/12/2026) : Notre abonnement

Le forfait quitte Réglages pour sa page « Notre abonnement » (Profil). Dans le menu Profil, la ligne affiche l'avertissement « Essai gratuit : n jours restants, puis passage au Pro » (10 jours depuis la création du compte, `trial.endsAt` dans /me). Prix affiché : 4,99 $ par mois pour le couple. Le paiement n'est pas encore ouvert : aucune facturation, accès complet en attendant, prévenir avant toute facturation.

## D-054 (01/12/2026) : on ne supprime que ses propres messages

Correction de D-052 : « Effacer mes messages » (menu ⋮) n'efface que ses propres messages, jamais ceux du partenaire. Un simple toucher sur un de ses messages (ou appui long) propose « Supprimer pour nous deux ». Une astuce l'indique jusqu'à la première suppression.

## D-055 (01/12/2026) : Cercle, tableau des demandes et prise directe

- « ＋ Nouvelle demande » ouvre le formulaire dans une fenêtre ; une fois publiée, elle se ferme et la demande apparaît sur le tableau « Demandes en cours », visible de tous les couples de même langue (la sienne marquée « Votre demande », avec Retirer).
- « Prendre ce créneau » + confirmation : l'échange est créé tout de suite entre les deux couples et la demande quitte le tableau (le premier couple l'obtient ; les suivants voient « déjà pris »).
- L'échange s'active quand au moins 3 personnes sur 4 ont accepté (l'auteur et le preneur comptent déjà) ; avant, on ne peut pas écrire (vérifié aussi par la base, migration 0015). Remplace les propositions de D-051.

## D-056 (01/12/2026) : avatars

À l'inscription (et en complétant un compte Google), choix d'un avatar parmi les 12 signes astrologiques ; le signe de la date de naissance est mis en avant (★). Sans choix : avatar Homme ou Femme selon le genre (Homme si inconnu). Dessins SVG originaux, retravaillés d'après les modèles fournis, sans image externe. Modifiable dans Profil (toucher l'avatar : signe et genre). Affiché dans Profil et dans l'en-tête des Messages (avatar du partenaire). Colonne `users.avatar` (migration 0016), route `POST /api/account/look`.

## D-057 (01/12/2026) : 50 avatars visages en plus des signes

Les 50 visages (planche fournie, 5 x 10) s'ajoutent aux 12 signes : clés `face-01` à `face-50` (migration 0017), images `public/avatars/avatar-NN.webp` découpées par `tools/avatars/cut.py`. Le choix d'avatar a deux onglets, Visages et Signes ; l'avatar Homme/Femme reste le défaut. Images découpées depuis la planche (128 px, WebP, 130 Ko au total) ; onglet Visages actif.

## D-059 (01/12/2026) : notifications sur le téléphone

Web Push (standard du navigateur, appli installée ou non ; sur iPhone, appli installée requise). Clés VAPID générées une fois sur le serveur par install-vps.sh (`/etc/guiggol/guiggol.env`). Envois : nouveau message, vocal, « Je pense à toi », message du Cercle, demande prise, échange ouvert. Réglages respectés : « Nouveaux messages » / « Rappels » coupent l'envoi ; sans « Afficher le contenu sur l'écran verrouillé », seul « Nouveau message de … » apparaît. Abonnement expiré supprimé ; à la déconnexion l'appareil cesse de recevoir les notifications du compte. Carte d'activation dans Réglages et rappel discret à l'accueil.

## D-060 (01/12/2026) : vie à deux (d'après les avis des utilisateurs d'applis pour couples)

- Humeurs avec « Je pense à toi » (8 : je t'aime, tu me manques, câlin, heureux·se, fier·e, fatigué·e, pas le moral, pardon), visibles à l'accueil et dans la notification.
- « Ensemble depuis N jours » à l'accueil, prochaine date ; page Nos dates (début de l'histoire, mariage, dates libres annuelles ou non ; anniversaires tirés des dates de naissance). Rappels push aux deux, 7 jours avant et le jour même, une seule fois (table date_reminders, tâche horaire après 7 h UTC).
- Question du jour : 60 questions FR/EN/ZH, ordre propre à chaque couple, réponse du partenaire dévoilée seulement après la sienne ; aucune série à tenir (les avis rejettent les séries et les questions qui se répètent).
- Nos projets : liste partagée à cocher ensemble.
Tout est gratuit (première plainte des avis : contenu bloqué derrière l'abonnement). Migration 0019.

## D-061 (01/12/2026) : cartes souvenir sans photo ; avatars recadrés

- Souvenirs devient une collection de cartes : « Nouvelle carte souvenir » → choix parmi 50 modèles originaux (10 styles : vintage, par avion, cœurs, fleurs, coucher de soleil, nuit étoilée, aquarelle, art déco, kraft, épuré ; 5 couleurs chacun), dessinés en SVG d'après les grands styles de cartes postales repérés en ligne, sans reprendre aucune image → message (300 caractères) → envoi au partenaire (notification). Chacun voit les cartes des deux et supprime les siennes. Plus d'envoi de photo ; les anciens souvenirs photo restent consultables (`/souvenirs/photos`) s'il y en a. Migration 0020.
- Les 50 visages sont recadrés depuis la planche d'origine (cercle entier, tête complète, centrés, fond transparent) ; l'avatar de l'accueil a un liseré blanc pour rester bien visible.

## D-062 (01/12/2026) : choix d'avatar replié et visages selon le genre

Le choix d'avatar est replié : titre, consigne et onglets Visages / Signes, avec l'avatar actuel ; un toucher sur un onglet ouvre la grille, le choix la referme. Visages : impairs = hommes, pairs = femmes ; seuls ceux du genre choisi sont proposés (sinon « choisissez d'abord votre genre »), et le serveur refuse un visage qui ne correspond pas au genre (inscription, compte Google, Profil). Changer de genre retire un visage qui ne correspond plus.

## D-063 (01/12/2026) : humeurs à choisir puis envoyer

Deux humeurs de plus : Merci 💐 et Bonne nuit 🌙 (10 en tout, migration 0021). Les humeurs sont au-dessus du cœur : un toucher la sélectionne (mise en avant), le cœur l'envoie avec « Je pense à toi » ; confirmation « Envoyé : … ». Hors ligne, l'humeur part avec le geste au retour du réseau.

## D-066 (01/12/2026) : « Joyeux anniversaire » avec la chanson

Nouvelle humeur 🎂 Joyeux anniversaire (migration 0022). Le partenaire reçoit la notification « … pense à toi · Joyeux anniversaire 🎂 » ; à l'accueil, une carte festive s'affiche et la chanson fournie (`public/sounds/joyeux-anniversaire.mp3`, réencodée en 96 kb/s, 0,9 Mo) se lance si le navigateur l'autorise, sinon d'un toucher sur « Écouter la chanson » ; « Merci » l'arrête.

## D-067 (01/12/2026) : accusé de réception des vœux d'anniversaire

Quand le partenaire écoute la chanson jusqu'au bout, l'arrête ou touche « Merci », la carte d'anniversaire disparaît et un merci part tout seul : l'expéditeur reçoit « … pense à toi · 🥰 Merci pour tes vœux d'anniversaire » (accueil et notification). Humeur interne `bday_thanks` (migration 0023), absente des choix.

## D-068 (01/12/2026) : compte à rebours de l'essai

Un seul essai de 10 jours pour le couple, compté depuis le plus ancien des deux comptes : même date de fin pour les deux partenaires (`trial` dans /me : début, fin, durée, heure du serveur). L'affichage se cale sur l'heure du serveur (une horloge de téléphone fausse ne change rien) et se met à jour chaque minute : « n j h h restants », puis « h h min » le dernier jour, puis « Essai gratuit terminé ». Page Notre abonnement : barre de progression et « Jour n sur 10 ».

## D-069 (01/12/2026) : barre de l'accueil (abonnement + musique)

Sous la salutation : à gauche une pastille « PRO · Essai : n j h h » (vers Notre abonnement ; « Passer au Pro » quand l'essai est fini), à droite le bouton Musique d'ambiance. Sur une ligne sur tous les écrans ; sous 360 px de large, le bouton musique devient une icône ronde ♪.

## D-072 (01/12/2026) : apparence en un seul toucher

Le bouton d'apparence change d'apparence à chaque toucher (Lavande → Lagon → Velours) et affiche un instant le nom de la nouvelle ; plus de double toucher. Textes d'aide, FAQ de l'appli et FAQ du site (FR/EN/ZH) mis à jour (les anciennes apparences Jour, Nuit, etc. retirées).

## D-075 (02/12/2026) : Tâches

Nouvel onglet Tâches (menu : Accueil, Messages, Cercle d'échange, Tâches, Profil). Identifier (titre, détails), prioriser (haute, moyenne, basse ; tri par priorité puis échéance), assigner (moi, mon/ma partenaire, nous deux), planifier (échéance date + heure, rappel à l'heure, 10 min, 1 h ou 1 jour avant), suivre (à faire → en cours → faite, filtres, barre « n sur N faites », retards en rouge). Notifications : tâche confiée, tâche terminée, et rappel à l'échéance qui reste affiché à l'écran (même verrouillé) jusqu'à ce qu'on le touche ; une seule fois par échéance (tâche de fond chaque minute). Migration 0024.

## D-076 (02/12/2026) : confirmation avant de quitter

Sur un écran principal, le bouton Retour du téléphone ouvre « Quitter GUIGGOL ? » (Rester / Quitter) au lieu de fermer l'appli d'un coup.

## D-077 (02/12/2026) : apparence Love

4e apparence « Love » (Lavande → Lagon → Velours → Love) : soirée chaude, cœurs lumineux suspendus, guirlandes et silhouette d'un couple sur la ville, scène dessinée pour GUIGGOL d'après l'ambiance de l'image fournie, sans la reprendre (`public/themes/love.svg`, 23 Ko, plein écran sur tous les appareils). Thème sombre : panneaux sombres translucides, accent corail, bulles corail/crème ; musique propre (assets/music/love.mp3, fournie, 96 kb/s).

## D-078 à D-080 (02/12/2026) : partager l'appli, QR code, dernière version

- Profil : bloc « Partager GUIGGOL » avec le QR code à gauche et « Partager l'appli » (feuille de partage du téléphone ; boutons directs Messagerie et E-mail ; sinon copie du lien).
- Le lien et le QR mènent à la page d'entrée (`https://app.guiggol.com/?src=qr`) : connecté → Accueil ; compte déjà utilisé sur l'appareil → Connexion ; sinon → Créer mon compte.
- Nginx : les pages sont servies avec `Cache-Control: no-cache` (au lieu de `s-maxage` d'un an) pour que tout navigateur ou appli de scan ouvre la dernière version ; les fichiers versionnés `/_next/static/` restent en cache longtemps.

## D-081 (02/12/2026) : « Quitter » ferme vraiment l'appli

« Quitter GUIGGOL ? » → Quitter : l’appli remonte tout son historique, puis tente window.close() ; si le téléphone interdit à une page de se fermer elle-même, un message invite à appuyer encore une fois sur Retour, qui ferme alors l’appli (plus de garde à ce moment-là). Sur iPhone, il n'y a pas de bouton Retour : le système ferme les applis lui-même.

## D-082 (02/12/2026) : supprimer des messages, y compris ceux du partenaire avec son accord

Remplace D-054 et l'effacement par ancienneté. Menu ⋮ → « Supprimer des messages » : Aujourd'hui, Cette semaine, Tout, ou « Choisir des messages » (mode sélection : appui long sur une bulle, puis toucher pour ajouter ou retirer, des deux côtés). Ses propres messages sont supprimés pour les deux tout de suite. Ceux du partenaire seulement s'il accepte : une demande lui est envoyée (notification + carte « … demande à supprimer n de vos messages » avec Accepter / Refuser) ; le demandeur est prévenu de la réponse. Migration 0025, routes `POST /api/messages/delete` et `/api/messages/delete-requests/:id`. Même règle pour les deux partenaires.

## D-084 (02/12/2026) : avis de suppression au partenaire

Quand l'un supprime ses messages (un seul, par période ou par sélection), l'autre reçoit une notification et voit dans Messages « … a supprimé n message(s) · Votre avis ». Un toucher ouvre « Est-ce que c'est ok pour vous ? » : Oui → l'avis disparaît ; Non → l'avis disparaît et un message d'explication respectueux, prérempli et modifiable, part vers l'autre. Migration 0026.

## D-085 (02/12/2026) : chiffre de l'icône toujours juste

Chaque notification porte le nombre réel de messages non lus (`badge`) et le service worker met l'icône à ce chiffre (ou l'efface à 0). Dès que l'appli est ouverte et visible, les notifications affichées sont retirées et le chiffre est recalculé (vérifié aussi toutes les 30 s) ; sur l'écran Messages il passe à 0. Plus de « 2 » restant quand il n'y a plus rien à voir.

## D-086 (02/12/2026) : audit qualité, performance et sécurité

- Polices (Inter, Playfair Display, Dancing Script) hébergées par l'appli : plus aucun appel externe, affichage rapide et identique partout (y compris réseaux qui bloquent les services tiers). La police manuscrite des cartes souvenir est enfin chargée.
- En-têtes : Content-Security-Policy stricte (tout depuis l'appli, aucune iframe, aucun objet) et HSTS 1 an.
- Un seul compteur de non-lus (toutes les 20 s) gère l'onglet, l'icône et la fermeture des notifications affichées : une requête en moins par minute et par appareil.
- Nginx : limite de débit sur `/api/` (20 req/s par adresse, rafale 60) contre les abus.
- Corrections d'affichage : badge « Bientôt » qui sortait de l'écran (Abonnement), croix de la carte notifications, texte des cartes souvenir coupé (taille adaptée au cadre du modèle), nombres au format de la langue (« 1 999 jours »).
- Vérifié à 360, 820 et 1366 px de large sur toutes les pages : aucune erreur console, aucun débordement.

## D-087 (02/12/2026) : applications Android et iOS (même code, coque Capacitor)

- `apps/mobile` : coque native Capacitor 9 (identifiant `com.guiggol.app`) qui ouvre `https://app.guiggol.com`. Une seule base de code : toute mise à jour du site arrive dans l'appli sans repasser par le store. Android d'abord, iPhone ensuite (compte Apple et compilation dans le cloud).
- Connexion Google / Apple / Facebook : ces fournisseurs refusent les vues web intégrées, la connexion se fait donc dans le navigateur du téléphone. L'appli demande d'abord un jeton de liaison (`POST /api/auth/oauth/app/start`, cookie gardé par l'appli seule), le navigateur suit le parcours habituel, puis revient par `com.guiggol.app://auth?h=…` (relais chiffré AES-256-GCM, 2 minutes). L'appli le remet au serveur (`POST /api/auth/oauth/app/finish`) qui vérifie la liaison et pose la session : un lien intercepté ne sert à rien sans le cookie de l'appli.
- Notifications natives : Firebase Cloud Messaging (API HTTP v1, sans dépendance) ; le jeton de l'appareil est rangé dans `push_subscriptions` comme `fcm:<jeton>` (migration 0027), mêmes réglages et mêmes textes que le Web Push. Activé quand `FCM_SERVICE_ACCOUNT` (serveur) et `GOOGLE_SERVICES_JSON` (compilation) sont fournis.
- Dans l'appli : pas de service worker ni de carte « Installer l'appli », « Quitter » ferme vraiment l'appli, partage par la feuille du téléphone, micro et caméra demandés au moment de s'en servir, aucune sauvegarde cloud des données de l'appli, écran « Pas de connexion » en FR/EN/中文.
- Compilation par GitHub Actions (`.github/workflows/android.yml`) : APK de test sans clé ; APK + AAB signés pour Google Play quand la clé d'envoi est dans les secrets.

## D-088 (02/12/2026) : prêt pour Google Play

- Verrou de certification des 10 jours (D-033) : il ne s'applique que si `CERTIFICATION_OPEN=1`. Tant que le prestataire de lecture de pièce n'est pas branché, personne ne peut se certifier : sans ce réglage, les testeurs du test fermé (14 jours) et les examinateurs de Google auraient été bloqués au 11ᵉ jour. `/api/me` renvoie `certification.open` ; l'accueil n'affiche le rappel de certification que lorsqu'elle est ouverte.
- `docs/google-play.md` : compte développeur, test fermé (12 testeurs pendant 14 jours), fiche du store FR/EN, contenu de l'appli, sécurité des données, comptes d'examen, règle Google Play Billing pour le futur abonnement.
- `assets/store/` : icône 512 × 512 et image principale 1024 × 500.

## D-089 (03/12/2026) : paiements du forfait Pro

- **Prix unique 4,99 USD par mois et par couple**, partout dans le monde ; aucun montant en francs guinéens dans l'appli (le moyen de paiement convertit). Essai de 10 jours (D-068) ; `TRIAL_DAYS` défini une seule fois dans `packages/shared/src/subscription.ts`.
- **Orange Money manuel (site web)** : envoi au +224 629 30 38 22, puis déclaration (mois, montant envoyé, numéro de transaction, numéro payeur). Validation par l'équipe sur `/admin/paiements` avec le taux du jour : accepté si le montant atteint 98 % du montant attendu (tolérance de 2 %, contrôlée par l'écran, le serveur et une contrainte en base). Une déclaration en attente par couple, un numéro de transaction utilisable une seule fois, jamais sa propre validation. Pas de renouvellement automatique.
- **Carte bancaire par Paddle (site web)**, en mode test (`PADDLE_ENV=sandbox`) : fenêtre de paiement Paddle, notifications signées (HMAC-SHA256 du corps brut, 5 minutes de tolérance, chaque évènement traité une fois) sur `/api/billing/paddle/webhook`. CSP : `cdn.paddle.com` et les cadres `buy.paddle.com` / `sandbox-buy.paddle.com` seulement.
- **Google Play Billing (appli Android)** : module `@capgo/native-purchases` dans la coque ; le serveur vérifie chaque achat auprès de l'API Google Play Developer (état, produit `guiggol_pro`, compte masqué), en accuse réception et revérifie les renouvellements toutes les 6 heures. Dans l'appli, seul Google Play est proposé (règle du store) ; la FAQ de l'appli s'adapte.
- **Rappel 3 jours avant la fin** (notification + e-mail Brevo), une seule fois par personne : fin de l'essai (sauf Pro déjà payé) et fin d'une période qui ne se renouvelle pas (Orange Money, ou abonnement résilié). Notifications d'abonnement toujours envoyées (information du compte).
- Conditions d'utilisation et politique de confidentialité v1.1 (FR/EN), FAQ FR/EN/中文 et site public mis à jour. Mode d'emploi : `docs/paiements.md`. Migration 0028.
- Inchangé : rien n'est bloqué à la fin de l'essai pour l'instant (l'accès reste complet) ; à décider avant l'ouverture au public.
