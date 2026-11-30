# Génère le cahier des charges complet de GUIGGOL (HTML puis PDF via Chromium).
# Usage : python3 -I tools/cdc/build_cdc.py  (depuis la racine du dépôt) puis node tools/cdc/to_pdf.cjs
import html, re, openpyxl, pathlib, base64

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "tools" / "cdc" / "cdc.html"
E = html.escape

def clean(t):
    t = str(t or "")
    t = t.replace("`", "").replace(" — ", " : ").replace("—", ":").replace("…", "...").replace(" – ", " : ")
    return t

def table(head, rows, widths=None, cls=""):
    h = "".join(f"<th{(' style=\"width:%s\"' % widths[i]) if widths else ''}>{E(clean(c))}</th>" for i, c in enumerate(head))
    b = "".join("<tr>" + "".join(f"<td>{c if str(c).startswith('<') else E(clean(c))}</td>" for c in r) + "</tr>" for r in rows)
    return f'<table class="{cls}"><thead><tr>{h}</tr></thead><tbody>{b}</tbody></table>'

def ul(items):
    return "<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>"

# ---------- Données du registre (source unique) ----------
wb = openpyxl.load_workbook(ROOT / "docs" / "GUIGGOL_Registre_permanent_v1.4.xlsx")
reg = [r for r in wb["Registre produit"].iter_rows(min_row=2, values_only=True) if r[0]]
val = [r for r in wb["Plan de validation"].iter_rows(min_row=2, values_only=True) if r[0]]

logo = base64.b64encode((ROOT / "assets/brand/guiggol-icon.svg").read_bytes()).decode()

S = []  # sections (id, titre, html)
def sec(num, title, body):
    S.append((num, title, body))

# 1 ----------------------------------------------------------------
sec("1", "Présentation du projet", f"""
<h3>1.1 Vision</h3>
<p><b>GUIGGOL</b> est une plateforme privée réservée à deux personnes en couple, pour construire, vivre, organiser et préserver leur vie à deux. Devise : <b>« L'amour se construit à deux. »</b> Phrase d'accroche : « Choisir une seule personne, s'aimer pleinement, construire ensemble. » (anglais : « Love is built together. » ; « Choose just one person, love fully, build together. »)</p>
<h3>1.2 Ambition</h3>
<p>Devenir la référence mondiale des applications de couple en corrigeant, preuves à l'appui, les frustrations relevées chez les concurrents (Paired, Between, Cupla, Nous : Couple) : messages perdus, médias mal protégés, plantages au démarrage, résiliation difficile, publicité et partage de données.</p>
<h3>1.3 Fiche d'identité</h3>
{table(["Élément", "Valeur"], [
 ["Nom", "GUIGGOL"],
 ["Éditeur", "Thierno Ousmane Diallo, entrepreneur individuel, République de Guinée (adresse postale à compléter)"],
 ["Domaine", "guiggol.com (détenu) ; e-mails automatiques depuis un sous-domaine dédié (ex. mail.guiggol.com)"],
 ["Contact", "support@guiggol.com (assistance, sécurité des enfants, données personnelles) ; WhatsApp Business d'assistance : +86 177 8610 2215"],
 ["Public", "Mondial ; adultes de 18 ans et plus, en couple"],
 ["Pilote", "Guinée et France (100 à 300 couples visés)"],
 ["Langues", "Français, anglais (américain) et chinois simplifié"],
 ["Supports", "PWA (application web installable) d'abord, puis applications Android et iOS à partir du même code (enveloppe native, ex. Capacitor)"],
 ["Dépôt de code", "GitHub privé tontonreutcod-star/guiggol (branche main : prototype et code ; branche site : site public). Transfert prévu vers naamoutech/guiggol"],
 ["Prix", "GUIGGOL Premium : 4,99 USD par mois pour le couple, 14 jours d'essai gratuit"],
], ["28%", "72%"])}
<h3>1.4 Principes non négociables</h3>
{ul([
 "Un espace <b>à deux</b> : jamais plus de deux membres actifs dans un couple, imposé jusque dans la base de données.",
 "<b>Une personne = un compte certifié = un seul couple actif</b> (certification par la pièce d'identité sous 10 jours).",
 "<b>18 ans et plus</b>, date de naissance toujours demandée, contrôle en base.",
 "<b>Privé par défaut</b> : un contenu n'est visible du partenaire qu'après un partage explicite, révocable.",
 "<b>Honnêteté sur la sécurité</b> : chiffrement en transit (TLS) et au repos ; <b>aucune promesse de chiffrement de bout en bout</b>.",
 "<b>Aucune publicité</b>, aucune collecte de position, aucune revente ni partage commercial des données.",
 "<b>Aucun SMS</b> pour l'instant : codes par e-mail, ou par WhatsApp pour un numéro de téléphone (plafond 10 USD par mois).",
 "Ne pas ajouter une fonctionnalité parce qu'un concurrent l'a : l'ajouter si elle répond à un besoin prouvé et passe un test.",
 "Un test non exécuté n'est jamais déclaré réussi.",
])}
""")

# 2 ----------------------------------------------------------------
sec("2", "Documents de référence et règles d'arbitrage", f"""
{table(["Document", "Rôle", "Emplacement"], [
 ["Prompt maître et spécifications P0 v1.1", "Exigences d'origine (v1.1 = v1.0 + addendum)", "Fournis par le porteur"],
 ["Plan de développement MVP v1.0 (DOCX)", "Référence de périmètre", "Fourni par le porteur"],
 ["Cahier UI/UX enrichi (PDF)", "Catalogue de 56 écrans UI-01 à UI-56 (sections 1 à 14 et 16 absentes)", "Fourni par le porteur"],
 ["Dossier Phase 0 v2 (L1 à L10)", "Audit, incohérences, architecture, technologies, hébergeurs, risques, backlog, plan, coûts, décisions", "Doc Claude « GUIGGOL : Phase 0 »"],
 ["Registre permanent v1.4", "Besoins F-001 à F-021, tests T-001 à T-023, journal, plan", "docs/GUIGGOL_Registre_permanent_v1.4.xlsx"],
 ["Registre des décisions", "D-001 à D-035", "docs/decisions.md"],
 ["Cahiers spécialisés", "Cercle conseil, certification d'identité, sécurité, déploiement du site", "docs/*.md"],
 ["Documents juridiques v1.0", "Confidentialité, conditions, suppression de compte, sécurité des enfants, mentions légales, FAQ", "docs/legal/fr, en, zh"],
 ["Prévisions de revenus", "Simulation à 3 prix", "Feuille « GUIGGOL : Prévisions de revenus (3 prix) »"],
 ["Le présent cahier des charges", "Synthèse exhaustive et à jour", "docs/GUIGGOL_Cahier_des_charges_v1.0.pdf"],
], ["30%", "42%", "28%"])}
<p><b>Règle d'arbitrage</b> en cas de contradiction : décision explicite la plus récente du porteur &gt; addendum v1.1 &gt; plan MVP (périmètre) &gt; spécification v1.0 &gt; cahier UI/UX. Le nom « DUO » est remplacé partout par « GUIGGOL ».</p>
<p><b>Repères de l'audit Phase 0</b> : 14 fichiers reçus (9 contenus distincts, 3 doublons exacts, 1 quasi-doublon) ; 31 incohérences relevées (I-01 à I-31, dont 10 graves) et corrigées par arbitrage ; aucune liste de « 14 modules » n'a été trouvée : une matrice unique de 11 modules MVP fait foi.</p>
""")

