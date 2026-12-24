/**
 * Tables relues à la main, seules parties du traitement qui ne sortent pas
 * directement des sources. Chaque nom de substance est celui de l'index de l'ANSM ;
 * `construire.mjs` s'arrête si l'un d'eux n'existe pas.
 */

// ─── Protagonistes ───

/** « Autres X » : la même classe, avec une autre substance. Quand le nom change, l'équivalence est écrite ici. */
export const AUTRES = {
  "AUTRES MÉDICAMENTS HYPONATRÉMIANTS": 'HYPONATRÉMIANTS',
  "AUTRES MEDICAMENTS À RISQUE D'ANGIO-ŒDÈME": 'MÉDICAMENTS, BRADYKININE ET ANGIO-ŒDÈME',
  'FIBRATES (AUTRES)': 'FIBRATES',
};

/** Protagonistes que l'index ne rattache à aucune substance ; `anpu` est un code interne resté dans les PDF. */
export const HORS_INDEX = {
  'ALCOOL (BOISSON OU EXCIPIENT)': ['alcool'],
  'PAMPLEMOUSSE (JUS ET FRUIT)': ['pamplemousse'],
  'THÉINE': ['théine'],
  'SELS DE FER PAR VOIE INJECTABLE': ['fer injectable'],
  'PRÉSERVATIFS EN LATEX': ['préservatif en latex'],
  'FLUOR': ['fluor'],
};

/** Protagonistes sans liste de substances : signalés une fois par médicament, sans nommer l'autre. */
export const OUVERTS = {
  'MÉDICAMENTS ADMINISTRÉS PAR VOIE ORALE': 'les autres médicaments pris par voie orale',
  'MÉDICAMENTS UTILISÉS PAR VOIE VAGINALE': 'les médicaments utilisés par voie vaginale',
  "AUTRES MÉDICAMENTS AGISSANT SUR L'HÉMOSTASE": "les autres médicaments agissant sur l'hémostase",
};

// ─── Niveaux multiples ───
/*
 * Une case « CI - ASDEC » ne donne pas le niveau du couple précis : c'est la conduite à
 * tenir qui le fait. Prendre toujours le pire afficherait « contre-indication » pour
 * deux sédatifs quelconques, alors que le texte la réserve à l'oxybate de sodium.
 *
 * `cas` : [substances ou @classe d'un côté, de l'autre côté (null = toutes), niveau] ;
 * le premier qui convient l'emporte. Niveau null : couple exclu par le texte.
 * `defaut` : niveau des autres couples. Sans règle ici, ou avec un niveau composé, le
 * niveau dépend de la dose, du patient ou de la voie : le plus grave est retenu et
 * signalé « selon le cas ».
 */
const QT = ['citalopram', 'domperidone', 'escitalopram', 'hydroxyzine', 'pipéraquine'];
const PHENYTOINE = ['phenytoine', 'fosphenytoine'];
const PHENOBARBITAL = ['phenobarbital', 'primidone'];
const ANTICONVULSIVANTS_INDUCTEURS = ['carbamazepine', 'oxcarbazepine', 'eslicarbazépine', 'cénobamate', ...PHENYTOINE, ...PHENOBARBITAL];
const OPIACES = ['@MORPHINIQUES', '@ANALGÉSIQUES MORPHINIQUES AGONISTES', '@BARBITURIQUES'];
const OXYBATE = ['oxybate de sodium', 'sodium (oxybate de)'];
const TDP = 'SUBSTANCES SUSCEPTIBLES DE DONNER DES TORSADES DE POINTES';
const CYP = 'INHIBITEURS PUISSANTS DU CYP3A4';
const INDUCTEURS = 'INDUCTEURS ENZYMATIQUES';
const PUISSANTS = 'INDUCTEURS ENZYMATIQUES PUISSANTS';
const ITK = 'INHIBITEURS DE TYROSINE KINASES MÉTABOLISÉS';
const STATINES = "INHIBITEURS DE L'HMG-COA RÉDUCTASE (STATINES)";
const IEC = "@INHIBITEURS DE L'ENZYME DE CONVERSION";
const ACC = 'ANTAGONISTES DES CANAUX CALCIQUES';
const IPDE5 = 'INHIBITEURS DE LA PHOSPHODIESTERASE DE TYPE 5';
const TOPIQUES = 'TOPIQUES GASTRO-INTESTINAUX, ANTIACIDES ET ADSORBANTS';

const torsades = (a) => [a, TDP, { cas: [[QT, null, 'CI']], defaut: 'ASDEC' }];

