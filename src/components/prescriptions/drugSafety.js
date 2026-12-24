/**
 * Socle commun des contrôles de sécurité d'une prescription : interactions,
 * allergies et doublons. Fonctions pures, sans React.
 *
 * Les écrans de prescription avaient chacun leur propre copie de ces règles,
 * avec des défauts différents (accents, marques belges, une seule classe par
 * médicament). Une règle ajoutée ici vaut pour tous.
 *
 * Les interactions viennent du thésaurus de l'ANSM (interactionBase.js), chargé à
 * la demande. Tant qu'il ne l'est pas, seules les règles de secours ci-dessous
 * servent, et `baseStatus` permet de le dire. Rien de tout cela ne remplace le RCP
 * ni un logiciel certifié : les écrans doivent toujours afficher `unknownDrugs` et
 * ne jamais conclure à l'absence de risque.
 */

import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';
import { dateLocale } from '../../i18n/dateLocale.js';
import { getInteractionBase, getInteractionBaseStatus } from './interactionBase.js';

// ─── Texte ───
export const normalizeText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Vrai si un mot de `text` commence par `term` (les deux normalisés). */
const hasTerm = (text, term) => ` ${text}`.includes(` ${term}`);

// ─── Substances : [identifiant, classes, débuts de noms (DCI et marques)] ───
const SUBSTANCES = [
  ['paracetamol', ['paracetamol'], ['paracetamol', 'dafalgan', 'doliprane', 'efferalgan', 'perdolan', 'panadol', 'algostase', 'zaldiar', 'algotra']],
  ['ibuprofene', ['ains'], ['ibuprofen', 'advil', 'nurofen', 'brufen', 'spidifen', 'malafene', 'perviam', 'ibu slow']],
  ['aceclofenac', ['ains'], ['aceclofenac', 'biofenac', 'air tal']],
  ['dexketoprofene', ['ains'], ['dexketoprofen']],
  ['diclofenac', ['ains'], ['diclofenac', 'voltaren', 'cataflam', 'motifene']],
  ['naproxene', ['ains'], ['naproxen', 'aleve', 'apranax', 'naprosyne']],
  ['ketoprofene', ['ains'], ['ketoprofen', 'profenid', 'rofenid', 'fastum']],
  ['piroxicam', ['ains'], ['piroxicam', 'feldene', 'brexine']],
  ['meloxicam', ['ains'], ['meloxicam', 'mobic']],
  ['indometacine', ['ains'], ['indometacin', 'indocid', 'dolcidium']],
  ['ketorolac', ['ains'], ['ketorolac', 'taradyl']],
  ['celecoxib', ['ains'], ['celecoxib', 'celebrex']],
  ['etoricoxib', ['ains'], ['etoricoxib', 'arcoxia']],
  ['aspirine', ['aspirine'], ['aspirin', 'aspegic', 'cardioaspirin', 'asaflow', 'acide acetylsalicylique', 'acetylsalicyl', 'cardiphar', 'sedergine']],
  ['warfarine', ['warfarine'], ['warfarin', 'coumadine', 'marevan']],
  ['acenocoumarol', ['warfarine'], ['acenocoumarol', 'sintrom']],
  ['phenprocoumone', ['warfarine'], ['phenprocoumon', 'fenprocoumon', 'marcoumar']],
  ['rivaroxaban', ['rivaroxaban', 'anticoagulant_direct'], ['rivaroxaban', 'xarelto']],
  ['apixaban', ['apixaban', 'anticoagulant_direct'], ['apixaban', 'eliquis']],
  ['dabigatran', ['anticoagulant_direct'], ['dabigatran', 'pradaxa']],
  ['edoxaban', ['anticoagulant_direct'], ['edoxaban', 'lixiana']],
  ['lisinopril', ['iec'], ['lisinopril', 'zestril', 'zestoretic', 'novatec']],
  ['ramipril', ['iec'], ['ramipril', 'triatec', 'tritace']],
  ['enalapril', ['iec'], ['enalapril', 'renitec']],
  ['perindopril', ['iec'], ['perindopril', 'coversyl', 'coveram']],
  ['captopril', ['iec'], ['captopril', 'capoten']],
  ['losartan', ['iec'], ['losartan', 'cozaar', 'loortan']],
  ['valsartan', ['iec'], ['valsartan', 'tareg', 'diovane', 'exforge', 'entresto']],
  ['candesartan', ['iec'], ['candesartan', 'atacand']],
  ['irbesartan', ['iec'], ['irbesartan', 'aprovel']],
  ['olmesartan', ['iec'], ['olmesartan', 'olmetec', 'belsar']],
  ['telmisartan', ['iec'], ['telmisartan', 'micardis']],
  ['bisoprolol', ['betabloquant'], ['bisoprolol', 'emconcor', 'concor', 'isoten', 'emcor', 'cardensiel']],
  ['metoprolol', ['betabloquant'], ['metoprolol', 'seloken', 'selozok', 'slow lopresor']],
  ['atenolol', ['betabloquant'], ['atenolol', 'tenormin']],
  ['propranolol', ['betabloquant'], ['propranolol', 'inderal']],
  ['nebivolol', ['betabloquant'], ['nebivolol', 'nobiten', 'hypoloc']],
  ['carvedilol', ['betabloquant'], ['carvedilol', 'kredex', 'dimitone']],
  ['sotalol', ['betabloquant'], ['sotalol', 'sotalex']],
  ['celiprolol', ['betabloquant'], ['celiprolol', 'selectol']],
  ['verapamil', ['verapamil'], ['verapamil', 'isoptine', 'lodixal']],
  ['diltiazem', ['diltiazem'], ['diltiazem', 'tildiem']],
  ['amlodipine', ['amlodipine'], ['amlodipin', 'amlor', 'exforge', 'coveram']],
  ['digoxine', ['digoxine'], ['digoxin', 'lanoxin']],
  ['amiodarone', ['amiodarone'], ['amiodaron', 'cordarone']],
  ['atorvastatine', ['statine'], ['atorvastatin', 'lipitor', 'tahor', 'totalip']],
  ['simvastatine', ['statine', 'simvastatine'], ['simvastatin', 'zocor', 'inegy']],
  ['rosuvastatine', ['statine'], ['rosuvastatin', 'crestor']],
  ['pravastatine', ['statine'], ['pravastatin', 'pravasine', 'elisor']],
  ['fluvastatine', ['statine'], ['fluvastatin', 'lescol']],
  ['fenofibrate', ['fibrate'], ['fenofibrat', 'fenofibraat', 'lipanthyl']],
  ['gemfibrozil', ['fibrate'], ['gemfibrozil', 'lipur']],
  ['ciprofibrate', ['fibrate'], ['ciprofibrat', 'ciprofibraat', 'hyperlipen']],
  ['bezafibrate', ['fibrate'], ['bezafibrat', 'bezafibraat', 'cedur']],
  ['metformine', ['metformine'], ['metformin', 'glucophage', 'stagid', 'metformax', 'janumet', 'eucreas']],
  ['glibenclamide', ['sulfamide'], ['glibenclamid', 'daonil', 'euglucon']],
  ['gliclazide', ['sulfamide'], ['gliclazid', 'diamicron', 'uni diamicron']],
  ['glimepiride', ['sulfamide'], ['glimepirid', 'amarylle']],
  ['glipizide', ['sulfamide'], ['glipizid', 'glibenese', 'minidiab']],
  ['gliquidone', ['sulfamide'], ['gliquidon', 'glurenorm']],
  ['fluoxetine', ['isrs'], ['fluoxetin', 'prozac']],
  ['sertraline', ['isrs'], ['sertralin', 'zoloft', 'serlain']],
  ['paroxetine', ['isrs'], ['paroxetin', 'deroxat', 'seroxat']],
  ['escitalopram', ['isrs'], ['escitalopram', 'seroplex', 'sipralexa']],
  ['citalopram', ['isrs'], ['citalopram', 'seropram', 'cipramil']],
  ['fluvoxamine', ['isrs'], ['fluvoxamin', 'floxyfral']],
  ['venlafaxine', ['isrs'], ['venlafaxin', 'effexor', 'efexor']],
  ['duloxetine', ['isrs'], ['duloxetin', 'cymbalta']],
  ['moclobemide', ['imao'], ['moclobemid', 'aurorix']],
  ['phenelzine', ['imao'], ['phenelzin', 'fenelzin', 'nardelzine']],
  ['tranylcypromine', ['imao'], ['tranylcypromin', 'parnate']],
  ['selegiline', ['imao'], ['selegilin', 'eldepryl']],
  ['rasagiline', ['imao'], ['rasagilin', 'azilect']],
  ['imao', ['imao'], ['imao']],
  ['diazepam', ['benzodiazepine'], ['diazepam', 'valium']],
  ['alprazolam', ['benzodiazepine'], ['alprazolam', 'xanax']],
  ['lorazepam', ['benzodiazepine'], ['lorazepam', 'temesta', 'serenase']],
  ['bromazepam', ['benzodiazepine'], ['bromazepam', 'lexomil', 'lexotan']],
  ['clonazepam', ['benzodiazepine'], ['clonazepam', 'rivotril']],
  ['oxazepam', ['benzodiazepine'], ['oxazepam', 'seresta']],
  ['lormetazepam', ['benzodiazepine'], ['lormetazepam', 'loramet', 'noctamid', 'stilaze']],
  ['prazepam', ['benzodiazepine'], ['prazepam', 'lysanxia']],
  ['clorazepate', ['benzodiazepine'], ['clorazepat', 'clorazepaat', 'tranxene']],
  ['midazolam', ['benzodiazepine'], ['midazolam', 'dormicum', 'buccolam']],
  ['nitrazepam', ['benzodiazepine'], ['nitrazepam', 'mogadon']],
  ['clobazam', ['benzodiazepine'], ['clobazam', 'frisium']],
  ['tramadol', ['tramadol', 'opioide'], ['tramadol', 'contramal', 'topalgic', 'tradonal', 'dolzam', 'zaldiar', 'algotra']],
  ['morphine', ['opioide'], ['morphin', 'morfin', 'ms contin', 'ms direct', 'oramorph']],
  ['codeine', ['opioide'], ['codein', 'bronchodine']],
  ['oxycodone', ['opioide'], ['oxycodon', 'oxycontin', 'oxynorm', 'targinact']],
  ['fentanyl', ['opioide'], ['fentanyl', 'durogesic', 'matrifen']],
  ['hydromorphone', ['opioide'], ['hydromorphon', 'hydromorfon', 'palladone']],
  ['buprenorphine', ['opioide'], ['buprenorphin', 'buprenorfin', 'temgesic', 'transtec', 'subutex', 'suboxone']],
  ['methadone', ['opioide'], ['methadon', 'mephenon']],
  ['tilidine', ['opioide'], ['tilidin', 'valtran', 'tinalox']],
  ['tapentadol', ['opioide'], ['tapentadol', 'palexia']],
  ['ciprofloxacine', ['fluoroquinolone'], ['ciprofloxacin', 'ciflox', 'ciproxin']],
  ['levofloxacine', ['fluoroquinolone'], ['levofloxacin', 'tavanic']],
  ['moxifloxacine', ['fluoroquinolone'], ['moxifloxacin', 'avelox']],
  ['ofloxacine', ['fluoroquinolone'], ['ofloxacin', 'tarivid']],
  ['norfloxacine', ['fluoroquinolone'], ['norfloxacin', 'zoroxin']],
  ['clarithromycine', ['macrolide', 'clarithromycine'], ['clarithromycin', 'claritromycin', 'zeclar', 'biclar', 'heliclar']],
  ['erythromycine', ['macrolide'], ['erythromycin', 'erytromycin', 'erythroforte']],
  ['azithromycine', ['macrolide'], ['azithromycin', 'azitromycin', 'zithromax', 'zitromax']],
  ['roxithromycine', ['macrolide'], ['roxithromycin', 'roxitromycin', 'rulid']],
  ['amoxicilline', ['penicilline'], ['amoxicillin', 'amoxiclav', 'augmentin', 'clamoxyl', 'amoxypen']],
  ['ampicilline', ['penicilline'], ['ampicillin', 'penbritin']],
  ['flucloxacilline', ['penicilline'], ['flucloxacillin', 'floxapen', 'staphycid']],
  ['penicilline', ['penicilline'], ['penicillin', 'benzylpenicillin', 'phenoxymethylpenicillin', 'penadur', 'peni oral']],
  ['piperacilline', ['penicilline'], ['piperacillin', 'tazocin']],
  ['temocilline', ['penicilline'], ['temocillin', 'negaban']],
  ['cefuroxime', ['cephalosporine'], ['cefuroxim', 'zinnat', 'zinacef']],
  ['cefadroxil', ['cephalosporine'], ['cefadroxil', 'duracef']],
  ['cefazoline', ['cephalosporine'], ['cefazolin', 'cefacidal']],
  ['cefalexine', ['cephalosporine'], ['cefalexin', 'keforal']],
  ['ceftriaxone', ['cephalosporine'], ['ceftriaxon', 'rocephin']],
  ['ceftazidime', ['cephalosporine'], ['ceftazidim', 'glazidim']],
  ['sulfamethoxazole', ['sulfamide_antibio'], ['sulfamethoxazol', 'cotrimoxazol', 'co trimoxazol', 'bactrim', 'eusaprim']],
  ['sulfasalazine', ['sulfamide_antibio'], ['sulfasalazin', 'salazopyrin']],
  ['sulfadiazine', ['sulfamide_antibio'], ['sulfadiazin', 'flammazine']],
  ['metronidazole', ['metronidazole'], ['metronidazol', 'flagyl']],
  ['prednisone', ['corticoide'], ['prednison', 'cortancyl']],
  ['prednisolone', ['corticoide'], ['prednisolon', 'solupred']],
  ['methylprednisolone', ['corticoide'], ['methylprednisolon', 'medrol', 'solu medrol']],
  ['dexamethasone', ['corticoide'], ['dexamethason', 'aacidexam']],
  ['betamethasone', ['corticoide'], ['betamethason', 'celestone']],
  ['lithium', ['lithium'], ['lithium', 'teralithe', 'maniprex', 'camcolit']],
  ['allopurinol', ['allopurinol'], ['allopurinol', 'zyloric']],
  ['azathioprine', ['azathioprine'], ['azathioprin', 'imurel', 'imuran']],
  ['methotrexate', ['methotrexate'], ['methotrexat', 'methotrexaat', 'novatrex', 'metoject', 'ledertrexate']],
  ['fluconazole', ['fluconazole'], ['fluconazol', 'triflucan', 'diflucan']],
  ['omeprazole', ['ipp'], ['omeprazol', 'losec', 'acidozol']],
  ['pantoprazole', ['ipp'], ['pantoprazol', 'pantomed']],
  ['esomeprazole', ['ipp'], ['esomeprazol', 'nexiam', 'inexium']],
  ['lansoprazole', ['ipp'], ['lansoprazol', 'dakar']],
  ['rabeprazole', ['ipp'], ['rabeprazol', 'pariet']],
  ['furosemide', ['diuretique'], ['furosemid', 'lasix']],
  ['bumetanide', ['diuretique'], ['bumetanid', 'burinex']],
  ['torasemide', ['diuretique'], ['torasemid', 'torrem']],
  ['hydrochlorothiazide', ['diuretique'], ['hydrochlorothiazid', 'hydrochloorthiazid', 'zestoretic']],
  ['chlortalidone', ['diuretique'], ['chlortalidon', 'chlorthalidon', 'chloortalidon', 'chloorthalidon', 'hygroton']],
  ['indapamide', ['diuretique'], ['indapamid', 'fludex', 'coversyl plus']],
  ['spironolactone', ['diuretique'], ['spironolacton', 'aldactone']],
  ['potassium', ['potassium'], ['potassium', 'kalium', 'diffu k', 'kaleorid', 'ultra k']],
  ['levothyroxine', ['levothyroxine'], ['levothyroxin', 'euthyrox', 'l thyroxine', 'thyrax', 'elthyrone']],
  ['alcool', ['alcool'], ['alcool', 'alcohol', 'ethanol']],
  ['iode', ['iode'], ['iode', 'jodium', 'jood', 'iohexol', 'omnipaque', 'visipaque', 'iodixanol', 'ultravist', 'iomeron']],
];

