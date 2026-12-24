/**
 * Tarifs officiels de l'INAMI pour les codes qu'un médecin généraliste peut attester.
 *
 * Fichier généré par scripts/tarifs/generer.mjs : ne pas le modifier à la main.
 *
 * Montants en centimes. Une période : [début, fin, source, tarifs]. Un tarif, selon la situation
 * du patient : [honoraire, part de la mutuelle avec régime préférentiel (BIM), sans ce régime].
 * La part du patient est la différence. `null` : l'INAMI ne publie pas ce cas.
 *
 * Situations : base ; dmg (dans le cadre du DMG) ; jeuneDmg (moins de 25 ans avec DMG) ; trajet
 * (trajet de soins) ; moins7 (moins de 7 ans) ; palliatif (AR du 16/02/2009). Visites : enfant et
 * enfantDmg (moins de 10 ans, sans et avec DMG) ; dixAns (10 à 24 ans avec DMG) ; sansDmg (10 à
 * 74 ans sans DMG) ; adulte (25 à 74 ans avec DMG, ou 75 ans et malade chronique sans DMG) ;
 * fragileDmg (75 ans ou malade chronique, avec DMG).
 */
export const SOURCES = [
  { title: 'INAMI, tables de référence NomenSoft', url: 'https://www.inami.fgov.be/fr/nomenclature/tableaux-de-reference' },
  { title: 'INAMI, tarifs des médecins au 01/01/2027', url: 'https://www.inami.fgov.be/SiteCollectionDocuments/tarif_medecins_partie07_20270101.pdf' },
  { title: 'INAMI, tarifs des médecins au 01/01/2027', url: 'https://www.inami.fgov.be/SiteCollectionDocuments/tarif_medecins_partie11_20270101.pdf' },
  { title: 'INAMI, tarifs des médecins au 01/01/2027', url: 'https://www.inami.fgov.be/SiteCollectionDocuments/tarif_medecins_partie01_20270101.pdf' },
];

/** Jour où les documents ont été relevés sur le site de l'INAMI. */
export const READ_ON = '2026-12-24';

/** Dernier jour où tous les tarifs sont connus. Un code qui s'arrête avant n'existe plus. */
export const VALID_UNTIL = '2026-12-31';