export const NIVEAUX = [
  torsades('ANTIPARASITAIRES SUSCEPTIBLES DE DONNER DES TORSADES DE POINTES'),
  torsades('ARSENIEUX'),
  torsades('CRIZOTINIB'),
  torsades('DÉLAMANID'),
  torsades('HYDROXYCHLOROQUINE'),
  torsades('METHADONE'),
  torsades('NEUROLEPTIQUES SUSCEPTIBLES DE DONNER DES TORSADES DE POINTES'),
  torsades('SULFAMÉTHOXAZOLE + TRIMÉTHOPRIME'),
  // « L'érythromycine et la vincamine : seules les formes IV sont concernées. »
  ['TORSADOGÈNES (SAUF ARSÉNIEUX, ANTIPARASITAIRES, NEUROLEPTIQUES, MÉTHADONE...)', TDP, {
    cas: [
      [['erythromycine', 'vincamine'], null, 'CI', 'APEC'],
      [QT, null, 'CI'],
      [['@ANTIPARASITAIRES SUSCEPTIBLES DE DONNER DES TORSADES DE POINTES', '@NEUROLEPTIQUES SUSCEPTIBLES DE DONNER DES TORSADES DE POINTES', 'methadone', 'arsenieux', 'hydroxychloroquine'], null, 'ASDEC'],
    ],
    defaut: 'CI',
  }],
  ['ALPHABLOQUANTS À VISÉE UROLOGIQUE', IPDE5, { cas: [[['doxazosine'], null, 'ASDEC']], defaut: 'PE' }],
  ['ANTIHYPERTENSEURS ALPHA-BLOQUANTS', IPDE5, { cas: [[['doxazosine'], null, 'ASDEC']], defaut: 'PE' }],
  // 4e élément : niveau quand la voie IV n'est pas mentionnée.
  ['AMIODARONE', 'DILTIAZEM', { cas: [[['diltiazem'], null, 'ASDEC', 'PE']], defaut: 'PE' }],
  ['AMIODARONE', 'VERAPAMIL', { cas: [[['verapamil'], null, 'ASDEC', 'PE']], defaut: 'PE' }],
  ['CALCIUM', 'DIGOXINE', { cas: [[['calcium'], null, 'CI', 'PE']], defaut: 'PE' }],
  [CYP, 'MIDAZOLAM', { cas: [[['midazolam'], null, 'PE', 'ASDEC']], defaut: 'ASDEC' }],
  [ACC, PUISSANTS, { cas: [[['nimodipine'], null, 'ASDEC']], defaut: 'PE' }],
  [ACC, 'RIFAMPICINE', { cas: [[['nimodipine'], null, 'ASDEC']], defaut: 'PE' }],
  [ACC, CYP, { cas: [[['lercanidipine'], null, 'ASDEC']], defaut: 'PE' }],
  // Sans détail dans la case ; l'en-tête de la classe précise : torsadogènes entre eux contre-indiqués, le reste déconseillé.
  ['ANTIARYTHMIQUES', 'AUTRES ANTIARYTHMIQUES', {
    cas: [[['amiodarone', 'disopyramide', 'quinidine', 'hydroquinidine', 'sotalol'], ['amiodarone', 'disopyramide', 'quinidine', 'hydroquinidine', 'sotalol'], 'CI']], defaut: 'ASDEC',
  }],
  ['ANTICOAGULANTS ORAUX', 'HÉPARINES', { cas: [[['dabigatran', 'rivaroxaban', 'apixaban', 'édoxaban'], null, 'CI']], defaut: 'PE' }],
  ['ANTICORPS MONOCLONAUX (HORS ANTI-TNF ALPHA)', 'VACCINS VIVANTS ATTÉNUÉS', {
    cas: [[['alemtuzumab', 'amivantamab', 'brentuximab', 'cétuximab', 'daratumumab', 'dénosumab', 'ibritumomab', 'ipilimumab', 'natalizumab', 'nivolumab', 'panitumumab', 'pembrolizumab', 'ramucirumab', 'satralizumab', 'sécukinumab', 'siltuximab', 'tralokinumab', 'védolizumab'], null, 'APEC']], defaut: 'ASDEC',
  }],
  ['ANTISPASMODIQUES URINAIRES', CYP, {
    cas: [[['darifenacine'], null, 'CI'], [['fesoterodine', 'solifenacine'], null, 'CI - PE'], [['tolterodine'], null, 'ASDEC'], [['oxybutynine'], null, 'APEC']], defaut: 'CI - ASDEC - PE',
  }],
  ['BICTÉGRAVIR', INDUCTEURS, { cas: [[['rifampicine'], null, 'CI']], defaut: 'ASDEC' }],
  ['CABOTEGRAVIR', INDUCTEURS, { cas: [[['rifampicine', 'carbamazepine', 'oxcarbazepine', ...PHENYTOINE, ...PHENOBARBITAL], null, 'CI']], defaut: 'APEC' }],
  ['CLOZAPINE', PUISSANTS, { cas: [[[...PHENYTOINE, ...PHENOBARBITAL], null, 'PE']], defaut: 'ASDEC' }],
  ['COLCHICINE', CYP, { cas: [[['clarithromycine', 'erythromycine', 'telithromycine'], null, 'CI']], defaut: 'ASDEC' }],
  ['DAPOXÉTINE', "MÉDICAMENTS À L'ORIGINE D'UNE HYPOTENSION ORTHOSTATIQUE", { cas: [[[`@${IPDE5}`], null, 'ASDEC']], defaut: 'APEC' }],
  // « La contre-indication s'applique […] pour des doses de rosuvastatine de 40 mg. »
  ['FIBRATES', STATINES, { cas: [[['gemfibrozil'], ['simvastatine'], 'CI'], [['rosuvastatine'], null, 'CI - ASDEC']], defaut: 'ASDEC' }],
  ['FOSTEMSAVIR', INDUCTEURS, { cas: [[['rifampicine', 'carbamazepine', 'enzalutamide', ...PHENYTOINE], null, 'CI']], defaut: 'APEC' }],
  ['GLASDÉGIB', INDUCTEURS, { cas: [[['rifampicine', ...ANTICONVULSIVANTS_INDUCTEURS], null, 'ASDEC']], defaut: 'PE' }],
  ['GRAZOPREVIR + ELBASVIR', CYP, { cas: [[['ritonavir', 'cobicistat'], null, 'CI']], defaut: 'ASDEC' }],
  ['IMAO-A RÉVERSIBLES, Y COMPRIS OXAZOLIDINONES ET BLEU DE MÉTHYLÈNE', 'SYMPATHOMIMÉTIQUES INDIRECTS', { cas: [[['bupropion'], null, 'CI']], defaut: 'ASDEC' }],
  ['IMMUNOSUPPRESSEURS', 'VORICONAZOLE', { cas: [[['ciclosporine', 'tacrolimus'], null, 'PE']], defaut: 'ASDEC' }],
  [INDUCTEURS, 'SOFOSBUVIR', { cas: [[['rifampicine', ...ANTICONVULSIVANTS_INDUCTEURS], null, 'CI']], defaut: 'ASDEC' }],
  [PUISSANTS, 'VORICONAZOLE', { cas: [[['apalutamide', 'enzalutamide', ...PHENYTOINE], null, 'ASDEC']], defaut: 'CI' }],
  [STATINES, 'LÉDIPASVIR', { cas: [[['rosuvastatine'], null, 'CI']], defaut: 'PE' }],
  [STATINES, 'LÉTERMOVIR', { cas: [[['simvastatine', 'pitavastatine', 'rosuvastatine'], null, 'ASDEC']], defaut: 'PE' }],
  [ITK, CYP, {
    cas: [
      [['osimertinib', 'vandétanib'], null, null],
      [['axitinib', 'bosutinib', 'cabozantinib', 'céritinib', 'cobimétinib', 'dabrafénib', 'dasatinib', 'entrectinib', 'nilotinib', 'sunitinib', 'ibrutinib', 'ribociclib'], null, 'ASDEC'],
      [['tucatinib'], ['clarithromycine', 'cobicistat', 'erythromycine', 'itraconazole', 'ketoconazole', 'posaconazole', 'ritonavir', 'telithromycine', 'voriconazole'], null],
    ],
    defaut: 'PE',
  }],
  [CYP, 'ISAVUCONAZOLE', { cas: [[['ketoconazole'], null, 'CI']], defaut: 'PE' }],
  [CYP, 'QUININE', { cas: [[['@INHIBITEURS DE PROTÉASES BOOSTÉS PAR RITONAVIR'], null, 'ASDEC']], defaut: 'PE' }],
  ['MÉDICAMENTS SÉDATIFS', 'AUTRES MÉDICAMENTS SÉDATIFS', { cas: [[OXYBATE, OPIACES, 'CI'], [OXYBATE, null, 'ASDEC']], defaut: 'APEC' }],
  ['MÉDICAMENTS, BRADYKININE ET ANGIO-ŒDÈME', "AUTRES MEDICAMENTS À RISQUE D'ANGIO-ŒDÈME", { cas: [[['sacubitril'], [IEC], 'CI'], [['@GLIPTINES'], [IEC], 'APEC']], defaut: 'ASDEC' }],
  ['SUBSTANCES À ABSORPTION RÉDUITE PAR LES TOPIQUES GASTRO-INTESTINAUX, ANTIACIDES ET ADSORBANTS', TOPIQUES, { cas: [[['raltégravir', 'bictégravir', 'dolutégravir', 'cabotegravir'], null, 'ASDEC']], defaut: 'PE' }],
  // Conduite à tenir : « prendre à distance ». Le « déconseillé » vise les inhibiteurs d'intégrase, traités ci-dessus.
  [TOPIQUES, 'MÉDICAMENTS ADMINISTRÉS PAR VOIE ORALE', { cas: [], defaut: 'PE' }],
  // Un seul niveau, mais des substances exclues par le texte (« sauf… »).
  ['ANTISÉCRÉTOIRES ANTIHISTAMINIQUES H2', ITK, { cas: [[['entrectinib', 'vandétanib'], null, null]], defaut: 'APEC' }],
  ['ANTISÉCRÉTOIRES INHIBITEURS DE LA POMPE À PROTONS', ITK, { cas: [[['entrectinib', 'fédratinib', 'imatinib', 'tucatinib', 'vandétanib'], null, null]], defaut: 'APEC' }],
  [PUISSANTS, 'LÉDIPASVIR', { cas: [[['enzalutamide'], null, null]], defaut: 'CI' }],
  [CYP, 'OMBITASVIR + PARITAPRÉVIR', { cas: [[['ritonavir'], null, null]], defaut: 'CI' }],
  [INDUCTEURS, 'MARAVIROC', { cas: [[['nevirapine'], null, null]], defaut: 'PE' }],
];