// Codes ATC → classes : utiles quand le nom commercial n'est pas répertorié.
const ATC_CLASSES = [
  ['M01A', 'ains'], ['B01AA', 'warfarine'], ['B01AF', 'anticoagulant_direct'], ['B01AE07', 'anticoagulant_direct'],
  ['C09A', 'iec'], ['C09B', 'iec'], ['C09C', 'iec'], ['C09D', 'iec'], ['C07', 'betabloquant'], ['C08DA01', 'verapamil'],
  ['C10AA', 'statine'], ['C10AB', 'fibrate'], ['C03', 'diuretique'], ['A10BB', 'sulfamide'], ['A12BA', 'potassium'],
  ['N06AB', 'isrs'], ['N06AF', 'imao'], ['N06AG', 'imao'], ['N05BA', 'benzodiazepine'], ['N05CD', 'benzodiazepine'],
  ['N02A', 'opioide'], ['J01MA', 'fluoroquinolone'], ['J01FA', 'macrolide'], ['J01C', 'penicilline'],
  ['J01DB', 'cephalosporine'], ['J01DC', 'cephalosporine'], ['J01DD', 'cephalosporine'], ['J01DE', 'cephalosporine'],
  ['J01E', 'sulfamide_antibio'], ['H02AB', 'corticoide'], ['A02BC', 'ipp'],
];

