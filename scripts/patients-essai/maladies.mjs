/**
 * Ce que chaque maladie ajoute à un dossier d'essai : traitement, phrases de consultation, effet sur les analyses, lettre du spécialiste.
 * Textes et valeurs inventés pour essayer l'app. Ils ne disent pas comment soigner.
 *
 * `labs(n, v)` : `n` années depuis le début ; modifie les valeurs de la prise de sang `v`.
 * `meds` : [nom, posologie, année à partir de laquelle il est donné].
 */
export const CONDITIONS = {
  hta: {
    title: 'Hypertension artérielle', icd: 'I10', meds: [['Périndopril 5 mg', '1 le matin', 0], ['Amlodipine 5 mg', '1 le soir', 6]], bp: 14,
    visits: [
      ['Contrôle de la tension', 'Se sent bien. Pas de mal de tête ni de vertige. Prend son traitement tous les jours.', 'Cœur régulier, sans souffle. Pas d\'œdème.', 'Même traitement. Moins de sel. Revoir dans 6 mois.'],
      ['Tension et renouvellement', 'Mesure sa tension à la maison : autour de 135/80. Oublie parfois un comprimé le week-end.', 'Pouls réguliers et symétriques. Poumons clairs.', 'Renouvellement pour 6 mois. Garder un carnet de tension.'],
      ['Contrôle de la tension', 'Un peu de stress au travail. Marche 30 minutes par jour.', 'Auscultation normale. Chevilles fines.', 'Continuer la marche. Prise de sang à la prochaine visite.'],
    ],
    letter: ['Cardiologue', 'Échographie cardiaque', 'echographie', 'Fonction du ventricule gauche normale, fraction d\'éjection 62 %. Paroi un peu épaissie, 12 mm. Valves sans particularité. Contrôle dans 3 ans.'],
  },
  diab: {
    title: 'Diabète de type 2', icd: 'E11.9', meds: [['Metformine 850 mg', '1 matin et soir', 0], ['Empagliflozine 10 mg', '1 le matin', 7]], bmi: 4, panel: ['hba1c', 'uacr'], twice: true,
    labs: (n, v) => { v.hba1c = (n < 0.6 ? 8.6 : 6.9) + Math.min(n, 12) * 0.05 + v.wave * 0.5; v.glucose = 28.7 * v.hba1c - 55 + v.noise * 9; v.uacr = 8 + n * 3 + v.wave * 5; v.tg += 45; v.hdl -= 6; },
    visits: [
      ['Suivi du diabète', 'Pas de soif excessive. Mange moins de sucre. Contrôle sa glycémie deux fois par semaine.', 'Pieds : peau saine, pouls présents, sensibilité au monofilament conservée.', 'Même traitement. Examen des yeux une fois par an.'],
      ['Contrôle du diabète', 'A repris des collations le soir. Pas d\'hypoglycémie.', 'Pas de plaie aux pieds. Réflexes présents.', 'Rendez-vous chez la diététicienne. Prise de sang dans 3 mois.'],
      ['Diabète et traitement', 'Supporte bien les médicaments. Un peu de diarrhée au début.', 'Examen des pieds normal. Abdomen souple.', 'Renouvellement pour 3 mois. Vaccin contre la grippe proposé.'],
    ],
    letter: ['Ophtalmologue', 'Examen du fond d\'œil', 'compte_rendu', 'Pas de rétinopathie diabétique. Tension des yeux 15 et 16 mmHg. Contrôle dans un an.'],
  },
  chol: {
    title: 'Hypercholestérolémie', icd: 'E78.0', meds: [['Atorvastatine 20 mg', '1 le soir', 0]],
    labs: (n, v) => { v.ldl = n < 0.6 ? 178 + v.noise * 8 : 92 + v.noise * 13; },
    visits: [
      ['Suivi du cholestérol', 'Pas de douleur musculaire. Mange du poisson deux fois par semaine.', 'Examen normal.', 'Même traitement. Prise de sang une fois par an.'],
      ['Renouvellement du traitement', 'Se sent bien. Demande si le traitement est encore nécessaire.', 'Cœur et poumons normaux. Pas de souffle au cou.', 'Traitement poursuivi, explications données.'],
    ],
  },
  hypot: {
    title: 'Hypothyroïdie', icd: 'E03.9', meds: [['L-Thyroxine 75 µg', '1 le matin à jeun', 0]], panel: ['tsh', 'ft4'],
    labs: (n, v) => { v.tsh = n < 0.6 ? 11.4 : Math.max(0.6, 2.4 + v.wave * 1.9); v.ft4 = n < 0.6 ? 8.9 : 15.5 + v.noise; if (n < 0.6) v.ldl += 25; },
    visits: [
      ['Suivi de la thyroïde', 'Moins fatiguée. Poids stable. Prend le comprimé à jeun.', 'Thyroïde non augmentée. Peau normale. Pouls régulier.', 'Même dose. TSH dans un an.'],
      ['Contrôle de la thyroïde', 'Un peu frileuse. Pas de palpitations.', 'Pas de nodule senti. Réflexes normaux.', 'Dose à adapter selon la prise de sang.'],
    ],
    letter: ['Endocrinologue', 'Échographie de la thyroïde', 'echographie', 'Thyroïde de petite taille, d\'aspect irrégulier, compatible avec une thyroïdite. Pas de nodule suspect.'],
  },
  asthme: {
    title: 'Asthme', icd: 'J45.9', meds: [['Béclométasone/formotérol 100/6 µg', '1 inhalation matin et soir', 0], ['Salbutamol 100 µg', '1 à 2 inhalations si besoin', 0]], spo2: -1,
    visits: [
      ['Suivi de l\'asthme', 'Toux la nuit une fois par mois. Utilise le spray de secours moins de deux fois par semaine.', 'Auscultation libre. Pas de sifflement.', 'Technique d\'inhalation revue. Même traitement.'],
      ['Asthme et printemps', 'Plus de gêne à la saison des pollens. Pas de réveil la nuit.', 'Quelques sifflements en fin d\'expiration.', 'Traitement de fond chaque jour pendant la saison. Revoir dans un mois.'],
    ],
    letter: ['Pneumologue', 'Épreuves respiratoires', 'compte_rendu', 'VEMS à 88 % de la valeur attendue, 97 % après inhalation. Asthme bien contrôlé.'],
  },
  bpco: {
    title: 'BPCO', icd: 'J44.9', meds: [['Tiotropium 18 µg', '1 inhalation le matin', 0], ['Salbutamol 100 µg', '1 à 2 inhalations si besoin', 0]], spo2: -4,
    labs: (n, v) => { v.crp += 3; v.hb += 0.6; },
    visits: [
      ['Suivi de la BPCO', 'Essoufflé à la montée d\'un étage. Crache un peu le matin. Fume encore 5 cigarettes par jour.', 'Murmure diminué aux deux bases. Expiration allongée.', 'Aide à l\'arrêt du tabac proposée. Kinésithérapie respiratoire.'],
      ['Contrôle du souffle', 'Pas de poussée depuis 6 mois. Marche chaque jour.', 'Pas de sifflement. Pas de cyanose.', 'Même traitement. Vaccins à jour.'],
    ],
    letter: ['Pneumologue', 'Épreuves respiratoires', 'compte_rendu', 'VEMS à 61 % de la valeur attendue, peu de changement après inhalation. BPCO de stade 2. Contrôle dans un an.'],
  },
  irc: {
    title: 'Insuffisance rénale chronique', icd: 'N18.3', meds: [['Bicarbonate de sodium 1 g', '1 matin et soir', 4]], panel: ['uacr'], twice: true,
    labs: (n, v) => { v.creat = (v.isMan ? 1.55 : 1.25) + n * 0.045 + v.noise * 0.05; v.urea += 28 + n * 2; v.k += 0.45; v.hb -= 1.1; v.uacr = Math.max(v.uacr, 60 + n * 14 + v.wave * 15); v.uric += 1.2; },
    visits: [
      ['Suivi des reins', 'Pas de gonflement des jambes. Boit environ 1,5 litre par jour. N\'a pas pris d\'anti-inflammatoire.', 'Pas d\'œdème. Pas de douleur lombaire.', 'Éviter les anti-inflammatoires. Prise de sang dans 6 mois.'],
      ['Contrôle de la fonction rénale', 'Un peu plus de fatigue. Appétit conservé.', 'Tension mesurée deux fois. Auscultation normale.', 'Trajet de soins discuté. Avis du néphrologue une fois par an.'],
    ],
    letter: ['Néphrologue', 'Consultation de néphrologie', 'courrier', 'Fonction rénale en lente diminution, sans complication. Reins un peu petits à l\'échographie, sans obstacle. Revoir dans un an.'],
  },
  fa: {
    title: 'Fibrillation auriculaire', icd: 'I48.9', meds: [['Bisoprolol 2,5 mg', '1 le matin', 0], ['Apixaban 5 mg', '1 matin et soir', 0]], pulse: 6,
    visits: [
      ['Suivi du rythme cardiaque', 'Palpitations rares, le soir. Pas de saignement.', 'Pouls irrégulier. Pas de souffle.', 'Anticoagulant à prendre sans oubli. Contrôle des reins une fois par an.'],
      ['Contrôle du cœur', 'Pas de malaise. Bonne tolérance du traitement.', 'Rythme irrégulier, bien ralenti. Poumons clairs.', 'Même traitement.'],
    ],
    letter: ['Cardiologue', 'Électrocardiogramme', 'ecg', 'Fibrillation auriculaire, fréquence 78 par minute. Pas de signe de souffrance du cœur.'],
  },
  ic: {
    title: 'Insuffisance cardiaque', icd: 'I50.9', meds: [['Furosémide 40 mg', '1 le matin', 0], ['Spironolactone 25 mg', '1 le matin', 1]], panel: ['bnp'], twice: true, spo2: -2,
    labs: (n, v) => { v.bnp = 1250 + v.wave * 480 + n * 40; v.creat += 0.15; v.k += 0.2; },
    visits: [
      ['Suivi du cœur', 'Dort avec deux oreillers. Se pèse chaque matin, poids stable.', 'Léger œdème des chevilles. Quelques crépitants aux bases.', 'Se peser chaque jour. Appeler si plus de 2 kg en 3 jours.'],
      ['Contrôle de l\'insuffisance cardiaque', 'Essoufflement stable, une volée d\'escalier. Mange moins salé.', 'Pas d\'œdème aujourd\'hui. Poumons clairs.', 'Même traitement. Prise de sang dans 3 mois.'],
    ],
    letter: ['Cardiologue', 'Échographie cardiaque', 'echographie', 'Fraction d\'éjection 41 %, stable. Oreillette gauche dilatée. Fuite mitrale légère.'],
  },
  coronaire: {
    title: 'Maladie coronaire', icd: 'I25.1', meds: [['Acide acétylsalicylique 80 mg', '1 à midi', 0], ['Bisoprolol 5 mg', '1 le matin', 0], ['Atorvastatine 40 mg', '1 le soir', 0]],
    labs: (n, v) => { v.ldl = 62 + v.noise * 9; },
    visits: [
      ['Suivi cardiaque', 'Pas de douleur dans la poitrine, même à l\'effort. Fait du vélo d\'appartement.', 'Cœur régulier. Pouls présents aux jambes.', 'Même traitement. Voir le cardiologue une fois par an.'],
      ['Contrôle après stent', 'A bien récupéré. Un peu anxieux à l\'effort.', 'Auscultation normale. Point de ponction propre.', 'Reprise progressive du sport. Pas d\'arrêt du traitement sans avis.'],
    ],
    letter: ['Cardiologue', 'Épreuve d\'effort', 'compte_rendu', 'Effort maximal atteint, sans douleur ni modification du tracé. Bonne récupération.'],
  },
  goutte: {
    title: 'Goutte', icd: 'M10.9', meds: [['Allopurinol 300 mg', '1 le soir', 0]], labs: (n, v) => { v.uric = n < 0.6 ? 9.1 : 5.6 + v.wave * 0.9; },
    visits: [['Suivi de la goutte', 'Pas de crise depuis la dernière visite. Boit moins de bière.', 'Gros orteil droit non douloureux.', 'Même traitement. Boire assez d\'eau.'], ['Douleur du gros orteil', 'Réveillé la nuit par la douleur. Ne supporte pas le drap.', 'Articulation rouge, chaude et gonflée.', 'Colchicine 0,5 mg, 2 par jour, 5 jours. Glace.']],
  },
  arthrose: {
    title: 'Arthrose des genoux', icd: 'M17.9', meds: [['Paracétamol 1 g', '1 à 3 par jour si douleur', 0]],
    visits: [['Douleur aux genoux', 'Mal à la descente des escaliers. Raideur 10 minutes le matin.', 'Craquements des deux genoux. Pas de gonflement.', 'Paracétamol si douleur. Kinésithérapie, 9 séances.'], ['Suivi de l\'arthrose', 'La kiné a aidé. Marche avec des bâtons.', 'Flexion à 120 degrés. Pas d\'épanchement.', 'Continuer les exercices à la maison.']],
    letter: ['Radiologue', 'Radiographie des genoux', 'radiographie', 'Pincement de l\'espace articulaire des deux côtés, plus marqué à droite. Petits ostéophytes. Pas de fracture.'],
  },
  osteoporose: {
    title: 'Ostéoporose', icd: 'M81.9', meds: [['Acide alendronique 70 mg', '1 par semaine, le lundi', 0], ['Calcium/vitamine D 1 g/880 UI', '1 le soir', 0]], panel: ['vitd'],
    labs: (n, v) => { v.vitd = n < 0.6 ? 13 : 34 + v.wave * 8; },
    visits: [['Suivi de l\'ostéoporose', 'Pas de chute. Marche tous les jours. Pas de douleur du dos.', 'Taille stable. Colonne non douloureuse.', 'Même traitement. Prévention des chutes à la maison.']],
    letter: ['Radiologue', 'Densité osseuse', 'compte_rendu', 'T-score à la colonne -2,6 et à la hanche -2,1. Contrôle dans 3 ans.'],
  },
  depression: {
    title: 'Dépression', icd: 'F32.9', meds: [['Sertraline 50 mg', '1 le matin', 0]],
    visits: [['Suivi du moral', 'Dort mieux. A repris le travail à mi-temps. Pas d\'idée noire.', 'Contact facile. Humeur meilleure.', 'Même traitement. Suivi chez la psychologue.'], ['Fatigue et moral', 'Se lève difficilement. Moins envie de voir ses amis.', 'Ralentissement léger. Pas d\'idée noire exprimée.', 'Rendez-vous rapproché dans 2 semaines.']],
  },
  anxiete: {
    title: 'Trouble anxieux', icd: 'F41.1', meds: [['Escitalopram 10 mg', '1 le matin', 2]],
    visits: [['Suivi de l\'anxiété', 'Moins de crises. Fait des exercices de respiration.', 'Tension normale. Un peu tendue.', 'Thérapie poursuivie. Revoir dans 3 mois.'], ['Palpitations', 'Cœur qui s\'emballe avant les réunions. Pas de malaise.', 'Cœur régulier. Électrocardiogramme normal.', 'Rassurée. Diminuer le café.']],
  },
  migraine: {
    title: 'Migraine', icd: 'G43.9', meds: [['Sumatriptan 50 mg', '1 au début de la crise', 0]],
    visits: [['Migraines', 'Deux crises par mois, avec nausées. Doit s\'allonger dans le noir.', 'Examen neurologique normal.', 'Carnet des crises. Traitement au début de la douleur.'], ['Suivi des migraines', 'Une crise par mois. Le sommeil régulier aide.', 'Examen normal.', 'Même traitement.']],
  },
  anemie: {
    title: 'Anémie par manque de fer', icd: 'D50.9', meds: [['Sulfate ferreux 80 mg', '1 le matin', 0]], panel: ['ferritin', 'iron'],
    labs: (n, v) => { const low = n < 0.6 || Math.floor(n) % 5 === 4; v.hb = low ? 10.1 + v.noise * 0.4 : 12.9 + v.noise * 0.4; v.mcv = low ? 74 : 86; v.ferritin = low ? 7 : 42 + v.wave * 14; v.iron = low ? 28 : 84; },
    visits: [['Fatigue', 'Essoufflée à l\'effort. Règles abondantes.', 'Conjonctives pâles. Cœur un peu rapide.', 'Bilan sanguin avec le fer. Alimentation riche en fer.'], ['Suivi de l\'anémie', 'Moins fatiguée. Supporte le fer, selles foncées.', 'Conjonctives colorées.', 'Fer pendant encore 3 mois, puis contrôle.']],
  },
  prostate: {
    title: 'Hypertrophie de la prostate', icd: 'N40', meds: [['Tamsulosine 0,4 mg', '1 le soir', 0]], panel: ['psa'], labs: (n, v) => { v.psa = 2.6 + n * 0.16 + v.wave * 0.4; },
    visits: [['Difficultés pour uriner', 'Se lève 2 fois la nuit. Jet plus faible. Pas de sang.', 'Prostate augmentée, souple, sans nodule.', 'Même traitement. Boire moins le soir.']],
    letter: ['Urologue', 'Consultation d\'urologie', 'courrier', 'Prostate de 48 mL. Résidu après miction 40 mL. Pas de signe suspect. Contrôle du PSA une fois par an.'],
  },
  reflux: {
    title: 'Reflux gastrique', icd: 'K21.9', meds: [['Pantoprazole 20 mg', '1 le matin à jeun', 0]],
    visits: [['Brûlures d\'estomac', 'Surtout le soir, après un repas gras. Pas de perte de poids.', 'Ventre souple, sensible au creux de l\'estomac.', 'Dîner plus tôt. Traitement pendant 4 semaines.']],
    letter: ['Gastro-entérologue', 'Gastroscopie', 'compte_rendu', 'Petite hernie hiatale. Œsophagite légère. Pas d\'ulcère. Helicobacter pylori négatif.'],
  },
  lombalgie: {
    title: 'Lombalgie chronique', icd: 'M54.5', meds: [['Paracétamol 1 g', '1 à 3 par jour si douleur', 0]],
    visits: [['Mal de dos', 'Douleur en bas du dos depuis une semaine, après avoir porté une charge. Pas dans la jambe.', 'Contracture lombaire. Force et réflexes normaux.', 'Rester actif. Chaleur. Kinésithérapie, 9 séances.'], ['Suivi du dos', 'Va mieux avec les exercices.', 'Mobilité presque complète.', 'Poursuivre les exercices. Conseils pour porter.']],
    letter: ['Radiologue', 'Radiographie de la colonne', 'radiographie', 'Discret pincement du disque L4-L5. Alignement normal. Pas de fracture.'],
  },
  steatose: {
    title: 'Foie gras', icd: 'K76.0', bmi: 4, labs: (n, v) => { v.alt = 66 + v.wave * 14; v.ast = 45 + v.wave * 8; v.ggt = 88 + v.wave * 20; v.tg += 55; },
    visits: [['Suivi du foie', 'Boit un verre de vin le week-end. A perdu 2 kg.', 'Foie un peu augmenté, non douloureux.', 'Continuer à perdre du poids. Contrôle du sang dans un an.']],
    letter: ['Radiologue', 'Échographie du ventre', 'echographie', 'Foie brillant, compatible avec une stéatose. Vésicule sans calcul. Reins normaux.'],
  },
  pr: {
    title: 'Polyarthrite rhumatoïde', icd: 'M06.9', meds: [['Méthotrexate 15 mg', '1 fois par semaine, le vendredi', 0], ['Acide folique 5 mg', '1 fois par semaine, le dimanche', 0]], twice: true,
    labs: (n, v) => { v.crp = n < 0.6 ? 34 : 6 + v.wave * 5; v.hb -= 0.8; },
    visits: [['Suivi des articulations', 'Raideur 20 minutes le matin. Peut ouvrir un bocal.', 'Deux articulations un peu gonflées à la main droite.', 'Même traitement. Prise de sang tous les 3 mois.'], ['Contrôle du traitement', 'Bonne tolérance. Pas d\'infection.', 'Pas de gonflement aujourd\'hui.', 'Vaccins à jour. Voir le rhumatologue dans 6 mois.']],
    letter: ['Rhumatologue', 'Consultation de rhumatologie', 'courrier', 'Maladie peu active, DAS28 à 2,8. Traitement inchangé. Radiographies des mains stables.'],
  },
  psoriasis: {
    title: 'Psoriasis', icd: 'L40.0', meds: [['Calcipotriol/bétaméthasone gel', '1 application par jour en cas de poussée', 0]],
    visits: [['Psoriasis', 'Plaques aux coudes depuis un mois. Démange le soir.', 'Plaques rouges avec squames aux deux coudes, 4 cm.', 'Gel pendant 4 semaines. Crème hydratante chaque jour.']],
    letter: ['Dermatologue', 'Consultation de dermatologie', 'courrier', 'Psoriasis en plaques, limité. Traitement local suffisant. Pas d\'atteinte des articulations.'],
  },
  epilepsie: {
    title: 'Épilepsie', icd: 'G40.9', meds: [['Lévétiracétam 500 mg', '1 matin et soir', 0]],
    visits: [['Suivi de l\'épilepsie', 'Pas de crise depuis plus d\'un an. Dort bien.', 'Examen neurologique normal.', 'Ne pas arrêter le traitement. Aptitude à conduire vérifiée.']],
    letter: ['Neurologue', 'Consultation de neurologie', 'courrier', 'Pas de crise. Électroencéphalogramme sans activité anormale. Traitement inchangé.'],
  },
  sii: {
    title: 'Côlon irritable', icd: 'K58.9', meds: [['Mébévérine 135 mg', '1 avant les repas si besoin', 0]],
    visits: [['Ventre gonflé', 'Douleurs après les repas, mieux après la selle. Pas de sang.', 'Ventre souple, un peu ballonné.', 'Manger lentement. Carnet alimentaire pendant 3 semaines.']],
  },
  parkinson: {
    title: 'Maladie de Parkinson', icd: 'G20', meds: [['Lévodopa/bensérazide 100/25 mg', '1 matin, midi et soir', 0]],
    visits: [['Suivi du Parkinson', 'Tremble moins. Marche plus lente le soir. Une chute sans gravité.', 'Tremblement de repos à droite. Demi-tour en 4 pas.', 'Kinésithérapie deux fois par semaine. Tapis retirés à la maison.']],
    letter: ['Neurologue', 'Consultation de neurologie', 'courrier', 'Bonne réponse au traitement. Pas de trouble de la mémoire. Revoir dans 6 mois.'],
  },
  coeliaque: {
    title: 'Maladie cœliaque', icd: 'K90.0', panel: ['ferritin', 'folate', 'vitb12'], labs: (n, v) => { v.folate = n < 0.6 ? 2.9 : 8 + v.wave; },
    visits: [['Suivi de la maladie cœliaque', 'Mange sans gluten. Plus de diarrhée.', 'Ventre souple. Poids stable.', 'Régime à vie. Prise de sang une fois par an.']],
    letter: ['Gastro-entérologue', 'Biopsies du duodénum', 'compte_rendu', 'Atrophie des villosités, compatible avec une maladie cœliaque. Régime sans gluten conseillé.'],
  },
};

