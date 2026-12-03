# Paiements du forfait Pro (D-089)

Prix unique : **4,99 USD par mois pour le couple**, partout dans le monde. Aucun montant en francs guinéens n'est affiché dans l'appli. Essai gratuit de 10 jours. Rappel (notification + e-mail) **3 jours avant la fin** de l'essai, et de chaque période payée qui ne se renouvelle pas toute seule.

| Moyen | Où | Renouvellement | État |
| --- | --- | --- | --- |
| Orange Money manuel | Site web | Non (rappel J-3) | Prêt : numéro +224 629 30 38 22 |
| Carte bancaire (Paddle) | Site web | Chaque mois | Prêt en mode test : 4 réglages à fournir |
| Google Play Billing | Appli Android | Chaque mois | Prêt : produit et compte de service à créer |

Règle Google : dans l'appli Android, seul Google Play est proposé (la carte et Orange Money n'apparaissent pas). Sur le site, Google Play n'apparaît pas.

## 1. Orange Money (déjà actif)

1. Le client envoie l'équivalent de 4,99 $ × nombre de mois au **+224 629 30 38 22**, au taux du jour.
2. Dans Profil › Notre abonnement, il déclare : nombre de mois, montant envoyé, numéro de transaction du SMS, son numéro.
3. Vous ouvrez **app.guiggol.com/admin/paiements** (lien en bas de « Notre abonnement », visible seulement pour l'équipe), vous vérifiez la réception dans votre Orange Money, vous saisissez le **taux du jour** (francs pour 1 $) : l'écran affiche le montant attendu et le minimum accepté (−2 %).
4. **Valider** n'est possible que si le montant suffit (contrôlé aussi par le serveur et par la base). Le forfait est prolongé d'autant de mois, à partir de la fin en cours. Sinon **Refuser** avec un motif, que le client voit.
5. Les deux partenaires reçoivent une notification et un e-mail.

Accès à la page de validation : comptes dont l'e-mail vérifié est dans `BILLING_ADMIN_EMAILS` (par défaut naamoutech1@gmail.com), ou rôle `super_admin` / `support`. On ne peut jamais valider son propre paiement. Un numéro de transaction ne sert qu'une fois ; une seule déclaration en attente par couple.

## 2. Carte bancaire avec Paddle (mode test)

Paddle encaisse en tant que revendeur : il gère la facture, les taxes et la page de paiement. Le mode test (sandbox) ne demande ni entreprise ni carte.

Ce que vous faites (15 minutes) :
1. Créer un compte test : https://sandbox-login.paddle.com/signup
2. **Catalog › Products** → New product « GUIGGOL Pro » → **Add price** : 4.99 USD, Recurring, Monthly. Copier l'identifiant du prix (`pri_…`).
3. **Developer tools › Authentication** → **Client-side tokens** → New → copier le jeton (`test_…`).
4. **Developer tools › Notifications** → New destination → URL `https://app.guiggol.com/api/billing/paddle/webhook`, cocher les évènements **subscription.*** → copier le **secret** (`pdl_ntfset_…`).
5. **Checkout › Checkout settings** : Default payment link `https://app.guiggol.com/abonnement`.
6. Sur le VPS : `sudo guiggol-secrets` puis coller les 3 valeurs quand elles sont demandées (prix, jeton, secret).

Test : carte `4242 4242 4242 4242`, date future, code `100`. Le forfait devient actif dans les secondes qui suivent (notification de Paddle).

Passage au réel : Paddle vérifie le domaine et l'entreprise (Naamou Group LLC). Refaire les étapes 2 à 5 dans le compte réel, puis `PADDLE_ENV=production` dans `/etc/guiggol/guiggol.env`.

## 3. Google Play Billing (appli Android)

1. Play Console → GUIGGOL → **Monétiser › Produits › Abonnements** → Créer : identifiant `guiggol_pro`, offre de base `mensuel`, renouvellement automatique mensuel, prix 4,99 USD.
2. Google Cloud (même projet que Firebase) → **IAM › Comptes de service** → Créer « guiggol-play » → Clés → Ajouter une clé JSON.
3. Play Console → **Utilisateurs et autorisations** → Inviter l'adresse du compte de service, droits « Voir les données financières » et « Gérer les commandes et les abonnements ».
4. Sur le VPS : `sudo guiggol-secrets` puis coller le contenu du fichier JSON.
5. Play Console → **Paramètres › Test de licence** : ajouter naamoutech1@gmail.com et docteurdiallo3@gmail.com (achats de test non débités).

Le serveur vérifie chaque achat auprès de Google (état, produit, compte), en accuse réception, puis revérifie les renouvellements toutes les 6 heures.

## Technique

- Base : migration `0028_billing.sql` (`subscriptions` étendue, `manual_payments`, `billing_events`, `billing_reminders`).
- Serveur : `apps/api/src/app/billing.service.ts`, `core/paddle.ts` (signature HMAC des notifications), `infra/google-play.ts`, `infra/pg-billing.ts`.
- Routes : `GET /api/billing`, `POST /api/billing/orange-money`, `POST /api/billing/card/checkout`, `POST /api/billing/google-play/verify`, `GET /api/admin/payments/:statut`, `POST /api/admin/payments/:id/decide`, `POST /api/billing/paddle/webhook` (sans cookie ni CSRF, signature obligatoire).
- Interface : `apps/web/app/abonnement`, `apps/web/app/admin/paiements` ; appli : module `@capgo/native-purchases`.
- Tests : `apps/api/test/billing.test.ts`, `apps/api/test/pg-billing.test.ts` (NestJS et node:http, vraie base), `tests/billing.e2e.cjs` (navigateur).