/** Catégories choisies à la main dans MedicationManager, quand elles ne portent pas le nom d'une classe. */
const CUSTOM_CATEGORIES = { anticoagulant: 'anticoagulant_direct', 'antiagrégant': 'aspirine' };

const CLASS_LABELS = {
  ains: 'AINS',
  aspirine: 'aspirine',
  warfarine: 'antivitamine K',
  anticoagulant_direct: 'anticoagulant oral direct',
  iec: 'IEC / sartan',
  betabloquant: 'bêtabloquant',
  statine: 'statine',
  fibrate: 'fibrate',
  sulfamide: 'sulfamide hypoglycémiant',
  isrs: 'ISRS / IRSN',
  benzodiazepine: 'benzodiazépine',
  opioide: 'opioïde',
  fluoroquinolone: 'fluoroquinolone',
  macrolide: 'macrolide',
  penicilline: 'pénicilline',
  cephalosporine: 'céphalosporine',
  sulfamide_antibio: 'sulfamide anti-infectieux',
  corticoide: 'corticoïde',
  ipp: 'IPP',
};

// ─── Règles de secours ───
/**
 * Elles servent seules si le thésaurus n'est pas chargé, puis restent un filet : une
 * alerte d'ici ne s'efface que devant une alerte officielle au moins aussi grave sur
 * le même risque (`about`).
 */
