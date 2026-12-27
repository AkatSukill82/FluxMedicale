/**
 * Ce que fait FluxMed, par domaine. Affiché dans « Nouveautés » et dans la documentation.
 * À compléter dans le même envoi que la fonction décrite.
 *
 * `id` : fixe. Les corrections faites dans l'application par l'administrateur y sont rattachées.
 * `service` : liaison dont l'état (simulé, partiel) est ajouté au texte (src/lib/integrationStatus.js).
 */
export const CONTENTS = [
  {
    id: 'medecins', title: 'Pour chaque médecin',
    items: [
      { id: 'langue', text: 'App, lettres, notes et modèles en français, en néerlandais ou en anglais. Les libellés officiels de l\'INAMI restent en français ou en néerlandais' },
      { id: 'debut', text: 'Première utilisation guidée : le numéro INAMI donne la spécialité, les tarifs et les lettres suivent' },
      { id: 'specialites', text: 'Généralistes et 41 spécialités, avec le code de consultation de chacune, accrédité ou non' },
      { id: 'rapport', text: 'Rapport au médecin traitant, déjà rempli avec la consultation' },
      { id: 'clavier', text: 'Raccourcis clavier : chercher, consulter, prescrire et terminer sans souris' },
      { id: 'jour', text: "Accueil : les patients du jour, et ce qui attend chacun (labo à lire, traitement qui finit, vaccin, questionnaire)" },
    ],
  },
  {
    id: 'patients', title: 'Patients',
    items: [
      { id: 'recherche', text: 'Recherche par nom ou NISS, création à la main' },
      { id: 'eid', text: "Lecture de la carte eID : le dossier s'ouvre, ou se crée" },
      { id: 'coordonnees', text: 'Adresse, téléphone, e-mail et identité modifiables depuis le dossier' },
      { id: 'famille', text: 'Famille : parents, enfants, conjoint et autres proches reliés entre eux' },
      { id: 'resume', text: 'Le dossier sur une page : mesures, antécédents, traitement et notes à gauche ; consultations, labo, ordonnances et documents au milieu ; ce que vous touchez s\'ouvre à droite, sans fenêtre' },
      { id: 'dates', text: 'Dernière consultation et prochain rendez-vous en haut du dossier, et sous chaque fiche ce qui a été fait le même jour' },
      { id: 'visite-preparee', text: "Visite préparée : ce qui a changé depuis la dernière fois, le traitement à renouveler, les contrôles et les dépistages pas trouvés, et ce qui reste à payer. Vous cochez les médicaments, et l'ordonnance est prête à relire. Sans IA" },
      { id: 'doublons', text: "Deux dossiers pour la même personne : signalés, comparés, puis réunis sans perdre une fiche" },
      { id: 'lecture', text: 'Consultation, ordonnance, labo et document mis en forme : le diagnostic en tête, chaque mesure avec celle d\'avant et sa courbe, une carte par médicament. Vos mots ne changent pas' },
      { id: 'notes', text: 'Notes sur le patient, enregistrées toutes seules, jamais lues par le secrétariat' },
      { id: 'chercher', text: 'Recherche d\'un mot ou d\'une date dans le dossier, et filtre par genre et par année' },
      { id: 'assistant-dossier', text: 'Assistant du dossier : « Qu\'ai-je noté le 16 décembre ? ». Il cherche dans l\'app, sans IA, et ne conseille aucun traitement' },
      { id: 'documents', text: 'Documents reçus et rédigés : la liste, et le document à côté. Un fichier s\'ajoute en le glissant, se lie à une consultation et s\'archive' },
      { id: 'vaccins', text: "Vaccins de base : le calendrier officiel de la région du patient, à côté des dates encodées" },
      { id: 'echelles', text: "Échelle de Katz pour demander le forfait INAMI, et classement GOLD (BPCO) que vous choisissez, gardés avec les mesures" },
      { id: 'mesures', text: 'Courbe de chaque mesure, deux mesures comparées, avant et après une date, bilan en PDF' },
      { id: 'choix', text: 'Choix du patient : réseaux de santé, e-mail et sa langue, partage dans le cabinet' },
      { id: 'reprise', text: "Reprise des patients d'un autre logiciel (KMEHR, FHIR, CSV, ZIP), par chaque médecin" },
      { id: 'recu', text: 'Dossier reçu ajouté à un patient : SMF, PMF, FHIR, ou PDF relu ligne par ligne avec vous' },
      { id: 'export', text: 'Export du dossier en PDF et en SMF ou PMF, pour un confrère ou un autre logiciel' },
      { id: 'impressions', text: 'Même mise en page pour tout ce qui s\'imprime : ordonnance, certificat, rapport, mesures, reçu et facture' },
      { id: 'export-ehealthbox', text: 'Envoi et réception de ces dossiers par eHealthBox', service: 'ehealthBox' },
    ],
  },
  {
    id: 'consultation', title: 'Consultation',
    items: [
      { id: 'ecran', text: 'Écrite dans la page du patient, à côté de son dossier : ordonnance, Chapitre IV, certificat et attestation au même endroit' },
      { id: 'suite', text: 'Motif repris du rendez-vous, jours de maladie en un clic, puis patient suivant et prochain rendez-vous' },
      { id: 'brouillon', text: "Brouillon gardé en cas de coupure ou d'interruption" },
      { id: 'mesures', text: 'Tension, poids… et les mesures ou les calculs que le médecin crée lui-même' },
      { id: 'domicile', text: 'Visite à domicile, sans connexion' },
      { id: 'modeles', text: 'Modèles de consultation pour chaque spécialité, les vôtres en premier, et modèles de documents' },
      { id: 'questionnaire', text: 'Questionnaire que le patient remplit sur une tablette avant la visite, en français, néerlandais ou anglais' },
    ],
  },
  {
    id: 'ordonnances', title: 'Ordonnances',
    items: [
      { id: 'pdf', text: 'Ordonnance en PDF, à imprimer et à signer' },
      { id: 'onglet', text: 'Dans le dossier : le traitement avec matin, midi et soir quand la posologie est claire, les ordonnances et le Chapitre IV, à côté de la nouvelle ordonnance' },
      { id: 'interactions', text: 'Alertes : interactions (liste officielle française), allergies et doublons. Certains médicaments ne sont pas vérifiés' },
      { id: 'sam', text: 'Liste officielle des médicaments (SAM) : prix, remboursement, ruptures, équivalent moins cher', service: 'sam' },
      { id: 'recipe', text: 'Envoi électronique Recip-e', service: 'recipE' },
      { id: 'chroniques', text: 'Traitement en cours à renouveler en un clic, avec la dernière posologie à relire' },
      { id: 'habituels', text: 'Médicaments que vous prescrivez le plus, avec votre dernière posologie. Pour un enfant, aucune dose n\'est proposée' },
      { id: 'chapitre4', text: "Chapitre IV : le texte officiel de chaque paragraphe, à cocher, et une demande à imprimer pour le médecin-conseil" },
      { id: 'paliers', text: "Dose qui monte ou descend par paliers, imprimée ligne par ligne" },
      { id: 'retirees', text: "Boîte retirée de la vente : signalée au renouvellement, avec celles qui la remplacent" },
      { id: 'feuille', text: "Feuille de traitement à remettre au patient, en français, néerlandais, allemand ou anglais" },
    ],
  },
  {
    id: 'labo', title: 'Laboratoire',
    items: [
      { id: 'encoder', text: "Bilans encodés à la main, avec l'unité et les normes" },
      { id: 'recus', text: 'Résultats reçus en FHIR, KMEHR, HealthOne, Medidoc ou PDF, avec le nom du laboratoire et le numéro de la demande' },
      { id: 'ranger', text: 'Messagerie, onglet « Résultats labo » : rangés seuls dans le dossier quand le patient est certain, sinon à vérifier' },
      { id: 'suite', text: 'Quand le laboratoire envoie la suite d\'une demande, le rapport est complété et redevient à lire' },
      { id: 'courbes', text: 'Valeurs hors normes en grand, avec la norme du laboratoire, la valeur d\'avant et leur courbe' },
    ],
  },
  {
    id: 'agenda', title: 'Agenda',
    items: [
      { id: 'semaine', text: "Semaine ou jour. Un rendez-vous se crée en touchant l'heure et se déplace en le glissant" },
      { id: 'en-ligne', text: "Rendez-vous pris en ligne par le patient, éteints par défaut : chaque médecin ouvre sa page et choisit ses heures. Affiche avec QR code" },
      { id: 'arrive', text: "« Patient arrivé » et salle d'attente" },
      { id: 'conges', text: 'Indisponibilités et congés' },
      { id: 'rappel-email', text: 'Rappel par e-mail la veille, éteint par défaut, si le patient a donné son accord' },
      { id: 'externe', text: 'Agenda externe (Google, Outlook, Apple ou autre) visible dans FluxMed, et heures de FluxMed visibles là-bas, sans nom ni motif' },
      { id: 'google', text: 'Google Agenda prévenu tout de suite, éteint par défaut : date et heure seulement' },
      { id: 'garde', text: 'Gardes et appels' },
    ],
  },
  {
    id: 'rappels', title: 'À rappeler',
    items: [
      { id: 'liste', text: 'Contrôles, vaccins et dépistages, pour ses patients ou tout le cabinet' },
      { id: 'taches', text: 'Rappels ajoutés à la main' },
    ],
  },
  {
    id: 'facturation', title: 'Facturation',
    items: [
      { id: 'tarifs', text: 'Prestations habituelles proposées, tarifs officiels des généralistes et des spécialistes, part du patient selon le statut BIM, le DMG et l\'âge' },
      { id: 'codes', text: 'Recherche parmi plus de 2 700 codes INAMI, ceux de votre spécialité en premier' },
      { id: 'suivi', text: 'Ce qui est reçu et ce qui manque, avec un bouton « Payé ». Dans le dossier, une attestation s\'ouvre à côté de la liste' },
      { id: 'refus', text: 'Codes de refus des mutuelles expliqués' },
      { id: 'verifier', text: 'Vérifier une facture avant de la créer : prix comparé au tarif officiel, et ce qui manque pour la mutuelle. Pas pour un eAttest' },
      { id: 'secretariat', text: 'Le secrétariat facture au nom du médecin qui l\'autorise, sans jamais avoir son certificat' },
      { id: 'controle', text: 'Prix revérifié par le serveur quand le secrétariat facture, et avant chaque envoi à la mutuelle' },
      { id: 'mycarenet', text: 'Envoi à la mutuelle et assurabilité (MyCareNet)', service: 'myCareNet' },
      { id: 'envois', text: 'Envois MyCareNet sur une page : pas envoyé, envoyé (quand et par qui), refusé. Une personne du secrétariat s\'en occupe pour chaque médecin qui l\'autorise' },
      { id: 'export', text: 'Fichier Excel complet pour le comptable, avec ou sans le nom des patients' },
    ],
  },
  {
    id: 'lettres', title: 'Lettres',
    items: [
      { id: 'editeur', text: 'Texte mis en page comme dans Word : styles, tableaux, images, en-tête du cabinet, pages A4' },
      { id: 'macros', text: 'Macros : nom du patient, adresse, médecin, numéro de compte… et celles que le médecin crée' },
      { id: 'publipostage', text: 'Une même lettre pour un groupe de patients : chacun reçoit la sienne, copie possible dans chaque dossier' },
      { id: 'word', text: 'Ouverture et téléchargement de fichiers Word, impression et PDF' },
      { id: 'partage', text: 'Modèles prêts à l\'emploi et lettres partagées avec le cabinet' },
    ],
  },
  {
    id: 'cabinet', title: 'Cabinet',
    items: [
      { id: 'partage', text: 'Dossiers partagés entre médecins, accès limité pour le secrétariat' },
      { id: 'accueil', text: 'Le secrétariat crée les patients et corrige leur identité, leurs coordonnées et leur mutuelle, sans rien voir de médical' },
      { id: 'messages', text: 'Messagerie interne avec pièces jointes' },
      { id: 'ehealthbox', text: 'eHealthBox', service: 'ehealthBox' },
      { id: 'stock', text: 'Stock, péremptions et commandes' },
      { id: 'analyse', text: 'Analyse des patients : compter et retrouver selon le vaccin, l\'âge, la maladie, le médicament, le labo ou une mesure, puis rappeler' },
      { id: 'barometres', text: 'Baromètres de médecine générale : diabète et antibiotiques calculés, insuffisance rénale en partie, et qui il manque', service: 'barometers' },
      { id: 'statistiques', text: "Statistiques d'activité, export en CSV" },
    ],
  },
  {
    id: 'aide', title: 'Aide',
    items: [
      { id: 'feedback', text: 'Bouton « Feedback » : signaler un problème ou proposer une idée, et suivre la réponse' },
      { id: 'services', text: 'État des services : eHealth, MyCareNet, Recip-e… fonctionnent-ils, et quoi faire en cas de panne' },
      { id: 'aregler', text: '« À régler » : ce qui a échoué ou n\'est pas terminé, avec un bouton pour chaque chose' },
      { id: 'pannes', text: 'Pannes de l\'app signalées toutes seules à l\'administrateur, sans donnée de patient' },
      { id: 'versions', text: 'Nouveautés de chaque version' },
      { id: 'documentation', text: 'Documentation à lire, imprimer ou télécharger' },
    ],
  },
  {
    id: 'confidentialite', title: 'Sécurité et vie privée',
    items: [
      { id: 'mfa', text: 'Double authentification, si vous l\'activez, vérifiée par le serveur. Déconnexion après 15 minutes sans activité' },
      { id: 'appareil', text: 'Avertissement quand votre compte est ouvert sur un nouvel appareil, ou quand quelqu\'un y essaie plusieurs codes faux' },
      { id: 'fichiers', text: 'Fichiers ajoutés : type, taille et contenu contrôlés. Un fichier abîmé ou déguisé est refusé, avec la raison' },
      { id: 'journal', text: 'Historique des accès à chaque dossier, avec les impressions et les exports' },
      { id: 'cabinet', text: "Un dossier ne s'ouvre que dans son cabinet : ni un autre cabinet, ni l'administrateur d'ailleurs ne le voient. Un compte du secrétariat sans cabinet ne voit rien" },
      { id: 'equipe', text: "Personne n'entre dans un cabinet sans l'accord d'un de ses médecins, administrateur compris. Chacun est prévenu d'une arrivée ou d'un départ" },
      { id: 'barriere', text: "Programme caché dans un texte, une lettre ou un fichier : bloqué" },
      { id: 'rgpd', text: 'Registre RGPD, demandes des patients et copie du dossier' },
      { id: 'conservation', text: 'Dossiers sans contact depuis plus de 30 ans : signalés au médecin, qui décide de les effacer. Impossible avant 30 ans' },
      { id: 'externes', text: 'Services externes (IA, Google, rappel par e-mail) éteints par défaut' },
    ],
  },
];
