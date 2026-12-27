import { tr } from '../../i18n/translate.js';
import { identifyDrug, normalizeText } from '../prescriptions/drugSafety.js';

/**
 * Ce que l'analyse sait reconnaître dans les dossiers : vaccins, maladies et familles de
 * médicaments, avec leurs noms courants, en français et en néerlandais, et leurs marques vendues en Belgique.
 */

/** Vrai si un mot du texte commence par `term` (les deux déjà simplifiés). Un `term` fini par une espace veut le mot entier. */
const startsWord = (text, term) => ` ${text} `.includes(` ${term}`);

// ─── Vaccins : [identifiant, nom, type de la fiche, débuts de noms et de marques] ───
const VACCINE_TABLE = [
  ['GRIPPE', 'Grippe', 'GRIPPE', ['gripp', 'griep', 'antigripp', 'anti gripp', 'influenza ', 'alpharix', 'vaxigrip', 'influvac', 'efluelda', 'fluad', 'fluarix', 'flucelvax']],
  ['COVID', 'COVID-19', 'COVID', ['covid', 'comirnaty', 'spikevax', 'nuvaxovid', 'bimervax', 'vaxzevria', 'jcovden']],
  ['TETANOS', 'Tétanos', 'TETANOS', ['tetan', 'dtp', 'dtcp', 'tdap', 'boostrix', 'infanrix', 'hexyon', 'vaxelis', 'tetravac', 'triaxis', 'repevax', 'revaxis', 'tedivax']],
  ['COQUELUCHE', 'Coqueluche', '', ['coqueluche', 'kinkhoest', 'pertussis', 'dtpa', 'dtcp', 'tdap', 'boostrix', 'infanrix', 'hexyon', 'vaxelis', 'tetravac', 'triaxis', 'repevax']],
  ['PNEUMOCOQUE', 'Pneumocoque', 'PNEUMOCOQUE', ['pneumo', 'prevenar', 'vaxneuvance', 'apexxnar', 'capvaxive', 'synflorix']],
  ['ZONA', 'Zona', '', ['zona', 'gordelroos', 'zoster', 'shingrix', 'zostavax']],
  ['VRS', 'VRS (virus respiratoire syncytial)', '', ['vrs', 'rsv', 'abrysvo', 'arexvy', 'mresvia', 'beyfortus', 'virus respiratoire syncytial']],
  ['HEPATITE_B', 'Hépatite B', 'HEPATITE_B', ['hepatite b', 'hepatite a b', 'hepatite a et b', 'hepatitis b', 'hepatitis a b', 'hepatitis a en b', 'engerix', 'hbvaxpro', 'fendrix', 'heplisav', 'twinrix', 'infanrix hexa', 'hexyon', 'vaxelis']],
  ['HEPATITE_A', 'Hépatite A', '', ['hepatite a', 'hepatitis a', 'havrix', 'vaqta', 'avaxim', 'twinrix']],
  ['HPV', 'HPV (papillomavirus)', 'HPV', ['hpv', 'papillom', 'gardasil', 'cervarix']],
  ['ROR', 'Rougeole, oreillons, rubéole', '', ['ror', 'rro', 'mbr', 'rougeole', 'mazelen', 'priorix', 'm m r', 'mmr', 'proquad']],
  ['MENINGOCOQUE', 'Méningocoque', '', ['meningo', 'nimenrix', 'menquadfi', 'menveo', 'bexsero', 'trumenba', 'neisvac', 'menjugate']],
];
export const VACCINES = VACCINE_TABLE.map(([id, label]) => ({ id, label }));

/** Une fiche de vaccin correspond-elle à ce vaccin, par son type, son nom ou sa marque ? */
export function isVaccine(record, id, text = '') {
  const name = normalizeText(record.vaccine_name);
  if (id === 'AUTRE') {
    const wanted = normalizeText(text);
    return !!wanted && startsWord(name, wanted);
  }
  const [, , type, terms] = VACCINE_TABLE.find(([known]) => known === id) || [];
  return (!!type && record.vaccine_type === type) || (terms || []).some((term) => startsWord(name, term));
}