export const DRUG_INTERACTIONS = [
  { drug1: 'warfarine', drug2: 'aspirine', about: /hémorrag/i, severity: 'high', desc: 'Risque hémorragique majeur', action: 'Éviter ou surveillance INR étroite' },
  { drug1: 'warfarine', drug2: 'ains', about: /hémorrag/i, severity: 'high', desc: 'Risque hémorragique par les AINS', action: 'Préférer paracétamol' },
  { drug1: 'warfarine', drug2: 'paracetamol', about: /antivitamine|hémorrag/i, severity: 'low', desc: 'Légère augmentation INR si usage prolongé', action: 'Surveillance INR' },
  { drug1: 'anticoagulant_direct', drug2: 'ains', about: /hémorrag/i, severity: 'high', desc: 'Risque hémorragique majoré par les AINS', action: 'Éviter ; préférer le paracétamol' },
  { drug1: 'anticoagulant_direct', drug2: 'aspirine', about: /hémorrag/i, severity: 'high', desc: 'Risque hémorragique majoré', action: 'Éviter, sauf indication cardiologique établie' },
  { drug1: 'digoxine', drug2: 'amiodarone', about: /digox/i, severity: 'high', desc: 'Toxicité digoxine augmentée', action: 'Réduire dose digoxine 50%' },
  { drug1: 'betabloquant', drug2: 'verapamil', about: /automatisme|conduction|bradycard/i, severity: 'critical', desc: 'Bradycardie sévère, BAV', action: 'Association contre-indiquée' },
  { drug1: 'iec', drug2: 'potassium', about: /hyperkali/i, severity: 'medium', desc: 'Risque hyperkaliémie', action: 'Surveillance kaliémie' },
  { drug1: 'iec', drug2: 'ains', about: /rénal/i, severity: 'medium', desc: 'Diminution effet antihypertenseur, risque IRA', action: 'Surveillance TA et fonction rénale' },
  { drug1: 'statine', drug2: 'fibrate', about: /rhabdo|muscul/i, severity: 'medium', desc: 'Risque rhabdomyolyse', action: 'Surveillance CPK' },
  { drug1: 'simvastatine', drug2: 'amiodarone', about: /rhabdo|muscul/i, severity: 'high', desc: 'Risque myopathie sévère', action: 'Max 20mg simvastatine/j' },
  { drug1: 'macrolide', drug2: 'statine', about: /rhabdo|muscul/i, severity: 'medium', desc: 'Risque rhabdomyolyse par CYP3A4', action: 'Préférer azithromycine ou suspendre statine' },
  { drug1: 'clarithromycine', drug2: 'simvastatine', about: /rhabdo|muscul/i, severity: 'high', desc: 'Myopathie sévère', action: 'Suspendre statine' },
  { drug1: 'isrs', drug2: 'imao', about: /sérotonin/i, severity: 'critical', desc: 'Syndrome sérotoninergique fatal', action: 'CI absolue, délai 14 jours' },
  { drug1: 'isrs', drug2: 'tramadol', about: /sérotonin/i, severity: 'medium', desc: 'Risque syndrome sérotoninergique', action: 'Surveillance clinique' },
  { drug1: 'benzodiazepine', drug2: 'opioide', about: /respiratoire/i, severity: 'high', desc: 'Dépression respiratoire', action: 'Éviter ou réduire doses' },
  { drug1: 'lithium', drug2: 'ains', about: /lithi/i, severity: 'high', desc: 'Toxicité lithium', action: 'Éviter AINS ou surveillance lithiémie' },
  { drug1: 'lithium', drug2: 'diuretique', about: /lithi/i, severity: 'high', desc: 'Toxicité lithium par déshydratation', action: 'Surveillance lithiémie' },
  { drug1: 'fluoroquinolone', drug2: 'corticoide', about: /tend/i, severity: 'medium', desc: 'Risque tendinopathie/rupture', action: 'Information patient' },
  { drug1: 'metronidazole', drug2: 'alcool', about: /antabuse|chaleur|rougeur/i, severity: 'high', desc: 'Effet antabuse', action: 'Éviter alcool pendant traitement' },
  { drug1: 'metformine', drug2: 'iode', about: /lactique/i, severity: 'high', desc: 'Acidose lactique', action: 'Arrêt 48h avant/après contraste iodé' },
  { drug1: 'sulfamide', drug2: 'fluconazole', about: /hypoglyc/i, severity: 'medium', desc: 'Hypoglycémie', action: 'Surveillance glycémie' },
  { drug1: 'allopurinol', drug2: 'azathioprine', about: /médullaire|hématolog/i, severity: 'critical', desc: 'Toxicité hématologique majeure', action: 'Réduire azathioprine 75%' },
  { drug1: 'methotrexate', drug2: 'ains', about: /méthotrexate/i, severity: 'high', desc: 'Toxicité méthotrexate', action: 'Éviter AINS' },
  { drug1: 'isrs', drug2: 'ains', about: /hémorrag/i, severity: 'medium', desc: 'Risque hémorragique GI augmenté', action: 'Associer IPP si nécessaire' },
];

// Classes dont l'association de deux représentants signale un doublon.
const DUPLICATE_CLASSES = ['ains', 'warfarine', 'anticoagulant_direct', 'iec', 'betabloquant', 'statine', 'fibrate', 'sulfamide', 'isrs', 'benzodiazepine', 'opioide', 'fluoroquinolone', 'macrolide', 'penicilline', 'cephalosporine', 'corticoide', 'ipp'];

// Classes pour lesquelles une allergie à un représentant vaut alerte pour la classe.
const ALLERGY_CLASSES = ['penicilline', 'cephalosporine', 'ains', 'aspirine', 'macrolide', 'fluoroquinolone', 'sulfamide_antibio', 'opioide'];