export const TARIFFS = {
  101010: {
    fr: "Consultation au cabinet par un médecin généraliste sur base de droits acquis",
    nl: "Raadpleging in de spreekkamer door een huisarts op basis van verworven rechten",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1946, 1796, 1346], jeuneDmg: [1946, 1946, null], dmg: [1946, 1846, 1546] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1646, 1496, 1046], jeuneDmg: [1646, 1646, null], dmg: [1646, 1546, 1246] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1691, 1541, 1091], dmg: [1691, 1591, 1291], jeuneDmg: [1691, 1691, null] }],
    ],
  },
  101032: {
    fr: "Consultation au cabinet par un médecin généraliste",
    nl: "Raadpleging in de spreekkamer door een huisarts",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2650, 2500, 2050], trajet: [2650, 2650, 2650], jeuneDmg: [2650, 2650, null], dmg: [2650, 2550, 2250] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2350, 2200, 1750], trajet: [2350, 2350, 2350], jeuneDmg: [2350, 2350, null], dmg: [2350, 2250, 1950] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2415, 2265, 1815], dmg: [2415, 2315, 2015], jeuneDmg: [2415, 2415, null], trajet: [2415, 2415, 2415] }],
    ],
  },
  101076: {
    fr: "Consultation au cabinet par un médecin généraliste accrédité",
    nl: "Raadpleging in de spreekkamer door een geaccrediteerde huisarts",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3284, 3134, 2684], trajet: [3284, 3284, 3284], jeuneDmg: [3284, 3284, null], dmg: [3284, 3184, 2884] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3374, 3224, 2774], trajet: [3374, 3374, 3374], jeuneDmg: [3374, 3374, null], dmg: [3374, 3274, 2974] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3467, 3317, 2867], dmg: [3467, 3367, 3067], jeuneDmg: [3467, 3467, null], trajet: [3467, 3467, 3467] }],
    ],
  },
  101091: {
    fr: "Supplément de garde porté en compte pour les consultations tenues de 19 à 21h dans le cadre d’un service de garde organisé",
    nl: "Wachttoeslag aangerekend voor raadplegingen van 19 tot 21 uur die gebeuren in het kader van een georganiseerde wachtdienst",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [522, 522, 522] }],
      ['2026-01-01', '2026-12-31', 0, { base: [536, 536, 536] }],
      ['2027-01-01', '2027-12-31', 3, { base: [551, 551, 551] }],
    ],
  },
  101113: {
    fr: "Supplément de permanence porté en compte pour les consultations effectuées entre 18 et 21h réservé aux médecins inscrits auprès d’un service de garde organisé",
    nl: "Permanentietoeslag aangerekend voor raadplegingen tussen 18 en 21 uur, voorbehouden voor artsen die ingeschreven zijn in een georganiseerde wachtdienst",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [472, 472, 472] }],
      ['2026-01-01', '2026-12-31', 0, { base: [485, 485, 485] }],
      ['2027-01-01', '2027-12-31', 3, { base: [498, 498, 498] }],
    ],
  },
  101430: {
    fr: "Augmentation des honoraires pour la gestion du dossier médical global pour les bénéficiaires avec le statut de malade chronique dans la tranche d'âge 30-85 ans dans les maisons médicales: ouverture ou prolongation du dossier médical global",
    nl: "Verhoging van het honorarium voor het beheer van het globaal medisch dossier voor patiënten met het statuut chronisch zieke die tot de leeftijdscategorie 30-85 jaar behoren in medische huizen: opening of verlenging van het globaal medisch dossier",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3149, 3149, 3149] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3235, 3235, 3235] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3324, 3324, 3324] }],
    ],
  },
  101496: {
    fr: "Honoraires de gestion du dossier médical global durant l’année d’ouverture",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende het openingsjaar",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3779, 3779, 3779] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3882, 3882, 3882] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3989, 3989, 3989] }],
    ],
  },
  101511: {
    fr: "Honoraires de gestion du dossier médical global durant l’année d’ouverture pour un bénéficiaire de 30 à 84 ans inclus ayant le statut affection chronique",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende het openingsjaar voor een rechthebbende van 30 tot en met 84 jaar met statuut chronische aandoening",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [6928, 6928, 6928] }],
      ['2026-01-01', '2026-12-31', 0, { base: [7117, 7117, 7117] }],
      ['2027-01-01', '2027-12-31', 3, { base: [7313, 7313, 7313] }],
    ],
  },
  101533: {
    fr: "Honoraires de gestion du dossier médical global durant une année de prolongation (avec ou sans contact)",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende een verlengingsjaar (met of zonder contact)",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3779, 3779, 3779] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3882, 3882, 3882] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3989, 3989, 3989] }],
    ],
  },
  101555: {
    fr: "Honoraires de gestion du dossier médical global durant une année de prolongation pour un bénéficiaire de 30 à 84 ans inclus ayant le statut affection chronique (avec ou sans contact)",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende een verlengingsjaar voor een rechthebbende van 30 tot en met 84 jaar met statuut chronische aandoening (met of zonder contact)",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [6928, 6928, 6928] }],
      ['2026-01-01', '2026-12-31', 0, { base: [7117, 7117, 7117] }],
      ['2027-01-01', '2027-12-31', 3, { base: [7313, 7313, 7313] }],
    ],
  },
  101673: {
    fr: "Consultation vidéo par un médecin généraliste",
    nl: "Videoraadpleging door een huisarts",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2684, 2584, 2284] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2757, 2657, 2357] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2833, 2733, 2433] }],
    ],
  },
  101710: {
    fr: "Consultation vidéo par un médecin généraliste sur base de droits acquis ou par un titulaire d'un diplôme de médecin",
    nl: "Videoraadpleging door een huisarts op basis van verworven rechten of een houder van het artsendiploma",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1656, 1556, 1306] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1701, 1601, 1351] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1748, 1648, 1398] }],
    ],
  },
  101732: {
    fr: "Consultation téléphonique par un médecin",
    nl: "Telefonische raadpleging door een arts",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-02-14', 0, { base: [1193, 1093, 993] }],
      ['2025-02-15', '2026-12-31', 0, { base: [0, 0, 0] }],
      ['2027-01-01', '2027-12-31', 3, { base: [0, 0, 0] }],
    ],
  },
  102410: {
    fr: "Majoration d'une consultation au cabinet par un médecin généraliste (101032, 101076) si la consultation est effectuée un samedi, un dimanche ou un jour férié entre 8 heures et 21 heures",
    nl: "Toeslag voor een raadpleging in de spreekkamer door een huisarts (101032, 101076) als de raadpleging op een zaterdag, een zondag of een feestdag tussen 8 en 21 uur wordt gehouden",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1575, 1575, 1575] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1618, 1618, 1618] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1662, 1662, 1662] }],
    ],
  },
  102432: {
    fr: "Majoration d'une consultation au cabinet par un médecin généraliste (101032, 101076) si la consultation est effectuée entre 21 heures et 8 heures",
    nl: "Toeslag voor een raadpleging in de spreekkamer door een huisarts (101032, 101076) als de raadpleging tussen 21 uur en 8 uur wordt gehouden",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3150, 3150, 3150] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3235, 3235, 3235] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3325, 3325, 3325] }],
    ],
  },
  102454: {
    fr: "Majoration d'une consultation au cabinet par un médecin généraliste sur base de droits acquis (101010) si la consultation est effectuée un samedi, un dimanche ou un jour férié entre 8 heures et 21 heures",
    nl: "Toeslag voor een raadpleging in de spreekkamer door een huisarts op basis van verworven rechten (101010) als de raadpleging op een zaterdag, een zondag of een feestdag tussen 8 en 21 uur wordt gehouden",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1373, 1373, 1373] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1410, 1410, 1410] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1449, 1449, 1449] }],
    ],
  },
  102476: {
    fr: "Majoration d'une consultation au cabinet par un médecin généraliste sur base de droits acquis (101010) si la consultation est effectuée entre 21 heures et 8 heures",
    nl: "Toeslag voor een raadpleging in de spreekkamer door een huisarts op basis van verworven rechten (101010) als de raadpleging tussen 21 en 8 uur wordt gehouden",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2605, 2605, 2605] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2676, 2676, 2676] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2750, 2750, 2750] }],
    ],
  },
  103095: {
    fr: "Supplément pour une consultation (101032, 101076) ou une visite (103132, 103412, 103434, 106610) inhabituelle du médecin généraliste",
    nl: "Supplement voor een ongewone raadpleging (101032, 101076) of een ongewoon bezoek (103132, 103412, 103434, 106610) van de huisarts",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2572, 2572, 2572] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2642, 2642, 2642] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2715, 2715, 2715] }],
    ],
  },
  103110: {
    fr: "Visite par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek door een huisarts op basis van verworven rechten",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [3860, 3860, 3060], sansDmg: [3860, 3487, 2409], fragileDmg: [3860, 3599, 2915], enfant: [3860, 3660, 3060], palliatif: [3860, 3860, 3860], adulte: [3860, 3487, 2509], dixAns: [3860, 3860, 2509] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [3965, 3965, 3165], sansDmg: [3965, 3582, 2478], fragileDmg: [3965, 3697, 2995], enfant: [3965, 3765, 3165], palliatif: [3965, 3965, 3965], adulte: [3965, 3582, 2578], dixAns: [3965, 3965, 2578] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [4076, 3682, 2650], sansDmg: [4076, 3682, 2550], fragileDmg: [4076, 3801, 3078], enfant: [4076, 3876, 3276], enfantDmg: [4076, 4076, 3276], dixAns: [4076, 4076, 2650], palliatif: [4076, 4076, 4076] }],
    ],
  },
  103132: {
    fr: "Visite par le médecin généraliste",
    nl: "Bezoek door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [4728, 4728, 3928], sansDmg: [4728, 4361, 2974], fragileDmg: [4728, 4472, 3571], enfant: [4728, 4528, 3928], palliatif: [4728, 4728, 4728], adulte: [4728, 4361, 3074], dixAns: [4728, 4728, 3074] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [4856, 4856, 4056], sansDmg: [4856, 4479, 3057], fragileDmg: [4856, 4593, 3667], enfant: [4856, 4656, 4056], palliatif: [4856, 4856, 4856], adulte: [4856, 4479, 3157], dixAns: [4856, 4856, 3157] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [4990, 4603, 3244], sansDmg: [4990, 4603, 3144], fragileDmg: [4990, 4720, 3768], enfant: [4990, 4790, 4190], enfantDmg: [4990, 4990, 4190], dixAns: [4990, 4990, 3244], palliatif: [4990, 4990, 4990] }],
    ],
  },
  103213: {
    fr: "Visite à l'occasion d'un même déplacement pour deux bénéficiaires par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek door een huisarts op basis van verworven rechten, naar aanleiding van eenzelfde reis voor twee rechthebbenden",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [2730, 2730, 1930], sansDmg: [2730, 2440, 1675], fragileDmg: [2730, 2527, 2062], enfant: [2730, 2530, 1930], palliatif: [2730, 2730, 2730], adulte: [2730, 2440, 1775], dixAns: [2730, 2730, 1775] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [2805, 2805, 2005], sansDmg: [2805, 2507, 1724], fragileDmg: [2805, 2597, 2119], enfant: [2805, 2605, 2005], palliatif: [2805, 2805, 2805], adulte: [2805, 2507, 1824], dixAns: [2805, 2805, 1824] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [2881, 2575, 1873], sansDmg: [2881, 2575, 1773], fragileDmg: [2881, 2667, 2176], enfant: [2881, 2681, 2081], enfantDmg: [2881, 2881, 2081], dixAns: [2881, 2881, 1873], palliatif: [2881, 2881, 2881] }],
    ],
  },
  103235: {
    fr: "Visite à l'occasion d'un même déplacement pour plus de deux bénéficiaires par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek door een huisarts op basis van verworven rechten, naar aanleiding van eenzelfde reis voor meer dan twee rechthebbenden",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [2601, 2601, 1801], sansDmg: [2601, 2355, 1591], fragileDmg: [2601, 2429, 1964], enfant: [2601, 2401, 1801], palliatif: [2601, 2601, 2601], adulte: [2601, 2355, 1691], dixAns: [2601, 2601, 1691] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [2673, 2673, 1873], sansDmg: [2673, 2420, 1638], fragileDmg: [2673, 2496, 2019], enfant: [2673, 2473, 1873], palliatif: [2673, 2673, 2673], adulte: [2673, 2420, 1738], dixAns: [2673, 2673, 1738] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [2746, 2486, 1785], sansDmg: [2746, 2486, 1685], fragileDmg: [2746, 2564, 2074], enfant: [2746, 2546, 1946], enfantDmg: [2746, 2746, 1946], dixAns: [2746, 2746, 1785], palliatif: [2746, 2746, 2746] }],
    ],
  },
  103412: {
    fr: "Visite à l'occasion d'un même déplacement pour deux bénéficiaires par le médecin généraliste",
    nl: "Bezoek naar aanleiding van eenzelfde reis voor twee rechthebbenden door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [3781, 3781, 2981], sansDmg: [3781, 3490, 2358], fragileDmg: [3781, 3578, 2855], enfant: [3781, 3581, 2981], palliatif: [3781, 3781, 3781], adulte: [3781, 3490, 2458], dixAns: [3781, 3781, 2458] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [3885, 3885, 3085], sansDmg: [3885, 3586, 2426], fragileDmg: [3885, 3676, 2934], enfant: [3885, 3685, 3085], palliatif: [3885, 3885, 3885], adulte: [3885, 3586, 2526], dixAns: [3885, 3885, 2526] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [3992, 3685, 2595], sansDmg: [3992, 3685, 2495], fragileDmg: [3992, 3778, 3015], enfant: [3992, 3792, 3192], enfantDmg: [3992, 3992, 3192], dixAns: [3992, 3992, 2595], palliatif: [3992, 3992, 3992] }],
    ],
  },
  103434: {
    fr: "Visite à l'occasion d'un même déplacement pour plus de deux bénéficiaires par le médecin généraliste",
    nl: "Bezoek naar aanleiding van eenzelfde reis voor meer dan twee rechthebbenden door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [3546, 3546, 2746], sansDmg: [3546, 3298, 2205], fragileDmg: [3546, 3373, 2678], enfant: [3546, 3346, 2746], palliatif: [3546, 3546, 3546], adulte: [3546, 3298, 2305], dixAns: [3546, 3546, 2305] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [3642, 3642, 2842], sansDmg: [3642, 3387, 2268], fragileDmg: [3642, 3464, 2751], enfant: [3642, 3442, 2842], palliatif: [3642, 3642, 3642], adulte: [3642, 3387, 2368], dixAns: [3642, 3642, 2368] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [3742, 3480, 2433], sansDmg: [3742, 3480, 2333], fragileDmg: [3742, 3559, 2826], enfant: [3742, 3542, 2942], enfantDmg: [3742, 3742, 2942], dixAns: [3742, 3742, 2433], palliatif: [3742, 3742, 3742] }],
    ],
  },
  103692: {
    fr: "Rédaction et suivi de l’Advance Care Planning (ACP) chez des patients qui ont été identifiés palliatifs suivant l’échelle d’identification du patient palliatif (PICT)",
    nl: "Opstellen en opvolgen van de Advance Care Planning (ACP) bij patiënten die als palliatief werden geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt (PICT)",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [10737, 10737, 10737] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11029, 11029, 11029] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11333, 11333, 11333] }],
    ],
  },
  104215: {
    fr: "Visite effectuée entre 18 heures et 21 heures par le médecin généraliste",
    nl: "Bezoek afgelegd tussen 18 en 21 uur door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [6287, 6287, 5078], sansDmg: [6287, 5710, 4148], enfant: [6287, 6017, 5078], palliatif: [6287, 6287, 6287], adulte: [6287, 5710, 4248], dixAns: [6287, 6287, 4248] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [6459, 6459, 5238], sansDmg: [6459, 5866, 4264], enfant: [6459, 6187, 5238], palliatif: [6459, 6459, 6459], adulte: [6459, 5866, 4364], dixAns: [6459, 6459, 4364] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [6637, 6028, 4484], sansDmg: [6637, 6028, 4384], enfant: [6637, 6363, 5405], enfantDmg: [6637, 6637, 5405], dixAns: [6637, 6637, 4484], palliatif: [6637, 6637, 6637] }],
    ],
  },
  104230: {
    fr: "Visite effectuée entre 21 heures et 8 heures par le médecin généraliste",
    nl: "Bezoek afgelegd tussen 21 en 8 uur door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [10873, 10873, 8067], sansDmg: [10873, 10014, 7122], enfant: [10873, 10462, 8067], palliatif: [10873, 10873, 10873], adulte: [10873, 10014, 7222], dixAns: [10873, 10873, 7222] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [11169, 11169, 8308], sansDmg: [11169, 10287, 7319], enfant: [11169, 10752, 8308], palliatif: [11169, 11169, 11169], adulte: [11169, 10287, 7419], dixAns: [11169, 11169, 7419] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [11477, 10571, 7624], sansDmg: [11477, 10571, 7524], enfant: [11477, 11054, 8559], enfantDmg: [11477, 11477, 8559], dixAns: [11477, 11477, 7624], palliatif: [11477, 11477, 11477] }],
    ],
  },
  104252: {
    fr: "Visite effectuée un samedi, un dimanche ou un jour férié, entre 8 heures et 21 heures, par le médecin généraliste",
    nl: "Bezoek afgelegd op een zaterdag, een zondag of een feestdag, tussen 8 en 21 uur, door de huisarts",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [7092, 7092, 5631], sansDmg: [7092, 6480, 4681], enfant: [7092, 6789, 5631], palliatif: [7092, 7092, 7092], adulte: [7092, 6480, 4781], dixAns: [7092, 7092, 4781] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [7284, 7284, 5805], sansDmg: [7284, 6655, 4810], enfant: [7284, 6978, 5805], palliatif: [7284, 7284, 7284], adulte: [7284, 6655, 4910], dixAns: [7284, 7284, 4910] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [7486, 6840, 5046], sansDmg: [7486, 6840, 4946], enfant: [7486, 7177, 5989], enfantDmg: [7486, 7486, 5989], dixAns: [7486, 7486, 5046], palliatif: [7486, 7486, 7486] }],
    ],
  },
  104296: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par un médecin généraliste (103412, 103434) si la visite est effectuée un samedi, un dimanche ou un jour férié entre 8 et 21 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door een huisarts (103412, 103434) wanneer het bezoek op een zaterdag, een zondag of een feestdag tussen 8 en 21 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2364, 2261, 1703], palliatif: [2364, 2364, 2364], jeuneDmg: [2364, 2364, 1703] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2428, 2322, 1749], palliatif: [2428, 2428, 2428], jeuneDmg: [2428, 2428, 1749] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2495, 2386, 1798], jeuneDmg: [2495, 2495, 1798], palliatif: [2495, 2495, 2495] }],
    ],
  },
  104311: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par un médecin généraliste (103412, 103434) si la visite est effectuée entre 21 heures et 8 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door een huisarts (103412, 103434) wanneer het bezoek tussen 21 en 8 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [6145, 5934, 4139], palliatif: [6145, 6145, 6145], jeuneDmg: [6145, 6145, 4139] }],
      ['2026-01-01', '2026-12-31', 0, { base: [6313, 6096, 4252], palliatif: [6313, 6313, 6313], jeuneDmg: [6313, 6313, 4252] }],
      ['2027-01-01', '2027-12-31', 3, { base: [6487, 6264, 4369], jeuneDmg: [6487, 6487, 4369], palliatif: [6487, 6487, 6487] }],
    ],
  },
  104333: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par un médecin généraliste (103412, 103434) si la visite est effectuée entre 18 et 21 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door een huisarts (103412, 103434) wanneer het bezoek tussen 18 en 21 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1559, 1489, 1150], palliatif: [1559, 1559, 1559], jeuneDmg: [1559, 1559, 1150] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1602, 1530, 1181], palliatif: [1602, 1602, 1602], jeuneDmg: [1602, 1602, 1181] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1646, 1572, 1214], jeuneDmg: [1646, 1646, 1214], palliatif: [1646, 1646, 1646] }],
    ],
  },
  104510: {
    fr: "Visite effectuée entre 18 heures et 21 heures par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek afgelegd tussen 18 en 21 uur door een huisarts op basis van verworven rechten",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [4404, 4404, 3294], sansDmg: [4404, 3813, 2895], enfant: [4404, 4117, 3294], palliatif: [4404, 4404, 4404], adulte: [4404, 3813, 2995], dixAns: [4404, 4404, 2995] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [4524, 4524, 3406], sansDmg: [4524, 3917, 2977], enfant: [4524, 4234, 3406], palliatif: [4524, 4524, 4524], adulte: [4524, 3917, 3077], dixAns: [4524, 4524, 3077] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [4649, 4025, 3162], sansDmg: [4649, 4025, 3062], enfant: [4649, 4357, 3522], enfantDmg: [4649, 4649, 3522], dixAns: [4649, 4649, 3162], palliatif: [4649, 4649, 4649] }],
    ],
  },
  104532: {
    fr: "Visite effectuée entre 21 heures et 8 heures par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek afgelegd tussen 21 en 8 uur door een huisarts op basis van verworven rechten",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [6763, 6335, 5165], sansDmg: [6763, 5944, 4421], enfant: [6763, 6335, 5165], palliatif: [6763, 6763, 6763], adulte: [6763, 5944, 4521], dixAns: [6763, 5944, 4521] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [6947, 6513, 5327], sansDmg: [6947, 6106, 4544], enfant: [6947, 6513, 5327], palliatif: [6947, 6947, 6947], adulte: [6947, 6106, 4644], dixAns: [6947, 6106, 4644] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [7140, 6276, 4773], sansDmg: [7140, 6276, 4673], enfantDmg: [7140, 6699, 5497], enfant: [7140, 6699, 5497], dixAns: [7140, 6276, 4773], palliatif: [7140, 7140, 7140] }],
    ],
  },
  104554: {
    fr: "Visite effectuée un samedi, un dimanche ou un jour férié entre 8 heures et 21 heures par un médecin généraliste sur base de droits acquis",
    nl: "Bezoek afgelegd op een zaterdag, een zondag of een feestdag tussen 8 en 21 uur door een huisarts op basis van verworven rechten",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { enfantDmg: [4729, 4424, 3561], sansDmg: [4729, 4096, 3104], enfant: [4729, 4424, 3561], palliatif: [4729, 4729, 4729], adulte: [4729, 4096, 3204], dixAns: [4729, 4096, 3204] }],
      ['2026-01-01', '2026-12-31', 0, { enfantDmg: [4858, 4550, 3680], sansDmg: [4858, 4208, 3191], enfant: [4858, 4550, 3680], palliatif: [4858, 4858, 4858], adulte: [4858, 4208, 3291], dixAns: [4858, 4208, 3291] }],
      ['2027-01-01', '2027-12-31', 3, { adulte: [4993, 4325, 3383], sansDmg: [4993, 4325, 3283], enfantDmg: [4993, 4682, 3804], enfant: [4993, 4682, 3804], dixAns: [4993, 4325, 3383], palliatif: [4993, 4993, 4993] }],
    ],
  },
  104591: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par un médecin généraliste sur base de droits acquis (103213, 103235) si la visite est effectuée un samedi, un dimanche ou un jour férié entre 8 heures et 21 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door een huisarts op basis van verworven rechten (103213, 103235) wanneer het bezoek op een zaterdag, een zondag of een feestdag tussen 8 en 21 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1373, 1268, 1005], palliatif: [1373, 1373, 1373], jeuneDmg: [1373, 1373, 1005] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1410, 1302, 1032], palliatif: [1410, 1410, 1410], jeuneDmg: [1410, 1410, 1032] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1449, 1338, 1060], jeuneDmg: [1449, 1449, 1060], palliatif: [1449, 1449, 1449] }],
    ],
  },
  104613: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par le médecin généraliste sur base de droits acquis (103213, 103235) si la visite est effectuée entre 21 heures et 8 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door de huisarts op basis van verworven rechten (103213, 103235) wanneer het bezoek tussen 21 en 8 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2605, 2377, 1807], palliatif: [2605, 2605, 2605], jeuneDmg: [2605, 2605, 1807] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2676, 2442, 1856], palliatif: [2676, 2676, 2676], jeuneDmg: [2676, 2676, 1856] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2750, 2509, 1907], jeuneDmg: [2750, 2750, 1907], palliatif: [2750, 2750, 2750] }],
    ],
  },
  104635: {
    fr: "Majoration d’une visite à l’occasion d’un même déplacement pour plusieurs patients par le médecin généraliste sur base de droits acquis (103213, 103235) si la visite est effectuée entre 18 heures et 21 heures",
    nl: "Toeslag voor een bezoek naar aanleiding van eenzelfde reis voor meerdere patiënten door de huisarts op basis van verworven rechten (103213, 103235) wanneer het bezoek tussen 18 en 21 uur wordt afgelegd",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1210, 1123, 900], palliatif: [1210, 1210, 1210], jeuneDmg: [1210, 1210, 900] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1243, 1153, 925], palliatif: [1243, 1243, 1243], jeuneDmg: [1243, 1243, 925] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1277, 1185, 950], jeuneDmg: [1277, 1277, 950], palliatif: [1277, 1277, 1277] }],
    ],
  },
  106610: {
    fr: "Visite par un médecin généraliste chez un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS), par bénéficiaire",
    nl: "Bezoek door een huisarts aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS), per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4728, 4485, 3570], palliatif: [4728, 4728, 4728] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4856, 4606, 3667], palliatif: [4856, 4856, 4856] }],
      ['2027-01-01', '2027-12-31', 3, { base: [4990, 4733, 3768], palliatif: [4990, 4990, 4990] }],
    ],
  },
  106632: {
    fr: "Majoration d’une visite par un médecin généraliste à un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106610) si la visite est effectuée entre 18 heures et 21 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts aan een rechthebbende verblijvend in eenwoonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106610), wanneer het bezoek tussen 18 en 21 uur wordt afgelegd, per rechthebbende.",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1559, 1258, 679], palliatif: [1559, 1559, 1559] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1601, 1292, 697], palliatif: [1601, 1601, 1601] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1645, 1327, 716], palliatif: [1645, 1645, 1645] }],
    ],
  },
  106654: {
    fr: "Majoration d’une visite par un médecin généraliste à un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106610) si la visite est effectuée entre 21 heures et 8 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts aan een rechthebbende verblijvend in eenwoonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106610), wanneer het bezoek tussen 21 en 8 uur wordt afgelegd, per rechthebbende.",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [6145, 5577, 3657], palliatif: [6145, 6145, 6145] }],
      ['2026-01-01', '2026-12-31', 0, { base: [6312, 5729, 3756], palliatif: [6312, 6312, 6312] }],
      ['2027-01-01', '2027-12-31', 3, { base: [6486, 5887, 3860], palliatif: [6486, 6486, 6486] }],
    ],
  },
  106676: {
    fr: "Majoration d’une visite par un médecin généraliste à un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106610) si la visite est effectuée un samedi, un dimanche ou un jour férié, entre 8 heures et 21 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106610), wanneer het bezoek op een zaterdag, een zondag of op een feestdag, tussen 8 en 21 uur wordt afgelegd, per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2364, 2030, 1211], palliatif: [2364, 2364, 2364] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2428, 2085, 1244], palliatif: [2428, 2428, 2428] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2495, 2143, 1278], palliatif: [2495, 2495, 2495] }],
    ],
  },
  106691: {
    fr: "Visite par un médecin généraliste sur base de droits acquis chez un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS), par bénéficiaire",
    nl: "Bezoek door een huisarts op basis van verworven rechten aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS), per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3860, 3614, 2915], palliatif: [3860, 3860, 3860] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3965, 3712, 2994], palliatif: [3965, 3965, 3965] }],
      ['2027-01-01', '2027-12-31', 3, { base: [4076, 3816, 3078], palliatif: [4076, 4076, 4076] }],
    ],
  },
  106713: {
    fr: "Majoration d’une visite par un médecin généraliste sur base de droits acquis à un bénéficiaire résidant dans unwoonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106691) si la visite est effectuée entre 18 heures et 21 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts op basis van verworven rechten, aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106691), wanneer het bezoek tussen 18 en 21 uur wordt afgelegd, per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [542, 230, 79], palliatif: [542, 542, 542] }],
      ['2026-01-01', '2026-12-31', 0, { base: [557, 237, 81], palliatif: [557, 557, 557] }],
      ['2027-01-01', '2027-12-31', 3, { base: [572, 243, 83], palliatif: [572, 572, 572] }],
    ],
  },
  106735: {
    fr: "Majoration d’une visite par un médecin généraliste sur base de droits acquis à un bénéficiaire résidant dans unwoonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106691) si la visite est effectuée entre 21 heures et 8 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts op basis van verworven rechten, aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106691), wanneer het bezoek tussen 21 en 8 uur wordt afgelegd, per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2902, 2376, 1605], palliatif: [2902, 2902, 2902] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2980, 2440, 1648], palliatif: [2980, 2980, 2980] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3063, 2508, 1694], palliatif: [3063, 3063, 3063] }],
    ],
  },
  106750: {
    fr: "Majoration d’une visite par un médecin généraliste sur base de droits acquis à un bénéficiaire résidant dans un woonzorgcentrum (WZC), une maison de repos (MRPA), une maison de repos et de soins (MRS) ou un Wohn- und Pflegezentrum für Senioren (WPZS) (106691) si la visite est effectuée un samedi, un dimanche ou un jour férié, entre 8 heures et 21 heures, par bénéficiaire",
    nl: "Toeslag voor een bezoek door een huisarts op basis van verworven rechten, aan een rechthebbende verblijvend in een woonzorgcentrum (WZC), een maison de repos (MRPA), een maison de repos et de soins (MRS) of een Wohn- und Pflegezentrum für Senioren (WPZS) (106691), wanneer het bezoek op een zaterdag, een zondag of op een feestdag, tussen 8 en 21 uur wordt afgelegd, per rechthebbende",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [868, 517, 290], palliatif: [868, 868, 868] }],
      ['2026-01-01', '2026-12-31', 0, { base: [892, 531, 298], palliatif: [892, 892, 892] }],
      ['2027-01-01', '2027-12-31', 3, { base: [916, 545, 306], palliatif: [916, 916, 916] }],
    ],
  },
  107015: {
    fr: "Honoraires forfaitaires payables au médecin généraliste pour la première année d’un trajet de soins conclu avec un bénéficiaire atteint de diabète sucré de type 2",
    nl: "Forfaitair honorarium betaalbaar aan de huisarts voor het eerste jaar van een zorgtraject-contract gesloten met een rechthebbende met een diabetes mellitus type 2",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [11157, 11157, 11157] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11461, 11461, 11461] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11777, 11777, 11777] }],
    ],
  },
  107052: {
    fr: "Honoraires forfaitaires payables au médecin généraliste pour les deuxième, troisième et quatrième années d’un trajet de soins conclu avec un bénéficiaire atteint de diabète sucré de type 2",
    nl: "Forfaitair honorarium betaalbaar aan de huisarts voor het tweede, derde en vierde jaar van een zorgtraject-contract gesloten met een rechthebbende met een diabetes mellitus type 2",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [11157, 11157, 11157] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11461, 11461, 11461] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11777, 11777, 11777] }],
    ],
  },
  107096: {
    fr: "Honoraires forfaitaires payables au médecin généraliste pour la première année d’un trajet de soins conclu avec un bénéficiaire atteint d’une insuffisance rénale chronique",
    nl: "Forfaitair honorarium betaalbaar aan de huisarts voor het eerste jaar van een zorgtraject-contract gesloten met een rechthebbende met een chronische nierinsufficiëntie",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [11157, 11157, 11157] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11461, 11461, 11461] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11777, 11777, 11777] }],
    ],
  },
  107133: {
    fr: "Honoraires forfaitaires payables au médecin généraliste pour les deuxième, troisième et quatrième années d’un trajet de soins conclu avec un bénéficiaire atteint d’une insuffisance rénale chronique",
    nl: "Forfaitair honorarium betaalbaar aan de huisarts voor het tweede, derde en vierde jaar van een zorgtraject-contract gesloten met een rechthebbende met een chronische nierinsufficiëntie",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [11157, 11157, 11157] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11461, 11461, 11461] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11777, 11777, 11777] }],
    ],
  },
  107192: {
    fr: "Mise en route de l'hospitalisation à domicile : honoraires forfaitaires pour les (cabinets des) médecins généralistes détenteurs du DMG à facturer en tiers-payant",
    nl: "Initiëren thuishospitalisatie: forfaitair honorarium voor GMD-houdende huisartsen(praktijk) te factureren via derdebetalersregeling",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4729, 4729, 4729] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4858, 4858, 4858] }],
    ],
  },
  107214: {
    fr: "Honoraires forfaitaires pour appel à l’expertise du (cabinet du) médecin généraliste détenteur du DMG par un médecin spécialiste à facturer en tiers-payant",
    nl: "Forfaitair honorarium GMD-houdende huisarts(enpraktijk) bij inroepen van zijn/haar expertise door een arts-specialist te factureren via derdebetalersregeling",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4729, 4729, 4729] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4858, 4858, 4858] }],
    ],
  },
  107251: {
    fr: "Réalisation d'une euthanasie",
    nl: "Uitvoeren van een euthanasie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-11-01', '2025-12-31', 0, { base: [18024, 18024, 18024] }],
      ['2026-01-01', '2026-12-31', 0, { base: [18514, 18514, 18514] }],
      ['2027-01-01', '2027-12-31', 1, { base: [19025, 19025, 19025] }],
    ],
  },
  107435: {
    fr: "Consultation au cabinet par un médecin généraliste accrédité (New Deal)",
    nl: "Raadpleging in de spreekkamer door een geaccrediteerde huisarts (New Deal)",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { trajet: [1748, 1748, 1748], jeuneDmg: [1748, 1748, null], base: [1748, 1648, 1348] }],
      ['2026-01-01', '2026-10-31', 0, { trajet: [1795, 1795, 1795], jeuneDmg: [1795, 1795, null], base: [1795, 1695, 1395] }],
      ['2026-11-01', '2026-12-31', 0, { base: [1795, 1695, 1395], trajet: [1795, 1795, 1795], jeuneDmg: [1795, 1795, null] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1845, 1745, 1445], jeuneDmg: [1845, 1845, null], trajet: [1845, 1845, 1845] }],
    ],
  },
  107450: {
    fr: "Supplément pour une consultation ou une visite inhabituelle du médecin généraliste (New Deal)",
    nl: "Supplement voor een ongewone raadpleging of een ongewoon bezoek van de huisarts (New Deal)",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1960, 1960, 1960] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2013, 2013, 2013] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2069, 2069, 2069] }],
    ],
  },
  107472: {
    fr: "Vidéo-consultation par un médecin généraliste (New Deal)",
    nl: "Videoraadpleging door een huisarts (New Deal)",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1583, 1483, 1183] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1626, 1526, 1226] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1671, 1571, 1271] }],
    ],
  },
  107494: {
    fr: "Visite à domicile par le médecin généraliste (New Deal)",
    nl: "Huisbezoek door de huisarts (New Deal)",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { palliatif: [3063, 3063, 3063], jeuneDmg: [3063, 3063, null], base: [3063, 2863, 2263] }],
      ['2026-01-01', '2026-10-31', 0, { palliatif: [3146, 3146, 3146], jeuneDmg: [3146, 3146, null], base: [3146, 2946, 2346] }],
      ['2026-11-01', '2026-12-31', 0, { base: [3146, 2946, 2346], palliatif: [3146, 3146, 3146], jeuneDmg: [3146, 3146, null] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3233, 3033, 2433], jeuneDmg: [3233, 3233, null], palliatif: [3233, 3233, 3233] }],
    ],
  },
  107516: {
    fr: "Visite à l’occasion d’un même déplacement pour deux bénéficiaires (New Deal)",
    nl: "Bezoek naar aanleiding van eenzelfde reis voor twee rechthebbenden (New Deal)",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { palliatif: [2449, 2449, 2449], jeuneDmg: [2449, 2449, null], base: [2449, 2249, 1649] }],
      ['2026-01-01', '2026-10-31', 0, { palliatif: [2516, 2516, 2516], jeuneDmg: [2516, 2516, null], base: [2516, 2316, 1716] }],
      ['2026-11-01', '2026-12-31', 0, { base: [2516, 2316, 1716], palliatif: [2516, 2516, 2516], jeuneDmg: [2516, 2516, null] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2585, 2385, 1785], jeuneDmg: [2585, 2585, null], palliatif: [2585, 2585, 2585] }],
    ],
  },
  107531: {
    fr: "Visite à l’occasion d’un même déplacement pour plus de deux bénéficiaires (New Deal)",
    nl: "Bezoek naar aanleiding van eenzelfde reis voor meer dan twee rechthebbenden (New Deal)",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { palliatif: [2297, 2297, 2297], jeuneDmg: [2297, 2297, null], base: [2297, 2097, 1497] }],
      ['2026-01-01', '2026-10-31', 0, { palliatif: [2359, 2359, 2359], jeuneDmg: [2359, 2359, null], base: [2359, 2159, 1559] }],
      ['2026-11-01', '2026-12-31', 0, { base: [2359, 2159, 1559], palliatif: [2359, 2359, 2359], jeuneDmg: [2359, 2359, null] }],
      ['2027-01-01', '2027-12-31', 3, { base: [2424, 2224, 1624], jeuneDmg: [2424, 2424, null], palliatif: [2424, 2424, 2424] }],
    ],
  },
  107553: {
    fr: "Visite par un médecin généraliste chez un bénéficiaire résidant dans un centre d’hébergement et de soins ou dans une maison de repos, par bénéficiaire (New Deal)",
    nl: "Bezoek door een huisarts aan een rechthebbende verblijvend in een woonzorgcentrum of rusthuis, per rechthebbende (New Deal)",
    category: 'VISITE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { palliatif: [3063, 3063, 3063], base: [3063, 2863, 2263] }],
      ['2026-01-01', '2026-10-31', 0, { palliatif: [3146, 3146, 3146], base: [3146, 2946, 2346] }],
      ['2026-11-01', '2026-12-31', 0, { base: [3146, 2946, 2346], palliatif: [3146, 3146, 3146] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3233, 3033, 2433], palliatif: [3233, 3233, 3233] }],
    ],
  },
  107634: {
    fr: "Honoraires de gestion du dossier médical global durant l’année d’ouverture pour un bénéficiaire de 0 à 29 ans inclus et à partir de 85 ans inclus ayant le statut affection chronique",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende het openingsjaar voor een rechthebbende van 0 tot en met 29 jaar of vanaf 85 jaar met statuut chronische aandoening",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4566, 4566, 4566] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4691, 4691, 4691] }],
      ['2027-01-01', '2027-12-31', 3, { base: [4820, 4820, 4820] }],
    ],
  },
  107656: {
    fr: "Honoraires de gestion du dossier médical global durant une année de prolongation pour un bénéficiaire de 0 à 29 ans inclus et à partir de 85 ans ayant le statut affection chronique (avec ou sans contact)",
    nl: "Honorarium voor het beheer van het globaal medisch dossier gedurende een verlengingsjaar voor een rechthebbende van 0 tot en met 29 jaar of vanaf 85 jaar met statuut chronische aandoening (met of zonder contact)",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4566, 4566, 4566] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4691, 4691, 4691] }],
      ['2027-01-01', '2027-12-31', 3, { base: [4820, 4820, 4820] }],
    ],
  },
  107671: {
    fr: "Augmentation des honoraires pour la gestion du dossier médical global pour les bénéficiaires avec le statut de malade chronique dans la tranche d'âge de 0 à 29 ans inclus et à partir de 85 ans dans les maisons médicales: ouverture ou prolongation du dossier médical global",
    nl: "Verhoging van het honorarium voor het beheer van het globaal medisch dossier voor patiënten met het statuut chronisch zieke die tot de leeftijdscategorie van 0 tot en met 29 jaar of vanaf 85 jaar behoren in medische huizen: opening of verlenging van het globaal medisch dossier",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [787, 787, 787] }],
      ['2026-01-01', '2026-12-31', 0, { base: [809, 809, 809] }],
      ['2027-01-01', '2027-12-31', 3, { base: [831, 831, 831] }],
    ],
  },
  107693: {
    fr: "Premiers honoraires de soutien pour les médecins généralistes pour des soins palliatifs : première évaluation des besoins en soins chez un patient identifié comme palliatif suivant l'échelle d'identification du patient palliatif (PICT)",
    nl: "Eerste ondersteuningshonorarium voor huisartsen voor palliatieve zorg: eerste evaluatie van de zorgnoden van een patiënt die als palliatief werd geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt (PICT)",
    category: 'CONSULTATION',
    periods: [
      ['2026-06-01', '2026-12-31', 0, { base: [3181, 3181, 3181] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3268, 3268, 3268] }],
    ],
  },
  107715: {
    fr: "Honoraires de soutien pour les médecins généralistes pour des soins palliatifs - suivi : suivi des besoins en soins d'un patient identifié comme palliatif suivant l'échelle d'identification du patient palliatif",
    nl: "Ondersteuningshonorarium voor huisartsen voor palliatieve zorg - opvolging: opvolging van de zorgnoden van een patiënt die als palliatief werd geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt",
    category: 'CONSULTATION',
    periods: [
      ['2026-06-01', '2026-12-31', 0, { base: [3181, 3181, 3181] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3268, 3268, 3268] }],
    ],
  },
  107730: {
    fr: "Rédaction et suivi de l’Advance Care Planning (ACP) chez des patients qui ont été identifiés palliatifs suivant l’échelle d’identification du patient palliatif (PICT)",
    nl: "Opstellen en opvolgen van de Advance Care Planning (ACP) bij patiënten die als palliatief werden geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt (PICT)",
    category: 'AUTRE',
    periods: [
      ['2026-06-01', '2026-12-31', 0, { base: [11029, 11029, 11029] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11333, 11333, 11333] }],
    ],
  },
  107752: {
    fr: "Premiers honoraires de soutien pour les médecins généralistes pour des soins palliatifs : première évaluation des besoins en soins chez un patient identifié comme palliatif suivant l’échelle d’identification du patient palliatif (PICT)",
    nl: "Eerste ondersteuningshonorarium voor huisartsen voor palliatieve zorg: eerste evaluatie van de zorgnoden van een patiënt die als palliatief werd geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt (PICT)",
    category: 'AUTRE',
    periods: [
      ['2026-06-01', '2026-12-31', 0, { base: [3181, 3181, 3181] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3268, 3268, 3268] }],
    ],
  },
  107774: {
    fr: "Honoraires de soutien pour les médecins généralistes pour des soins palliatifs – suivi : suivi des besoins en soins d’un patient identifié comme palliatif suivant l’échelle d’identification du patient palliatif",
    nl: "Ondersteuningshonorarium voor huisartsen voor palliatieve zorg – opvolging: opvolging van de zorgnoden van een patiënt die als palliatief werd geïdentificeerd volgens de identificatieschaal van de palliatieve patiënt",
    category: 'AUTRE',
    periods: [
      ['2026-06-01', '2026-12-31', 0, { base: [3181, 3181, 3181] }],
      ['2027-01-01', '2027-12-31', 3, { base: [3268, 3268, 3268] }],
    ],
  },
  109012: {
    fr: "Avis",
    nl: "Advies",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [479, 432, 360] }],
      ['2026-01-01', '2026-12-31', 0, { base: [492, 443, 369] }],
      ['2027-01-01', '2027-12-31', 3, { base: [505, 455, 379] }],
    ],
  },
  109734: {
    fr: "Supplément pour assistance médicale pendant le transfert urgent du patient en ambulance à l'hôpital par le médecin généraliste à l'occasion d'une visite à domicile",
    nl: "Toeslag voor geneeskundige bijstand tijdens de dringende overbrenging van de patiënt per ziekenwagen naar het ziekenhuis door de huisarts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [11149, 10035, 8362] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11453, 10308, 8590] }],
      ['2027-01-01', '2027-12-31', 3, { base: [11769, 10593, 8827] }],
    ],
  },
  112011: {
    fr: "Infiltration anesthésiante du sphincter anal",
    nl: "Anestheserende infiltratie van aarssfincter",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  112033: {
    fr: "Injection anesthésiante pour entorse",
    nl: "Anestheserende inspuiting wegens verstuiking",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  112210: {
    fr: "Dilatation de l'oesophage",
    nl: "Dilatatie van de slokdarm",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  112254: {
    fr: "Tubage duodénal, minuté ou non",
    nl: "Duodenumcatheterisatie, al dan niet gechronometreerd",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  112276: {
    fr: "Incision d'abcès de l'anus",
    nl: "Insnijden van aarsabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  112291: {
    fr: "Injection sclérosante pour fissure anale, par séance",
    nl: "Scleroserende inspuiting wegens aarskloof, per verrichting",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  112313: {
    fr: "Injection sclérosante pour hémorroïdes, par séance",
    nl: "Scleroserende inspuiting wegens aambeien, per verrichting",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  113013: {
    fr: "Incision d'abcès péri-urétral",
    nl: "Insnijden van periurethraal abces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  113072: {
    fr: "Suture de la vulve ou du vagin pour traumatisme en dehors d'une manoeuvre obstétricale",
    nl: "Hechten van vulva of van vagina wegens trauma buiten verloskundig maneuver",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  113094: {
    fr: "Excision de végétations dermiques, par cure",
    nl: "Uitsnijden van dermale vegetaties, volledige behandeling",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [5392, 5392, 4044] }],
      ['2026-01-01', '2026-12-31', 0, { base: [5539, 5539, 4155] }],
      ['2027-01-01', '2027-12-31', 1, { base: [5691, 5691, 4269] }],
    ],
  },
  113116: {
    fr: "Dilatation vulvaire, sous narcose, en dehors d'un curetage ou d'une manoeuvre obstétricale",
    nl: "Dilatatie van vulva, onder narcose, buiten curettage of verloskundig maneuver",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3851, 3851, 2889] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3956, 3956, 2967] }],
      ['2027-01-01', '2027-12-31', 1, { base: [4065, 4065, 3049] }],
    ],
  },
  113131: {
    fr: "Incision d'abcès du périnée",
    nl: "Insnijden van perineumabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  113190: {
    fr: "Ponction d'hydramnios simple",
    nl: "Eenvoudige hydramniospunctie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  113212: {
    fr: "Incision de la glande de Bartholin pour drainage",
    nl: "Insnijden van klier van Bartholin voor drainage",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  114030: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique dans le cadre du dépistage organisé du cancer du col de l’utérus",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek in het kader van de georganiseerde screening naar baarmoederhalskanker",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 616] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 633] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 650] }],
    ],
  },
  114052: {
    fr: "Fenestration de l'ongle",
    nl: "Nagelfenestratie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  114074: {
    fr: "Excision importante de tissus nécrosés au niveau d'une ou plusieurs escarres de décubitus",
    nl: "Belangrijke uitsnijding van afgestorven weefsels bij één of meer doorligwonden",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  114133: {
    fr: "Spirométrie de base avec protocole, la courbe débit/volume, la courbe temps/volume et la détermination d'au moins les paramètres suivants en valeur absolue et en pourcentage de la valeur prédite : CVF, VEMS et VEMS/CVF",
    nl: "Basisspirometrie met protocol, flow/volumecurve, tijd/volumecurve en bepaling van minstens volgende parameters in absolute waarde en in percentage van de voorspelde waarde : FVC, FEV1 en FEV1/FVC",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1310] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1345] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1383] }],
    ],
  },
  114155: {
    fr: "Spirométrie avec détermination de la réversibilité de l'obstruction des voies aériennes, après administration de bronchodilatateur, y compris le protocole",
    nl: "Spirometrie met bepaling van de reversibiliteit van luchtwegenobstructie na toediening van een bronchodilatator, inclusief protocol",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2927, 2927, 2488] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3007, 3007, 2556] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3090, 3090, 2627] }],
    ],
  },
  114170: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique dans le cadre d’un suivi diagnostique ou thérapeutique",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek in het kader van een diagnostische of therapeutische follow-up",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  114192: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique auprès de populations à haut risque ou en cas de symptomatologie suspecte",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek bij hoogrisicopopulaties of bij verdachte symptomatologie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  144034: {
    fr: "Injections intraparamétriales ou intracervicales",
    nl: "Intraparametrische of intracervicale inspuitingen",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144056: {
    fr: "Injection sous-conjonctivale",
    nl: "Subconjunctivale inspuiting",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  144071: {
    fr: "Injection sclérosante des veines, pour varices, par séance",
    nl: "Scleroserende inspuiting in aders, wegens aderspatten, per verrichting",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  144513: {
    fr: "Incision d'abcès lingual",
    nl: "Insnijding van tongabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144535: {
    fr: "Paracenthèse du ou des tympans",
    nl: "Paracentese van trommelvlies of vliezen",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  144550: {
    fr: "Incision d'abcès du septum nasal",
    nl: "Insnijden van neustussenschotabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144572: {
    fr: "Ablation ou électrocoagulation de polypes du nez, par narine et par cure",
    nl: "Wegnemen of electrocoaguleren van neuspoliepen, per neusgat, volledige behandeling",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3851, 3851, 2889] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3956, 3956, 2967] }],
      ['2027-01-01', '2027-12-31', 1, { base: [4065, 4065, 3049] }],
    ],
  },
  144594: {
    fr: "Tamponnement nasal pour épistaxis",
    nl: "Opstoppen van neus wegens epistaxis",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [308, 308, 231] }],
      ['2026-01-01', '2026-12-31', 0, { base: [316, 316, 237] }],
      ['2027-01-01', '2027-12-31', 1, { base: [325, 325, 244] }],
    ],
  },
  144616: {
    fr: "Galvano-cautérisation nasale",
    nl: "Galvanocauteriseren van neus",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  144631: {
    fr: "Incision d'hématome du septum nasal",
    nl: "Insnijden van hematoom van neustussenschot",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144653: {
    fr: "Tamponnement nasal postérieur",
    nl: "Opstoppen van neus achteraan",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3697, 3697, 2773] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3798, 3798, 2849] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3903, 3903, 2928] }],
    ],
  },
  144675: {
    fr: "Galvano-cautérisation simple d'un cornet",
    nl: "Eenvoudig galvanocauteriseren van neusschelp",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144690: {
    fr: "Incision d'abcès amygdalien",
    nl: "Insnijden van amandelabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  144712: {
    fr: "Extraction de corps étrangers, non enclavés du pharynx ou du conduit auditif externe",
    nl: "Verwijderen van niet ingesloten vreemde lichamen uit de pharynx of uit de externe gehoorgang",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  145014: {
    fr: "Exérèse de papillome ou autre tumeur bénigne palpébrale",
    nl: "Uitsnijden van papilloom of van andere goedaardige palpebrale tumor",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  145250: {
    fr: "Appareillage provisoire de contention effectué d'urgence en cas de fractures ou luxations (ne peut être porté en compte qu'une fois par cas)",
    nl: "Dringend voorlopig aanleggen van een contentietoestel in geval van fracturen of luxaties (mag slechts eenmaal per geval worden aangerekend)",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1849, 1849, 1387] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1899, 1899, 1425] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1951, 1951, 1464] }],
    ],
  },
  145316: {
    fr: "« Taping » de la cheville comme traitement d’une rupture ligamentaire, y compris le matériel utilisé",
    nl: "« Taping » van de enkel als behandeling na een ligamentaire ruptuur, met inbegrip van het gebruikte materiaal",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2619, 2619, 1965] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2690, 2690, 2018] }],
      ['2027-01-01', '2027-12-31', 1, { base: [2764, 2764, 2073] }],
    ],
  },
  145515: {
    fr: "Extraction de corps étrangers sus-aponévrotiques, nécessitant incision des tissus, à l'exclusion des corps étrangers du globe oculaire",
    nl: "Verwijderen van supra-aponeurotische vreemde lichamen dat insnijding in weefsels vergt, exclusief de vreemde lichamen uit de oogbol",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  145530: {
    fr: "Ablation d'ongle incarné",
    nl: "Wegnemen van ingegroeide nagel",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  145552: {
    fr: "Incision d'un panaris de la pulpe",
    nl: "Insnijden van panaritium van de pulpa",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  145574: {
    fr: "Incision de phlegmon superficiel",
    nl: "Insnijden van oppervlakkige phlegmone",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1582, 1582, 1187] }],
      ['2027-01-01', '2027-12-31', 1, { base: [1626, 1626, 1220] }],
    ],
  },
  145596: {
    fr: "Incision d'abcès du sein",
    nl: "Insnijden van borstabces",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [924, 924, 693] }],
      ['2026-01-01', '2026-12-31', 0, { base: [949, 949, 712] }],
      ['2027-01-01', '2027-12-31', 1, { base: [976, 976, 732] }],
    ],
  },
  145611: {
    fr: "Soins des plaies avec débridement extensif et avec application d’un pansement au niveau de la peau ou des tissus mous, sous anesthésie générale, réalisés par un médecin au bloc opératoire avec inscription dans le dossier médical des photos prises avant et après les soins des plaies",
    nl: "Wondzorg met uitgebreide debridering en met aanleggen verband ter hoogte van de huid of de weke weefsels, onder algemene anesthesie, uitgevoerd door een arts in de operatiezaal met bijhouden in het medisch dossier van foto’s voor en na de wondzorg",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [19864, 19864, 14898] }],
      ['2026-01-01', '2026-12-31', 0, { base: [20405, 20405, 15304] }],
      ['2027-01-01', '2027-12-31', 1, { base: [20968, 20968, 15726] }],
    ],
  },
  148013: {
    fr: "Suture par fils ou par colle tissulaire de plaies de la face, y compris le matériel : Une ou deux plaies",
    nl: "Hechten met draad of wondlijm van wonden van het gelaat, materiaal inbegrepen : Eén of twee wonden",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4159, 4159, 3120] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4273, 4273, 3205] }],
      ['2027-01-01', '2027-12-31', 1, { base: [4390, 4390, 3293] }],
    ],
  },
  148035: {
    fr: "Suture par fils ou par colle tissulaire de plaies de la face, y compris le matériel : Trois ou plus de trois plaies",
    nl: "Hechten met draad of wondlijm van wonden van het gelaat, materiaal inbegrepen : Drie of meer wonden",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [6932, 6932, 5199] }],
      ['2026-01-01', '2026-12-31', 0, { base: [7121, 7121, 5341] }],
      ['2027-01-01', '2027-12-31', 1, { base: [7317, 7317, 5488] }],
    ],
  },
  148094: {
    fr: "Suture par fils ou par colle tissulaire de plaies autres que celles de la face, y compris le matériel : Une ou deux plaies",
    nl: "Hechten met draad of wondlijm van andere wonden dan die van het gelaat, materiaal inbegrepen : Eén of twee wonden",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2773, 2773, 2080] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2848, 2848, 2136] }],
      ['2027-01-01', '2027-12-31', 1, { base: [2927, 2927, 2196] }],
    ],
  },
  148116: {
    fr: "Suture par fils ou par colle tissulaire de plaies autres que celles de la face, y compris le matériel : Trois ou plus de trois plaies",
    nl: "Hechten met draad of wondlijm van andere wonden dan die van het gelaat, materiaal inbegrepen : Drie of meer wonden",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [4622, 4622, 3467] }],
      ['2026-01-01', '2026-12-31', 0, { base: [4747, 4747, 3561] }],
      ['2027-01-01', '2027-12-31', 1, { base: [4878, 4878, 3659] }],
    ],
  },
  149015: {
    fr: "Curetage de fistule",
    nl: "Fistelcurettage",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  149052: {
    fr: "Polypectomie intra-cervicale",
    nl: "Intracervicale polypectomie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  149096: {
    fr: "Saignée effectuée dans un but thérapeutique",
    nl: "Aderlating met therapeutisch doeleinde",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1541, 1541, 1156] }],
      ['2026-01-01', '2026-12-31', 0, { base: [0, 0, 0] }],
      ['2027-01-01', '2027-12-31', 1, { base: [0, 0, 0] }],
    ],
  },
  149133: {
    fr: "Massage cardiaque par manoeuvres externes",
    nl: "Hartmassage door uitwendige handelingen",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  149155: {
    fr: "Ablation de marisque simple ou multiple",
    nl: "Wegnemen van enkelvoudige of meervoudige marisca",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3081, 3081, 2311] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3165, 3165, 2374] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3252, 3252, 2439] }],
    ],
  },
  149612: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique dans le cadre du dépistage organisé du cancer du col de l’utérus",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek in het kader van de georganiseerde screening naar baarmoederhalskanker",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 616] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 633] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 650] }],
    ],
  },
  149634: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique dans le cadre d’un suivi diagnostique ou thérapeutique",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek in het kader van een diagnostische of therapeutische follow-up",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  149656: {
    fr: "La réalisation d’un frottis cervico-vaginal à des fins de recherche de HPV à haut risque et/ou d’examen cytologique auprès de populations à haut risque ou en cas de symptomatologie suspecte",
    nl: "Het nemen van een cervicovaginaal uitstrijkpreparaat voor het opsporen van hoogrisico-HPV en/of voor cytologisch onderzoek bij hoogrisicopopulaties of bij verdachte symptomatologie",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [616, 616, 462] }],
      ['2026-01-01', '2026-12-31', 0, { base: [633, 633, 475] }],
      ['2027-01-01', '2027-12-31', 1, { base: [650, 650, 488] }],
    ],
  },
  350055: {
    fr: "Recherche d'une hypersensibilité allergique immédiate au moyen de prick tests avec des solutions allergiques et de contrôle commerciales aux pneumallergènes (minimum 10 tests) et/ou trophallergènes (minimum 8 tests) et/ou hyménoptères, avec rapport de synthèse",
    nl: "Opzoeken van een onmiddellijke allergische overgevoeligheid door pricktests met commerciële allergische en controleoplossingen voor pneumallergenen (minimum 10 testen) en/of trophallergenen (minimum 8 testen) en/of hymenopterae, met syntheseverslag",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2934, 2934, 2494], moins7: [3316, 3316, 2819] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3014, 3014, 2562], moins7: [3406, 3406, 2896] }],
      ['2027-01-01', '2027-12-31', 1, { base: [3097, 3097, 2633], moins7: [3500, 3500, 2975] }],
    ],
  },
  350173: {
    fr: "Participation à la concertation multidisciplinaire par le médecin généraliste traitant",
    nl: "Deelname aan het multidisciplinair consult door de behandelende huisarts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2574, 2574, 2574] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2644, 2644, 2644] }],
      ['2027-01-01', '2027-12-31', 1, { base: [2717, 2717, 2717] }],
    ],
  },
  350232: {
    fr: "Explication du diagnostic et de la proposition d'examens complémentaires, suivi et plan de traitement communiqué au patient selon le rapport de la concertation oncologique multidisciplinaire préalable au cours d'une discussion séparée avec le patient : ° par le médecin généraliste agréé traitant",
    nl: "Toelichting van de diagnose en van het voorstel van aanvullende onderzoeken, opvolging en behandelingsplan aan de patiënt volgens het verslag van het voorafgaand multidisciplinair oncologisch consult tijdens een afzonderlijk overleg met de patiënt : ° door de behandelend erkende huisarts",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [7485, 7485, 7485] }],
      ['2026-01-01', '2026-12-31', 0, { base: [7688, 7688, 7688] }],
      ['2027-01-01', '2027-12-31', 1, { base: [7901, 7901, 7901] }],
    ],
  },
  350733: {
    fr: "Participation à la concertation multidisciplinaire par le médecin généraliste traitant",
    nl: "Deelname aan het multidisciplinair consult door de behandelende huisarts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2574, 2574, 2574] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2644, 2644, 2644] }],
      ['2027-01-01', '2027-12-31', 1, { base: [2717, 2717, 2717] }],
    ],
  },
  353194: {
    fr: "Cryothérapie pour lésions cutanées ou muqueuses, par séance",
    nl: "Cryotherapie wegens huid- of slijmvliesletsels, per zitting",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [734, 734, 734] }],
      ['2026-01-01', '2026-12-31', 0, { base: [754, 754, 754] }],
      ['2027-01-01', '2027-12-31', 1, { base: [774, 774, 774] }],
    ],
  },
  353231: {
    fr: "Ablation ou destruction, quel que soit le procédé (cure chirurgicale, électrocoagulation), de tumeurs superficielles de toute nature de la peau ou des muqueuses ou de toutes autres lésions non traumatiques directement accessibles, par cure",
    nl: "Wegnemen of uitroeien, door om het even welk procédé (heelkundige behandeling, elektrocoagulatie), van allerhande oppervlakkige tumors van huid of slijmvliezen of van alle andere rechtstreeks bereikbare niet traumatische letsels, volledige behandeling",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [3884, 3884, 3884], moins7: [4388, 4388, 4388] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3989, 3989, 3989], moins7: [4508, 4508, 4508] }],
      ['2027-01-01', '2027-12-31', 1, { base: [4099, 4099, 4099], moins7: [4632, 4632, 4632] }],
    ],
  },
  400190: {
    fr: "Participation à une concertation d’équipe dans le cadre du suivi d’un patient post-COVID-19 par un médecin généraliste",
    nl: "Deelname aan het teamoverleg in het kader van de opvolging van een post-COVID-19 patiënt door een huisarts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2324, 2324, 2324] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2387, 2387, 2387] }],
    ],
  },
  400374: {
    fr: "Trajet de démarrage pour un patient diabétique de type 2 selon le protocole de soins établi par le Comité de l’assurance",
    nl: "Opstarttraject voor een patiënt met diabetes mellitus type 2 volgens het zorgprotocol opgemaakt door het verzekeringscomité",
    category: 'CONSULTATION',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2575, 2575, 2575] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2645, 2645, 2645] }],
    ],
  },
  400396: {
    fr: "Maisons médicales: Trajet de démarrage pour un patient diabétique de type 2 selon le protocole de soins établi par le Comité de l’assurance",
    nl: "Medische huizen: Opstarttraject voor een patiënt met diabetes mellitus type 2 volgens het zorgprotocol opgemaakt door het verzekeringscomité",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2575, 2575, 2575] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2645, 2645, 2645] }],
    ],
  },
  400654: {
    fr: "Honoraires forfaitaires pour le médecin généraliste ou le médecin spécialiste en pédiatrie par année civile au cours de laquelle le bénéficiaire souffrant d’obésité est inclus dans la convention « Obésité chez les enfants",
    nl: "Forfaitair honorarium voor de behandelende huisarts of arts-specialist in de kindergeneeskunde per kalenderjaar dat de rechthebbende met obesitas is opgenomen in de overeenkomst “Obesitas bij Kinderen”",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [10959, 10959, 10959] }],
      ['2026-01-01', '2026-12-31', 0, { base: [11257, 11257, 11257] }],
    ],
  },
  401310: {
    fr: "Participation à la concertation multidisciplinaire dans le cadre du plan de traitement pour un bénéficiaire souffrant d’un trouble de l’alimentation",
    nl: "Deelname aan het multidisciplinair overleg in het kader van het behandelplan voor een rechthebbende met een eetstoornis",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2324, 2324, 2324] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2387, 2387, 2387] }],
    ],
  },
  401391: {
    fr: "Conseil prénatal personnalisée (CPP)",
    nl: "Persoonlijk prenataal adviesgesprek (PPA)",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [5041, 5041, 5041] }],
      ['2026-01-01', '2026-12-31', 0, { base: [5178, 5178, 5178] }],
    ],
  },
  401450: {
    fr: "Conseil et suivi d'un patient COVID-19-Long par un médecin généraliste",
    nl: "Begeleiding en opvolging van een patiënt met Long-COVID-19 door een huisarts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2575, 2575, 2575] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2645, 2645, 2645] }],
    ],
  },
  401590: {
    fr: "Paiement annuel automatique pour le trajet de démarrage pour un patient diabétique de type 2 selon le protocole de soins établi par le Comité de l’assurance",
    nl: "Jaarlijkse automatische uitbetaling voor het opstarttraject voor een patiënt met diabetes mellitus type 2 volgens het zorgprotocol opgemaakt door het Verzekeringscomité",
    category: 'AUTRE',
    periods: [
      ['2026-01-01', '2026-12-31', 0, { base: [2645, 2645, 2645] }],
    ],
  },
  401612: {
    fr: "Maisons médicales: Paiement annuel automatique pour le trajet de démarrage pour un patient diabétique de type 2 selon le protocole de soins établi par le Comité de l’assurance",
    nl: "Medische huizen: Jaarlijkse automatische uitbetaling voor het opstarttraject voor een patiënt met diabetes mellitus type 2 volgens het zorgprotocol opgemaakt door het verzekeringscomité",
    category: 'AUTRE',
    periods: [
      ['2026-01-01', '2026-12-31', 0, { base: [2645, 2645, 2645] }],
    ],
  },
  419495: {
    fr: "Honoraires forfaitaires spécifiques pour l’administration d’un vaccin Covid à un bénéficiaire par un médecin",
    nl: "Specifiek forfaitair honorarium voor de toediening van een Covid-vaccin aan een rechthebbende door een arts",
    category: 'AUTRE',
    periods: [
      ['2023-10-01', '2026-12-31', 0, { base: [1550, 1550, 1550] }],
    ],
  },
  419952: {
    fr: "Honoraires forfaitaires spécifiques pour l’administration d’un vaccin contre la grippe à un bénéficiaire par un médecin",
    nl: "Specifiek forfaitair honorarium voor de toediening van een griepvaccin aan een rechthebbende door een arts",
    category: 'AUTRE',
    periods: [
      ['2025-01-01', '2026-12-31', 0, { base: [1550, 1550, 1550] }],
      ['2027-01-01', '2027-12-31', 3, { base: [1550, 1550, 1550] }],
    ],
  },
  420011: {
    fr: "Intervention forfaitaire spécifique pour la préparation de vaccins Covid par un médecin",
    nl: "Specifieke forfaitaire vergoeding toegekend voor de voorbereiding van Covid-vaccins door een arts",
    category: 'AUTRE',
    periods: [
      ['2023-10-01', '2026-12-31', 0, { base: [322, 322, 322] }],
    ],
  },
  471251: {
    fr: "Spirométrie de base avec protocole, courbe débit/volume, courbe temps/volume et détermination d'au moins les paramètres suivants en valeur absolue et en pourcentage de la valeur prédite : CVF, VEMS et VEMS/CVF",
    nl: "Basisspirometrie met protocol, flow/volumecurve, tijd/volumecurve en bepaling van minstens volgende parameters in absolute waarde en in percentage van de voorspelde waarde : FVC, FEV1 en FEV1/FVC",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [1467, 1467, 1247], moins7: [1658, 1658, 1410] }],
      ['2026-01-01', '2026-12-31', 0, { base: [1507, 1507, 1281], moins7: [1703, 1703, 1448] }],
      ['2027-01-01', '2027-12-31', 2, { base: [1549, 1549, 1317], moins7: [1750, 1750, 1488] }],
    ],
  },
  471273: {
    fr: "Spirométrie avec détermination de la réversibilité de l'obstruction des voies aériennes, après administration de bronchodilatateur, y compris le protocole",
    nl: "Spirometrie met bepaling van de reversibiliteit van luchtwegenobstructie na toediening van een bronchodilatator, inclusief protocol",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2934, 2934, 2494], moins7: [3316, 3316, 2819] }],
      ['2026-01-01', '2026-12-31', 0, { base: [3014, 3014, 2562], moins7: [3406, 3406, 2896] }],
      ['2027-01-01', '2027-12-31', 2, { base: [3097, 3097, 2633], moins7: [3500, 3500, 2975] }],
    ],
  },
  475075: {
    fr: "Examens électrocardiographiques avec protocole, 12 dérivations différentes au minimum",
    nl: "Elektrocardiografische onderzoekingen, met protocol, ten minste 12 verschillende derivaties",
    category: 'TECHNIQUE',
    periods: [
      ['2025-01-01', '2025-12-31', 0, { base: [2146, 2146, 1825], moins7: [2424, 2424, 2061] }],
      ['2026-01-01', '2026-12-31', 0, { base: [2104, 2104, 1789], moins7: [2377, 2377, 2021] }],
      ['2027-01-01', '2027-12-31', 1, { base: [2162, 2162, 1838], moins7: [2443, 2443, 2077] }],
    ],
  },
};