# 3 ----------------------------------------------------------------
sec("3", "Utilisateurs, comptes et règles d'accès", f"""
{table(["Règle", "Détail", "Où c'est appliqué"], [
 ["Âge", "18 ans et plus à la date de création du compte (UTC), y compris le 29 février", "Base (contrainte users_adult), packages/shared/src/age.ts"],
 ["Langue", "Choisie obligatoirement sur l'accueil, en haut (FR, EN, 中文), avant inscription ou connexion ; non modifiable dans l'appli ; modifiable seulement depuis l'accueil avant connexion", "Prototype, base (users.locale fr/en/zh)"],
 ["Canaux", "E-mail (en minuscules) et/ou téléphone (format E.164) ; une valeur vérifiée n'appartient qu'à un compte ; pas d'énumération des comptes", "Base (user_channels)"],
 ["Connexion externe", "Google, Apple, Facebook ; « Continuer avec Apple » obligatoire dès que Google ou Facebook est proposé (règle App Store 4.8) ; date de naissance et acceptation des conditions toujours demandées", "Prototype ; Phase 1"],
 ["Une personne, un compte", "Certification par photo de la pièce d'identité sous 10 jours ; une pièce = un compte ; même personne avec une autre pièce refusée ; non certifié après 10 jours : lecture seule", "Base (migration 0002), identity.ts, prototype"],
 ["Couple", "2 membres actifs maximum (y compris en acceptations simultanées) ; une personne dans un seul couple actif ; impossible d'accepter sa propre invitation", "Base (déclencheur enforce_couple_max_two, index unique)"],
 ["Partage", "Seul le propriétaire partage, et seulement vers son couple ; quitter le couple révoque ses partages ; visibilité calculée, jamais stockée en double", "Base (share_grants, déclencheurs), access-policy.ts"],
 ["Sessions", "Sessions serveur opaques, 90 jours maximum, révocables appareil par appareil ; ouverture hors ligne 30 jours (proposée)", "Base (device_sessions)"],
 ["Codes", "6 chiffres, 10 minutes (15 au maximum en base), 5 essais, un seul code actif par canal et usage, renvoi temporisé, livraison e-mail ou WhatsApp (jamais SMS)", "Base, verification-code.ts"],
 ["Mots de passe", "Argon2id uniquement (mot de passe en clair refusé)", "Base (password_credentials)"],
], ["18%", "54%", "28%"])}
<p><b>Politique d'accès centrale</b> : <code>can(acteur, action, ressource)</code> est appelée par chaque cas d'usage côté serveur. Matrice testée : propriétaire, partenaire, tiers, anonyme, session révoquée, ex-partenaire. Un identifiant (UUID) n'est jamais une preuve d'accès.</p>
""")