// ─── Maladies : [nom proposé, forme dans un texte simplifié, codes CIM-10, codes CISP-2] ───
const PROBLEM_TABLE = [
  ['Diabète', /(?<!pre )\bdiabet(?!es? (insipid|gestation|gravidarum))|\bsuikerziekte|\bdnid\b|\bdid\b|\bdt[12]\b/, ['E10', 'E11', 'E12', 'E13', 'E14'], ['T89', 'T90']],
  ['Hypertension artérielle', /\bhta\b|\bhypertendue?\b|\bhypertension\b(?! (portale|pulmonaire|oculaire|intracranienne|arterielle pulmonaire))|(?<!\b(portale|pulmonale|oculaire|intracraniele|pulmonale arteriele) )\bhypertensie\b|\bhoge bloeddruk/, ['I10', 'I11', 'I12', 'I13', 'I15'], ['K86', 'K87']],
  ['Insuffisance cardiaque', /\b(insuffisance|decompensation) cardiaque|\bhart(falen|decompensatie|insufficientie)|\bcardiale? decompensatie/, ['I50'], ['K77']],
  ['Maladie coronarienne ou infarctus', /\binfarctus\b(?! cerebral)|\bidm\b|\bcoronar|\bcardiopathie ischemique|\bangor\b|\bstent|\b(myocard|hart)infarct|\bcoronair|\bangina pectoris|\bischemische (hartziekte|cardiopathie|cardiomyopathie)/, ['I20', 'I21', 'I22', 'I23', 'I24', 'I25'], ['K74', 'K75', 'K76']],
  ['Fibrillation auriculaire', /\bfibrillation (auriculaire|atriale)|\bac?fa\b|^fa$|\bfa (paroxystique|persistante|permanente|chronique|valvulaire|non valvulaire|anticoagulee|connue|rapide)|\b(voorkamer|atrium|boezem)fibrill|\batriale fibrillatie|\bvkf\b/, ['I48'], ['K78']],
  ['AVC', /\bavc\b|\baccident vasculaire cerebral|\binfarctus cerebral|\bcva\b|\bberoerte|\bherseninfarct|\bhersenbloeding|\bcerebrovasculair accident/, ['I60', 'I61', 'I63', 'I64'], ['K90']],
  ['Insuffisance rénale', /\binsuffisance renale|\bmaladie renale chronique|\bnephropathie chronique|\birc\b|\bnier(insufficientie|falen)|\bchronische nierziekte/, ['N18']],
  ['Asthme', /\basthm|\bastma/, ['J45'], ['R96']],
  ['BPCO', /\bbpco\b|\bbroncho ?pneumopathie (chronique|obstructive)|\bbronchite chronique obstructive|\bemphyseme|\bcopd\b|\bemfyseem|\bchronisch obstructie/, ['J43', 'J44'], ['R95']],
  ['Hypercholestérolémie', /\bhypercholesterol|\bdyslipid|\bhyperlipid|\b(hoge?|verhoogde?) cholesterol/, ['E78'], ['T93']],
  ['Hypothyroïdie', /\bhypothyr(e)?oid|\bhashimoto/, ['E03', 'E06.3'], ['T86']],
  ['Obésité', /\bobes/, ['E66'], ['T82']],
  ['Dépression', /\bdepressi(on|f|ve)\b(?! respiratoire)|(?<!respiratoire )\bdepressie(f|ve|s)?\b/, ['F32', 'F33'], ['P76']],
  ['Démence', /\bdemen(ce|tie)|\balzheimer/, ['F00', 'F01', 'F02', 'F03', 'G30'], ['P70']],
  ['Épilepsie', /\bepilep/, ['G40'], ['N88']],
  ['Ostéoporose', /\bosteoporo/, ['M80', 'M81'], ['L95']],
  ['Cancer', /\bcancer|\bcarcinom|\bneoplas|\btumeur maligne|\blymphom|\bleucemi|\bmelanom|\bsarcom|kanker\b|carcinoom|lymfoom|\bleukemie|melanoom|sarcoom|\b(kwaadaardige|maligne) tumor/, ['C']],
];
export const PROBLEMS = PROBLEM_TABLE.map(([label]) => label);

/** Codes écrits à la fin d'un diagnostic de consultation : « T90 Diabète non insulino-dépendant (CISP2) ». */
export const codesIn = (text) => String(text || '').split('\n').flatMap((line) => {
  const [, code, system] = /^\s*([A-Z]\d{2}(?:\.\d+)?)\s.*\((CISP|ICPC|ICD|CIM)-?\d+\)\s*$/.exec(line) || [];
  return code ? [{ code, system: ['CISP', 'ICPC'].includes(system) ? 'CISP' : 'CIM' }] : [];
});