// Termes de classe saisis par les médecins dans le champ « allergène », en français ou en néerlandais.
const ALLERGEN_CLASS_TERMS = [
  ['penicillin', ['penicilline']],
  ['betalactam', ['penicilline', 'cephalosporine']],
  ['beta lactam', ['penicilline', 'cephalosporine']],
  ['cephalosporin', ['cephalosporine']],
  ['cefalosporin', ['cephalosporine']],
  ['ains', ['ains', 'aspirine']],
  ['nsaid', ['ains', 'aspirine']],
  ['anti inflammatoir', ['ains', 'aspirine']],
  ['ontstekingsremmer', ['ains', 'aspirine']],
  ['macrolide', ['macrolide']],
  ['quinolone', ['fluoroquinolone']],
  ['fluoroquinolone', ['fluoroquinolone']],
  ['chinolon', ['fluoroquinolone']],
  ['fluorchinolon', ['fluoroquinolone']],
  ['fluorochinolon', ['fluoroquinolone']],
  ['sulfa', ['sulfamide_antibio']],
  ['sulfonamid', ['sulfamide_antibio']],
  ['opiace', ['opioide']],
  ['opiaat', ['opioide']],
  ['opiaten', ['opioide']],
  ['opioid', ['opioide']],
  ['morphinique', ['opioide']],
];

/**
 * Absence d'allergie notée par le médecin. La formule doit être complète : « Pas d'AINS »
 * ou « Aucune, sauf la pénicilline » sont des allergies.
 */
const NO_ALLERGY = /^(aucune?s?|pas d|pas de|sans|neant|nihil|geen|non|no|ras|rien( a signaler)?|nkda|no known|niets( te melden)?)( (allergies?|allergieen|allergy|geneesmiddelenallergie(en)?|voedselallergie(en)?|bekend|gekend|genoteerd|intolerances?|connue?s?|bekende?|gekende?|signalee?s?|rapportee?s?|notee?s?|particulieres?|notoires?|medicamenteuses?|alimentaires?|drug|a ce jour|actuellement|et|ou|ni))*$/;
/** On ne sait pas : ni une allergie, ni son absence. */
const NO_INFORMATION = /^(inconnue?s?|non connue?s?|non renseignee?s?|non precisee?s?|onbekend|niet (gekend|bekend|ingevuld)|geen (informatie|info|gegevens)( (beschikbaar|bekend|gekend))?|(pas d|aucune?) (informations?|infos?|donnees?|renseignements?)( (disponibles?|encodee?s?|connue?s?))?|\d+)$/;
/** « Pas d' » seul ne dit rien : il manque le mot suivant. */
const isAbsence = (text) => NO_ALLERGY.test(text) && !NO_INFORMATION.test(text) && !/^(pas de?|sans|no|no known)$/.test(text);

/** À afficher quand l'analyse ne trouve rien : jamais un feu vert. */
export const CBIP_URL = 'https://www.cbip.be';
export const LIMITED_LIST_NOTICE = "Rien trouvé dans le thésaurus de l'ANSM, l'agence française du médicament (édition du 15 septembre 2023, la dernière parue). L'absence d'alerte ne prouve pas l'absence de risque.";
/** Thésaurus absent : il ne reste que les règles de secours. */
export const FALLBACK_NOTICE = `La base d'interactions n'est pas chargée. Seules ${DRUG_INTERACTIONS.length} associations courantes sont vérifiées.`;

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
export const bySeverity = (a, b) => (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4);

/** Nom affichable d'un médicament, quelle que soit la forme reçue. */
export function getDrugName(drug) {
  if (typeof drug === 'string') return drug.trim();
  if (!drug || typeof drug !== 'object') return '';
  const name = drug.nom_produit || drug.product_name || drug.nom || drug.name || drug.drug_name
    || drug.substance_name || drug.substance || drug.dci || '';
  return typeof name === 'string' ? name.trim() : '';
}

/** Substances et classes reconnues dans un médicament (nom, DCI et code ATC). */
export function identifyDrug(drug) {
  const name = getDrugName(drug);
  const extra = drug && typeof drug === 'object'
    ? [drug.substance_name, drug.substance, drug.dci, drug.generic_name].filter(v => typeof v === 'string')
    : [];
  const text = normalizeText([name, ...extra].join(' '));
  const substances = new Set();
  const classes = new Set();

  if (text) {
    for (const [id, cats, terms] of SUBSTANCES) {
      if (terms.some(term => hasTerm(text, term))) {
        substances.add(id);
        cats.forEach(c => classes.add(c));
      }
    }
  }

  const atc = (drug && typeof drug === 'object' && typeof drug.atc_code === 'string') ? drug.atc_code.toUpperCase() : '';
  if (atc) {
    for (const [prefix, cat] of ATC_CLASSES) if (atc.startsWith(prefix)) classes.add(cat);
  }

  if (drug?.interactionCategory) classes.add(CUSTOM_CATEGORIES[drug.interactionCategory] || drug.interactionCategory);

  // « Losartan potassium », « amoxicilline / clavulanate de potassium » : le
  // potassium n'y est qu'un sel, pas un apport potassique.
  if (substances.has('potassium') && substances.size > 1) {
    substances.delete('potassium');
    classes.delete('potassium');
  }
  // Les associations « Co-… » d'un IEC, sartan ou bêtabloquant contiennent un thiazidique.
  if (text.startsWith('co ') && (classes.has('iec') || classes.has('betabloquant'))) classes.add('diuretique');

  return { name, text, substances, classes, known: substances.size > 0 || classes.size > 0 };
}

/** Ni entre parenthèses (« Pénicilline (éruption, 2009) »), ni dans un nombre (« 2,5 mg »). */
const SEPARATORS = /(?:[;\n]|,(?!\d)|(?<!\d),)+(?![^()]*\))/;

const toList = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(SEPARATORS).map(item => item.trim()).filter(Boolean);
  return value ? [value] : [];
};