# 4 ----------------------------------------------------------------
f = []
f.append(("4.1 Premier lancement : accueil et choix de la langue", ul([
 "L'appli s'ouvre directement sur l'accueil (connexion, Google, Apple, Facebook, créer un compte).",
 "En haut, trois boutons Français · English · 中文 ; la langue du téléphone est pré-affichée, mais le choix reste obligatoire : sans lui, inscription et connexion sont bloquées avec l'invitation « Choisissez votre langue ».",
 "Une fois connecté, plus aucun choix de langue dans l'appli : pour en changer, revenir à l'accueil avant de se connecter.",
 "Si les données locales sont effacées, la langue est redemandée.",
])))
f.append(("4.2 Inscription, connexion et récupération", ul([
 "Inscription par e-mail ou téléphone + mot de passe ; compte créé seulement après vérification du code.",
 "Mot de passe avec un œil pour afficher ou masquer la saisie (inscription et connexion).",
 "Tous les champs de date (naissance, rencontre, et les suivants) utilisent le même champ. Date de naissance saisissable directement (barres ajoutées automatiquement : 12031994 → 12/03/1994 ; ordre selon la langue : JJ/MM/AAAA, MM/DD/YYYY, YYYY-MM-DD) ou par un calendrier simple : année et mois en listes (la plus récente = 18 ans), puis le jour.",
 "Codes : par e-mail ; par WhatsApp pour un numéro (coût suivi, plafond mensuel 10 USD qui bloque les envois au-delà) ; aucun SMS.",
 "Connexion avec Google, Apple ou Facebook (boutons proposés comme sur les applis courantes), puis date de naissance et acceptation des conditions.",
 "Sans réseau : message clair « compte non créé », brouillon local non sensible conservé, aucun faux compte.",
 "Récupération de compte, ajout et changement d'e-mail ou de numéro : nouveau canal vérifié, ancien canal notifié.",
 "Protections : limites par destinataire, adresse IP et pays, défi anti-robot (Cloudflare Turnstile), réponses génériques.",
])))
f.append(("4.3 Certification du profil (un seul compte par personne)", ul([
 "But affiché : « C'est uniquement pour vous assurer que personne ne triche en créant un autre compte pour avoir une relation avec quelqu'un d'autre. »",
 "Délai : 10 jours après l'inscription ; bandeau compact tout en haut de l'accueil (« Certification · 10 jours · Certifier ») ; le texte complet (délai et pourquoi) se déplie au survol ou au toucher.",
 "Méthode unique : <b>photo de la pièce seule</b> (carte nationale d'identité, passeport, permis, titre de séjour), prise sur le moment ou choisie sur l'appareil (JPG, PNG, HEIC, WebP ou PDF, 10 Mo maximum). Pas de selfie, pas de reconnaissance du visage, aucune donnée biométrique.",
 "Lecture automatique par le prestataire (Didit au pilote, Smile ID en repli) ; en cas de doute, vérification par l'équipe sous 48 heures.",
 "Conservé : résultat, qui a vérifié, type et pays de la pièce, empreinte HMAC du numéro, empreinte HMAC de la personne (nom normalisé, date de naissance, pays), référence prestataire, date de suppression de la photo. <b>La photo est supprimée</b> ; la base refuse une décision sans date de suppression.",
 "Après 10 jours sans certification : plus d'écriture ni d'entrée dans un couple ; lecture et export conservés.",
 "Badge « Certifié » dans le Profil ; couple affiché « certifié » quand les deux le sont.",
 "Écartés : empreinte digitale (jamais transmise à une appli), simple code, verrou « un numéro, un téléphone » (contournable), selfie (réticence des utilisateurs).",
 "Limite acceptée : envoi de la pièce d'un proche ; le partenaire peut signaler un doute.",
])))
f.append(("4.4 Espace couple", ul([
 "Création de l'espace, invitation par lien, QR code ou partage ; acceptation explicite par le partenaire.",
 "Date de rencontre (même champ que la date de naissance : saisie directe ou calendrier ; jours futurs grisés et refusés) et compteur « jours ensemble » sur l'accueil.",
 "Quitter l'espace couple : chacun garde ce qu'il a créé ; les contenus de l'autre deviennent inaccessibles (D-024) ; les partages sont révoqués.",
 "Supprimer son compte : ses messages et médias disparaissent aussi chez le partenaire (D-023), confirmation par mot à saisir ; une copie déjà téléchargée par le partenaire ne peut pas être effacée (dit clairement).",
])))
f.append(("4.5 Accueil", ul([
 "Date du jour, salutation (« Bonjour » / « Bonsoir ») avec les deux prénoms, compteur de jours.",
 "Bouton ♪ « Audio on / Audio off » (musique d'ambiance).",
 "Bandeau « Certifiez votre profil » tant que le profil n'est pas certifié.",
 "Carte « Je pense à toi » : un toucher envoie un geste au partenaire, gardé hors ligne et envoyé au retour du réseau.",
 "Carrousel des souvenirs (ou tuile « ajouter » si vide), frise « votre histoire », carte des promesses (pas de publicité, pas de revente, pas de position ; pas de chiffrement de bout en bout).",
 "Carte « Cercle conseil · Bientôt » avec les règles et un bouton « Ça nous intéresse » (mesure d'intérêt du pilote).",
 "Aide à l'installation de la PWA (iPhone, Android, ordinateur).",
 "Double toucher sur une zone vide : apparence suivante (sauf sur boutons, champs, messages, navigation).",
])))
f.append(("4.6 Messagerie du couple", ul([
 "Conversation privée du couple, messages persistants, pagination par curseur, historique identique sur plusieurs appareils.",
 "Envoi par requête idempotente (client_message_id) : aucun doublon après coupure, ordre stable.",
 "États : local, en attente, envoyé, livré, lu (« lu » désactivable dans les réglages), échec (réessayer), conflit.",
 "Hors ligne : file d'attente locale (outbox), reprise automatique, « Sur cet appareil uniquement » tant que non envoyé.",
 "Présentation familière façon WhatsApp : envoyés à droite sur la couleur de l'apparence, reçus à gauche en clair, petite pointe sur la première bulle, regroupement des messages consécutifs, heure dans chaque bulle, « Lu » en vert clair lisible ; lien « Signaler » discret sur les messages reçus.",
 "Pièces jointes avec état d'envoi propre, annulation et reprise (Phase 3).",
 "Temps réel par Socket.IO comme simple accélérateur ; la synchronisation par curseur reste la source de vérité.",
])))
f.append(("4.7 Souvenirs, médias et confidentialité", ul([
 "Souvenirs (titre, date, médias, portée) et albums simples.",
 "Portée choisie avant l'envoi : « Personnel (visible uniquement par vous) » par défaut, ou « Partagé avec votre partenaire ».",
 "« Qui peut voir » affiché sur chaque contenu ; bouton « Voir comme mon partenaire ».",
 "Partage explicite révocable ; après révocation, le média redevient personnel.",
 "Stockage privé (Cloudflare R2, UE), envoi direct par lien signé, liens de lecture de 5 minutes après contrôle d'accès.",
 "« Sauvegardé » affiché seulement après vérification serveur (existence, taille, empreinte SHA-256) ; interdit en base avant.",
 "Vignettes générées côté serveur, métadonnées GPS supprimées ; pas de transcodage vidéo au MVP ; limites de taille et quota à fixer.",
 "Centre de confidentialité : espaces, appareils, journal des partages.",
])))
f.append(("4.8 Profil et réglages", ul([
 "Nom, badge de certification, langue, canal vérifié, fournisseur de connexion.",
 "Carte GUIGGOL Premium : 4,99 USD par mois pour le couple, jours d'essai restants.",
 "Apparence (5 choix) avec aperçu et confirmation.",
 "Confidentialité : rappel « chiffré pendant le transport et sur nos serveurs, pas de chiffrement de bout en bout ».",
 "Appareils connectés et déconnexion à distance.",
 "Notifications : messages, rappels, nouveautés ; aperçu discret (sans contenu) ; accusés de lecture.",
 "Aide : e-mail et WhatsApp ; Questions fréquentes ; documents légaux.",
 "Exporter mes données ; Quitter l'espace couple ; Supprimer mon compte.",
])))
f.append(("4.9 Apparences et identité visuelle", table(["Apparence", "Inspiration", "Caractère"], [
 ["Jour (par défaut)", "Première version de GUIGGOL", "Crème, framboise et prune"],
 ["Nuit", "Charte sombre « nuit et or »", "Sombre et intime, or, touches de rose"],
 ["Été", "Between", "Lagon frais et lumineux"],
 ["Hiver", "Cupla", "Blanc net, rose vif, bleu nuit"],
 ["Printemps", "Paired", "Lavande et violet, tout en douceur"],
], ["22%", "30%", "48%"]) + ul([
 "Choisir : toucher une apparence l'affiche aussitôt ; une confirmation « Choisir « Nuit » ? » apparaît juste sous l'apparence, sur un fond plein de la couleur principale, avec Oui (valide et ferme) et Non (revient à l'apparence d'avant et laisse choisir).",
 "Raccourci : double toucher sur une zone vide de l'écran pour passer à l'apparence suivante.",
 "Contraste WCAG AA vérifié par test pour les 5 apparences ; jeton spécial #6E6169 pour le texte secondaire sur rose très clair.",
 "Charte : prune #4A1232, framboise #D52C78, rose poudré #F4A7C7, rose très clair #FCE8F1, crème #FFF9F7, encre #261A22, gris mauve #786B73, or sable #C5A059 ; polices Inter (interface) et Playfair Display (titres).",
 "Logo : deux personnes qui forment un cœur (concept n°3 redessiné en vectoriel original), lisible jusqu'à 32 px ; fichiers SVG et PNG 512, 192, 180, 48, 32 dans assets/brand.",
 "Grand écran : à gauche, logo et « GUIGGOL » sur la même ligne, devise et phrase d'accroche alignées ; à droite, l'appli dans un cadre de téléphone (simulation iPhone et Samsung dans le prototype).",
])))
f.append(("4.10 Musique d'ambiance", ul([
 "Un morceau sans paroles par apparence (fichiers 1 à 5 fournis par le porteur : Jour, Nuit, Été, Hiver, Printemps), MP3 96 kbit/s, volume harmonisé, environ 9 Mo au total, lecture en boucle.",
 "Un seul bouton ♪ sur l'accueil, libellé « Audio on » / « Audio off » (« 音频开 / 音频关 »).",
 "Ne démarre jamais seule, n'est pas mémorisée, repart coupée à chaque ouverture ; passage en fondu d'un morceau à l'autre quand l'apparence change.",
 "Droits : le porteur doit détenir le droit d'usage commercial (ex. abonnement payant Suno au moment de la création).",
])))
f.append(("4.11 Hors ligne et synchronisation", ul([
 "Ouverture hors ligne d'une session déjà établie pendant 30 jours d'inactivité (proposé, à confirmer), 90 jours maximum.",
 "Service Worker (Serwist) pour l'interface seulement ; aucune réponse d'API mise en cache par lui.",
 "IndexedDB (Dexie), une base par utilisateur : profil, couple, derniers messages, vignettes autorisées, outbox, curseurs ; purge à la déconnexion, à la révocation, au changement de compte.",
 "Sept états visibles : local, en attente, envoyé, reçu, sauvegardé, échec, conflit. Jamais de faux succès.",
 "Conflits : messages en ajout seul ; ressources modifiables versionnées, conflit affiché avec choix explicite ; une suppression ou révocation serveur l'emporte.",
 "Bandeau d'état réseau ; bouton « Simuler hors ligne » dans le prototype.",
 "Une fois installée sur l'écran d'accueil, l'appli s'ouvre en plein écran (manifeste display: fullscreen) : la barre du navigateur et les boutons du téléphone se cachent et réapparaissent d'un glissement, comme dans les autres applis. Dans un onglet de navigateur, ces barres appartiennent au téléphone et ne peuvent pas être masquées par un site.",
])))
f.append(("4.12 Notifications", ul([
 "Web Push standard (clés VAPID), préférences par catégorie, plages silencieuses, aperçu discret par défaut.",
 "iPhone : notifications seulement si la PWA est installée sur l'écran d'accueil (iOS 16.4 et plus) ; pas de synchronisation en arrière-plan : parcours d'installation guidé en P0.",
 "Le message reste toujours disponible dans l'appli, même sans notification.",
])))
f.append(("4.13 Cercle conseil (après le lancement, phase 7)", ul([
 "Échanges entre couples pour demander conseil ou simplement discuter ; <b>jamais en tête-à-tête</b> : au moins 3 personnes dont un couple complet.",
 "Les deux partenaires doivent accepter d'ouvrir le Cercle ; si l'un le désactive, il se ferme pour le couple.",
 "Le partenaire qui n'écrit pas peut lire toute la conversation.",
 "Chaque échange part d'un thème : communication, argent, belle-famille, enfants, distance, projets, discussion libre.",
 "Pas de séduction : rappel automatique, perte d'accès en cas de récidive, boutons Signaler et Bloquer ; modération humaine (signalement traité en moins de 24 h).",
 "Mise en relation seulement si les deux couples sont d'accord (langue, thème, étape de vie ; jamais la photo ou le physique).",
 "Conseils non professionnels, affichés comme tels ; orientation vers une aide professionnelle en cas de violence ou de détresse.",
 "Concurrence vérifiée : Doubles Social, SimplyCouples, Frouple, Cuplr (sorties entre couples). GUIGGOL se distingue par le conseil, l'espace privé et la règle « jamais en tête-à-tête ».",
])))
f.append(("4.14 Abonnement GUIGGOL Premium", ul([
 "<b>4,99 USD par mois pour le couple entier</b> : un seul abonnement, l'un paie, les deux en profitent.",
 "Prix unique en dollars, converti par Apple et Google dans la monnaie de chaque pays.",
 "<b>14 jours d'essai gratuit</b>, rappel 2 jours avant la fin, résiliation à tout moment depuis le store ; confirmation immédiate et statut exact (leçon F-013).",
 "Parrainage par mois offerts sans partager le carnet d'adresses (F-019).",
 "À décider : prix annuel (proposition 39,99 USD), contenu de la version gratuite, objectif de revenu.",
])))
f.append(("4.15 Assistance, FAQ et site public", ul([
 "Assistance par e-mail (support@guiggol.com) et WhatsApp Business (+86 177 8610 2215) ; aucun SMS.",
 "FAQ en français, anglais et chinois : présentation, inscription, langue, musique, apparence, hors ligne, protection des échanges, prix, échanges entre couples, certification, quitter et supprimer, contact.",
 "Site public guiggol.com (branche site) : accueil, politique de confidentialité, conditions d'utilisation, suppression de compte, normes de sécurité des enfants, FAQ, mentions légales, en français et en anglais, page 404, robots.txt, en-têtes de sécurité. Exigé par Google Play et l'App Store.",
 "Messages publicitaires honnêtes : « Sur GUIGGOL, une personne = un seul compte. Votre espace à deux reste à deux. » ; ne pas écrire « la seule appli » sans preuve ni promettre d'empêcher toute tromperie hors de GUIGGOL.",
])))
f.append(("4.16 Fonctions prévues après le gate P0", table(["Vague", "Fonctions", "Besoins liés"], [
 ["P1", "Humeur, question du jour, petites attentions ; parcours de questions thématiques non répétitifs", "F-014"],
 ["V1", "Jeux, projets, calendrier unifié événements + tâches, synchronisation de calendrier, listes partagées co-éditables, abonnement couple complet", "F-005, F-009, F-010, F-015"],
 ["V1.5", "Coach IA prudent (cite ses sources, distingue faits et hypothèses, sans diagnostic), appels, coffre renforcé, GUIGGOL Care (données de santé : analyse d'impact et avis juridique avant activation)", "F-006"],
 ["Natif", "Applications Android et iOS, widgets (dates dans le fuseau de l'utilisateur), réglages restaurés sur nouvel appareil", "F-017"],
 ["Admin", "Console d'administration (écrans UI-51 à UI-56) pour le super administrateur (tontonreutcod@gmail.com), les modérateurs et l'assistance : chiffres agrégés, comptes, signalements, certifications, rôles, réglages ; aucune lecture du contenu privé ; double authentification obligatoire", "F-020, F-021, D-036"],
 ["Phase 7", "Cercle conseil", "F-020"],
], ["12%", "64%", "24%"]) + "<p>Les 56 écrans du catalogue UI-01 à UI-56 restent au catalogue : aucun n'est supprimé.</p>"))
sec("4", "Périmètre fonctionnel détaillé", "".join(f"<h3>{t}</h3>{b}" for t, b in f))