/** Prépare une recherche par code seulement : le texte ne compte pas. @returns {(code: string, system?: 'CIM' | 'CISP') => boolean} */
export function codeFinder(query) {
  const wanted = normalizeText(query);
  const [, , cim = [], cisp = []] = PROBLEM_TABLE.find(([label]) => [label, tr(label)].some((name) => normalizeText(name) === wanted))
    || [null, null, [String(query).trim().toUpperCase()], [String(query).trim().toUpperCase()]];
  return (code, system = 'CIM') => {
    const known = String(code || '').trim().toUpperCase();
    return !!known && (system === 'CISP' ? cisp : cim).some((start) => start && known.startsWith(start));
  };
}

/** « Pas de diabète » et « suspicion de diabète » ne disent pas que le patient l'a ; « diabète sans complication », si. */
const NOT_BEFORE = /\b(pas|aucune?|sans|non|ni|absence|exclure|ecarter|suspicion|depistage|risque|geen|niet(?! insulin)|zonder|afwezig(heid)?|vermoeden|verdenking|uit te sluiten|screening|risico)\b/;
/** « Père diabétique », « AVC chez la mère », « asthme exclu ». */
const NOT_ANYWHERE = /\b(familia(l|le|ux|les)|famille|pere|mere|frere|soeur|oncle|tante|cousine?|parents?|exclue?|ecartee?|suspectee?|familia(al|ire)|familie|familieanamnese|vader|moeder|broer|zus|oom|nonkel|ouders|grootouders|grootvader|grootmoeder|uitgesloten|vermoed(elijke?)?)\b/;
/** « Antécédents familiaux : diabète, HTA » : toute la liste parle de la famille. */
const FAMILY_LIST = /\b(familiaux|familiales|familieanamnese|familiale (antecedenten|voorgeschiedenis|anamnese|belasting))\b|\b(famille|pere|mere|frere|soeur|oncle|tante|parents|familie|vader|moeder|broer|zus|ouders)\b[^:]*:/;
/** « Diabète : non ». */
const ANSWERED_NO = /:\s*(non(?![\s-]*insulin)|n[ée]gatif|n[ée]g\b|absent|aucun|neen?\b|geen\b|afwezig|0\b)/i;
/** « Pas d'HTA, de diabète ni d'asthme » : la suite reste niée. */
const GOES_ON = /^(de|d|du|des|ni|ou|noch|of)\b/;
const stem = (word) => (word.length > 5 ? word.replace(/(iques?|es?|s)$/, '') : word);

/**
 * Prépare une recherche de maladie. Une maladie de la liste est reconnue sous ses autres noms
 * et par son code ; un autre texte doit avoir tous ses mots dans le même passage.
 *
 * @returns {(text: string, code?: string) => string | null} le passage trouvé
 */
export function problemFinder(query) {
  const wanted = normalizeText(query);
  if (!wanted) return () => null;
  const [, pattern, codes = []] = PROBLEM_TABLE.find(([label]) => [label, tr(label)].some((name) => normalizeText(name) === wanted)) || [];
  const asCode = /^[a-z]\d{2}( ?\d+)?$/.test(wanted) ? wanted.replace(' ', '.').toUpperCase() : null;
  const words = wanted.split(' ').map(stem);
  const find = (passage) => {
    const at = pattern ? passage.search(pattern) : words.every((word) => startsWord(passage, word)) ? ` ${passage}`.indexOf(` ${words[0]}`) : -1;
    return at >= 0 && !NOT_BEFORE.test(passage.slice(0, at)) && !NOT_ANYWHERE.test(passage.replace(/hypercholesterolemie familiale|familiale hypercholesterolemie/, ''));
  };
  return (text, code = '') => {
    const known = String(code || '').trim().toUpperCase();
    if (known && [...codes, asCode].some((start) => start && known.startsWith(start))) return String(text || known).trim();
    for (const sentence of String(text || '').split(/[;\n.]/)) {
      // Les deux-points disparaissent d'un texte simplifié, alors qu'ils annoncent la liste.
      if (FAMILY_LIST.test(sentence.split(':').map(normalizeText).join(' : '))) continue;
      let isDenied = false;
      for (const part of sentence.split(/,|\bet\b/).map((p) => p.trim())) {
        const passage = normalizeText(part);
        isDenied = NOT_BEFORE.test(passage) || (isDenied && GOES_ON.test(passage));
        if (find(passage) && !ANSWERED_NO.test(part) && !(isDenied && GOES_ON.test(passage))) return part;
      }
    }
    return null;
  };
}