/** Cases dont le texte contient un niveau que l'étiquette n'imprime pas : le texte l'emporte. */
export const NIVEAUX_LUS_DANS_LE_TEXTE = ['ANTISPASMODIQUES URINAIRES', 'CRIZOTINIB', 'SULFAMÉTHOXAZOLE + TRIMÉTHOPRIME'];

/**
 * Acide acétylsalicylique « à doses antiagrégantes (de 50 mg à 375 mg par jour) » : niveau que
 * le texte donne à ces doses. Sans cela, 80 mg par jour s'afficherait « contre-indiqué ».
 */
export const ASPIRINE_FAIBLE_DOSE = [
  ['ANTICOAGULANTS ORAUX', 'ASDEC - APEC'], // déconseillé en cas d'antécédent d'ulcère
  ['ANTI-INFLAMMATOIRES NON STÉROÏDIENS', 'APEC'],
  ['HÉPARINES (DOSES CURATIVES ET/OU SUJET ÂGÉ)', 'APEC'],
  ['GLUCOCORTICOÏDES (SAUF HYDROCORTISONE)', 'APEC'],
  ['METHOTREXATE', 'PE'],
];

// ─── Noms ───

/**
 * Substances belges que le thésaurus ne cite pas (non commercialisées en France).
 * Elles reçoivent les classes d'une substance de même classe ATC, et l'alerte le
 * dit. Limité aux substances que l'application classait déjà ainsi (drugSafety.js).
 */