# 5 ----------------------------------------------------------------
sec("5", "Exigences non fonctionnelles", table(["Domaine", "Exigence"], [
 ["Fiabilité", "Aucun message accepté par le serveur n'est perdu ; aucun doublon ; ouverture depuis le cache local avant tout appel réseau ; taux de sessions sans plantage mesuré par OS"],
 ["Performance", "Coupure de 5 minutes sans perte ; élément de liste partagée visible sur l'autre téléphone en moins de 5 s en ligne ; métriques p50/p95 en Phase 3"],
 ["Accessibilité", "WCAG 2.2 AA sur les parcours clés (condition de bêta) ; contraste AA testé ; zones tactiles de 44 px ; clavier et lecteur d'écran"],
 ["Écrans", "Mobile d'abord, de 360 px à 1440 px ; navigation basse qui ne recouvre jamais le contenu (zone de contenu défilante entre l'en-tête et la barre de menu, zone de saisie des messages au-dessus de la barre) ; simulation iPhone (393 × 852) et Samsung (360 × 780)"],
 ["Appareils minimum", "iPhone iOS 16.4+, Android avec Chrome récent, navigateurs de bureau à jour (proposé)"],
 ["Langues", "Aucun texte en dur ; clés et variables identiques dans les 3 langues (test automatique) ; ponctuation standard (pas de tirets longs ni de points de suspension typographiques) ; pluriels corrects"],
 ["Confidentialité", "Aucune bibliothèque publicitaire ou de pistage ; aucun analytics personnel au MVP ; formulaire « Sécurité des données » de Google Play cohérent"],
 ["Journaux", "Aucun contenu de message ni numéro complet dans les journaux ; journal d'audit limité en taille"],
 ["Portabilité", "Image Docker standard, PostgreSQL sans extension propriétaire, export pg_dump hebdomadaire, interfaces pour e-mail, WhatsApp, push et stockage"],
], ["20%", "80%"]))

# 6 ----------------------------------------------------------------
sec("6", "Architecture technique", f"""
<p>Un client (PWA Next.js), un déployable serveur (API NestJS + worker dans la même base de code), une base PostgreSQL, un stockage objet privé. <b>Le serveur fait autorité</b> ; le client n'est qu'un cache et une file d'attente. Dépôt unique (pnpm workspaces) : apps/web, apps/api, packages/shared. Intégration continue GitHub Actions ; environnements dev, staging, production.</p>
<h3>6.1 Modules serveur (11 au MVP)</h3>
{table(["Module", "Phase", "Contenu MVP", "Reporté"], [
 ["Identity", "1", "Inscription e-mail/téléphone, codes, connexion, récupération, changement de canal, connexions externes", "Passkeys"],
 ["Identity verification", "1-2", "Certification par pièce, empreintes HMAC, délai de 10 jours", "Recherche de visage (écartée)"],
 ["Session", "1", "Sessions serveur, appareils, expiration, révocation", "Verrou local par code"],
 ["Profile", "1", "Nom, langue, fuseau, préférences", "Photo de profil (Phase 2)"],
 ["Couple", "1-2", "Invitation (lien, QR), acceptation, dissociation", ":"],
 ["Privacy", "2", "Portées personnel/couple, ShareGrant, politique d'accès", "Portée publique"],
 ["Media", "2, 5", "Envoi signé, vignettes, suppression, intégrité", "Transcodage vidéo"],
 ["Messaging", "3", "Conversation, messages, accusés, pièces jointes, pagination", "Vocaux, appels"],
 ["Sync", "3-4", "Curseurs, opérations idempotentes, outbox, conflits", ":"],
 ["Notification", "4", "Préférences, Web Push, repli dans l'appli", "Marketing"],
 ["Memories & Backup", "2, 5", "Albums, export, restauration, rétention", "Rétrospectives"],
 ["Audit", "1 à 6", "Événements de sécurité, journal des partages", "Tableau de bord admin"],
], ["20%", "8%", "47%", "25%"])}
<h3>6.2 Technologies retenues</h3>
{table(["Domaine", "Retenu", "Rejeté (raison)"], [
 ["Framework web", "Next.js (App Router) + React + TypeScript", "Vite SPA (pas de rendu serveur pour l'accueil)"],
 ["Styles / composants", "Tailwind CSS ; shadcn/ui (Radix) restylé GUIGGOL", "CSS-in-JS ; MUI, Chakra"],
 ["État", "TanStack Query (serveur), Zustand (interface)", "Redux"],
 ["Formulaires", "React Hook Form + Zod (validation partagée front/API)", "Formik ; class-validator"],
 ["Langues", "next-intl", "i18next"],
 ["Hors ligne", "Serwist (Service Worker), Dexie (IndexedDB)", "next-pwa (non maintenu), localStorage"],
 ["API", "NestJS, monolithe modulaire", "Microservices"],
 ["Base / ORM", "PostgreSQL 16 ; SQL écrit d'abord, Prisma par introspection", "MongoDB ; TypeORM"],
 ["Files de tâches", "pg-boss (dans PostgreSQL), pas de Redis au MVP", "BullMQ + Redis"],
 ["Temps réel", "Socket.IO (repli long-polling, reconnexion), derrière une interface RealtimeGateway", "ws natif"],
 ["Push", "Web Push (web-push, VAPID)", "OneSignal, FCM direct"],
 ["Sécurité", "Argon2id ; cookies __Host- HttpOnly Secure SameSite=Lax ; CSRF (Origin + en-tête) ; libphonenumber-js", "bcrypt ; jetons lisibles par JavaScript"],
 ["Images", "sharp (vignettes, suppression GPS)", "Service d'images tiers"],
 ["Authentification", "Module maison (Better Auth à évaluer 1 jour)", "Clerk, Auth0, Supabase Auth"],
 ["Observabilité", "pino + Sentry (région UE)", "Datadog"],
 ["Tests", "Vitest, Supertest, Playwright (Chromium, WebKit, Firefox), OWASP ZAP", "Jest, Cypress"],
 ["Analytics", "Aucun au MVP", "Google Analytics"],
 ["Applications natives", "Enveloppe du même code (ex. Capacitor)", "Réécriture native"],
], ["20%", "48%", "32%"])}
<h3>6.3 Flux clés</h3>
{ul([
 "Message : POST REST idempotent → base → événement {type, portée, seq} par Socket.IO → le client rattrape par GET /sync?after=curseur.",
 "Média : URL signée PUT → envoi direct vers R2 → confirmation serveur (taille, SHA-256) → « sauvegardé » → lecture par URL signée GET de 5 minutes.",
 "Certification : photo → prestataire → webhook signé → empreintes HMAC enregistrées → suppression de la photo notée → décision.",
 "Abonnement : achat dans le store (Apple, Google) → validation serveur du reçu → droits Premium appliqués au couple.",
])}
""")

