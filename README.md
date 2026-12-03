# GUIGGOL

« L'amour se construit à deux. » Plateforme privée pour couples. PWA FR/EN/中文 et applications Android et iOS à partir du même code (`apps/mobile`, voir `docs/application-mobile.md`).

## État : Lot 1a, fondations testables hors réseau (29/11/2026)

| Élément | Fichier | Testé |
| --- | --- | --- |
| Schéma PostgreSQL P0 (identité, sessions, couple, confidentialité, médias, messagerie, synchro, audit) | `apps/api/db/migrations/0001_init.sql` | Oui : 34 tests SQL + 1 test de concurrence |
| Politique d'accès centrale | `packages/shared/src/access-policy.ts` | Oui : matrice propriétaire / partenaire / tiers / anonyme / session révoquée / ex-partenaire |
| Règles des codes de vérification et plafond des codes WhatsApp (10 USD/mois, aucun SMS) | `packages/shared/src/verification-code.ts` | Oui |
| Règle d'âge 18+ | `packages/shared/src/age.ts` | Oui (y compris 29 février) |
| Jetons de design (charte) | `packages/shared/src/design-tokens.css` | Oui : contrastes WCAG AA |
| Textes FR/EN/中文 (inscription, réseau, synchro, confidentialité) | `packages/shared/src/i18n/` | Oui : clés et variables identiques dans les 3 langues, aucune promesse E2EE |
| Documents juridiques v1.0 FR/EN, intégrés dans l'appli | `docs/legal/` → `tools/build-legal.cjs` | Oui : 5 documents complets vérifiés dans l'appli ; relecture par un juriste recommandée |
| Prototype cliquable des parcours P0, avec connexion Facebook, Google et Apple simulée | `index.html` | Oui : 61 vérifications automatiques dans Chromium |

Pas encore fait (nécessite l'installation de paquets npm, bloquée dans l'environnement actuel) : application Next.js, API NestJS, Prisma, Socket.IO, Playwright. Prisma lira le schéma SQL existant (`prisma db pull`) : rien ne sera réécrit.

## Lot 1b : briques de sécurité du serveur, sans dépendance (30/11/2026)

En attendant l'installation des outils (Next.js, NestJS, Prisma), les règles de sécurité de la Phase 1 sont écrites en TypeScript pur, avec la bibliothèque standard de Node, et testées. Le serveur NestJS les réutilisera telles quelles.

| Brique | Fichier | Testé |
| --- | --- | --- |
| Jetons, HMAC, comparaison en temps constant, codes à 6 chiffres | `apps/api/src/core/crypto.ts` | Oui |
| Sessions opaques (empreinte seule en base), cookie `__Host-`, marqueur hors ligne 30 jours | `apps/api/src/core/session.ts` | Oui |
| Protection CSRF (origine + en-tête) | `apps/api/src/core/csrf.ts` | Oui |
| Codes liés au canal et à l'usage, stockés hachés | `apps/api/src/core/otp.ts` | Oui |
| Empreintes de certification (pièce, personne), stables malgré accents, casse et ordre des noms | `apps/api/src/core/identity-fingerprint.ts` | Oui, et contre la vraie base |
| Numéros E.164 (Guinée, France) | `apps/api/src/core/phone.ts` | Oui |
| Invitation du partenaire (7 jours, jeton dans le fragment du lien) | `apps/api/src/core/invitation.ts` | Oui |
| Limites anti-abus (fenêtre fixe, stockage interchangeable) | `apps/api/src/core/rate-limit.ts` | Oui |
| États de la file d'attente hors ligne et reprise avec jitter | `packages/shared/src/outbox.ts` | Oui |