/** « Metformine 850 mg, 2 par jour » : la suite est une posologie, pas un second médicament. */
const POSOLOGY = /^(\d+(-\d+)+|[\d½/.,x× ]+(x|×|fois|par|le|la|au|dd|co|cp|caps?|comprim|g[eé]lule|goutte|bouff|inhal|sachet|patch|amp|inject|mg|g|ml|µg|mcg|ui|unit|matin|midi|soir|jour|dose|\/|$)|(le |au |a |à )?(matin|midi|soir|coucher|lever|repas|jeun)|avant|apr[eè]s|pendant|si (besoin|douleur|n[eé]cessaire)|une? |deux |demi)/i;

const joinPosology = (items) => items.reduce((list, item) => {
  if (typeof item === 'string' && list.length > 0 && typeof list.at(-1) === 'string' && POSOLOGY.test(item)) {
    list[list.length - 1] += `, ${item}`;
  } else {
    list.push(item);
  }
  return list;
}, []);

/**
 * `Patient.medicaments_actuels` contient soit un texte « a, b », soit le tableau
 * JSON écrit par MedicationManager. Découpé sur ses virgules, ce tableau ne donne
 * aucun nom de médicament lisible, et les traitements arrêtés y restent.
 */
const parseStoredDrugs = (value) => {
  if (typeof value !== 'string' || !value.trim().startsWith('[')) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : value;
  } catch {
    return value;
  }
};

/** Médicaments (texte libre, JSON, tableau de noms ou d'objets) → éléments nommés, sans les traitements arrêtés. */
export const toDrugList = (value) => joinPosology(toList(parseStoredDrugs(value)))
  .filter(item => getDrugName(item) && !item?.archived);

/** Allergies (texte libre, Allergy ou MedicalHistory) → { label, reaction, severity }. */
export function toAllergyList(value) {
  return toList(value).filter(item => !item?.deleted_at).map(item => {
    if (typeof item === 'string') return { label: item.trim() };
    if (!item || typeof item !== 'object') return { label: '' };
    const label = item.label || item.allergen || item.title || item.name || item.substance || '';
    return { label: String(label).trim(), reaction: item.reaction || '', severity: item.severity || '' };
  }).filter(a => {
    const text = normalizeText(a.label);
    return text.length > 1 && !isAbsence(text) && !NO_INFORMATION.test(text);
  });
}

/**
 * Allergies d'un patient, toutes sources réunies : texte de la fiche, entité
 * Allergy et antécédents de type allergie. Les éléments archivés, résolus ou
 * inactifs sont écartés.
 */
export const mergeAllergies = ({ freeText, allergies = [], histories = [] }) => {
  const known = new Map();
  toAllergyList([
    ...toAllergyList(freeText),
    ...allergies.filter(a => !['INACTIVE', 'RESOLVED'].includes(a.status)),
    ...histories.filter(h => h.type === 'allergie' && h.is_active !== false),
  ]).forEach((allergy) => {
    const key = normalizeText(allergy.label.replace(/\([^)]*\)/g, ' ')) || normalizeText(allergy.label);
    const same = known.get(key);
    // Citée deux fois : une seule ligne, sans perdre la réaction ni la gravité notées ailleurs.
    known.set(key, same ? {
      ...same,
      label: same.label.length >= allergy.label.length ? same.label : allergy.label,
      reaction: same.reaction || allergy.reaction,
      severity: same.severity || allergy.severity,
    } : allergy);
  });
  return [...known.values()];
};

/**
 * Ce que l'écran peut dire des allergies d'un patient. Un champ vide ne vaut pas
 * « aucune allergie » : seule une mention écrite par le médecin le permet.
 *
 * @param {object} source  `allergies` (liste de toAllergyList), `freeText` (Patient.allergies),
 *                         `isLoading`, `dataUnavailable` (voir usePatientSafetyData)
 * @returns {{status: 'known'|'none'|'unknown'|'loading'|'error', label: string}}
 */
export function describeAllergies({ allergies = [], freeText = '', isLoading = false, dataUnavailable = false }) {
  const labels = new Map(allergies.map(a => [normalizeText(a.label), a.label]));
  if (labels.size > 0) {
    return { status: 'known', label: [...labels.values()].join(', ') + (dataUnavailable && !isLoading ? ' (liste incomplète : lecture impossible)' : '') };
  }
  if (isLoading) return { status: 'loading', label: 'Lecture des allergies…' };
  if (dataUnavailable) return { status: 'error', label: "Les allergies n'ont pas pu être lues" };
  if (toList(freeText).some((item) => typeof item === 'string' && isAbsence(normalizeText(item)))) {
    return { status: 'none', label: 'Aucune allergie connue (noté au dossier)' };
  }
  return { status: 'unknown', label: 'Allergies non renseignées' };
}

/** Substances du thésaurus dans un médicament déjà passé par identifyDrug, ou null si la base n'est pas chargée. */
function identifyOfficial(drug, { name, substances }) {
  const base = getInteractionBase();
  if (!base) return null;
  const field = (...keys) => keys.map(key => drug?.[key]).filter(v => typeof v === 'string' || typeof v === 'number');
  const text = [name, ...field('substance_name', 'substance', 'dci', 'generic_name')].join(' ; ');
  return base.identify(text, [...substances], field('dosage_prescribed', 'strength', 'unit', 'dosage', 'form', 'forme').join(' '));
}

/** Règle de secours la plus grave pour ce couple, si elle existe. */
const findFallbackRule = (a, b) => DRUG_INTERACTIONS
  .filter(rule => (a.classes.has(rule.drug1) && b.classes.has(rule.drug2)) || (a.classes.has(rule.drug2) && b.classes.has(rule.drug1)))
  .sort(bySeverity)[0];

/**
 * Interactions connues entre les médicaments prescrits et le traitement en cours.
 *
 * Une alerte par couple de médicaments, la plus grave ; `more` contient les autres.
 * `source` vaut « ansm » (texte officiel, avec `levelLabel`, `official` et la page
 * du thésaurus) ou « app » (règle de secours).
 */