# 7 ----------------------------------------------------------------
sec("7", "Modèle de données et invariants", f"""
<p>Schéma PostgreSQL écrit en SQL et testé (apps/api/db/migrations). Prisma lira ce schéma par introspection : rien ne sera réécrit.</p>
{table(["Table", "Rôle et règles"], [
 ["users", "Profil ; contrainte 18+ ; langue fr/en/zh ; statut ; délai de certification (création + 10 jours, calculé automatiquement)"],
 ["user_channels", "E-mail en minuscules, téléphone E.164, unicité des valeurs vérifiées"],
 ["password_credentials", "Hachage Argon2id obligatoire"],
 ["verification_codes", "Livraison e-mail ou WhatsApp (SMS refusé), 5 essais, 15 minutes maximum, un code actif par canal et usage"],
 ["otp_message_spend_monthly", "Dépense WhatsApp du mois, plafond 10 000 000 micro-USD (10 USD)"],
 ["device_sessions", "Sessions de 90 jours maximum, révocation"],
 ["couples, couple_memberships, couple_invitations", "2 membres actifs maximum (verrou), un couple actif par personne, pas d'auto-acceptation"],
 ["privacy_resources, share_grants, resource_visibility", "Partage par le seul propriétaire vers son couple, révocation automatique en quittant le couple, pas de double partage actif"],
 ["media_assets", "« Sauvegardé » interdit avant vérification serveur"],
 ["conversations, messages, message_receipts", "Message idempotent (couple, expéditeur, client_message_id) ; expéditeur membre actif ; « lu » impossible sans « livré »"],
 ["identity_verifications", "Méthode « document » seule ; vérifiée par prestataire ou équipe ; empreintes HMAC de 32 octets ; une pièce = un compte ; même personne refusée ; décision impossible sans suppression de la photo"],
 ["sync_events", "Journal pour la synchronisation par curseur"],
 ["push_subscriptions, notification_preferences", "Abonnements Web Push et préférences"],
 ["audit_events", "Journal de sécurité, métadonnées de petite taille (pas de contenu privé)"],
 ["platform_roles", "Rôles super administrateur, modérateur, assistance ; attribution par un super administrateur actif seulement ; amorçage du premier par e-mail vérifié (tontonreutcod@gmail.com) ; dernier super administrateur non retirable ; journalisé"],
], ["30%", "70%"])}
<p><b>Règles automatiques</b> : non certifié après 10 jours : refus d'entrer dans un couple et d'envoyer un message ; les anciens messages restent lisibles. <b>Tests</b> : 78 vérifications SQL réussies (35 migration 0001, 16 migration 0002, 10 rôles d'administration, 14 abonnement et modération, 1 test de concurrence, 2 tests d'intégration des empreintes).</p>
""")

# 8 ----------------------------------------------------------------
sec("8", "Sécurité", f"""
<p><b>Principe</b> : le code affiché dans le navigateur ne peut pas être caché ; rien de secret ni de décisif dans le frontend. Les règles importantes sont appliquées par le serveur et la base.</p>
{table(["Niveau", "Mesures", "État"], [
 ["Dépôt", "GitHub privé, aucun secret dans le code, détection de secrets en intégration continue, Dependabot", "Privé et sans secret : fait ; scans : Phase 1"],
 ["Hébergement du prototype", ".htaccess : seuls index.html, assets et .well-known publics ; docs, code et tests renvoient 404 ; HTTPS forcé ; noindex", "Fait"],
 ["En-têtes", "HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy", "Fait (prototype et site)"],
 ["Réseau", "Cloudflare devant guiggol.com : pare-feu, anti-DDoS, anti-robots ; Turnstile sur inscription et connexion", "Phase 1"],
 ["API", "Limites de requêtes, validation Zod, contrôle d'accès à chaque requête, CSRF, cookies __Host-", "Phase 1"],
 ["Données", "TLS partout, chiffrement au repos chez les fournisseurs, R2 privé (UE), liens signés, secrets chez l'hébergeur, sauvegardes chiffrées testées", "Phase 1 à 5"],
 ["Tests", "Matrice de permissions négatives, OWASP ZAP, audit des dépendances et du trafic réseau (aucun pistage), revue de sécurité indépendante avant la bêta", "Phases 2 et 6"],
 ["Comptes du porteur", "Double authentification sur GitHub, Hostinger, Google, Apple, Cloudflare, Brevo, Meta, e-mail ; verrou de transfert du domaine ; accès séparés pour les prestataires", "À faire par le porteur"],
], ["20%", "56%", "24%"])}
""")

# 9 ----------------------------------------------------------------
sec("9", "Juridique, conformité et stores", f"""
{table(["Sujet", "Contenu"], [
 ["Documents v1.0 (FR/EN, FAQ aussi en chinois)", "Politique de confidentialité, conditions d'utilisation, supprimer votre compte, normes de sécurité des enfants, mentions légales, FAQ ; intégrés dans l'appli et publiés sur le site ; chinois des textes juridiques affiché en anglais en attendant une traduction professionnelle"],
 ["Éditeur", "Thierno Ousmane Diallo, entrepreneur individuel, Guinée ; adresse postale à compléter"],
 ["Prestataires", "Render (hébergement, Francfort), Cloudflare R2 (stockage, UE), Brevo / Sendinblue SAS (e-mails, Paris), Meta WhatsApp Business (codes et assistance), Sentry (région UE), prestataire de vérification d'identité (Didit ou Smile ID)"],
 ["Droit applicable", "Droit guinéen, tribunaux de Conakry, protections des consommateurs de l'Union européenne préservées ; autorité guinéenne : loi L/2016/037/AN et décret D/2025/053 du 14/04/2025"],
 ["Sécurité des enfants", "18 ans et plus ; point de contact support@guiggol.com ; signalements à PHAROS et à l'OCLCTIC"],
 ["Données sensibles", "Pas de biométrie (D-034) ; photo de pièce supprimée après lecture ; futurs contenus 18+ et suivi de cycle : analyse d'impact et avis juridique avant activation"],
 ["Stores", "« Continuer avec Apple » (règle 4.8) ; page web de suppression de compte ; normes de sécurité des enfants ; formulaire Sécurité des données (aucun partage) ; abonnements : prix, essai, résiliation clairs"],
 ["Marque", "Dépôt GUIGGOL à l'OAPI (17 pays dont la Guinée, environ 360 000 FCFA de taxe pour une classe) et à l'INPI ou l'EUIPO ; classes 9, 45 et éventuellement 38 ; vérifier le sens en poular auprès de locuteurs natifs"],
 ["Publicité", "Pas de superlatif non prouvé (« la seule », « la première ») ; promesses limitées à ce que GUIGGOL contrôle"],
 ["Avant l'ouverture", "Relecture par un juriste (France, Guinée) ; mise à jour pour la certification et l'abonnement ; accords de traitement des données (DPA) ; analyse d'impact"],
], ["24%", "76%"])}
""")

# 10 ---------------------------------------------------------------
sec("10", "Hébergement et coûts récurrents", f"""
<p><b>Retenu</b> : services managés Render (Francfort) + Cloudflare R2. Le VPS Hostinger n'héberge pas la production ; il sert seulement au prototype et au site public statique. Scaleway (Paris) étudié comme alternative européenne ; Fly.io écarté (base managée à 38 USD par mois).</p>
{table(["Poste (USD/mois)", "Développement", "Pilote 100-300 couples", "Croissance 5 000 couples"], [
 ["Render (prod + staging)", "13", "67-92", "250-280"],
 ["Stockage R2 (0,015 USD/Go)", "0", "2-5", "75-90"],
 ["E-mail transactionnel", "0", "0-15", "20-50"],
 ["Sentry", "0", "0", "0-30"],
 ["Domaine", "1-2", "1-2", "1-2"],
 ["Codes WhatsApp (plafond)", "0", "10 maximum", "à revoir"],
 ["Vérification d'identité (Didit)", "0", "0 (500 gratuites/mois)", "environ 0,15 par lecture au-delà"],
 ["Total indicatif", "15-20", "80-130", "350-500"],
], ["34%", "18%", "24%", "24%"])}
<p>Non récurrent, non chiffré : revue de sécurité indépendante, avis juridique, dépôt de marque. Garde-fous : alertes de budget, plafond WhatsApp bloquant, revue des coûts à chaque fin de phase. Budget mensuel maximum : à fixer par le porteur.</p>
""")