export const EXTENSIONS = [
  ['phenprocoumone', 'acenocoumarol', 'antivitamine K (ATC B01AA04)'],
  ['kétorolac', 'diclofenac', 'AINS (ATC M01AB15)'],
  ['torasémide', 'bumetanide', "diurétique de l'anse (ATC C03CA04)"],
  ['gliquidone', 'gliclazide', 'sulfamide hypoglycémiant (ATC A10BB08)'],
  ['tranylcypromine', 'phénelzine', 'IMAO irréversible (ATC N06AF04)'],
];

/** Autres écritures d'un même nom : usage courant, anciens noms, néerlandais, anglais. */
export const SYNONYMES = {
  'acide acetylsalicylique': ['aspirine', 'acetylsalicylzuur', 'acetylsalicylate de lysine', 'acetylsalicylate', 'lysine aspirine', 'acetylsalicylique'],
  'acide alendronique': ['alendronate', 'alendroninezuur'],
  'acide ascorbique': ['vitamine c', 'ascorbinezuur'],
  'acide folique': ['foliumzuur', 'vitamine b9'],
  'acide folinique': ['folinate de calcium', 'calciumfolinaat', 'folinate', 'levofolinate'],
  'acide fusidique': ['fusidinezuur', 'fusidate', 'fusidate de sodium'],
  'acide ibandronique': ['ibandronate', 'ibandroninezuur'],
  'acide risedronique': ['risedronate', 'risedroninezuur'],
  'acide zoledronique': ['zoledronate', 'zoledroninezuur'],
  'acide pamidronique': ['pamidronate'],
  'acide clodronique': ['clodronate'],
  'acide ursodesoxycholique': ['ursodeoxycholzuur', 'acide ursodeoxycholique'],
  'acide valproique': ['valproate', 'valproate de sodium', 'natriumvalproaat', 'valproinezuur', 'divalproate'],
  'adrenaline': ['epinephrine'],
  'noradrenaline': ['norepinephrine'],
  'alcool': ['ethanol', 'boissons alcoolisees'],
  'alteplase recombinante': ['alteplase'],
  'amoxicilline': ['amoxiclav', 'co amoxiclav', 'coamoxiclav'],
  'bleu de methylene': ['methylthioninium', 'chlorure de methylthioninium'],
  'botulique (toxine)': ['toxine botulique', 'botulinumtoxine'],
  'candesartan cilexetil': ['candesartan'],
  'charbon active': ['charbon actif', 'actieve kool'],
  'cholecalciferol': ['colecalciferol', 'vitamine d', 'vitamine d3'],
  'ciclosporine': ['cyclosporine'],
  'cyanocobalamine': ['vitamine b12'],
  'cafeine': ['caffeine'],
  'dalteparine sodique': ['dalteparine'],
  'danaparoide sodique': ['danaparoide'],
  'dexketoprofene trometamol': ['dexketoprofene'],
  'diméthyle ( fumarate de)': ['fumarate de dimethyle', 'dimethylfumarate', 'dimethyl fumarate'],
  "dinitrate d'isosorbide": ['isosorbide dinitrate', 'isosorbidedinitraat'],
  'estrogènes conjugués': ['oestrogenes conjugues'],
  'fer': ['sulfate ferreux', 'fumarate ferreux', 'gluconate ferreux', 'ferreux', 'ijzer', 'ijzersulfaat', 'ferrosulfaat', 'ferrofumaraat'],
  'fer injectable': ['fer iv', 'carboxymaltose ferrique', 'derisomaltose ferrique', 'fer saccharose', 'fer dextran'],
  'heparine sodique': ['heparine'],
  'hydrochlorothiazide': ['hydrochloorthiazide', 'hctz'],
  'levothyroxine': ['l thyroxine', 'thyroxine'],
  'liothyronine sodique': ['liothyronine'],
  'lithium': ['lithiumcarbonaat'],
  'magnesium (hydroxyde de)': ['hydroxyde de magnesium', 'magnesiumhydroxide'],
  'magnesium (trisilicate de)': ['trisilicate de magnesium'],
  'millepertuis': ['sint janskruid', 'hypericum', 'hypericum perforatum'],
  'mitomycine c': ['mitomycine'],
  'mycophenolate sodique': ['acide mycophenolique', 'mycofenolzuur'],
  'mycophenolate mofetil': ['mycophenolate', 'mofetil'],
  'nadroparine calcique': ['nadroparine'],
  "oxyde d'aluminium": ["hydroxyde d'aluminium", 'algeldrate', 'aluminiumhydroxide'],
  'pamplemousse': ['jus de pamplemousse', 'pompelmoes', 'pompelmoessap', 'grapefruit'],
  'paracetamol': ['acetaminophene'],
  'peg-interferon alfa-2a': ['peginterferon alfa 2a'],
  'polystyrène sulfonate de sodium': ['natriumpolystyreensulfonaat', 'polystyrene sulfonate sodique'],
  'polystyrène sulfonate de calcium': ['polystyrene sulfonate calcique'],
  'potassium': ['chlorure de potassium', 'kaliumchloride', 'potassium chlorure', 'kcl'],
  'potassium (citrate de)': ['citrate de potassium', 'kaliumcitraat'],
  'povidone iodée': ['povidon jood', 'polyvidone iodee', 'povidonjodium'],
  'rifampicine': ['rifampine'],
  'scopolamine': ['butylscopolamine', 'butylhyoscine', 'hyoscine', 'butylbromure de scopolamine', 'bromure de butylhyoscine'],
  'sodium (bicarbonate de)': ['bicarbonate de sodium', 'natriumbicarbonaat', 'natriumwaterstofcarbonaat'],
  'sodium (citrate de)': ['citrate de sodium', 'natriumcitraat'],
  'sodium (docusate de)': ['docusate', 'docusate de sodium'],
  'sodium (picosulfate de)': ['picosulfate', 'picosulfate de sodium', 'natriumpicosulfaat'],
  'oxybate de sodium': ['oxybate', 'natriumoxybaat'],
  'trinitrine': ['nitroglycerine', 'trinitrate de glyceryle', 'glyceryltrinitraat'],
  'loflazépate': ["loflazepate d'ethyle", 'ethylloflazepaat'],
  'vitamine a': ['retinol'],
  'virus rubeoleux': ['vaccin contre la rubeole'],
  'virus de la fievre jaune': ['vaccin contre la fievre jaune', 'fievre jaune'],
  'virus varicelle-zona': ['vaccin contre la varicelle'],
  'réglisse': [],
};