/** Visites sans rapport avec une maladie chronique : [âge min, âge max, motif, anamnèse, examen, diagnostic, traitement, température, sexe]. */
export const ACUTE = [
  [0, 95, 'Rhume et mal de gorge', 'Nez qui coule depuis 3 jours. Pas d\'essoufflement.', 'Gorge rouge, sans dépôt. Tympans normaux. Poumons clairs.', 'Infection virale des voies respiratoires', 'Repos, boire assez. Revoir si fièvre plus de 3 jours.', 37.6],
  [16, 95, 'Toux depuis 10 jours', 'Toux grasse, un peu de fièvre au début.', 'Quelques ronchi, pas de crépitant.', 'Bronchite aiguë', 'Hydratation. Pas d\'antibiotique. Revoir si essoufflement.', 37.8],
  [1, 95, 'Fièvre et courbatures', 'Début brutal hier soir. Mal partout.', 'Aspect fatigué. Auscultation normale. Nuque souple.', 'Grippe', 'Paracétamol. Repos à la maison 5 jours.', 38.9],
  [18, 80, 'Brûlures en urinant', 'Depuis 2 jours. Pas de fièvre ni de mal de dos.', 'Ventre souple. Pas de douleur des reins.', 'Cystite', 'Fosfomycine 3 g en une fois. Boire beaucoup.', 36.9, 'f'],
  [0, 12, 'Mal à l\'oreille', 'Pleure la nuit. Rhume depuis une semaine.', 'Tympan droit rouge et bombé.', 'Otite moyenne aiguë', 'Paracétamol selon le poids. Revoir dans 48 heures.', 38.4],
  [1, 12, 'Éruption sur le corps', 'Boutons qui démangent depuis hier. Des cas à l\'école.', 'Vésicules à différents stades sur le tronc.', 'Varicelle', 'Couper les ongles courts. Pas d\'école jusqu\'aux croûtes.', 38.1],
  [2, 95, 'Vomissements et diarrhée', 'Depuis la nuit. Toute la famille est malade.', 'Ventre sensible, sans défense. Pas de déshydratation.', 'Gastro-entérite', 'Boire par petites gorgées. Reprise douce de l\'alimentation.', 37.7],
  [14, 65, 'Entorse de la cheville', 'Pied tourné en jouant au football.', 'Gonflement du côté externe. Appui possible.', 'Entorse de la cheville gauche', 'Glace, attelle 10 jours, puis kinésithérapie.', 36.7],
  [20, 75, 'Douleur à l\'épaule', 'Mal en levant le bras. A repeint le plafond.', 'Douleur entre 60 et 120 degrés. Force conservée.', 'Tendinite de l\'épaule droite', 'Repos de l\'épaule. Kinésithérapie, 9 séances.', 36.6],
  [15, 95, 'Plaie à la main', 'Coupure avec un couteau ce matin.', 'Plaie nette de 2 cm. Tendons et sensibilité normaux.', 'Plaie superficielle', 'Nettoyage, 3 points. Fils à retirer dans 10 jours.', 36.6],
  [20, 70, 'Nez bouché et douleur au front', 'Depuis 8 jours. Se penche avec difficulté.', 'Douleur à la pression du sinus gauche.', 'Sinusite', 'Lavage du nez. Spray 7 jours.', 37.5],
  [18, 65, 'Certificat de sport', 'Reprend la course à pied. Pas de malaise à l\'effort.', 'Cœur et poumons normaux. Pouls régulier au repos.', 'Pas de contre-indication ce jour', 'Certificat remis. Reprise progressive.', 36.6],
  [20, 95, 'Vertiges au lever', 'La pièce tourne quelques secondes en se couchant.', 'Manœuvre positive à droite. Marche normale.', 'Vertige positionnel', 'Manœuvre faite au cabinet. Revoir si récidive.', 36.7],
  [30, 95, 'Grain de beauté à montrer', 'A changé un peu de couleur. Ne saigne pas.', 'Lésion brune de 5 mm, régulière, dans le dos.', 'Nævus sans signe suspect', 'Photo pour comparer. Contrôle dans 6 mois.', 36.6],
  [16, 60, 'Bouton de fièvre', 'Pique depuis hier au bord de la lèvre.', 'Petites vésicules groupées.', 'Herpès labial', 'Crème 5 fois par jour. Ne pas toucher.', 36.7],
  [55, 95, 'Pneumonie', 'Fièvre et frissons depuis 2 jours. Point de côté.', 'Crépitants à la base droite.', 'Pneumonie', 'Amoxicilline 1 g, 3 par jour, 7 jours. Radiographie du thorax. Prise de sang.', 38.9],
];