# 11 ---------------------------------------------------------------
sec("11", "Modèle économique et prévisions", f"""
{ul([
 "Abonnement par couple : 4,99 USD/mois ; essai 14 jours ; une version gratuite à définir.",
 "Repères marché : Paired 14,99 USD/mois (ou 39,99 à 79,99 USD/an), essai 7 jours, un abonnement pour les deux ; Cupla à partir de 4,99 USD/mois.",
 "Commission des stores : 15 % (programmes pour développeurs sous 1 million USD par an).",
 "Conversion : médiane 2,1 % pour les applis avec version gratuite ; essais de 17 à 32 jours : 42,5 % des essais deviennent payants (RevenueCat 2026).",
])}
{table(["Part des couples qui paient", "2,99 USD", "4,99 USD (retenu)", "7,99 USD"], [
 ["2 %", "45 300 utilisateurs", "27 200 utilisateurs", "17 000 utilisateurs"],
 ["5 %", "18 100", "10 900", "6 800"],
 ["10 %", "9 100", "5 500", "3 400"],
], ["31%", "23%", "23%", "23%"])}
<p>Utilisateurs nécessaires pour 1 000 USD nets par mois, après 15 % de commission et 150 USD de frais fixes (hypothèses modifiables dans la feuille de prévisions).</p>
""")

# 12 ---------------------------------------------------------------
phases = [
 ["0 : Cadrage et preuve", "Fait", "Audit, architecture, technologies, hébergeurs, risques, backlog, plan, coûts, décisions (L1 à L10) ; documents juridiques ; prototype cliquable ; schéma de base testé ; site public", "Dossier validé"],
 ["1 : Socle et identité", "En cours : briques de sécurité et parcours serveur faits et testés ; reste bloqué par l'installation des outils (écrans, NestJS, base en ligne, Argon2id)", "B-01 à B-14 + certification d'identité : dépôt, CI, environnements, design system, coque responsive, langues, bandeau réseau, inscription, codes, sessions, appareils, récupération, couple et invitation, installation PWA, audit", "Critères Phase 1 (ci-dessous)"],
 ["2 : Confidentialité et médias", "À faire", "B-15 à B-22 : politique d'accès, stockage privé, portée avant envoi, partage et révocation, suppression, export, centre de confidentialité, revue inter-comptes", "Zéro accès inter-comptes non autorisé"],
 ["3 : Messagerie", "À faire", "B-23 à B-28 : conversation, idempotence, accusés, temps réel + rattrapage, pièces jointes, multi-appareils", "Ni perte ni doublon en réseau instable"],
 ["4 : Hors ligne et notifications", "À faire", "B-29 à B-32 : cache local, outbox, conflits, Web Push, mise à jour contrôlée", "Matrice appareils et navigateurs passée"],
 ["5 : Souvenirs et sauvegarde", "À faire", "B-33 à B-36 : albums, envoi résilient, restauration, export complet, suppression, rétention", "Restauration sur appareil vierge"],
 ["6 : Bêta fermée et durcissement", "À faire", "B-37, B-38 : accessibilité, performance, sécurité, appareils physiques, abonnement dans les stores, bêta, mesures sans contenu privé", "Gate P0 : tous les tests P0 + T-013 + revue indépendante"],
 ["6b : Applications natives", "À faire", "Enveloppe Android et iOS, publication Google Play et App Store, achats intégrés", "Validation des stores"],
 ["7 : Cercle conseil", "Prévu après lancement", "Échanges couple à couple, double accord, jamais en tête-à-tête, thèmes, rappel anti-séduction, signalement, blocage, modération", "T-022 validé avec des couples du pilote"],
 ["8 et suivantes", "Après le gate", "Vagues P1, V1, V1.5 et console d'administration (section 4.16)", "Une phase à la fois, avec accord du porteur"],
]
backlog = [
 ["B-01","1","Dépôt, CI, environnements, secrets","Déploiement staging automatique ; aucun secret"],
 ["B-02","1","Schéma PostgreSQL + migrations","Rejouables sur base vide (fait : 0001, 0002)"],
 ["B-03","1","Design system : tokens, composants, états","Contraste AA, zones de 44 px"],
 ["B-04","1","Coque responsive, navigation basse","360 à 1440 px"],
 ["B-05","1","Langues FR/EN/ZH","Aucun texte en dur"],
 ["B-06","1","Bandeau d'état réseau et synchro","7 états, jamais de faux succès"],
 ["B-07","1","Inscription e-mail/téléphone + mot de passe","Compte créé après vérification"],
 ["B-08","1","Codes, limites anti-abus, plafond WhatsApp","Dépassement bloqué"],
 ["B-09","1","Inscription hors ligne : brouillon","Aucun compte fictif (T-002)"],
 ["B-10","1","Connexion, sessions, appareils, révocation","Session révoquée refusée sous 1 requête"],
 ["B-11","1","Récupération, changement de canal","Canal vérifié, ancien notifié"],
 ["B-12","1","Espace couple, invitation, acceptation","2 membres maximum en concurrence"],
 ["B-13","1","Installation PWA guidée","Adaptée à l'appareil"],
 ["B-14","1","Journal d'audit, journaux sans contenu privé","Aucun contenu ni numéro complet"],
 ["B-14b","1-2","Certification d'identité (prestataire, webhook, empreintes)","T-023"],
 ["B-14c","1","Connexions Google, Apple, Facebook","Date de naissance et conditions demandées"],
 ["B-15","2","Politique d'accès centrale","Tout cas d'usage passe par elle"],
 ["B-16","2","Stockage privé, envoi signé, empreinte","Bucket non public (T-003)"],
 ["B-17","2","Portée avant envoi, « qui peut voir »","Le plus privé par défaut"],
 ["B-18","2","Partage explicite et révocation","Accès refusé après révocation (T-004)"],
 ["B-19","2","Suppression d'un média, dissociation","Copies supprimées selon la politique"],
 ["B-20","2","Export initial","Archive documentée"],
 ["B-21","2","Centre de confidentialité","Compris sans aide"],
 ["B-22","2","Revue de sécurité inter-comptes","Zéro accès non autorisé"],
 ["B-23","3","Conversation, pagination par curseur","Tout message accepté récupérable"],
 ["B-24","3","Idempotence, ordre stable","Aucun doublon après 50 reprises"],
 ["B-25","3","Accusés envoyé, livré, lu (désactivable)","États exacts"],
 ["B-26","3","Temps réel + rattrapage","Coupure de 5 min sans perte"],
 ["B-27","3","Pièces jointes","Annulation et reprise"],
 ["B-28","3","Synchronisation multi-appareils","Même historique sur 2 appareils"],
 ["B-29","4","Cache local, purge","Aucune donnée d'un autre compte"],
 ["B-30","4","Outbox, reprise, conflits","Jamais écrasé en silence"],
 ["B-31","4","Web Push, préférences, aperçu discret","Message disponible sans push"],
 ["B-32","4","Mise à jour contrôlée","Aucune perte d'outbox"],
 ["B-33","5","Albums et souvenirs","Portée visible partout"],
 ["B-34","5","Envoi résilient, intégrité","« Sauvegardé » après vérification"],
 ["B-35","5","Restauration sur appareil vierge","Droits supprimés non réattribués"],
 ["B-36","5","Export complet, suppression, rétention","Délais conformes"],
 ["B-37","6","Accessibilité, performance, sécurité, appareils","WCAG 2.2 AA"],
 ["B-38","6","Bêta fermée, alertes de coût","Gate P0 validé"],
 ["B-39","6","Abonnement Premium dans les stores, essai, rappel, résiliation","T-008, T-015, T-021"],
]
sec("12", "Plan de développement et backlog", f"""
<p>Une phase à la fois, chacune validée par le porteur avant la suivante. Estimation : 12 à 17 semaines pour un développeur full-stack senior jusqu'à la bêta, réestimée après la Phase 1. Chaque lot livre : résumé, fichiers, commandes, tests exécutés et résultats réels, problèmes restants, prochaine étape.</p>
<h3>12.1 Phases</h3>
{table(["Phase", "Statut", "Contenu", "Porte de sortie"], phases, ["19%", "15%", "44%", "22%"])}
<h3>12.2 Critères d'acceptation de la Phase 1</h3>
{ul([
 "Construction et tests en intégration continue ; staging déployé automatiquement ; aucun secret dans le dépôt.",
 "Design system aux couleurs et typographies de la charte, 5 apparences, contraste AA vérifié.",
 "Interface en français, anglais et chinois, sans texte en dur, de 360 à 1440 px ; langue choisie au premier lancement.",
 "Inscription par e-mail et téléphone, compte créé après vérification ; codes expirés et bloqués après 5 essais ; connexions Google, Apple, Facebook.",
 "Sans réseau : compte non créé annoncé, brouillon conservé (T-002).",
 "Connexion, déconnexion, appareils, révocation effective dès la requête suivante ; récupération et changement de canal.",
 "Limites anti-abus et plafond WhatsApp actifs.",
 "Espace couple, invitation par lien et QR, acceptation explicite, jamais plus de 2 membres.",
 "Certification d'identité branchée au prestataire (ou simulée en staging), photo supprimée, doublons refusés.",
 "Parcours d'installation PWA correct sur Android, iPhone et ordinateur.",
 "Aucun contenu privé ni numéro complet dans les journaux ; revue de sécurité de base (en-têtes, cookies, CSRF, limites).",
])}
<h3>12.3 Backlog P0</h3>
{table(["ID", "Ph.", "Élément", "Critère d'acceptation"], backlog, ["9%", "7%", "46%", "38%"], "ids")}
""")