/** Deux ou plusieurs substances sous un seul nom courant. */
export const ASSOCIATIONS = {
  cotrimoxazole: ['sulfamethoxazole', 'trimethoprime'],
  'co trimoxazole': ['sulfamethoxazole', 'trimethoprime'],
};

/** Entrées de l'index qui désignent la même substance : elles partagent leurs classes et interactions. */
export const DOUBLONS = [
  ['périndopril', 'perindopril tert-butylamine'],
  ['piroxicam', 'piroxicam-betadex'],
  ['noradrenaline', 'norepinephrine'],
  ['oxybate de sodium', 'sodium (oxybate de)'],
  // Dernier mot coupé dans l'index des substances.
  ["gel d'hydroxyde d'aluminium et de carbonate de magnesium", "gel d'hydroxyde d'aluminium et de carbonate de magnesium codesseches"],
];

// ─── Noms anglais de l'EMA → index de l'ANSM (quand la forme ne suffit pas) ───
export const DCI_EN = {
  'acetylsalicylic acid': 'acide acetylsalicylique', 'lysine aspirin': 'acide acetylsalicylique',
  'alendronate sodium': 'acide alendronique', 'alendronate': 'acide alendronique', 'alendronic acid': 'acide alendronique',
  'algeldrate': "oxyde d'aluminium", 'aluminium hydroxide': "oxyde d'aluminium", 'aluminium oxide': "oxyde d'aluminium",
  'alteplase': 'alteplase recombinante', 'arsenic trioxide': 'arsenieux',
  'ascorbic acid': 'acide ascorbique', 'sodium ascorbate': 'acide ascorbique', 'ascorbate': 'acide ascorbique',
  'benzathine benzylpenicillin': 'benzylpenicilline',
  'botulinum toxin': 'botulique (toxine)', 'clostridium botulinum a': 'botulique (toxine)',
  'purified neurotoxin component': 'botulique (toxine)', 'trenibotulinumtoxine': 'botulique (toxine)',
  'clostridium botulinum neurotoxin type a': 'botulique (toxine)',
  'calcitonin salmon': 'calcitonine', 'calcium carbonate': 'calcium', 'calcium gluconate': 'calcium', 'calcium laevulinate': 'calcium',
  'calcium folinate': 'acide folinique', 'folinate': 'acide folinique', 'calcium levofolinate': 'acide folinique', 'levofolinate': 'acide folinique', 'folinic acid': 'acide folinique',
  'levoleucovorin disodium': 'acide folinique', 'levoleucovorin': 'acide folinique',
  'folic acid': 'acide folique', 'calcium polystyrene sulfonate': 'polystyrène sulfonate de calcium', 'sodium polystyrene sulfonate': 'polystyrène sulfonate de sodium',
  'camphor': 'camphre', 'charcoal': 'charbon active', 'cholic acid': 'acide cholique', 'dalteparin sodium': 'dalteparine sodique',
  'danaparoid sodium': 'danaparoide sodique', 'heparin sodium': 'heparine sodique', 'nadroparin calcium': 'nadroparine calcique',
  'dexketoprofen': 'dexketoprofene trometamol', 'dimethyl fumarate': 'diméthyle ( fumarate de)', 'docusate sodium': 'sodium (docusate de)',
  'epinephrine': 'adrenaline', 'estrogens conjugated': 'estrogènes conjugués', 'ethyl loflazepate': 'loflazépate',
  'eucalyptus oil': 'eucalyptus', 'menthol': 'menthol racemique', 'peppermint oil': 'menthe', 'peppermint leaf': 'menthe',
  'ferrous sulfate': 'fer', 'ferrous gluconate': 'fer', 'ferrous sulfate heptahydrate': 'fer', 'ferric maltol': 'fer',
  'ferric carboxymaltose': 'fer injectable', 'ferric derisomaltose': 'fer injectable', 'iron sucrose': 'fer injectable', 'iron iii hydroxide dextran complex': 'fer injectable',
  'fusidic acid': 'acide fusidique', 'sodium fusidate': 'acide fusidique', 'fusidate': 'acide fusidique',
  'glyceryl trinitrate': 'trinitrine', 'isosorbide dinitrate': "dinitrate d'isosorbide", 'glycerol 85': 'glycerol',
  'hyoscine butylbromide': 'scopolamine', 'hyoscine': 'scopolamine', 'ibandronic acid': 'acide ibandronique', 'zoledronic acid': 'acide zoledronique',
  'pamidronate disodium': 'acide pamidronique', 'pamidronate': 'acide pamidronique', 'risedronate sodium': 'acide risedronique', 'risedronate': 'acide risedronique',
  'niflumic acid': 'acide niflumique', 'ursodeoxycholic acid': 'acide ursodesoxycholique', 'valproic acid': 'acide valproique', 'sodium valproate': 'acide valproique', 'valproate': 'acide valproique',
  'insulin human': 'insuline', 'insulin human rdna': 'insuline', 'insulin detemir': 'insuline', 'insulin glulisine': 'insuline', 'insulin icodec': 'insuline', 'insulin efsitora alfa': 'insuline',
  'isavuconazonium sulfate': 'isavuconazole', 'isavuconazonium': 'isavuconazole', 'lanthanum': 'lanthane', 'lanthanum carbonate': 'lanthane',
  'macrogol 3350': 'macrogol', 'macrogol 4000': 'macrogol',
  'magnesium hydroxide': 'magnesium (hydroxyde de)', 'magnesium trisilicate': 'magnesium (trisilicate de)', 'magnesium oxide': 'magnésium', 'magnesium carbonate': 'magnésium',
  'magnesium carbonate heavy': 'magnésium', 'magnesium aspartate dihydrate': 'magnésium', 'magnesium gluconate': 'magnésium', 'magnesium lactate dihydrate': 'magnésium',
  'methylthioninium chloride': 'bleu de methylene', 'methylthioninium': 'bleu de methylene', 'mitomycin': 'mitomycine c',
  'mycophenolic acid': 'mycophenolate sodique', 'mycophenolate mofetil': 'mycophenolate mofetil', 'mycophenolate sodium': 'mycophenolate sodique',
  'neostigmine metilsulfate': 'neostigmine', 'nicotine resinate': 'nicotine', 'nicotine polacrilex': 'nicotine',
  'paclitaxel albumin bound': 'paclitaxel', 'peginterferon alfa 2a': 'peg-interferon alfa-2a', 'pentamidine diisetionate': 'pentamidine', 'piperaquine tetraphosphate tetrahydrate': 'pipéraquine',
  'potassium chloride': 'potassium', 'potassium gluconate': 'potassium', 'potassium hydrogen carbonate': 'potassium', 'potassium citrate': 'potassium (citrate de)',
  'iodinated': 'povidone iodée', 'recombinant l asparaginase': 'asparaginase', 'crisantaspase': 'asparaginase',
  'retinol palmitate': 'vitamine a', 'retinol': 'vitamine a', 'sodium hydrogen carbonate': 'sodium (bicarbonate de)', 'sodium citrate': 'sodium (citrate de)',
  'sodium oxybate': 'oxybate de sodium', 'sodium picosulfate': 'sodium (picosulfate de)', 'sodium fluoride': 'fluor',
  'sulfadiazine silver': 'sulfadiazine', 'tenofovir disoproxil': 'tenofovir disoproxil', 'tenofovir disoproxil fumarate': 'tenofovir disoproxil', 'tenofovir disoproxil maleate': 'tenofovir disoproxil', 'tenofovir disoproxil phosphate': 'tenofovir disoproxil', 'tenofovir disoproxil succinate': 'tenofovir disoproxil',
  'piroxicam betadex': 'piroxicam', 'sodium picosulfate monohydrate': 'sodium (picosulfate de)', 'brentuximab vedotin': 'brentuximab', 'inotuzumab ozogamicin': 'inotuzumab', 'certolizumab pegol': 'certolizumab', 'sacituzumab govitecan': 'sacituzumab', 'melphalan flufenamide': 'melphalan', 'calcium gluconate monohydrate': 'calcium',
  'tenofovir alafenamide': 'tenofovir alafénamide',
  'zinc gluconate': 'zinc', 'zinc sulfate': 'zinc', 'zinc acetate dihydrate': 'zinc',
  'cassia angustifolia vahl polvo de frutos': "sene de l'inde",
  'phenprocoumon': 'phenprocoumone', 'ketorolac trometamol': 'kétorolac', 'ketorolac': 'kétorolac', 'torasemide': 'torasémide', 'gliquidone': 'gliquidone',
  'dexamethasone isonicotinate': 'dexamethasone', 'dexamethasone base': 'dexamethasone', 'hydrocortisone butyrate': 'hydrocortisone', 'hydrocortisone hydrogen succinate': 'hydrocortisone',
  'diclofenac diethylamine': 'diclofenac', 'diclofenac epolamine': 'diclofenac', 'erythromycin ethylsuccinate': 'erythromycine',
  'flucloxacillin magnesium octahydrate': 'flucloxacilline', 'methenamine hippurate': 'methenamine', 'methylprednisolone aceponate': 'methylprednisolone', 'methylprednisolone hydrogen succinate': 'methylprednisolone',
  'fostamatinib disodium hexahydrate': 'fostamatinib', 'foscarnet sodium hexahydrate': 'foscarnet', 'candesartan cilexetil': 'candesartan cilexetil', 'candesartan': 'candesartan cilexetil',
  'testosterone isocaproate': 'testosterone', 'testosterone phenylpropionate': 'testosterone', 'paracetamol dc 90': 'paracetamol', 'cangrelor tetrasodium': 'cangrélor',
  'darunavir ethanolate': 'darunavir', 'dextran 70': 'dextran', 'interferon alfa 2b': 'interferon alfa',
  'dry extract of st john s wort der 3 5 1': 'millepertuis',
  'anti t lymphocyte immunoglobulin for human use': 'immunoglobuline de lapin anti-lymphocyte t humain',
  'yellow fever virus strain 17d 204 live': 'virus de la fievre jaune',
};