// ─── Familles de médicaments : [identifiant, nom, classes de drugSafety, autres noms] ───
const DRUG_TABLE = [
  ['anticoagulant', 'Anticoagulant', ['warfarine', 'anticoagulant_direct'], ['enoxaparin', 'clexane', 'nadroparin', 'fraxiparin', 'fraxodi', 'tinzaparin', 'innohep']],
  ['antiagregant', 'Antiagrégant (dont aspirine)', ['aspirine'], ['clopidogrel', 'plavix', 'ticagrelor', 'brilique', 'prasugrel', 'efient']],
  ['ains', 'Anti-inflammatoire (AINS)', ['ains'], []],
  ['antidiabetique', 'Traitement du diabète', ['metformine', 'sulfamide'], ['insulin', 'novorapid', 'novomix', 'lantus', 'toujeo', 'tresiba', 'levemir', 'humalog', 'abasaglar', 'apidra', 'xultophy', 'suliqua', 'empagliflozin', 'jardiance', 'synjardy', 'dapagliflozin', 'forxiga', 'xigduo', 'canagliflozin', 'invokana', 'semaglutid', 'ozempic', 'rybelsus', 'dulaglutid', 'trulicity', 'liraglutid', 'victoza', 'tirzepatid', 'mounjaro', 'sitagliptin', 'januvia', 'linagliptin', 'trajenta', 'vildagliptin', 'galvus', 'saxagliptin', 'repaglinid', 'novonorm']],
  ['iec', 'IEC ou sartan', ['iec'], []],
  ['betabloquant', 'Bêtabloquant', ['betabloquant'], []],
  ['diuretique', 'Diurétique', ['diuretique'], []],
  ['statine', 'Statine', ['statine'], []],
  ['benzodiazepine', 'Benzodiazépine ou somnifère apparenté', ['benzodiazepine'], ['zolpidem', 'stilnoct', 'zopiclon', 'imovane']],
  ['opioide', 'Opioïde', ['opioide'], []],
  ['antidepresseur', 'Antidépresseur', ['isrs', 'imao'], ['amitriptylin', 'redomex', 'nortriptylin', 'nortrilen', 'clomipramin', 'anafranil', 'mirtazapin', 'remergon', 'trazodon', 'trazolan', 'bupropion', 'wellbutrin', 'vortioxetin', 'brintellix', 'agomelatin', 'valdoxan']],
  ['ipp', "Protecteur de l'estomac (IPP)", ['ipp'], []],
  ['antibiotique', 'Antibiotique', ['fluoroquinolone', 'macrolide', 'penicilline', 'cephalosporine', 'sulfamide_antibio', 'metronidazole'], ['doxycyclin', 'minocyclin', 'nitrofurantoin', 'furadantin', 'fosfomycin', 'monuril', 'clindamycin', 'dalacin', 'trimethoprim', 'linezolid']],
  ['corticoide', 'Corticoïde', ['corticoide'], []],
  ['levothyroxine', 'Hormone thyroïdienne', ['levothyroxine'], []],
];
export const DRUG_FAMILIES = DRUG_TABLE.map(([id, label]) => ({ id, label }));

// Reconnaître un médicament compare des centaines de noms : chacun ne l'est qu'une fois.
const known = new Map();
const readDrug = (drug) => {
  const key = typeof drug === 'string' ? drug : JSON.stringify([drug.nom_produit, drug.name, drug.substance_name, drug.atc_code, drug.interactionCategory]);
  if (!known.has(key)) known.set(key, identifyDrug(drug));
  return known.get(key);
};

/** Un médicament est-il de cette famille, ou de ce nom ? */
export function isDrug(drug, family, text = '') {
  const read = readDrug(drug);
  if (family === 'nom') {
    const wanted = normalizeText(text);
    // Par sa substance : « Xarelto » se retrouve en cherchant « rivaroxaban », et l'inverse.
    return !!wanted && (startsWord(read.text, wanted) || [...readDrug(text).substances].some((s) => read.substances.has(s)));
  }
  const [, , classes, terms] = DRUG_TABLE.find(([id]) => id === family) || [];
  return (classes || []).some((c) => read.classes.has(c)) || (terms || []).some((term) => startsWord(read.text, term));
}

/** Nom sans le dosage : « vitamine d 800 ui » et « vitamine d », mais ni « vitamine b12 » ni un autre acide. */
const nameOnly = (text) => text.replace(/(?<=\S) \d.*$/, '');
/** Deux marques de la même substance comptent pour un seul médicament. */
export const drugKey = (drug) => {
  const { substances, text } = readDrug(drug);
  return substances.size ? [...substances].sort().join('+') : nameOnly(text);
};