# 13 ---------------------------------------------------------------
sec("13", "Plan de validation (tests)", table(["Test", "Fonction", "Résultat attendu", "Seuil", "Prio.", "Statut"],
 [[r[0], r[1], r[3], r[4], r[6], clean(r[8] if len(r) > 8 and r[8] else r[7] or "À planifier")] for r in val],
 ["7%", "15%", "34%", "24%", "7%", "13%"], "small") + """
<p><b>Tests automatiques existants (30/11/2026)</b> : 111 vérifications du prototype dans Chromium (Playwright), 73 tests du code commun (politique d'accès, codes, âge, contrastes, traductions, certification, file d'attente hors ligne, abonnement, Cercle conseil), 49 tests du serveur (10 briques de sécurité, 32 parcours de bout en bout : inscription, codes, plafond WhatsApp, connexion, sessions, couple, invitation, certification, messagerie, confidentialité et partage, synchronisation, export, quitter le couple, suppression du compte, notifications, administration, signalements), 78 vérifications SQL.</p>""")

# 14 ---------------------------------------------------------------
sec("14", "Registre des besoins (preuves et réponses)", table(["ID", "Besoin / frustration", "Réponse GUIGGOL", "Prio.", "Statut"],
 [[r[0], r[2], r[7], r[10], r[11]] for r in reg], ["8%", "32%", "44%", "6%", "10%"], "small"))

# 15 ---------------------------------------------------------------
risks = [
 ["R-01","Coût et fraude des codes","É","É","Pas de SMS, e-mail par défaut, WhatsApp plafonné, anti-robot"],
 ["R-02","Livraison des codes selon opérateurs","M","É","Repli e-mail, mesure par pays"],
 ["R-03","iPhone : push seulement si PWA installée, pas de synchro en arrière-plan","É","É","Installation guidée en P0, synchro à l'ouverture"],
 ["R-04","Accès d'un tiers à un contenu personnel","M","C","Politique d'accès unique, URL signées 5 min, tests négatifs"],
 ["R-05","Croyance à un chiffrement de bout en bout","M","É","Libellés relus, aucune mention E2EE"],
 ["R-06","Injection de script (XSS)","M","É","CSP stricte, cookies HttpOnly"],
 ["R-07","Faux « sauvegardé » ou média perdu","M","É","Confirmation serveur + SHA-256"],
 ["R-08","Domaine ou marque indisponible","M","É","Domaine acquis ; dépôt de marque OAPI/INPI"],
 ["R-09","Hausse de prix des fournisseurs","M","M","Portabilité, alertes de budget"],
 ["R-10","Données personnelles, transferts, mineurs","M","É","18+, avis juridique, DPA, analyse d'impact"],
 ["R-11","Dérive de périmètre","É","É","Gate P0, backlog figé par phase"],
 ["R-12","Équipe et délais inconnus","É","M","Lots courts, réestimation"],
 ["R-13","Croissance du stockage vidéo","M","M","Limites, quota par couple, R2 sans frais de sortie"],
 ["R-14","WebSocket bloqué","M","M","Repli long-polling, rattrapage par curseur"],
 ["R-15","Doublons ou pertes en synchro","M","É","Idempotence en base, outbox"],
 ["R-16","Contenus 18+ et données de santé futurs","F","É","Hors MVP, analyse d'impact avant activation"],
 ["R-17","Certification contournée (pièce d'un proche, deux identités)","M","M","Signalement par le partenaire, examen par l'équipe"],
 ["R-18","Personnes sans pièce d'identité","M","M","Solution à décider pendant le pilote"],
 ["R-19","Prix élevé dans certains pays (4,99 USD ≈ 44 000 GNF)","M","M","Mesure de conversion au pilote, prix par pays possible plus tard"],
 ["R-20","Droits des morceaux de musique","F","M","Preuve d'abonnement payant au moment de la création"],
 ["R-21","Fichiers internes exposés sur l'hébergement","M","É","Corrigé par .htaccess ; site et prototype séparés à terme"],
 ["R-22","Dérive du Cercle conseil (séduction)","M","É","Jamais en tête-à-tête, partenaires qui voient tout, modération"],
]
sec("15", "Matrice des risques", table(["ID", "Risque", "Prob.", "Impact", "Réponse"], risks, ["7%", "38%", "7%", "8%", "40%"], "small") + "<p>F faible, M moyen, É élevé, C critique.</p>")

# 16 ---------------------------------------------------------------
dec = (ROOT / "docs" / "decisions.md").read_text()
rows = []
for m in re.finditer(r"^\| (D-\d+) \| ([^|]+)\| ([^|]+)\| ([^|]+)\|", dec, re.M):
    rows.append([m.group(1), m.group(2).strip(), re.sub(r"~~.*?~~", "", m.group(3)).strip(), m.group(4).strip()])
for m in re.finditer(r"^## (D-\d+) : (.+?) \((\d\d/\d\d/\d{4})\)\n((?:- .*\n?)+)", dec, re.M):
    first = m.group(4).strip().split("\n")[0][2:]
    rows.append([m.group(1), m.group(3), m.group(2) + " : " + re.sub(r"\*\*", "", first), "Voir docs/decisions.md"])
rows.sort(key=lambda r: int(r[0][2:]))
sec("16", "Journal des décisions", table(["ID", "Date", "Décision", "Raison / détail"], rows, ["7%", "11%", "56%", "26%"], "small") + """
<p>Les numéros D-002, D-003 et D-021 n'ont jamais été attribués.</p>
<p><b>Décisions de la Phase 0 (numérotation D-1 à D-16)</b> : D-1 pilote Guinée et France (validée) ; D-2 Render + R2 (validée) ; D-3 domaine guiggol.com (validée) ; D-4 18+ (validée) ; D-5 e-mail principal, plafond 10 USD (validée, SMS ensuite retirés) ; D-6 hors ligne 30 jours (à confirmer) ; D-7 choix techniques (validés) ; D-8 pas de lot maquettes séparé (validée) ; D-9 cahier source complet (en attente) ; D-10 correction des documents (faite dans ce cahier) ; D-11 taille du pilote et budget (en attente) ; D-12 limites vidéo et quota (Phase 2) ; D-13 durées de rétention (Phase 5) ; D-14 appareils minimum (Phase 4) ; D-15 fournisseurs e-mail (Brevo retenu) ; D-16 revue de sécurité indépendante (Phase 6).</p>""")