export function findInteractions(prescribed, current = []) {
  const read = (isNew) => (drug) => {
    const identified = identifyDrug(drug);
    return { ...identified, official: identifyOfficial(drug, identified), isNew };
  };
  const items = [...toDrugList(prescribed).map(read(true)), ...toDrugList(current).map(read(false))];
  const base = getInteractionBase();
  const found = new Map();
  const keep = (key, list, context) => {
    if (list.length === 0) return;
    const [main, ...more] = list;
    const previous = found.get(key);
    if (!previous || bySeverity(main, previous) < 0) found.set(key, { ...main, ...context, more });
  };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const list = base ? base.findBetween(a.official, b.official).map(i => ({ ...i, source: 'ansm' })) : [];
      const rule = findFallbackRule(a, b);
      if (rule && !list.some(i => bySeverity(i, rule) <= 0 && rule.about.test(`${i.desc} ${i.action}`))) {
        const { about: _about, ...own } = rule;
        list.push({ ...own, source: 'app' });
        list.sort(bySeverity);
      }
      keep([a.text, b.text].sort().join('|'), list, {
        drug1Name: a.name,
        drug2Name: b.name,
        isNewVsCurrent: a.isNew !== b.isNew,
        isCurrentOnly: !a.isNew && !b.isNew,
      });
    }
  }
  // « À distance de tout autre médicament pris par la bouche » : dit une fois, sans répéter chaque couple.
  if (base && new Set(items.map(i => i.text)).size > 1) {
    for (const item of items) {
      for (const { others, ...open } of base.findOpen(item.official)) {
        keep(`${item.text}|${others}`, [{ ...open, source: 'ansm' }], {
          drug1Name: item.name,
          drug2Name: others,
          isNewVsCurrent: false,
          isCurrentOnly: !item.isNew && !items.some(i => i.isNew),
        });
      }
    }
  }
  return [...found.values()].sort(bySeverity);
}

/** Allergies touchées par les médicaments prescrits. */
export function findAllergyAlerts(prescribed, allergies) {
  const drugs = toDrugList(prescribed).map(identifyDrug);
  const list = toAllergyList(allergies);
  const alerts = [];
  for (const drug of drugs) {
    for (const allergy of list) {
      const label = allergy.label.replace(/\([^)]*\)/g, ' ');
      const text = normalizeText(label) || normalizeText(allergy.label);
      const allergen = identifyDrug(label);
      const firstWord = drug.text.split(' ')[0] || '';
      const direct = [...drug.substances].some(s => allergen.substances.has(s))
        || (text.length >= 4 && hasTerm(drug.text, text))
        || (firstWord.length >= 4 && hasTerm(text, firstWord));

      const allergenClasses = new Set([...allergen.classes].filter(c => ALLERGY_CLASSES.includes(c)));
      for (const [term, classes] of ALLERGEN_CLASS_TERMS) {
        if (hasTerm(text, term)) classes.forEach(c => allergenClasses.add(c));
      }
      // Sensibilité croisée aspirine ↔ AINS.
      if (allergenClasses.has('aspirine')) allergenClasses.add('ains');
      if (allergenClasses.has('ains')) allergenClasses.add('aspirine');
      const shared = [...drug.classes].find(c => allergenClasses.has(c));

      if (!direct && !shared) continue;
      const reaction = allergy.reaction ? ` (réaction : ${allergy.reaction})` : '';
      alerts.push({
        drug: drug.name,
        allergy: allergy.label,
        reaction: allergy.reaction || '',
        allergySeverity: allergy.severity || '',
        type: direct ? 'direct' : 'cross',
        message: direct
          ? `${drug.name} : allergie connue à ${allergy.label}${reaction}`
          : `${drug.name} : allergie possible de classe (${CLASS_LABELS[shared] || shared}), patient allergique à ${allergy.label}${reaction}`,
      });
    }
  }
  // Une même allergie peut venir de plusieurs sources (fiche patient, module allergies).
  return alerts.filter((a, i) => alerts.findIndex(b =>
    b.drug === a.drug && normalizeText(b.allergy) === normalizeText(a.allergy)) === i);
}

/** Doublons de substance ou de classe thérapeutique. */
export function findDuplicates(prescribed, current = []) {
  const news = toDrugList(prescribed).map(identifyDrug);
  const olds = toDrugList(current).map(identifyDrug);
  const found = [];
  const compare = (a, b, isNewVsCurrent) => {
    const sameName = a.text && a.text === b.text;
    const substance = [...a.substances].find(s => b.substances.has(s));
    const cls = DUPLICATE_CLASSES.find(c => a.classes.has(c) && b.classes.has(c));
    if (!sameName && !substance && !cls) return;
    const same = sameName || !!substance;
    found.push({
      drug1Name: a.name,
      drug2Name: b.name,
      isNewVsCurrent,
      severity: same && !isNewVsCurrent ? 'high' : 'medium',
      desc: same
        ? (isNewVsCurrent ? 'Substance déjà présente dans le traitement en cours' : 'Même substance prescrite deux fois')
        : `Deux médicaments de la même classe (${CLASS_LABELS[cls] || cls})`,
      action: same && isNewVsCurrent
        ? "Renouvellement ou doublon ? Vérifier la dose totale"
        : 'Vérifier le cumul des doses',
    });
  };
  for (let i = 0; i < news.length; i++) {
    for (let j = i + 1; j < news.length; j++) compare(news[i], news[j], false);
    for (const old of olds) compare(news[i], old, true);
  }
  return found.filter((f, i) => found.findIndex(g =>
    normalizeText(g.drug1Name) === normalizeText(f.drug1Name)
    && normalizeText(g.drug2Name) === normalizeText(f.drug2Name)) === i).sort(bySeverity);
}

/** Début d'un texte officiel, pour une fenêtre de confirmation ; le texte entier est à l'écran. */
const summary = (text) => {
  const first = text.split('\n')[0].split(/(?<=\.)\s/)[0];
  return first.length > 180 ? `${first.slice(0, 180).replace(/\s+\S*$/, '')}…` : first;
};

/**
 * Analyse complète d'une prescription.
 *
 * `unknownDrugs` : médicaments que le contrôle n'a pas pu vérifier. `partialDrugs` :
 * une de leurs substances est absente du thésaurus. `baseStatus` : 'ready' quand le
 * thésaurus est chargé ; sinon le contrôle se limite aux règles de secours.
 */