/** Produits dont la composition publiée ne se découpe pas en substances (vaccins vivants, plantes). */
export const PRODUITS = {
  'priorix tetra': ['virus de la rougeole', 'virus des oreillons', 'virus rubeoleux', 'virus varicelle-zona'],
  proquad: ['virus de la rougeole', 'virus des oreillons', 'virus rubeoleux', 'virus varicelle-zona'],
  priorix: ['virus de la rougeole', 'virus des oreillons', 'virus rubeoleux'],
  'm m rvaxpro': ['virus de la rougeole', 'virus des oreillons', 'virus rubeoleux'],
  varilrix: ['virus varicelle-zona'],
  varivax: ['virus varicelle-zona'],
  stamaril: ['virus de la fievre jaune'],
  rotarix: ['rotavirus'],
  rotateq: ['rotavirus'],
  fluenz: ['virus vivant atténué de la grippe'],
  bcg: ['bcg'],
  oncotice: ['bcg'],
  hyperiplant: ['millepertuis'],
  tanakan: ['ginkgo'],
  tavonin: ['ginkgo'],
  tavoforce: ['ginkgo'],
  focuzine: ['ginkgo'],
};

/** Minéraux : souvent un simple sel (« losartan potassium ») ou un électrolyte de perfusion. */
export const MINERAUX = ['potassium', 'potassium (citrate de)', 'calcium', 'magnésium', 'magnesium (hydroxyde de)', 'zinc', 'fluor',
  'sodium (bicarbonate de)', 'sodium (citrate de)', "oxyde d'aluminium", 'fer', 'acide ascorbique'];

// ─── Voies locales ───
/**
 * Informations générales du thésaurus, page 2 : « Les voies locales ne sont pas concernées par les
 * interactions des voies systémiques, sauf » ces substances. S'y ajoutent les hormones et
 * dérivés nitrés appliqués sur la peau pour un effet général.
 */
export const LOCAL_CONCERNE = ['miconazole', 'econazole', 'pilocarpine', 'eskétamine', 'desmopressine', 'ephedrine', 'dihydroergotamine', 'fentanyl', 'sumatriptan',
  'virus vivant atténué de la grippe', 'povidone iodée', 'merbromine', 'thiomersal', 'benzalkonium', 'cetalkonium', 'nonoxynol 9',
  'betaxolol', 'carteolol', 'levobunolol', 'timolol',
  'testosterone', 'androstanolone', 'estradiol', 'estriol', 'progesterone', 'trinitrine', 'scopolamine', 'nicotine', 'buprenorphine',
  'rivastigmine', 'rotigotine', 'oxybutynine'];