# 17 ---------------------------------------------------------------
sec("17", "Points en attente", table(["Sujet", "Qui", "Quand"], [
 ["Nom affiché du compte WhatsApp Business (« Online Company » → « GUIGGOL Assistance » recommandé)", "Porteur", "Avant le lancement"],
 ["Adresse postale de l'éditeur (mentions légales)", "Porteur", "Maintenant"],
 ["Autoriser l'installation des outils (réglages réseau) puis nouvelle conversation sur naamoutech/guiggol pour la Phase 1", "Porteur", "Maintenant"],
 ["Séparer le site public (guiggol.com) et le prototype (app.guiggol.com)", "Porteur + Claude", "Maintenant"],
 ["Double authentification sur tous les comptes ; verrou du domaine", "Porteur", "Maintenant"],
 ["Dépôt de la marque GUIGGOL (OAPI, INPI ou EUIPO)", "Porteur", "Avant le lancement"],
 ["Prix annuel, contenu gratuit, objectif de revenu", "Porteur", "Avant la Phase 6"],
 ["Confirmation de l'ouverture hors ligne 30 jours", "Porteur", "Phase 1"],
 ["Budget mensuel maximum, taille du pilote", "Porteur", "Phase 6"],
 ["Limites vidéo et quota par couple ; durées de rétention", "Claude, validé par le porteur", "Phases 2 et 5"],
 ["Solution pour les personnes sans pièce d'identité", "Porteur", "Pilote"],
 ["Preuve des droits sur les 5 morceaux de musique", "Porteur", "Avant le lancement"],
 ["Relecture juridique (France, Guinée), traduction professionnelle des textes juridiques en chinois, relecture du chinois par un natif", "Juriste, traducteur", "Avant le lancement"],
 ["Contrat du prestataire de vérification d'identité, accords de traitement des données", "Porteur", "Phase 1-2"],
 ["Revue de sécurité indépendante", "Prestataire", "Phase 6"],
], ["58%", "22%", "20%"]))

# 18 ---------------------------------------------------------------
sec("18", "État actuel des livrables (30/11/2026)", table(["Livrable", "Emplacement", "État"], [
 ["Prototype cliquable complet (3 langues, 5 apparences, musique, certification, Premium, Cercle)", "index.html (guiggol.com)", "109 vérifications automatiques réussies"],
 ["Schéma de base de données et tests (migrations 0001 à 0004 : socle, certification, rôles, abonnement et modération)", "apps/api/db", "78 vérifications réussies"],
 ["Briques de sécurité du serveur (sessions, CSRF, codes, empreintes, téléphone, invitation, limites)", "apps/api/src/core", "10 tests réussis"],
 ["Parcours du serveur indépendants du framework (inscription, code, connexion, sessions, couple, invitation, certification)", "apps/api/src/app", "14 scénarios réussis"],
 ["Logique des Phases 2 à 5 sans framework (messagerie, confidentialité et partage, synchronisation, export, quitter le couple, suppression du compte, notifications)", "apps/api/src/app (messaging, privacy, account, notification)", "18 scénarios réussis ; branchement sur NestJS et PostgreSQL à faire"],
 ["Règles métier partagées", "packages/shared/src (access-policy, verification-code, age, identity, design-tokens, i18n)", "73 tests réussis"],
 ["Administration, signalements, abonnement, Cercle conseil (règles)", "apps/api/src/app (admin, report) ; packages/shared/src (subscription, cercle)", "7 scénarios serveur et 8 tests de règles réussis"],
 ["Site public FR/EN", "Branche site ; tools/build-site.cjs", "En ligne après redéploiement"],
 ["Documents juridiques et FAQ", "docs/legal", "v1.0, relecture juridique à faire"],
 ["Registre permanent", "docs/GUIGGOL_Registre_permanent_v1.4.xlsx", "À jour"],
 ["Décisions, sécurité, Cercle, certification", "docs/*.md", "À jour"],
 ["Logo et icônes", "assets/brand", "Fait"],
 ["Musiques", "assets/music", "Fait"],
 ["Prévisions de revenus", "Feuille Claude", "Fait"],
 ["Application réelle (Next.js, NestJS, Prisma)", "apps/web, apps/api", "Phase 1, en attente des outils"],
], ["42%", "34%", "24%"]) + """
<h3>Glossaire</h3>""" + ul([
 "<b>PWA</b> : application web installable sur l'écran d'accueil, qui fonctionne aussi hors ligne.",
 "<b>Outbox</b> : file d'attente locale des actions faites sans réseau, envoyées au retour de la connexion.",
 "<b>Idempotent</b> : une même demande envoyée deux fois ne crée qu'un seul résultat.",
 "<b>HMAC</b> : code calculé avec un secret, qui permet de reconnaître une valeur sans pouvoir la retrouver.",
 "<b>Gate P0</b> : contrôle de sortie de la bêta ; tous les tests prioritaires doivent passer.",
 "<b>E2EE</b> : chiffrement de bout en bout, non utilisé par GUIGGOL.",
]))

# ---------- Assemblage ----------
toc = "".join(f'<li><span>{n}. {E(t)}</span></li>' for n, t, _ in S)
body = "".join(f'<section><h2 id="s{n}">{n}. {E(t)}</h2>{b}</section>' for n, t, b in S)
doc = f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>GUIGGOL : Cahier des charges complet v1.0</title>
<style>
@page {{ size: A4; margin: 18mm 16mm 18mm 16mm; }}
body {{ font-family: Inter, "Noto Sans CJK SC", sans-serif; color:#261A22; font-size:10.5pt; line-height:1.45; }}
h1,h2,h3 {{ font-family: "Crimson Text", Gelasio, Georgia, serif; color:#4A1232; }}
h2 {{ font-size:19pt; border-bottom:2px solid #D52C78; padding-bottom:4px; margin:0 0 10px; page-break-before:always; }}
h3 {{ font-size:13pt; margin:16px 0 6px; }}
p {{ margin:6px 0; }} ul {{ margin:4px 0 8px; padding-left:18px; }} li {{ margin:2px 0; }}
table {{ width:100%; border-collapse:collapse; margin:8px 0 12px; font-size:9.2pt; page-break-inside:auto; }}
table.small {{ font-size:8.2pt; }}
thead {{ display:table-header-group; }} tr {{ page-break-inside:avoid; }}
th {{ background:#4A1232; color:#fff; text-align:left; padding:5px 6px; font-weight:600; }}
td {{ border-bottom:1px solid #EADDE3; padding:4px 6px; vertical-align:top; }}
table.small td:first-child, table.ids td:first-child {{ white-space:nowrap; }}
tbody tr:nth-child(even) td {{ background:#FDF4F8; }}
code {{ font-family:"DejaVu Sans Mono",monospace; font-size:9pt; background:#FCE8F1; padding:0 3px; border-radius:3px; }}
.cover {{ height:250mm; display:flex; flex-direction:column; justify-content:center; text-align:center; }}
.cover img {{ width:120px; height:120px; margin:0 auto 18px; border-radius:26px; }}
.cover h1 {{ font-size:40pt; margin:0; letter-spacing:.02em; }}
.cover .t {{ font-size:20pt; color:#4A1232; margin:10px 0 4px; font-family:"Crimson Text",serif; }}
.cover .d {{ font-style:italic; color:#D52C78; font-size:14pt; font-family:"Crimson Text",serif; }}
.cover table {{ width:70%; margin:30px auto 0; font-size:10pt; }}
.toc ol {{ list-style:none; padding:0; columns:2; column-gap:24px; }} .toc li {{ padding:4px 0; border-bottom:1px dotted #D9C6CF; break-inside:avoid; }}
.note {{ background:#FCE8F1; border-left:4px solid #D52C78; padding:8px 12px; margin:10px 0; }}
</style></head><body>
<div class="cover"><img src="data:image/svg+xml;base64,{logo}" alt="">
<h1>GUIGGOL</h1><div class="t">Cahier des charges complet</div><div class="d">L'amour se construit à deux.</div>
<table><tbody>
<tr><td>Version</td><td>1.0 du 30 novembre 2026</td></tr>
<tr><td>Éditeur</td><td>Thierno Ousmane Diallo</td></tr>
<tr><td>Statut</td><td>Document de référence ; remplace les cahiers précédents en cas de contradiction (sauf décision plus récente)</td></tr>
<tr><td>Couverture</td><td>Phases 0 à 8, décisions D-001 à D-036, besoins F-001 à F-021, tests T-001 à T-023</td></tr>
</tbody></table></div>
<section class="toc"><h2 style="page-break-before:always">Sommaire</h2><ol>{toc}</ol>
<div class="note">Ce cahier rassemble tout ce qui a été décidé, construit et prévu pour GUIGGOL au 30/11/2026. Il est généré depuis le dépôt (registre, décisions, cahiers spécialisés) par <code>tools/cdc/build_cdc.py</code> : il se régénère à chaque mise à jour pour rester exact.</div></section>
{body}
</body></html>"""
OUT.write_text(doc, encoding="utf-8")
print("HTML :", OUT, len(doc))