| Parcours du serveur, indépendants du framework : inscription (e-mail ou WhatsApp), code, connexion, sessions, révocation, couple et invitation, certification par pièce | `apps/api/src/app` (ports, services, adaptateurs en mémoire) | Oui : 14 scénarios de bout en bout |
| Messagerie (Phase 3) : envoi sans doublon, ordre stable, pages de 50, livré / lu (« lu » désactivable), rattrapage après coupure | `apps/api/src/app/messaging.service.ts` | Oui |
| Confidentialité (Phase 2) : personnel par défaut, partage et révocation par le seul propriétaire, « Voir comme mon partenaire », « Sauvegardé » après vérification, conflits de version | `apps/api/src/app/privacy.service.ts` | Oui |
| Compte (Phases 2 et 5) : quitter l'espace couple, supprimer son compte, exporter ses données | `apps/api/src/app/account.service.ts` | Oui |
| Notifications (Phase 4) : aperçu discret par défaut, catégories, heures calmes selon le fuseau, 3 langues | `apps/api/src/app/notification.service.ts` | Oui |
| Administration (Phase 6) : chiffres agrégés, fiche de compte sans contenu, suspension, rôles, journal de chaque action ; lecture du contenu privé toujours refusée | `apps/api/src/app/admin.service.ts` | Oui |
| Signalements : seul celui qui voit le message signale, extrait de 500 caractères, sanctions du Cercle | `apps/api/src/app/report.service.ts` | Oui |
| Abonnement : 4,99 USD par couple, essai de 10 jours, grâce de 7 jours, rappel 3 jours avant la fin ; paiement Orange Money (validé par l'équipe), carte (Paddle) et Google Play (D-089, `docs/paiements.md`) | `packages/shared/src/subscription.ts`, `apps/api/src/app/billing.service.ts`, migrations 0004 et 0028 | Oui |
| Cercle conseil : accord des deux, jamais en tête-à-tête, partenaires qui lisent tout, mise en relation sans photo | `packages/shared/src/cercle.ts` | Oui |

Total : 49 tests serveur, 73 tests du code commun, 78 vérifications SQL, 111 vérifications du prototype.

Reste bloqué par l'absence d'installation : Argon2id (paquet `argon2`), Next.js, NestJS, Prisma, Socket.IO. NestJS n'aura qu'à fournir les adaptateurs réels (PostgreSQL, Brevo, WhatsApp, Argon2id, prestataire d'identité) des interfaces de `apps/api/src/app/ports.ts`.

```bash
# Tests des briques serveur
cd apps/api && tsc -p tsconfig.json && tsx --test test/*.test.ts
```

## Lot 1c : vrai serveur sur PostgreSQL (30/11/2026)

Le serveur tourne pour de vrai, sur une vraie base PostgreSQL, toujours sans aucun paquet npm.

| Élément | Fichier | Testé |
| --- | --- | --- |
| Client PostgreSQL (protocole v3, SCRAM-SHA-256, requêtes paramétrées, transactions, réserve de connexions) | `apps/api/src/infra/pg.ts` | Oui, contre PostgreSQL 16 |
| Adaptateur PostgreSQL des parcours de la Phase 1 + compteurs anti-abus en base | `apps/api/src/infra/pg-repo.ts`, migration 0005 | Oui |
| API HTTP : inscription, code, renvoi, connexion, déconnexion, profil, sessions, couple, invitation | `apps/api/src/http/server.ts` | Oui : 6 scénarios de bout en bout (HTTP + base) |
| Validation stricte des entrées (champs inconnus refusés), CSRF, en-têtes de sécurité, corps limité à 16 Ko | `apps/api/src/http/validate.ts` | Oui |
| Envoi réel des codes : Brevo (e-mail) et WhatsApp Business (modèle « authentification ») | `apps/api/src/infra/senders.ts` | Non (clés à fournir) |
| Démarrage du serveur (variables de `.env.example`) | `apps/api/src/main.ts` | Démarre en local |

```bash
./apps/api/db/run-api-tests.sh      # base jetable + tests HTTP sur la vraie base
```

## Lot 1d : NestJS, Next.js, Argon2id (30/11/2026)

| Élément | Fichier | Testé |
| --- | --- | --- |
| API NestJS (serveur principal) : mêmes routes et mêmes services que le serveur node:http | `apps/api/src/nest/` | Oui : les 7 scénarios en base passent sur les deux serveurs |
| Mots de passe hachés en Argon2id réel (19 Mio, 2 passes) | `apps/api/src/infra/senders.ts` | Oui, contre la contrainte SQL |
| Interface Next.js : inscription, code, connexion, accueil, certification, couple, invitation, appareils, FR/EN/中文 | `apps/web/` | Oui : 17 vérifications dans Chromium, deux téléphones, vraie base |

```bash
cd apps/api && npm install && cd ../web && npm install && npx next build && cd ../..
./tests/run-web-e2e.sh               # base jetable + API NestJS + interface, parcours complet dans le navigateur
# Développement : API  -> cd apps/api && DATABASE_URL=... npm start        (port 4000, codes affichés dans la console)
#                 Web  -> cd apps/web && npm run dev                        (port 3000, /api relayé vers l'API)
```

## Lot 1e : fin du socle de la Phase 1 (30/11/2026)

| Backlog | Élément | Testé |
| --- | --- | --- |
| B-01 | Intégration continue GitHub (`.github/workflows/ci.yml`) : tous les tests, recherche de secrets (gitleaks), audit des dépendances, Dependabot ; staging déployé automatiquement dès que les crochets Render sont ajoutés en secrets | À la première exécution sur GitHub |
| B-03 / B-04 | Design system des 5 apparences du prototype (Jour, Nuit, Été, Hiver, Printemps), cibles de 44 px, navigation basse sur téléphone, latérale sur ordinateur | Oui : 360 px et 1440 px sans défilement horizontal |
| B-05 | Langue choisie au premier lancement, modifiable seulement avant connexion (D-029) ; textes FR/EN/中文 sans texte en dur | Oui : mêmes clés et variables dans les 3 langues |
| B-06 / B-09 | Bandeau réseau, 7 états de synchro ; inscription hors ligne : brouillon gardé (sans le mot de passe), aucun compte simulé | Oui (T-002) |
| B-11 | Mot de passe oublié (sessions fermées, avis envoyé) ; changement ou ajout d'e-mail / numéro (code au nouveau canal, ancien averti) ; migration 0006 | Oui, en base et dans le navigateur |
| B-12 | Invitation aussi par code QR, dessiné sur l'appareil | Oui |
| B-13 | Manifeste, service worker (jamais l'API en cache), installation guidée selon l'appareil | Oui |
| B-14 | Journal d'audit (connexions, sessions, couple, mot de passe, canaux), refus automatique de tout e-mail ou numéro dans le journal ; e-mails et numéros masqués dans les journaux du serveur | Oui |
| B-14c | Connexion Google, Facebook, Apple : state + nonce + PKCE, id_token vérifié (RS256), profil complété (18+ et accord) ; migration 0007. Boutons désactivés tant que les clés ne sont pas fournies | Oui, avec un faux fournisseur local |

Total : 73 tests du code commun, 49 tests serveur en mémoire, 12 scénarios sur vraie base (× 2 serveurs), tous les tests SQL, 40 vérifications dans le navigateur, 3 tests de textes.

Pas encore fait : Prisma (le schéma SQL reste la référence, D-016), Socket.IO (Phase 3), Turnstile et Cloudflare (déploiement), branchement réel du prestataire d'identité (Didit).

## Lot 2a : Phase 2, souvenirs, photos et confidentialité (01/12/2026)

| Backlog | Élément | Testé |
| --- | --- | --- |
| B-15 / B-17 | Souvenirs (titre, note, date, photo) personnels par défaut, portée choisie avant l'envoi | Oui, en base (× 2 serveurs) et dans le navigateur |
| B-16 / T-003 | Stockage privé : R2 par URL signée SigV4 (testée sur l'exemple officiel d'AWS), envoi direct, « Sauvegardé » après vérification (taille, SHA-256, vrai type, aucune position GPS), lien de lecture de 5 min | Oui |
| B-18 / T-004 | Partage et retrait par le seul propriétaire ; accès refusé dès le retrait ; « Voir comme mon partenaire » | Oui |
| B-19 | Suppression d'un souvenir (photo effacée du stockage) ; quitter l'espace couple ; supprimer son compte (purge à 30 jours) ; migration 0008 | Oui |
| B-20 | Export JSON documenté, liens de photos vérifiables | Oui |
| B-21 | Centre de confidentialité (Profil → Confidentialité) FR/EN/中文 | Oui |
| B-22 | Revue inter-comptes : partenaire, autre couple, sans session → toujours « introuvable » | Oui : 10 scénarios en base |

Total : 54 tests serveur, 73 tests du code commun, 22 scénarios sur vraie base (× 2 serveurs), tous les tests SQL, 62 vérifications dans le navigateur.

Reste à brancher à la mise en ligne : bucket R2 privé + règle CORS (voir `.env.example`). Pas encore fait : vidéos (D-12), file d'envoi hors ligne des souvenirs (Phase 4).

## Tester le prototype

Ouvrez `index.html` dans un navigateur (double-clic), de préférence en vue téléphone. Rien n'est envoyé : tout reste dans le navigateur.
Le bouton « Simuler hors ligne » permet de tester l'inscription sans réseau, l'envoi de messages hors ligne et la reprise sans doublon.
Sur ordinateur, les boutons « Écran / iPhone / Samsung » simulent la taille réelle de chaque téléphone (393 × 852 et 360 × 780 points).
Le bouton « Apparence » (aussi dans Profil) propose 5 ambiances : Jour (première version, par défaut), Nuit, Été, Hiver, Printemps.
Le bouton « Voir comme mon partenaire » (Souvenirs) montre ce que l'autre voit réellement.

Ce prototype sert à valider les parcours et le design. Ce n'est pas l'application finale : pas de serveur, pas de vrais e-mails ni SMS.

Test automatique (Playwright) : `node tests/prototype.e2e.cjs` → 61 vérifications.

## Lancer les tests

Prérequis : Node 22+, `tsx` et `typescript` ; PostgreSQL 16+ (`initdb`, `pg_ctl`, `psql`), exécuté par un utilisateur non root.

```bash
# Tests TypeScript (politique d'accès, codes, âge, contrastes, traductions)
cd packages/shared && tsc -p tsconfig.json && tsx --test test/*.test.ts

# Tests base de données (crée une base jetable, applique la migration, teste les invariants)
./apps/api/db/run-tests.sh
```

## Organisation

```
apps/api/db/        migrations SQL et tests des invariants
apps/web/           PWA Next.js (écrans, apparences, langues, installation)
packages/shared/    règles métier pures, jetons de design, traductions, partagés front et API
docs/               décisions, documents juridiques
```

## Variables d'environnement prévues

Documentées dans `.env.example`. Aucun secret ne doit être commité.
