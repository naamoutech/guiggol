# Cercle conseil : échanges entre couples (après le lancement)

*Version 0.1, 30 novembre 2026. Statut : prévu après la première version publique. Les règles 1, 2, 3, 5 et 6 sont codées et testées (`packages/shared/src/cercle.ts`) ; signalements et exclusion côté serveur (`apps/api/src/app/report.service.ts`, `admin.service.ts`, migration 0004). Les écrans viendront après le lancement.*

## Idée
Permettre à un couple d'échanger avec d'autres couples, pour demander conseil ou simplement discuter, **sans jamais créer de tête-à-tête** entre une personne et quelqu'un d'extérieur à son couple.

## Ce qui existe déjà (vérifié le 30/11/2026)
- Des applis de rencontre amicale entre couples existent déjà : Doubles Social, SimplyCouples, Frouple, Cuplr, Couples Clique. Elles servent à se rencontrer (sorties, dîners) et non à s'entraider. Elles fonctionnent avec un profil commun au couple et une discussion de groupe entre couples.
- Les utilisateurs de l'appli Happy Couple demandent à pouvoir échanger avec d'autres couples : ceux qui vont bien veulent partager, ceux qui vont mal veulent des conseils.
- **Ce qui distingue GUIGGOL** : le Cercle se trouve dans l'espace privé du couple, il est centré sur le conseil, et c'est l'appli elle-même qui applique la règle « jamais en tête-à-tête ». Ce n'est pas une appli de sortie.

## Règles fixes
1. **Les deux partenaires doivent accepter.** Le Cercle reste fermé tant que les deux n'ont pas dit oui. Si l'un des deux le désactive, il se ferme pour le couple.
2. **Jamais en tête-à-tête.** Une conversation compte toujours au moins 3 personnes, dont au moins un couple complet. Une discussion privée entre deux personnes de couples différents est impossible.
3. **Les partenaires voient tout.** Le partenaire qui n'écrit pas peut lire toute la conversation. Rien n'est caché à son conjoint ou à sa conjointe.
4. **Un thème par échange.** Chaque échange part d'un thème : communication, argent, belle-famille, enfants, distance, projets, ou discussion libre.
5. **Pas de séduction.** Les messages qui prennent un ton de séduction affichent un rappel des règles. En cas de récidive, la personne perd l'accès au Cercle. Il y a un bouton Signaler et un bouton Bloquer sur chaque message.
6. **Mise en relation volontaire.** Une mise en relation se fait seulement si les deux couples sont d'accord. Les critères sont la langue, le thème choisi et l'étape de vie (fiancés, mariés, avec enfants), jamais la photo ou le physique.
7. **18 ans et plus**, comme le reste de l'appli.

## Limites à dire honnêtement
- Aucun filtre automatique ne repère la séduction à coup sûr. Le rappel automatique aide, mais la vraie protection vient des règles 2 et 3 et des signalements.
- Les conseils viennent d'autres couples, pas de professionnels. L'appli doit l'afficher clairement et orienter vers une aide professionnelle en cas de violence ou de détresse.
- La modération demande du temps humain : il faut prévoir qui traite les signalements, et dans quel délai.

## Mise à jour des documents avant l'ouverture
- Politique de confidentialité : ce que voient les autres couples (prénoms, pas de numéro ni d'e-mail).
- Conditions d'utilisation : règles du Cercle et sanctions.
- Normes de sécurité des enfants : rien ne change (18 ans et plus).

## Validation
Test avec quelques couples du pilote, en Guinée et en France, avant toute ouverture générale. Voir F-020 et T-022 dans le registre permanent.