export function checkPrescriptionSafety({ prescribed = [], current = [], allergies = [] } = {}) {
  const interactions = findInteractions(prescribed, current);
  const allergyAlerts = findAllergyAlerts(prescribed, allergies);
  const duplicates = findDuplicates(prescribed, current);
  const unique = (list) => [...new Set(list)];
  const read = (list) => toDrugList(list).map(drug => {
    const identified = identifyDrug(drug);
    const official = identifyOfficial(drug, identified);
    return { name: identified.name, known: official ? official.known : identified.known, partial: !!official?.partial };
  });
  const [news, olds] = [read(prescribed), read(current)];
  return {
    interactions,
    allergyAlerts,
    duplicates,
    unknownDrugs: unique(news.filter(d => !d.known).map(d => d.name)),
    unknownCurrent: unique(olds.filter(d => !d.known).map(d => d.name)),
    partialDrugs: unique([...news, ...olds].filter(d => d.partial).map(d => d.name)),
    baseStatus: getInteractionBaseStatus(),
    /** Risques qui exigent une confirmation explicite avant d'enregistrer. */
    blocking: [
      ...allergyAlerts.map(a => `Allergie — ${a.message}`),
      ...interactions.filter(i => !i.isCurrentOnly && (i.severity === 'critical' || i.severity === 'high'))
        .map(i => `${i.levelLabel || (i.severity === 'critical' ? 'Contre-indication' : 'Interaction majeure')} — ${i.drug1Name} + ${i.drug2Name} : ${summary(i.desc)}`),
      ...duplicates.filter(d => d.severity === 'high')
        .map(d => `Doublon — ${d.drug1Name} + ${d.drug2Name} : ${d.desc}`),
    ],
  };
}

/** Points à relire avant d'enregistrer : risques majeurs et contrôle incomplet. Vide s'il n'y a rien. */
export function safetyWarnings(safety, { dataUnavailable = false } = {}) {
  const lines = [...safety.blocking];
  if (dataUnavailable) {
    lines.push("Les allergies et le traitement en cours n'ont pas pu être chargés : le contrôle est incomplet.");
  }
  if (safety.baseStatus !== 'ready') lines.push(FALLBACK_NOTICE);
  return lines;
}

// ─── Durées ───
const DURATION_UNITS = [
  [/^(j|jour|jours|day|days|dag|dagen)$/, 1],
  [/^(s|sem|semaine|semaines|week|weeks|weken)$/, 7],
  [/^(m|mois|month|months|maand|maanden)$/, 30],
  [/^(an|ans|annee|annees|year|years|jaar)$/, 365],
];

/** « 5 », « 5 jours », « 2 semaines », « 1 mois » → nombre de jours, sinon null. */
export function parseDurationDays(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  const match = normalizeText(value).match(/(\d+)\s*([a-z]*)/);
  if (!match) return null;
  const amount = parseInt(match[1], 10);
  if (!amount) return null;
  if (!match[2]) return amount;
  const unit = DURATION_UNITS.find(([re]) => re.test(match[2]));
  return unit ? amount * unit[1] : amount;
}

/** Durée affichable : ajoute « jours » seulement si l'unité manque. */
export function formatDuration(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^\d+$/.test(text)) return `${text} jour${Number(text) > 1 ? 's' : ''}`;
  return text;
}

/** Plus longue durée des médicaments d'une ordonnance, en jours (null si inconnue). */
export function getMaxDurationDays(medicaments) {
  const days = (medicaments || []).map(m => parseDurationDays(m?.duree_traitement ?? m?.duree_jours)).filter(Boolean);
  return days.length ? Math.max(...days) : null;
}

/** Date sûre : null si la valeur est absente ou invalide. « YYYY-MM-DD » = jour local. */
export function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : parseISO(String(value));
  return isValid(date) ? date : null;
}

/** Date de fin de traitement d'une ordonnance, ou null si la durée est inconnue. */
export function getTreatmentEnd(prescription) {
  const start = toDate(prescription?.date_prescription);
  const days = getMaxDurationDays(prescription?.medicaments);
  return start && days ? addDays(start, days) : null;
}

/** Jours calendrier restants avant la fin de traitement (négatif si dépassée), ou null. */
export function getDaysUntilTreatmentEnd(prescription, now = new Date()) {
  const end = getTreatmentEnd(prescription);
  return end ? differenceInCalendarDays(end, now) : null;
}

/** Ordonnance encore susceptible d'être en cours (traitement du patient). */
export function isPrescriptionCurrent(prescription, now = new Date()) {
  if (!prescription) return false;
  if (['COMPLETED', 'DISCONTINUED'].includes(prescription.tracking_status)) return false;
  if (prescription.statut_recip_e === 'Annulé') return false;
  if (prescription.is_recurring) return true;
  const start = toDate(prescription.date_prescription);
  if (!start) return true;
  if (differenceInCalendarDays(now, start) <= 90) return true;
  const end = getTreatmentEnd(prescription);
  return !!end && end >= now;
}

/** Cure dont la fin est passée. Elle compte encore pour les interactions, plus comme traitement en cours. */
export const isTreatmentOver = (prescription, now = new Date()) => {
  const days = prescription?.is_recurring ? null : getDaysUntilTreatmentEnd(prescription, now);
  return days !== null && days < 0;
};

/**
 * Médicaments d'une ordonnance encore pris ce jour-là. Chacun suit sa propre durée : un antibiotique
 * de 7 jours n'arrête pas l'anticoagulant prescrit avec lui, et inversement.
 */
export const ongoingMedicines = (prescription, now = new Date()) => (isPrescriptionCurrent(prescription, now)
  ? (prescription.medicaments || []).filter((medicine) => !isTreatmentOver({ ...prescription, medicaments: [medicine] }, now)) : []);

/** Date affichable, ou `fallback` si elle est absente ou invalide. */
export function formatDate(value, pattern = 'dd/MM/yyyy', fallback = '') {
  const date = toDate(value);
  return date ? format(date, pattern, { locale: dateLocale }) : fallback;
}

/** Éléments de `list` dont ni le nom ni la substance ne figurent dans `reference`. */
export function excludeSameDrugs(list, reference) {
  const known = toDrugList(reference).map(identifyDrug);
  return toDrugList(list).filter(item => {
    const drug = identifyDrug(item);
    return !known.some(k => k.text === drug.text || [...drug.substances].some(s => k.substances.has(s)));
  });
}