/** Analyses : [clé, nom, LOINC, unité, décimales, norme homme, norme femme, valeur moyenne homme et femme, variation, groupe]. */
export const ANALYSES = [
  ['hb', 'Hémoglobine', '718-7', 'g/dL', 1, [13.5, 17.5], [12, 16], [15.1, 13.6], 0.5, 'Hématologie'], ['ht', 'Hématocrite', '4544-3', '%', 1, [40, 52], [36, 47], [45, 41], 0, 'Hématologie'],
  ['rbc', 'Globules rouges', '789-8', '10⁶/µL', 2, [4.4, 5.9], [3.9, 5.2], [5, 4.5], 0, 'Hématologie'], ['mcv', 'VGM', '787-2', 'fL', 0, [80, 98], [80, 98], [89, 89], 2, 'Hématologie'],
  ['wbc', 'Globules blancs', '6690-2', '10³/µL', 1, [4, 10], [4, 10], [6.7, 6.6], 1, 'Hématologie'], ['neutro', 'Neutrophiles', '751-8', '10³/µL', 1, [1.8, 7.5], [1.8, 7.5], [3.9, 3.8], 0, 'Hématologie'],
  ['lympho', 'Lymphocytes', '731-0', '10³/µL', 1, [1, 4], [1, 4], [2, 2], 0, 'Hématologie'], ['plt', 'Plaquettes', '777-3', '10³/µL', 0, [150, 400], [150, 400], [235, 255], 25, 'Hématologie'],
  ['crp', 'CRP', '1988-5', 'mg/L', 1, [null, 5], [null, 5], [1.6, 1.8], 0.8, 'Inflammation'],
  ['glucose', 'Glycémie à jeun', '1558-6', 'mg/dL', 0, [70, 100], [70, 100], [91, 88], 5, 'Sucre'], ['hba1c', 'HbA1c', '4548-4', '%', 1, [null, 6], [null, 6], [5.4, 5.3], 0.1, 'Sucre'],
  ['creat', 'Créatinine', '2160-0', 'mg/dL', 2, [0.7, 1.2], [0.5, 1], [0.96, 0.76], 0.05, 'Reins'], ['egfr', 'eGFR', '62238-1', 'mL/min/1,73 m²', 0, [60, null], [60, null], [90, 90], 0, 'Reins'],
  ['urea', 'Urée', '3091-6', 'mg/dL', 0, [17, 48], [17, 48], [33, 30], 4, 'Reins'], ['na', 'Sodium', '2951-2', 'mmol/L', 0, [136, 145], [136, 145], [140, 140], 1.3, 'Reins'],
  ['k', 'Potassium', '2823-3', 'mmol/L', 1, [3.5, 5.1], [3.5, 5.1], [4.3, 4.2], 0.2, 'Reins'], ['uric', 'Acide urique', '3084-1', 'mg/dL', 1, [3.4, 7], [2.4, 6], [5.6, 4.4], 0.5, 'Reins'],
  ['uacr', 'Rapport albumine/créatinine', '9318-7', 'mg/g', 0, [null, 30], [null, 30], [7, 7], 2, 'Urine'],
  ['ast', 'ASAT (GOT)', '1920-8', 'U/L', 0, [null, 40], [null, 32], [24, 21], 4, 'Foie'], ['alt', 'ALAT (GPT)', '1742-6', 'U/L', 0, [null, 41], [null, 33], [26, 20], 5, 'Foie'],
  ['ggt', 'Gamma-GT', '2324-2', 'U/L', 0, [null, 60], [null, 40], [29, 20], 6, 'Foie'], ['alp', 'Phosphatases alcalines', '6768-6', 'U/L', 0, [40, 130], [35, 105], [72, 68], 9, 'Foie'],
  ['chol', 'Cholestérol total', '2093-3', 'mg/dL', 0, [null, 190], [null, 190], [190, 190], 0, 'Graisses'], ['hdl', 'Cholestérol HDL', '2085-9', 'mg/dL', 0, [40, null], [45, null], [49, 60], 4, 'Graisses'],
  ['ldl', 'Cholestérol LDL', '2089-1', 'mg/dL', 0, [null, 115], [null, 115], [103, 98], 8, 'Graisses'], ['tg', 'Triglycérides', '2571-8', 'mg/dL', 0, [null, 150], [null, 150], [112, 95], 16, 'Graisses'],
  ['tsh', 'TSH', '3016-3', 'mU/L', 2, [0.4, 4], [0.4, 4], [1.8, 1.9], 0.3, 'Thyroïde'], ['ft4', 'T4 libre', '14920-3', 'pmol/L', 1, [11, 22], [11, 22], [16, 16], 1, 'Thyroïde'],
  ['ferritin', 'Ferritine', '2276-4', 'µg/L', 0, [30, 400], [15, 150], [140, 58], 14, 'Fer et vitamines'], ['iron', 'Fer', '2498-4', 'µg/dL', 0, [60, 170], [50, 160], [100, 90], 11, 'Fer et vitamines'],
  ['vitd', 'Vitamine D (25-OH)', '62292-8', 'ng/mL', 0, [20, 60], [20, 60], [26, 25], 5, 'Fer et vitamines'], ['vitb12', 'Vitamine B12', '2132-9', 'ng/L', 0, [200, 900], [200, 900], [410, 430], 50, 'Fer et vitamines'],
  ['folate', 'Acide folique', '2284-8', 'µg/L', 1, [4, 20], [4, 20], [8.5, 9], 1, 'Fer et vitamines'],
  ['psa', 'PSA total', '2857-1', 'µg/L', 2, [null, 4], [null, 4], [1.1, 0], 0.2, 'Prostate'], ['bnp', 'NT-proBNP', '33762-6', 'ng/L', 0, [null, 125], [null, 125], [60, 70], 12, 'Cœur'],
];
/** Toujours demandées ; les autres dépendent de la maladie, de l'âge et de l'année. */
export const BASIC = ['hb', 'ht', 'rbc', 'mcv', 'wbc', 'neutro', 'lympho', 'plt', 'crp', 'glucose', 'creat', 'egfr', 'urea', 'na', 'k', 'uric', 'ast', 'alt', 'ggt', 'alp', 'chol', 'hdl', 'ldl', 'tg', 'tsh'];
