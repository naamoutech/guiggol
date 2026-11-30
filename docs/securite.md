# Sécurité de GUIGGOL : ce qui protège l'appli

*Version 1.0, 30 novembre 2026.*

## À savoir d'abord
- **Le code affiché dans le navigateur (frontend) ne peut pas être caché.** Toute personne peut le lire ou le copier. On peut seulement le compacter pour le rendre moins lisible. La règle est donc : **rien de secret ni de décisif dans le frontend**. Les règles importantes (couple à deux, une pièce = un compte, partages, paiements) sont appliquées par le serveur et la base de données.
- **Ce qui empêche un concurrent de copier**, ce n'est pas le code, c'est : la marque déposée, les données et les couples déjà inscrits, et la vitesse d'exécution.

## Déjà en place (30/11/2026)
| Protection | Où |
|---|---|
| Dépôt GitHub **privé**, aucun mot de passe ni clé dans le code | GitHub |
| Sur Hostinger, seuls `index.html` et `assets/` sont publics. Les dossiers `docs/`, `apps/`, `packages/`, `tests/` et les fichiers cachés renvoient « introuvable ». | `.htaccess` |
| En-têtes de sécurité : HTTPS obligatoire (HSTS), pas d'affichage dans un cadre sur un autre site (anti-hameçonnage), politique de contenu (CSP), pas de devinette de type de fichier | `.htaccess`, `dist-site/.htaccess` |
| Le prototype n'apparaît pas dans Google (`noindex`) | `.htaccess` |
| Règles dans la base : 2 personnes maximum par couple, partages réservés au propriétaire, une pièce = un compte, 18 ans et plus, codes limités à 5 essais et 15 minutes, budget WhatsApp plafonné à 10 USD par mois, messages sans doublon | `apps/api/db/migrations` (testées) |
| Mots de passe en Argon2id uniquement, sessions de 90 jours maximum | base de données |

## Prévu en Phase 1 (serveur réel)
- **Cloudflare devant guiggol.com** (gratuit) : pare-feu, protection contre les attaques par saturation (DDoS) et contre les robots.
- **Cloudflare Turnstile** (gratuit) sur l'inscription et la connexion, contre les robots, sans images à cliquer.
- **Limites de requêtes** par adresse et par compte (connexion, codes, envoi de messages, signalements).
- **Contrôle d'accès côté serveur à chaque requête** (`packages/shared/src/access-policy.ts`) : le frontend ne décide jamais seul.
- Cookies de session `__Host-` sécurisés, protection CSRF, validation de toutes les entrées (Zod).
- Fichiers privés (souvenirs) avec liens temporaires signés, jamais publics.
- Secrets dans les variables d'environnement de l'hébergeur, jamais dans le dépôt.
- Sauvegardes chiffrées de la base, test de restauration.
- Alertes d'erreurs (Sentry UE) et journal d'audit sans contenu privé.
- Mises à jour de sécurité automatiques des dépendances (Dependabot) et frontend compacté au déploiement.

## À faire par le porteur du projet (personne d'autre ne peut le faire)
1. **Activer la double authentification** sur : GitHub, Hostinger, Google (compte développeur), Apple (compte développeur), Cloudflare, Brevo, Meta (WhatsApp Business) et la boîte e-mail principale. C'est la protection la plus efficace : la plupart des piratages passent par un compte volé.
2. **Déposer la marque GUIGGOL** :
   - à l'**OAPI** : un seul dépôt protège 17 pays, dont la Guinée. Taxe officielle de dépôt d'environ 360 000 FCFA pour une classe, plus les classes supplémentaires et l'aide d'un conseil.
   - à l'**INPI** pour la France, ou à l'EUIPO pour toute l'Union européenne.
   - Classes à viser : 9 (logiciel) et 45 (services de rencontre et de relation), plus éventuellement 38 (messagerie).
3. Verrouiller le nom de domaine contre les transferts (Hostinger : « verrou de transfert ») et activer son renouvellement automatique.
4. Ne jamais partager ses mots de passe ou ses codes, même avec un prestataire. Donner des accès séparés si besoin.
