/**
 * Dossier FHIR R4 vers les fiches de l'app.
 *
 * Spécifications : https://hl7.org/fhir/R4/ et https://www.ehealth.fgov.be/standards/fhir
 *
 * Même règle que pour le KMEHR : une donnée codée ou structurée va dans son champ ; le reste est
 * gardé en texte lisible, dans la consultation ou dans un document du patient. Chaque élément
 * reçoit un sort (repris, gardé en texte, doublon, non repris).
 */
import {
  addressText, choice, codeOf, codings, conceptName, conceptText, decodeText, extension, htmlText, isObject, isTrue, list, personText, pick, quantityText, rawCodes, readSpan, readWhen,
  referenceKeys, stateText, str, systemName, textReader, typeText, unitText,
} from './fhirText.js';
import { MEDIA, SOURCE_TEXT, distinctRefs, fileName, finishIdentity, lines, oneLine, shorten } from './kmehr.js';
import { dayAndTime, join } from './kmehrText.js';
import { addIgnored, hash, plain, readDate } from './values.js';

// Absence dite par un code : ni une allergie, ni un problème, ni un traitement
const NOTHING_KNOWN = ['716186003', '409137002', '428607008', '429625007'];
const NO_ALLERGY = /^no known( \w+){0,3} allerg\w*( situation)?$|^(no( known)?|pas d|aucune?|geen)( (known|gekende|bekende|drug|food|medication))* allerg\w*( (connue?s?|known|bekend|gekend|medicamenteuses?|alimentaires?))*$|^(nkd?a|aucune?|geen|none|neant)$/;
const isNothing = (concept) => codings(concept).some(({ system, code }) => /^no-(known|\w+-info)/.test(str(code)) || (systemName(system) === 'SNOMED' && NOTHING_KNOWN.includes(str(code))));

// Paramètres repris en mesures : code LOINC, champ, unités admises et nom. Une autre unité reste en texte
const RATE = ['/min', 'bpm', '{beats}/min', 'beats/min', 'beats/minute', '{breaths}/min', 'breaths/min', 'breaths/minute'];
const PRESSURE = ['mm[hg]', 'mmhg', 'mm hg'];
const VITALS = new Map([
  ['29463-7', ['weight', ['kg'], 'Poids']], ['3141-9', ['weight', ['kg'], 'Poids']], ['8302-2', ['height', ['cm'], 'Taille']], ['39156-5', ['bmi', ['kg/m2', 'kg/m²'], 'IMC']],
  ['8480-6', ['systolic_bp', PRESSURE, 'Tension systolique']], ['8462-4', ['diastolic_bp', PRESSURE, 'Tension diastolique']], ['8867-4', ['heart_rate', RATE, 'Fréquence cardiaque']],
  ['8310-5', ['temperature', ['cel', '°c'], 'Température']], ['9279-1', ['respiratory_rate', RATE, 'Fréquence respiratoire']], ['2708-6', ['oxygen_saturation', ['%'], 'Saturation en oxygène']],
  ['59408-5', ['oxygen_saturation', ['%'], 'Saturation en oxygène']], ['85354-9', [null, [], 'Tension']], ['55284-4', [null, [], 'Tension']],
]);
const vitalOf = (node) => codings(node.code).filter(({ system }) => systemName(system) === 'LOINC').map(({ code }) => VITALS.get(str(code))).find(Boolean);

const FLAGS = { N: 'normal', H: 'high', HU: 'high', HH: 'critical_high', L: 'low', LU: 'low', LL: 'critical_low', A: 'abnormal', AA: 'abnormal' };
const SIMPLE_FLAGS = ['N', 'H', 'HH', 'L', 'LL', 'A'];
const LAB_SECTIONS = ['LAB', 'laboratory', 'CH', 'HM', 'MB', 'SR', 'IMM', 'BLB', 'CP', 'MCB', 'MYC', 'VR', 'TX', 'CG', 'GE'];
const isLaboratory = (resource) => list(resource.meta?.profile).some((profile) => /observation-lab/.test(str(profile))) || list(resource.category).some((category) => codings(category).some(({ code }) => LAB_SECTIONS.includes(str(code))));

const RELATIONS = {
  FTH: 'pere', NFTH: 'pere', MTH: 'mere', NMTH: 'mere', BRO: 'frere', NBRO: 'frere', SIS: 'soeur', NSIS: 'soeur', PGRFTH: 'grand_parent_paternel', PGRMTH: 'grand_parent_paternel',
  MGRFTH: 'grand_parent_maternel', MGRMTH: 'grand_parent_maternel', AUNT: 'oncle_tante', MAUNT: 'oncle_tante', PAUNT: 'oncle_tante', UNCLE: 'oncle_tante', MUNCLE: 'oncle_tante', PUNCLE: 'oncle_tante',
};
const ALLERGENS = { medication: 'medicament', food: 'alimentaire', environment: 'environnemental' };

// Types de vaccin de l'app : codes belges (valueset be-vs-vaccine-code, lu le 25/12/2026), ATC, puis le texte
const VACCINE_CODES = {
  '28531000087107': ['COVID-19', 'COVID'], '1181000221105': ['grippe', 'GRIPPE'], '911000221103': ['papillomavirus humain', 'HPV'], '1209197008': ['papillomavirus humain (9 types)', 'HPV'],
  '1991000221106': ['papillomavirus humain (2 types)', 'HPV'], '2001000221108': ['papillomavirus humain (4 types)', 'HPV'], '981000221107': ['pneumocoque', 'PNEUMOCOQUE'], '871822003': ['hépatite B', 'HEPATITE_B'],
  '871742003': ['tétanos', 'TETANOS'], '871826000': ['tétanos, diphtérie', 'TETANOS'], '871875004': ['tétanos, diphtérie, coqueluche', 'TETANOS'], '871837004': ['tétanos, diphtérie, poliomyélite', 'TETANOS'],
  '871878002': ['tétanos, diphtérie, coqueluche, poliomyélite', 'TETANOS'], '871751006': ['hépatite A'], '871803007': ['hépatites A et B', 'HEPATITE_B'], '871831003': ['rougeole, oreillons, rubéole'],
  '871719005': ['encéphalite à tiques'], '871717007': ['fièvre jaune'], '871726005': ['rage'], '871739009': ['poliomyélite'], '871761004': ['rotavirus'], '871866001': ['méningocoque C'],
  '871873006': ['méningocoques A, C, W et Y'], '1981000221108': ['méningocoque B'], '871919004': ['varicelle ou zona'],
};
const VACCINE_ATC = [['J07BN', 'COVID'], ['J07BB', 'GRIPPE'], ['J07BM', 'HPV'], ['J07AL', 'PNEUMOCOQUE'], ['J07BC01', 'HEPATITE_B'], ['J07AM', 'TETANOS']];
const VACCINE_TEXTS = [
  [/covid|sars cov 2|coronavirus/, 'COVID'], [/\b(influenza|grippe|griep)\b/, 'GRIPPE'], [/papilloma|\bhpv\b/, 'HPV'], [/pneumo[ck]o[ckq]|streptococcus pneumoniae|\bp(cv|psv)\d*\b/, 'PNEUMOCOQUE'],
  [/hepatit(e|is) b\b|\bhep b\b/, 'HEPATITE_B'], [/tetan|\b(tdap?|dtap|dtpa?)\b/, 'TETANOS'],
];

const DOCUMENT_TYPES = [
  [/labo|biologi/, 'resultat_labo'], [/ordonnance|prescription|voorschrift/, 'ordonnance'], [/certificat|attest/, 'certificat'], [/echograph|echografi|ultraso/, 'echographie'], [/\b(irm|mri)\b|magneti/, 'irm'],
  [/\bct\b|scanner|tomodens/, 'scanner'], [/radiograph|radiografi|x ray/, 'radiographie'], [/\b(ecg|ekg)\b|electrocardio/, 'ecg'], [/lettre|courrier|letter|brief|referral|verwijs/, 'courrier'],
  [/rapport|report|verslag|note|summary|resume|synthese|compte rendu/, 'compte_rendu'],
];
const documentType = (name, otherwise = 'autre') => DOCUMENT_TYPES.find(([pattern]) => pattern.test(plain(name)))?.[1] || otherwise;

// Place d'un élément dans une consultation ; à défaut, l'anamnèse
const SECTIONS = {
  Condition: 'diagnostic', ClinicalImpression: 'diagnostic', DetectedIssue: 'diagnostic', Observation: 'examen_clinique', DiagnosticReport: 'examen_clinique', ImagingStudy: 'examen_clinique', Specimen: 'examen_clinique',
  Media: 'examen_clinique', Procedure: 'prescriptions', MedicationRequest: 'prescriptions', MedicationStatement: 'prescriptions', MedicationAdministration: 'prescriptions', MedicationDispense: 'prescriptions',
  Immunization: 'prescriptions', ServiceRequest: 'prescriptions', CarePlan: 'prescriptions', Goal: 'prescriptions', DeviceRequest: 'prescriptions', NutritionOrder: 'prescriptions', Task: 'prescriptions',
};
// Dans cet ordre : les contacts d'abord, et un résultat avant les analyses qu'il cite
const ORDER = ['Encounter', 'AllergyIntolerance', 'Condition', 'Procedure', 'FamilyMemberHistory', 'MedicationStatement', 'MedicationRequest', 'Immunization', 'Coverage', 'DiagnosticReport', 'DocumentReference', 'Media', 'Composition', 'Observation'];
const DATES = ['effective', 'performed', 'occurrence', 'started', 'authoredOn', 'authored', 'date', 'start', 'whenHandedOver', 'recordedDate', 'period', 'issued'];

const ERROR = "noté comme erreur dans l'ancien logiciel";
const SECRET = "Marqué confidentiel dans l'ancien logiciel";
const isSecret = (resource) => [...list(resource.meta?.security), ...list(resource.securityLabel)].flatMap((label) => codings(label))
  .some(({ system, code }) => ['R', 'V'].includes(str(code)) || str(system).endsWith('/v3-ActCode'));
// « Pas fait » s'écrivait autrement dans la version précédente du format
const isNegated = (resource) => ['notGiven', 'wasNotGiven', 'notDone', 'wasNotTaken'].some((key) => isTrue(resource[key])) || str(resource.taken) === 'n';
const clinicalStatus = (resource) => codeOf(resource.clinicalStatus);
const verificationStatus = (resource) => codeOf(resource.verificationStatus);
const isError = (resource) => str(resource.status) === 'entered-in-error' || (resource.resourceType !== 'AllergyIntolerance' && verificationStatus(resource) === 'entered-in-error');

/** Une extension qui change le sens de l'élément, à n'importe quel niveau. */
const hasModifier = (node) => (Array.isArray(node) ? node.some(hasModifier) : isObject(node)
  && Object.keys(node).some((key) => (key === 'modifierExtension' ? list(node[key]).length > 0 : key !== 'contained' && typeof node[key] === 'object' && hasModifier(node[key]))));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
const version = ({ resource, modified }) => [Date.parse(str(modified)) || 0, Number(str(resource.meta?.versionId)) || 0];
const content = ({ resource }) => JSON.stringify({ ...resource, meta: null });

/**
 * @param patients    fiches du même patient : { resource, modified }
 * @param resources   ses éléments : { resource, modified, file, keys }
 * @param dropped     ce qui n'a pas sa place dans un dossier : [nature, raison]
 * @param deleted     éléments supprimés dans l'ancien logiciel : clé → moment
 * @param findShared  (clés, fichier) → prestataire, lieu, produit… cité par le dossier
 * @param today       AAAA-MM-JJ
 */
export function readRecord({ patients, resources, dropped, deleted, findShared }, today) {
  const patient = {
    format: 'FHIR', identity: null, allergies: [], history: [], medications: [], vaccinations: [], labs: [], vitals: [], consultations: [], documents: [],
    warnings: [], ignored: [], missing: [], counts: { elements: resources.length + dropped.length, taken: 0, text: 0, duplicates: 0, ignored: dropped.length },
  };
  const fates = new Map(); // élément → 'taken' | 'text' | 'duplicates' | 'ignored'
  const others = []; // informations sans champ dans l'app
  const items = new Map(); // ressource → élément
  const byKey = new Map(); // clé → éléments
  const contacts = new Map(); // ressource Encounter → contact
  let current = null; // élément en cours de lecture : ses références internes n'ont de sens que là
  let hasSecret = false;

  const warn = (message) => {
    if (!patient.warnings.includes(message)) patient.warnings.push(message);
    if (current && isSecret(current.resource)) hasSecret = true;
  };
  const settle = (item, fate) => { if (item && (fate === 'taken' || !fates.has(item))) fates.set(item, fate); };
  const drop = (item, reason) => { settle(item, 'ignored'); addIgnored(patient.ignored, typeText(item.resource.resourceType), reason); };
  dropped.forEach(([label, reason]) => addIgnored(patient.ignored, label, reason));

  // Liens entre éléments

  /** Lit un élément cité par un autre : ses références internes sont alors les siennes. */
  function within(resource, action) {
    const before = current;
    current = items.get(resource) || before;
    try { return action(); } finally { current = before; }
  }

  function find(reference) {
    const inside = str(reference?.reference);
    if (inside.startsWith('#')) return list(current?.resource.contained).find((item) => typeof item?.resourceType === 'string' && `#${str(item.id).replace(/^#/, '')}` === inside);
    const keys = referenceKeys(reference);
    const known = keys.map((key) => byKey.get(key)).find(Boolean);
    return known ? (known.find((item) => item.file === current?.file) || known[0]).resource : findShared(keys, current?.file);
  }
  function nameOf(reference) {
    if (/(^|\/)Patient\/|^#$/.test(str(reference.reference))) return '';
    if (str(reference.display)) return str(reference.display);
    const target = find(reference);
    if (target) return target.resourceType === 'Patient' ? '' : within(target, () => titleOf(target, ''));
    if (/nihdi/.test(str(reference.identifier?.system))) return `INAMI ${str(reference.identifier.value)}`;
    if (str(reference.reference)) addIgnored(patient.ignored, 'Lien entre deux éléments', "l'élément lié n'est pas dans le fichier");
    return '';
  }
  const { show, fields, readPosology } = textReader(nameOf);
  const names = (references) => [...new Set(list(references).filter(isObject).map(nameOf).filter(Boolean))].join(', ');

  function titleOf(resource, otherwise = typeText(resource.resourceType)) {
    const { resourceType: type } = resource;
    if (type === 'PractitionerRole') return join([names(resource.practitioner), names(resource.organization)]);
    if (['Practitioner', 'RelatedPerson'].includes(type)) return personText(bestName(resource.name, today)) || otherwise;
    if (['Organization', 'Location', 'HealthcareService'].includes(type)) return str(resource.name);
    if (type.startsWith('Medication')) return productOf(resource).title;
    return titleField(resource).title || otherwise;
  }
  /** Titre d'un élément et champ dont il vient. Jamais un code deviné. */
  function titleField(resource) {
    for (const key of ['code', 'vaccineCode', 'title', 'deviceName', 'description', 'suppliedItem', 'procedureCode', 'type', 'category', 'relationship']) {
      const title = key === 'code' ? conceptText(resource.code) : show(key === 'deviceName' ? list(resource.deviceName).map((device) => device?.name) : resource[key]);
      if (title) return { key, title };
    }
    return { key: '', title: '' };
  }
  function productOf(resource) {
    const value = resource.resourceType === 'Medication' ? resource : choice(resource, 'medication');
    const reference = isObject(value) && (value.reference || value.display || value.identifier) && !value.coding ? value : null;
    const product = reference ? find(reference) : value;
    const concept = product?.resourceType === 'Medication' ? product.code : product;
    const name = conceptName(concept) || str(reference?.display) || join(list(product?.ingredient).map((part) => join([show(choice(part, 'item')), show(part?.strength)], ' ')));
    return { name, title: name || rawCodes(concept)[0] || '', concept, codes: rawCodes(concept), product };
  }

  /** Moment d'un élément, et champ dont il vient. */
  function momentOf(resource) {
    for (const key of DATES) {
      const { begin, end } = readSpan(resource, key);
      if (begin) return { key, moment: begin, end };
    }
    return { key: '', moment: null, end: null };
  }
  const contactOf = (item) => {
    const references = [item.resource.encounter, item.resource.context?.encounter, item.resource.context].flatMap(list).filter((reference) => str(reference?.reference));
    return references.map((reference) => contacts.get(find(reference))).find(Boolean);
  };
  const put = (contact, section, text) => { if (text && !contact.sections[section].includes(text)) contact.sections[section].push(text); };

  /** Une ligne complète, pour les textes repris. */
  function lineOf(item) {
    const { resource } = item;
    const { key, title } = resource.resourceType.startsWith('Medication') ? { key: 'medication', title: productOf(resource).title } : titleField(resource);
    const { key: dateKey, moment, end } = momentOf(resource);
    const narrative = ['additional', 'extensions'].includes(str(resource.text?.status)) || (!title && str(resource.text?.status) !== 'empty') ? htmlText(resource.text?.div) : '';
    const posology = resource.dosage || resource.dosageInstruction;
    const { dosage, frequency } = readPosology(posology);
    const skip = [key, 'dosage', 'dosageInstruction', 'issued', 'instantiatesCanonical', ...Object.keys(resource).filter((name) => (key === 'medication' && name.startsWith('medication')) || (dateKey && !end && name.startsWith(dateKey)))];
    const rest = join([
      dosage, frequency, isTrue(resource.doNotPerform) && 'à ne pas donner',
      ...fields(resource, [...skip, 'doNotPerform']).map((text) => text.replace(/^État : /, '')), ...(conceptName(resource.code) ? rawCodes(resource.code) : []), narrative, isSecret(resource) && SECRET.toLowerCase(),
    ]);
    return `${typeText(resource.resourceType)}${moment ? ` du ${dayAndTime(moment)}` : ''} : ${join([title, rest && (title ? `(${rest})` : rest)], ' ') || 'sans contenu dans le fichier'}`;
  }
  /** Garde un texte : dans la consultation liée, sinon avec les autres informations. */
  function tell(item, text = lineOf(item)) {
    const contact = contactOf(item);
    if (contact) put(contact, pick(SECTIONS, item.resource.resourceType) || 'anamnese', text);
    else others.push(text);
    if (isSecret(item.resource)) hasSecret = true;
    settle(item, 'text');
  }
  /** Un élément repris dans son champ est aussi cité dans sa consultation. */
  function mention(item, text) {
    const contact = contactOf(item);
    if (contact) put(contact, pick(SECTIONS, item.resource.resourceType) || 'anamnese', text);
    settle(item, 'taken');
  }

  const refOf = ({ resource }) => hash([resource.resourceType, str(resource.id) || content({ resource })].join('|'));
  const isPast = (moment) => Boolean(moment?.last && moment.last < today);
  const notes = (item, { begin, end, skip = [], concept = item.resource.code, title = '' }) => {
    const codes = rawCodes(concept);
    return [
      ...fields(item.resource, ['code', ...skip]), ...codes.filter((code) => code !== title),
      begin && !begin.iso && `Début : ${dayAndTime(begin)}`, end && !end.iso && `Fin : ${dayAndTime(end)}`, isSecret(item.resource) && SECRET,
    ].filter(Boolean);
  };

  // Éléments structurés

  function addAllergy(item) {
    const { resource } = item;
    const reactions = list(resource.reaction).filter(isObject);
    const name = conceptName(resource.code) || conceptName(reactions.map((reaction) => reaction.substance).find(Boolean));
    const title = name || rawCodes(resource.code)[0] || '';
    const [state, certainty] = [clinicalStatus(resource), verificationStatus(resource)];
    if (['refuted', 'entered-in-error'].includes(certainty)) {
      warn(`Allergie écartée ou annulée dans l'ancien logiciel : ${title || 'sans nom'}. Gardée en texte seulement.`);
      tell(item);
      return;
    }
    if (!reactions.length && (isNothing(resource.code) || NO_ALLERGY.test(plain(name)))) {
      warn(`Allergies : « ${title} » dans l'ancien logiciel, à confirmer avec le patient.`);
      tell(item);
      return;
    }
    if (!name) warn(title ? `Allergie donnée par un code sans texte : ${title}. À préciser.` : "Allergie sans nom dans l'ancien logiciel. À préciser avec le patient.");
    const ended = ['inactive', 'resolved'].includes(state);
    if (ended) warn(`Allergie indiquée comme terminée dans l'ancien logiciel : ${title || 'sans nom'}. À vérifier.`);
    const { begin, end, text } = readSpan(resource, 'onset');
    const allergen = codings(resource.code).some(({ system }) => ['ATC', 'CNK', 'CTI', 'SAM'].includes(systemName(system))) ? 'medicament' : list(resource.category).map((category) => pick(ALLERGENS, str(category))).find(Boolean);
    patient.allergies.push({
      ref: refOf(item),
      type: 'allergie',
      title: shorten(oneLine(title)) || 'Allergie à préciser',
      description: title.length > 160 ? title : '',
      ...(allergen && { allergen_type: allergen }),
      ...(begin?.iso && { date_onset: begin.iso }),
      is_active: !ended,
      notes: lines([
        !title && "Une allergie est notée dans l'ancien logiciel, sans dire laquelle.", text && `Début : ${show(text)}`,
        ...notes(item, { begin, end, title, skip: ['onsetDateTime', 'onsetPeriod', 'onsetAge', 'onsetRange', 'onsetString', ...(state === 'active' ? ['clinicalStatus'] : []), ...(certainty === 'confirmed' ? ['verificationStatus'] : []), 'category'] }),
      ]),
    });
    mention(item, `Allergie : ${title || 'à préciser'}`);
  }

  // Le même problème revient souvent à chaque contact : une seule fiche, avec toutes ses dates
  const problems = new Map();
  function addHistory(item, { type, title, begin, end, isActive, notes: texts, ...more }) {
    const key = `${type === 'antecedent_familial' ? 'famille' : 'histoire'}|${plain(title)}`;
    if (!problems.has(key)) problems.set(key, []);
    problems.get(key).push({ type, title, begin, end, isActive, texts, more });
    settle(item, 'taken');
  }
  function writeHistory() {
    problems.forEach((occurrences, key) => {
      const day = ({ begin }) => begin?.iso || begin?.last || '9999';
      const [main, ...rest] = [...occurrences].sort((a, b) => Number(b.isActive) - Number(a.isActive) || day(a).localeCompare(day(b)));
      const again = rest.map((other) => join([
        join([other.begin?.text, other.end && other.end.text !== other.begin?.text && `fin ${other.end.text}`]) || 'sans date', other.isActive !== main.isActive && (other.isActive ? 'actif' : 'terminé'),
        ...other.texts.filter((text) => !main.texts.includes(text)).map(oneLine),
      ]));
      const icd = main.more.icd10_code || rest.map((other) => other.more.icd10_code).find(Boolean);
      patient.history.push({
        ref: hash(key),
        type: main.type,
        title: shorten(oneLine(main.title)),
        description: main.title.length > 160 ? main.title : '',
        ...(main.begin?.iso && { date_onset: main.begin.iso }),
        ...(main.end?.iso && { date_end: main.end.iso }),
        is_active: main.isActive,
        ...main.more,
        ...(icd && { icd10_code: icd }),
        notes: lines([...main.texts, ...new Set(again.map((text) => `Aussi noté : ${text}`))]),
      });
    });
  }

  function addCondition(item) {
    const { resource } = item;
    const [state, certainty] = [clinicalStatus(resource), verificationStatus(resource)];
    const name = conceptName(resource.code);
    const title = name || rawCodes(resource.code)[0] || list(resource.note).map((note) => str(note?.text)).find(Boolean);
    if (['refuted', 'differential'].includes(certainty) || isNothing(resource.code)) { tell(item); return; }
    if (!title) { warn('Problème de santé sans contenu dans l\'ancien logiciel.'); drop(item, "l'élément est vide dans le fichier"); return; }
    if (!name && rawCodes(resource.code).length) warn(`Donné par un code sans texte : ${title}. À préciser.`);
    const { begin, end: periodEnd, text } = readSpan(resource, 'onset');
    const over = readSpan(resource, 'abatement');
    const end = over.begin || (periodEnd && !over.text ? periodEnd : null);
    const isActive = ['active', 'recurrence', 'relapse'].includes(state);
    if (isActive && isPast(end)) warn(`Noté actif mais avec une date de fin passée : ${title}. À vérifier.`);
    if (['provisional', 'unconfirmed'].includes(certainty)) warn(`Diagnostic non confirmé dans l'ancien logiciel : ${title}. À vérifier.`);
    const ended = ['inactive', 'remission', 'resolved'].includes(state) || (!isActive && (isPast(end) || Boolean(over.text)));
    const categories = list(resource.category).map(codeOf);
    const isRisk = categories.includes('risk');
    const icd = codings(resource.code).find(({ system, code }) => systemName(system) === 'CIM-10' && /^[A-Z]\d/i.test(str(code)));
    addHistory(item, {
      type: isActive && !isRisk && !categories.includes('antecedent') ? 'maladie_chronique' : 'maladie_passee',
      title: isRisk ? `Facteur de risque : ${title}` : title,
      begin, end, isActive: !ended,
      ...(icd && { icd10_code: str(icd.code) }),
      notes: [
        text && `Début : ${show(text)}`, over.text && `Fin : ${show(over.text)}`,
        ...notes(item, {
          begin, end, title,
          skip: [...Object.keys(resource).filter((key) => /^(onset|abatement)/.test(key)), 'recordedDate', 'recorder', 'asserter', ...(['active', 'inactive', 'resolved'].includes(state) ? ['clinicalStatus'] : []), ...(certainty === 'confirmed' ? ['verificationStatus'] : []),
            ...(categories.every((category) => ['encounter-diagnosis', 'problem-list-item', 'diagnosis', 'problem', 'risk'].includes(category)) ? ['category'] : [])],
        }),
        !state && !ended && "État non précisé dans l'ancien logiciel",
      ].filter(Boolean),
    });
    mention(item, `${title}${state ? ` (${join([stateText(state), certainty && certainty !== 'confirmed' && stateText(certainty)])})` : ''}`);
  }

  function addProcedure(item) {
    const { resource } = item;
    const name = conceptName(resource.code);
    const title = name || rawCodes(resource.code)[0];
    if (str(resource.status) !== 'completed' || isNegated(resource) || !title || isNothing(resource.code)) { tell(item); return; }
    if (!name) warn(`Donné par un code sans texte : ${title}. À préciser.`);
    const { begin, end, text } = readSpan(resource, 'performed');
    addHistory(item, {
      type: 'maladie_passee', title: `Intervention : ${title}`, begin, end: end?.iso && end.iso !== begin?.iso ? end : null, isActive: false,
      notes: [text && `Date : ${show(text)}`, ...notes(item, { begin, title, skip: ['status', ...Object.keys(resource).filter((key) => key.startsWith('performed'))] })].filter(Boolean),
    });
    mention(item, `Intervention : ${title}`);
  }

  function addFamily(item) {
    const { resource } = item;
    const conditions = list(resource.condition).filter((condition) => conceptText(condition?.code));
    if (!conditions.length) { tell(item); return; }
    const relation = conceptText(resource.relationship);
    const member = codings(resource.relationship).map(({ code }) => pick(RELATIONS, str(code))).find(Boolean);
    const about = fields(resource, ['status', 'condition', 'relationship', 'date']);
    conditions.forEach((condition) => {
      const title = conceptText(condition.code);
      if (!conceptName(condition.code)) warn(`Donné par un code sans texte : ${title}. À préciser.`);
      addHistory(item, {
        type: 'antecedent_familial', title: `${title}${relation ? ` (${relation})` : ''}`, begin: null, end: null, isActive: true, ...(member && { family_member: member }),
        notes: [...fields(condition, ['code']), ...about, isSecret(resource) && SECRET].filter(Boolean),
      });
    });
    mention(item, `Antécédent familial : ${join([conditions.map((condition) => conceptText(condition.code)).join(', '), relation && `(${relation})`], ' ')}`);
  }

  const treatments = []; // { record, name, codes, atc, isRequest, posology, again }
  function addMedication(item) {
    const { resource } = item;
    const isRequest = resource.resourceType === 'MedicationRequest';
    const { name, title, concept, codes, product } = productOf(resource);
    const status = str(resource.status);
    // Une ligne de médication belge a toujours l'état « unknown » : la prise réelle est dans une extension
    const intake = codeOf(choice(extension(extension(resource, 'extension-MedicationStatement.adherence'), 'code'), 'value')) || codeOf(resource.adherence?.code);
    const registration = str(choice(extension(resource, 'BeExtMedicationLineRegistrationStatus'), 'value'));
    if (registration === 'entered-in-error') { drop(item, ERROR); return; }
    if (isTrue(resource.doNotPerform)) {
      warn(`Médicament à ne pas donner, selon l'ancien logiciel : ${title || 'sans nom'}.`);
      tell(item);
      return;
    }
    if (isNothing(concept) || isNegated(resource) || registration === 'draft' || ['cancelled', 'draft', 'not-taken', 'intended'].includes(status) || ['proposal', 'plan', 'option'].includes(str(resource.intent))) { tell(item); return; }
    if (!title) {
      warn("Médicament sans nom dans l'ancien logiciel. Traitement à vérifier avec le patient.");
      tell(item);
      return;
    }
    if (!name) warn(`Médicament donné par un code sans texte : ${title}. À préciser.`);

    const dosages = list(resource.dosage ?? resource.dosageInstruction);
    const bounds = dosages.map((dosage) => dosage?.timing?.repeat?.boundsPeriod).filter(isObject);
    const { begin: from, end: until } = readSpan(resource, 'effective');
    const begin = from || readWhen(bounds[0]?.start) || readWhen(resource.authoredOn);
    const end = until || readWhen(bounds.at(-1)?.end);
    const isTaken = intake.startsWith('taking');
    const isStopped = /^(not-taking|on-hold|stopped)/.test(intake);
    const isOver = ['completed', 'stopped', 'on-hold'].includes(status);
    const isActive = isTaken ? !isOver : !isStopped && status === 'active';
    const isUnclear = !isActive && !isStopped && (isTaken || !isOver);
    const archived = !isActive && (!isUnclear || (isPast(end) && !isTaken));
    if (isActive && isPast(end)) warn(`Traitement noté actif mais terminé ou non pertinent : ${title}. À vérifier.`);
    if (`${intake} ${status}`.includes('on-hold')) warn(`Traitement suspendu dans l'ancien logiciel : ${title}. À vérifier.`);
    if (isUnclear && !archived) warn(`L'état d'un traitement n'est pas clair dans l'ancien logiciel : ${title}. À vérifier.`);

    const { dosage, frequency } = readPosology(dosages);
    const posology = join([dosage, frequency]);
    const exact = codes.filter((code) => /^(CNK|CTI|SAM|RxNorm) /.test(code));
    const atc = codes.filter((code) => code.startsWith('ATC '));
    mention(item, join([`${typeText(resource.resourceType)} : ${title}`, posology, !isActive && stateText(intake || status)]));

    // Le même produit noté comme traitement et comme ordonnance, ou prescrit plusieurs fois
    const twin = treatments.find((other) => other.record.archived === archived && (plain(other.name) === plain(title) || exact.some((code) => other.codes.includes(code)))
      && ((isRequest && !other.isRequest) || plain(other.posology) === plain(posology)));
    if (twin) {
      const isOther = posology && plain(twin.posology) !== plain(posology);
      twin.again.push(join([`${isRequest ? 'Ordonnance' : 'Aussi noté'}${begin ? ` du ${begin.text}` : ''}`, isOther && posology], ' : '));
      if (isOther && twin.posology && !archived) warn(`La posologie de l'ordonnance est différente de celle du traitement : ${title}. À vérifier.`);
      if (isOther && !twin.posology) { twin.posology = posology; Object.assign(twin.record, { dosage, frequency: oneLine(frequency) }); }
      if (begin?.iso && isRequest && twin.isRequest && begin.iso < (twin.record.startDate || '9999')) twin.record.startDate = begin.iso;
      // Une ordonnance sans fin connue ne laisse pas la date de fin d'une autre
      if (twin.record.endDate && isRequest && twin.isRequest) twin.record.endDate = end?.iso ? [twin.record.endDate, end.iso].sort()[1] : '';
      return;
    }
    const cousin = !archived && treatments.find((other) => !other.record.archived && atc.some((code) => other.atc.includes(code)));
    if (cousin) warn(`Deux traitements en cours ont la même substance : ${cousin.name} et ${title}. À vérifier.`);
    const record = {
      ref: refOf(item),
      name: shorten(oneLine(title), 200),
      dosage,
      frequency: oneLine(frequency),
      startDate: begin?.iso || '',
      endDate: end?.iso || '',
      notes: lines([
        title.length > 200 && title, intake && !isTaken && `Prise : ${stateText(intake)}`,
        ...notes(item, {
          begin, end, title, concept,
          skip: ['status', 'intent', 'category', 'dosage', 'dosageInstruction', 'authoredOn', 'priority', 'adherence', 'statusReason', ...Object.keys(resource).filter((key) => /^(medication|effective)/.test(key))],
        }),
        product !== concept && product && fields(product, ['code', 'status']).join(', '),
        resource.statusReason && `Raison : ${show(resource.statusReason)}`,
      ]),
      archived,
    };
    patient.medications.push(record);
    treatments.push({ record, name: title, codes, atc, isRequest, posology, again: [] });
  }

  function addVaccine(item) {
    const { resource } = item;
    const given = extension(resource, 'be-ext-administeredProduct');
    const part = (name) => choice(extension(given, name), 'value');
    const reference = part('reference');
    const medication = isObject(reference) ? find(reference) : null;
    const concepts = [part('coded'), medication?.code, resource.vaccineCode].filter(Boolean);
    const belgian = codings(resource.vaccineCode).filter(({ system }) => systemName(system) === 'SNOMED').map(({ code }) => pick(VACCINE_CODES, str(code))).find(Boolean);
    const known = belgian && `Vaccin : ${belgian[0]}`;
    const name = concepts.map(conceptName).find(Boolean) || known || str(reference?.display);
    const title = name || concepts.flatMap(rawCodes)[0] || '';
    const { begin, text } = readSpan(resource, 'occurrence');
    const isDone = str(resource.status) === 'completed' && !isNegated(resource);
    if (!isDone || !title || !begin?.iso || isNothing(resource.vaccineCode)) {
      if (isDone && !isNothing(resource.vaccineCode)) warn(`Vaccin sans date complète ou sans nom : ${title || 'sans nom'}. Gardé en texte dans les documents.`);
      tell(item);
      return;
    }
    if (!name) warn(`Vaccin donné par un code sans texte : ${title}. À préciser.`);
    const atc = concepts.flatMap(codings).filter(({ system }) => systemName(system) === 'ATC').map(({ code }) => str(code))[0];
    const protocols = list(resource.protocolApplied).filter(isObject);
    const against = protocols.flatMap((protocol) => list(protocol.targetDisease)).map(conceptText).filter(Boolean).join(', ');
    const texts = plain(join([against, ...concepts.flatMap((concept) => [str(concept.text), ...codings(concept).map(({ display }) => str(display))])], ' '));
    const lot = str(resource.lotNumber) || str(part('lotNumber')) || str(medication?.batch?.lotNumber);
    const expires = readDate(str(resource.expirationDate) || str(part('expirationDate')) || str(medication?.batch?.expirationDate))?.iso;
    const dose = Number(str(protocols.map((protocol) => protocol.doseNumberPositiveInt).find(Boolean)));
    const site = conceptText(resource.site);
    patient.vaccinations.push({
      ref: refOf(item),
      vaccine_name: shorten(oneLine(title)),
      vaccine_type: VACCINE_ATC.find(([start]) => atc?.startsWith(start))?.[1] || belgian?.[1] || VACCINE_TEXTS.find(([pattern]) => pattern.test(texts))?.[1] || 'AUTRE',
      ...(atc && { vaccine_code: atc }),
      vaccination_date: begin.iso,
      ...(lot && { lot_number: lot }), ...(expires && { expiry_date: expires }), ...(site && { site }), ...(dose > 0 && { dose_number: dose }),
      notes: lines([
        against && `Contre : ${against}`, known && known !== title && known, ...concepts.map(conceptName).filter((other) => other && other !== title), text && show(text),
        ...notes(item, { title, concept: { coding: concepts.flatMap(codings) }, skip: ['status', 'vaccineCode', 'lotNumber', 'expirationDate', 'site', 'recorded', 'primarySource', 'extension', ...Object.keys(resource).filter((key) => key.startsWith('occurrence')), ...(dose > 0 || against ? ['protocolApplied'] : [])] }),
        ...list(resource.extension).filter((extra) => extra !== given).flatMap((extra) => fields({ extension: [extra] })),
      ]),
    });
    mention(item, `Vaccin : ${title}`);
  }

  function addCoverage(item) {
    const { resource } = item;
    const isCurrent = ['', 'active'].includes(str(resource.status)) && !isPast(readWhen(resource.period?.end));
    const member = str(resource.subscriberId) || list(resource.identifier).filter((id) => /insurancymembership$/.test(str(id?.system))).map((id) => str(id.value))[0] || '';
    const payors = list(resource.payor).filter(isObject);
    const ids = payors.flatMap((payor) => [payor.identifier, ...list(find(payor)?.identifier)]).filter((id) => /insurancenumber$/.test(str(id?.system)));
    const insurer = str(ids[0]?.value) || names(payors);
    if (isCurrent) {
      patient.identity.mutuelle ||= insurer;
      patient.identity.numero_mutuelle ||= member;
    }
    others.push(join([lineOf(item), insurer && `organisme ${insurer}`, member && `affiliation ${member}`]));
    settle(item, isCurrent && (insurer || member) ? 'taken' : 'text');
  }

  // Mesures et analyses

  const measures = new Map();
  /** Mesure reconnue avec son unité : une fiche par moment. Sinon elle reste en texte. */
  function addMeasure(node, moment, contact) {
    const [field, units] = vitalOf(node) || [];
    const quantity = choice(node, 'value');
    if (!field || !moment?.at || !isObject(quantity) || str(quantity.comparator)) return false;
    const number = Number(str(quantity.value) || NaN);
    const written = [str(quantity.unit), str(quantity.code)].filter(Boolean).map((unit) => unit.toLowerCase());
    if (!(number > 0) || !written.length || !written.every((unit) => units.includes(unit))) return false;
    // Une mesure datée d'un autre jour garde sa date, sans se rattacher au contact
    const consultation = contact?.isVisit && contact.moment.iso === moment.iso ? contact.ref : undefined;
    const key = `${moment.at}|${consultation || ''}`;
    if (!measures.has(key)) {
      const record = { ref: hash(`vitals|${key}`), measured_at: moment.at, ...(consultation && { consultation }), measured_by: "Repris de l'ancien logiciel" };
      measures.set(key, record);
      patient.vitals.push(record);
    }
    const record = measures.get(key);
    if (record[field] !== undefined) return record[field] === number;
    record[field] = number;
    return true;
  }

  const stateNote = (resource) => (['', 'final', 'completed', 'unknown'].includes(str(resource.status)) ? '' : stateText(str(resource.status)));
  /** « Nom : valeur (détails) », avec ses composants. */
  function observationText(resource, { day = '' } = {}) {
    const parts = [resource, ...list(resource.component).filter(isObject)].map((node, i) => {
      const quantity = choice(node, 'value');
      const value = quantity === undefined ? '' : show(quantity);
      const rest = join([...fields(node, ['code', 'status', 'category', 'issued', 'performer', 'component', ...Object.keys(node).filter((key) => /^(effective|value)/.test(key))]),
        i === 0 && stateNote(resource), i === 0 && isSecret(resource) && SECRET.toLowerCase()]);
      const name = vitalOf(node)?.[2] || conceptText(node.code) || 'sans nom';
      return (i === 0 || value || rest) && `${name}${value || rest ? ` : ${join([value, rest && (value ? `(${rest})` : rest)], ' ')}` : ''}`;
    });
    const { moment } = momentOf(resource);
    return `${moment && moment.iso !== day ? `${day ? '' : 'Observation du '}${dayAndTime(moment)} : ` : ''}${join([parts[0], join(parts.slice(1))], ' : ')}`;
  }

  function resultRow(node, { name, category, day, status }) {
    const value = choice(node, 'value');
    const quantity = isObject(value) && value.value !== undefined ? value : null;
    const unit = quantity ? unitText(quantity) : '';
    const number = quantity ? (str(quantity.comparator) ? NaN : Number(str(quantity.value) || NaN)) : typeof value === 'number' ? value : NaN;
    const codes = list(node.interpretation).flatMap((interpretation) => codings(interpretation).map(({ code }) => str(code)).concat(typeof interpretation === 'string' ? interpretation : []));
    const code = codes.find((one) => pick(FLAGS, one));
    const ranges = list(node.referenceRange).filter(isObject);
    const range = ranges.find((one) => !one.type || codeOf(one.type) === 'normal') || ranges[0];
    const bound = (limit) => (isObject(limit) && [unit, ''].includes(unitText(limit)) && str(limit.value) !== '' ? Number(str(limit.value)) : NaN);
    const [low, high] = [bound(range?.low), bound(range?.high)];
    const [hasLow, hasHigh] = [Number.isFinite(low), Number.isFinite(high)];
    const rangeText = str(range?.text) || (hasLow && hasHigh ? `${low} - ${high}` : hasLow ? `> ${low}` : hasHigh ? `< ${high}` : join([range?.low && quantityText(range.low), range?.high && quantityText(range.high)], ' - '));
    const moment = readSpan(node, 'effective').begin;
    const shown = value === undefined ? '' : quantity ? join([str(quantity.comparator), str(quantity.value)], ' ') : show(value);
    const loinc = codings(node.code).find(({ system }) => systemName(system) === 'LOINC') || codings(node.code)[0];
    return {
      name: oneLine(name) || 'Analyse sans nom',
      ...(str(loinc?.code) && { code: str(loinc.code) }),
      value: shown,
      ...(Number.isFinite(number) && { numeric_value: number }),
      ...(unit && { unit }),
      ...(hasLow && { reference_low: low }),
      ...(hasHigh && { reference_high: high }),
      ...(rangeText && { reference_range: rangeText }),
      ...(code && { flag: FLAGS[code] }),
      ...(category && { category }),
      comment: join([
        ...list(node.note).map(show), conceptText(node.dataAbsentReason), ...list(node.interpretation).filter((one) => !SIMPLE_FLAGS.includes(codeOf(one)) || str(one?.text)).map(conceptText).filter((text) => text !== shown),
        ...['method', 'bodySite'].map((key) => conceptText(node[key])), ...ranges.filter((one) => one !== range).map(show), status, moment?.iso && day && moment.iso !== day && `du ${moment.text}`,
      ]),
      isCritical: code === 'AA' || Boolean(pick(FLAGS, code)?.startsWith('critical')),
    };
  }

  const read = new Set(); // analyses déjà reprises avec leur rapport
  /** Lignes d'une analyse : la sienne, ses composants, et celles de son groupe. */
  function resultRows(resource, day, category) {
    if (read.has(resource) || isExcluded(resource) || isUncertain(resource)) return [];
    read.add(resource);
    settle(items.get(resource), 'taken');
    const name = conceptText(resource.code);
    const [members, sources] = [resource.hasMember, resource.derivedFrom].map((references) => list(references).map(find).filter((other) => other?.resourceType === 'Observation'));
    const components = list(resource.component).filter(isObject);
    const isGroup = (members.length || components.length) && choice(resource, 'value') === undefined && !list(resource.note).length;
    const status = stateNote(resource);
    return within(resource, () => [
      ...(isGroup ? [] : [resultRow(resource, { name, category, day, status })]),
      ...components.map((component) => resultRow(component, { name: join([name, conceptText(component.code)], ' : '), category, day: '', status })),
      ...[...members, ...sources].flatMap((other) => resultRows(other, day, name || category)),
    ]);
  }
  /** Numéro du laboratoire et numéro de la demande, s'ils sont écrits dans le fichier. */
  const NIHDI = /nihdi|inami|riziv/i;
  const identifiersOf = (value) => list(value).filter(isObject).filter((id) => str(id.value));
  const laboratoryCode = (references) => list(references).filter(isObject).flatMap((reference) => [...identifiersOf(reference.identifier), ...identifiersOf(find(reference)?.identifier)])
    .find((id) => NIHDI.test(str(id.system)))?.value || '';
  const orderNumber = (resource) => [...list(resource.basedOn).filter(isObject).flatMap((reference) => [...identifiersOf(reference.identifier), ...identifiersOf(find(reference)?.identifier)]), ...identifiersOf(resource.identifier)][0]?.value || '';

  function addLab({ ref, laboratory, code, order, moment, issued, status, rows, notes: text }) {
    patient.labs.push({
      ref,
      laboratory_name: laboratory || 'Laboratoire non précisé',
      ...(code && { laboratory_code: code }),
      ...(order && { order_number: order }),
      sample_date: moment.at,
      result_date: issued?.at || moment.at,
      status,
      results: rows.map(({ isCritical: _, ...row }) => row),
      has_abnormal: rows.some((row) => row.flag && row.flag !== 'normal'),
      has_critical: rows.some((row) => row.isCritical),
      notes: text,
    });
  }

  function readReport(item) {
    const { resource } = item;
    const results = list(resource.result).filter(isObject).map((reference) => [reference, find(reference)]);
    const observations = results.map(([, result]) => result).filter((result) => result?.resourceType === 'Observation');
    results.filter(([, result]) => !result).forEach(() => addIgnored(patient.ignored, 'Analyse', "citée par un résultat, mais absente de l'export"));
    const isLab = isLaboratory(resource) || observations.some(isLaboratory);
    const issued = readWhen(resource.issued);
    const allOf = (references) => list(references).filter(isObject).map(find);
    const cited = [...new Set([...allOf(resource.basedOn), ...allOf(resource.specimen), ...observations.flatMap((observation) => within(observation, () => allOf(observation.specimen)))]
      .filter((other) => other && !isExcluded(other) && !isUncertain(other)))];
    // Profil belge : la date du prélèvement, si elle est connue, l'emporte sur celle du rapport
    const taken = cited.filter((other) => other.resourceType === 'Specimen').map((specimen) => readSpan(specimen.collection, 'collected').begin);
    const sampled = isLab && taken[0]?.iso && taken.every((moment) => moment?.iso === taken[0].iso) ? taken[0] : null;
    const moment = sampled || readSpan(resource, 'effective').begin || issued;
    const name = conceptText(resource.code);
    const title = `${isLab ? 'Résultat de laboratoire' : shorten(oneLine(name), 150) || 'Résultat'}${moment ? ` du ${moment.text}` : ''}`;
    const type = isLab ? 'resultat_labo' : documentType(name, 'compte_rendu');
    const rows = isLab ? observations.flatMap((observation) => resultRows(observation, moment?.iso)) : [];
    const about = join([
      isLab ? conceptName(resource.code) : '', names(resource.performer) && `par ${names(resource.performer)}`, moment && dayAndTime(moment),
      ...fields(resource, ['code', 'status', 'category', 'issued', 'performer', 'result', 'presentedForm', 'media', 'specimen', 'basedOn', ...Object.keys(resource).filter((key) => key.startsWith('effective'))]),
      stateNote(resource), isSecret(resource) && SECRET.toLowerCase(),
    ]);
    // La demande et le prélèvement restent avec leur résultat
    const linked = () => cited.map((other) => { settle(items.get(other), 'text'); return within(other, () => lineOf({ resource: other })); });
    const texts = [];
    if (rows.length && moment?.iso) {
      const states = { registered: 'pending', partial: 'partial', preliminary: 'partial' };
      addLab({ ref: refOf(item), laboratory: names(resource.performer), code: laboratoryCode(resource.performer), order: orderNumber(resource), moment, issued, status: pick(states, str(resource.status)) || 'complete', rows, notes: lines([about, ...linked()]) });
    } else texts.push(...rows.map((row) => join([row.name, join([row.value, row.unit], ' '), row.reference_range && `référence ${row.reference_range}`, row.comment], ' : ')));
    if (!isLab) {
      observations.filter((observation) => !read.has(observation) && !isExcluded(observation) && !isUncertain(observation)).forEach((observation) => {
        read.add(observation);
        if (measure(observation, items.get(observation))) settle(items.get(observation), 'taken');
        settle(items.get(observation), 'text');
        texts.push(`- ${within(observation, () => observationText(observation, { day: moment?.iso }))}`);
      });
    }
    const files = [...list(resource.presentedForm), ...list(resource.media).map((media) => find(media?.link)).map((media) => { settle(items.get(media), 'taken'); return media?.content; })].filter(isObject);
    const where = { item, title, type, date: moment?.iso, about: `${title} : ${about}` };
    const attached = files.map((file) => attach(file, where));
    const isTold = texts.length > 0 || str(resource.conclusion) || list(resource.conclusionCode).length > 0;
    const isStored = rows.length > 0 && Boolean(moment?.iso);
    if (contactOf(item)) {
      if (isStored || isTold || !attached.length) put(contactOf(item), 'examen_clinique', lines([isStored ? join([title, str(resource.conclusion)], ' : ') : where.about, ...texts]));
    } else if (texts.length || (isTold && !isStored)) addText({ ...where, text: lines([...texts, where.about, ...(isLab ? linked() : [])]), key: refOf(item) });
    else if (!rows.length && !attached.some(Boolean)) others.push(lineOf(item));
    settle(item, isStored || attached.includes('file') ? 'taken' : attached.length && attached.every((one) => one === 'same') && !isTold ? 'duplicates' : 'text');
  }

  const measure = (resource, item) => {
    if (!['', 'final', 'amended', 'corrected'].includes(str(resource.status))) return false;
    const { moment } = momentOf(resource);
    const contact = item && contactOf(item);
    const components = list(resource.component).filter(isObject);
    const nodes = [...(choice(resource, 'value') !== undefined || !components.length ? [resource] : []), ...components];
    return nodes.map((node) => addMeasure(node, moment, contact)).every(Boolean);
  };
  const analyses = new Map(); // analyses sans rapport : une fiche par jour et par laboratoire
  function readObservation(item) {
    const { resource } = item;
    const isMeasured = measure(resource, item);
    if (read.has(resource)) return;
    const { moment } = momentOf(resource);
    if (!isMeasured && moment?.iso && (isLaboratory(resource) || resource.specimen)) {
      const laboratory = names(resource.performer);
      const key = `${moment.iso}|${plain(laboratory)}`;
      const rows = resultRows(resource, moment.iso);
      if (!analyses.has(key)) analyses.set(key, { ref: hash(`analyses|${key}`), laboratory, moment, issued: readWhen(resource.issued), status: 'complete', rows: [], notes: "Analyses reprises de l'ancien logiciel, sans leur rapport" });
      analyses.get(key).rows.push(...rows);
      return;
    }
    const contact = contactOf(item);
    const text = observationText(resource, { day: contact?.moment?.iso });
    if (isMeasured) mention(item, text);
    else tell(item, text);
  }

  // Documents

  const files = new Set(); // le même fichier est souvent donné deux fois, par le rapport et par le document
  /** @returns 'file' (document créé), 'text' (gardé en texte), 'same' (déjà là) ou null (pas repris) */
  function attach(attachment, { item, title, type, date, about }) {
    const link = str(attachment.url);
    const binary = !str(attachment.data) && link ? find({ reference: link }) : null;
    const source = binary?.resourceType === 'Binary' ? binary : attachment;
    settle(items.get(binary), 'taken');
    const data = str(source.data).replace(/\s+/g, '');
    const [announced, ...options] = (str(attachment.contentType) || str(source.contentType)).toLowerCase().replace('image/jpg', 'image/jpeg').split(';').map((part) => part.trim());
    if (!data) {
      addIgnored(patient.ignored, 'Pièce jointe', "le fichier n'est pas dans l'export, seulement son adresse");
      warn(`Pièce jointe absente de l'export : ${title}.`);
      return null;
    }
    const key = [announced, data.length, hash(data)].join('|');
    if (files.has(key)) return 'same';
    const isText = SOURCE_TEXT.test(announced) || announced === 'text/plain' || announced === 'application/xhtml+xml';
    if (!isText && !pick(MEDIA, announced)) {
      addIgnored(patient.ignored, 'Pièce jointe', `format non accepté (${announced || 'non précisé'})`);
      warn(`Pièce jointe non reprise, format « ${announced || 'non précisé'} » : ${title}.`);
      return null;
    }
    files.add(key);
    const confidential = isSecret(item.resource);
    if (!isText) {
      patient.documents.push({
        ref: hash(`file|${key}`), title, document_type: type, ...(date && { document_date: date }), is_confidential: confidential,
        ...(item.resource.resourceType === 'DocumentReference' && { description: shorten(oneLine(lineOf(item)), 300) }),
        file: { name: `${fileName(title)}.${MEDIA[announced]}`, mime: announced, base64: data },
      });
      return 'file';
    }
    let text;
    try { text = decodeText(data, options.map((option) => option.match(/^charset="?([\w-]+)/)?.[1]).find(Boolean)); } catch {
      addIgnored(patient.ignored, 'Pièce jointe', 'abîmée dans le fichier');
      warn(`Pièce jointe abîmée dans le fichier : ${title}.`);
      return null;
    }
    // Une page HTML ou XML est gardée en texte simple : lisible, et sans rien qui s'exécute
    if (/html|xml/.test(announced)) text = htmlText(text);
    const contact = contactOf(item);
    const authors = names(item.resource.author || item.resource.performer);
    if (contact && !confidential) put(contact, 'anamnese', lines([`${title}${authors && `, par ${authors}`} :`, text.trim()]));
    else addText({ item, title, type, date, key, text: lines([text.trim(), about || lineOf(item)]) });
    return 'text';
  }
  function addText({ item, title, type, date, key, text }) {
    patient.documents.push({
      ref: hash(`text|${key}`), title, document_type: type, ...(date && { document_date: date }), is_confidential: item ? isSecret(item.resource) : hasSecret,
      description: shorten(oneLine(text), 300), file: { name: `${fileName(title)}.txt`, mime: 'text/plain', text },
    });
  }

  function readDocument(item) {
    const { resource } = item;
    const contents = resource.resourceType === 'Binary' ? [resource] : list(resource.content).map((part) => (isObject(part?.attachment) ? part.attachment : part)).filter(isObject);
    const { moment } = momentOf(resource);
    const day = moment || readWhen(resource.created || resource.createdDateTime);
    const name = conceptText(resource.type) || str(resource.description) || list(resource.category).map(conceptText).find(Boolean) || '';
    const own = resource.resourceType === 'DocumentReference' ? name || str(contents[0]?.title) || 'Document' : str(contents[0]?.title) || name || (resource.resourceType === 'Media' ? 'Image ou média' : 'Document sans titre');
    const title = `${shorten(oneLine(own), 150)}${day ? ` du ${day.text}` : ''}`;
    const attached = contents.map((attachment) => attach(attachment, { item, title, type: documentType(own), date: day?.iso }));
    if (attached.includes('file')) settle(item, 'taken');
    else if (attached.includes('text')) settle(item, 'text');
    else if (attached.length && attached.every((one) => one === 'same')) settle(item, 'duplicates');
    else tell(item);
  }

  /** Document rédigé par l'ancien logiciel : dans la consultation liée, sinon à part. */
  function writeUp(item, title, type, text) {
    const { moment } = momentOf(item.resource);
    const contact = contactOf(item);
    if (contact && !isSecret(item.resource)) put(contact, 'anamnese', lines([`${title} :`, text]));
    else addText({ item, title: `${shorten(oneLine(title), 150)}${moment ? ` du ${moment.text}` : ''}`, type, date: moment?.iso, key: refOf(item), text });
    settle(item, 'text');
  }
  function readComposition(item) {
    const { resource } = item;
    const section = (part) => (isObject(part) ? [
      str(part.title) || conceptText(part.code), htmlText(part.text?.div), part.emptyReason && `Vide : ${conceptText(part.emptyReason)}`, ...list(part.section).flatMap(section),
    ] : []);
    const sections = list(resource.section);
    const isWritten = (part) => Boolean(htmlText(part?.text?.div) || part?.emptyReason || list(part?.section).some(isWritten));
    if (!sections.some(isWritten)) { tell(item, `${typeText('Composition')} : ${join([str(resource.title) || conceptText(resource.type), dayAndTime(momentOf(resource).moment), names(resource.author)])}`); return; }
    const title = str(resource.title) || conceptText(resource.type) || 'Document';
    writeUp(item, title, documentType(title, 'compte_rendu'), lines([...sections.flatMap(section), join([title, names(resource.author) && `par ${names(resource.author)}`, stateNote(resource)])]));
  }
  function readQuestionnaire(item) {
    const answers = (part) => (isObject(part) ? [
      list(part.answer).length || str(part.text) ? `${str(part.text) || str(part.linkId)}${list(part.answer).length ? ` : ${join(list(part.answer).map((answer) => show(choice(answer, 'value'))))}` : ''}` : '',
      ...list(part.answer).flatMap((answer) => list(answer?.item)).flatMap(answers), ...list(part.item).flatMap(answers),
    ] : []);
    const text = lines(list(item.resource.item).flatMap(answers));
    if (text) writeUp(item, 'Questionnaire', 'autre', lines([text, join([names(item.resource.author) && `par ${names(item.resource.author)}`, stateNote(item.resource)])]));
    else tell(item);
  }

  // Contacts

  function openContact(item) {
    const { resource } = item;
    const status = str(resource.status);
    const span = isObject(resource.period) ? resource.period : {};
    const moment = readWhen(span.start) || readWhen(span.end);
    if (['planned', 'cancelled'].includes(status)) return;
    const isDone = ['finished', 'completed', 'discharged', ''].includes(status) || isPast(readWhen(span.end));
    const ref = refOf(item);
    const known = [...contacts.values()].filter((contact) => contact.ref.startsWith(ref)).length;
    contacts.set(resource, {
      item, moment, isVisit: isDone && Boolean(moment?.at && moment.iso), isDone, ref: known ? `${ref}-${known + 1}` : ref, sections: { motif: [], anamnese: [], examen_clinique: [], diagnostic: [], prescriptions: [] },
    });
  }
  function closeContact({ item, moment, isVisit, isDone, ref, sections }) {
    const { resource } = item;
    current = item;
    const reasons = join([...list(resource.reasonCode).map(conceptText), names(resource.reasonReference)], ' ; ');
    const kind = join(list(resource.type).map(conceptText));
    const reason = oneLine(reasons || kind);
    const diagnoses = list(resource.diagnosis).map((diagnosis) => names(diagnosis?.condition)).filter((name) => name && !sections.diagnostic.some((text) => text.includes(name)));
    const origin = join([
      `Contact${moment ? ` du ${dayAndTime(moment)}` : ' sans date'}`, conceptText(resource.class), reasons && kind,
      names(list(resource.participant).map((participant) => participant?.individual || participant?.actor)), names([...list(resource.location).map((place) => place?.location), resource.serviceProvider]),
      ...fields(resource, ['status', 'class', 'type', 'participant', 'location', 'serviceProvider', 'period', 'length', 'reasonCode', 'reasonReference', 'diagnosis', 'statusHistory', 'classHistory']),
      !isDone && `non terminé (${stateText(str(resource.status))})`, isSecret(resource) && SECRET.toLowerCase(),
    ]);
    const texts = {
      motif: shorten(reason, 300) || "Contact repris de l'ancien logiciel",
      anamnese: lines([reason.length > 300 && reason, ...sections.anamnese, origin]),
      examen_clinique: lines(sections.examen_clinique),
      diagnostic: lines([...diagnoses, ...sections.diagnostic]),
      prescriptions: lines(sections.prescriptions),
    };
    if (isVisit) {
      patient.consultations.push({ ref, date_consultation: moment.at, ...texts });
      settle(item, 'taken');
      return;
    }
    if (isDone) warn('Un contact sans date a été gardé comme document.');
    addText({ item, title: isDone ? 'Contact sans date' : `Contact non terminé${moment ? ` du ${moment.text}` : ''}`, type: 'compte_rendu', date: moment?.iso, key: ref, text: lines(Object.values(texts)) });
    settle(item, 'text');
  }

  // Lecture dans l'ordre

  const isExcluded = (resource) => isError(resource) || (resource.resourceType === 'Observation' || resource.resourceType === 'DiagnosticReport' ? str(resource.status) === 'cancelled' : false);
  const isUncertain = (resource) => Boolean(str(resource.implicitRules)) || hasModifier(resource);
  const HANDLERS = {
    AllergyIntolerance: addAllergy, Condition: addCondition, Procedure: addProcedure, FamilyMemberHistory: addFamily, MedicationStatement: addMedication, MedicationRequest: addMedication, Immunization: addVaccine,
    Coverage: addCoverage, DiagnosticReport: readReport, DocumentReference: readDocument, Media: readDocument, Binary: readDocument, Composition: readComposition, QuestionnaireResponse: readQuestionnaire, Observation: readObservation,
    Flag(item) {
      if (['', 'active'].includes(str(item.resource.status))) warn(`Alerte notée dans l'ancien logiciel : ${titleOf(item.resource)}.`);
      tell(item);
    },
    Consent(item) {
      warn(`Consentement ou volonté noté dans l'ancien logiciel : ${titleOf(item.resource)}. À relire avec le patient.`);
      tell(item);
    },
  };

  const [main, ...rest] = byRelevance(patients);
  current = main;
  patient.identity = readIdentity(main.resource, rest, { today, warn, others, show, fields, find, names });

  /** Le même élément peut revenir : le plus récent est gardé, un élément supprimé ne revient pas. */
  const versions = new Map();
  // Entre deux logiciels, un même numéro peut désigner deux choses
  const signature = (resource) => [titleOf(resource), momentOf(resource).moment?.text].join('|');
  const url = ({ keys }) => keys.find((key) => /^https?:/.test(key));
  resources.forEach((item) => {
    const { resource } = item;
    const removed = item.keys.map((key) => deleted.get(key)).find((time) => time !== undefined);
    if (removed !== undefined && version(item)[0] <= removed) { drop(item, "supprimé dans l'ancien logiciel"); return; }
    const id = str(resource.id);
    const key = id ? `${resource.resourceType}/${id}` : content(item);
    const known = versions.get(key) || [];
    const isSame = (other) => content(other) === content(item) || ((other.file === item.file || UUID.test(id) || signature(other.resource) === signature(resource)) && !(url(other) && url(item) && url(other) !== url(item)));
    const other = known.find(isSame);
    if (other) {
      const [mine, theirs] = [version(item), version(other)];
      const difference = mine[0] - theirs[0] || mine[1] - theirs[1];
      if (difference || content(other) === content(item)) {
        settle(difference > 0 ? other : item, 'duplicates');
        if (difference <= 0) return;
        known.splice(known.indexOf(other), 1);
      }
    }
    versions.set(key, [...known, item]);
  });
  const kept = resources.filter((item) => !fates.has(item));
  kept.forEach((item) => {
    items.set(item.resource, item);
    item.keys.forEach((key) => byKey.set(key, [...(byKey.get(key) || []), item]));
  });

  // Un groupe d'analyses avant celles qu'il réunit
  const rank = ({ resource }) => {
    const at = ORDER.indexOf(resource.resourceType);
    return at < 0 ? ORDER.length : at + (resource.hasMember || resource.derivedFrom ? 0 : 0.5);
  };
  [...kept].sort((a, b) => rank(a) - rank(b)).forEach((item) => {
    const { resource } = item;
    if (fates.has(item) && resource.resourceType !== 'Observation') return;
    current = item;
    try {
      if (isExcluded(resource)) drop(item, isError(resource) ? ERROR : "annulé dans l'ancien logiciel");
      else if (isUncertain(resource)) {
        warn(`Gardé en texte seulement, son sens dépend d'une règle propre à l'ancien logiciel : ${titleOf(resource)}. À vérifier.`);
        tell(item);
      } else if (resource.resourceType === 'Encounter') {
        openContact(item);
        if (!contacts.has(resource)) tell(item);
      } else (pick(HANDLERS, resource.resourceType) || tell)(item);
    } catch {
      warn(`${typeText(resource.resourceType)} illisible dans le fichier : à reprendre depuis l'ancien logiciel.`);
      drop(item, 'illisible dans le fichier');
    }
  });
  contacts.forEach(closeContact);
  analyses.forEach((analysis) => { if (analysis.rows.length) addLab(analysis); });
  writeHistory();
  treatments.forEach(({ record, again }) => { if (again.length) record.notes = lines([record.notes, ...new Set(again)]); });

  if (!patient.medications.length) patient.missing.push('medications');
  if (!patient.allergies.length) patient.missing.push('allergies');
  ['allergies', 'history', 'medications', 'vaccinations', 'labs', 'vitals', 'consultations', 'documents'].forEach((name) => distinctRefs(patient[name]));
  resources.forEach((item) => { patient.counts[fates.get(item)] += 1; });

  const remaining = [...new Set(others.filter(Boolean))];
  if (remaining.length || patient.warnings.length) {
    addText({
      title: "Autres informations de l'ancien logiciel", type: 'autre', key: 'others',
      text: lines([...remaining, patient.warnings.length && `${remaining.length ? '\n' : ''}À vérifier après la reprise :`, ...patient.warnings.map((w) => `- ${w}`)]),
    });
  }
  return patient;
}

// Fiche du patient

const isOld = (item, today) => str(item?.use) === 'old' || Boolean(item?.period?.end && readWhen(item.period.end)?.last < today);
const bestName = (all, today) => {
  const current = list(all).filter((name) => !isOld(name, today));
  return ['official', 'usual', ''].map((use) => current.find((name) => str(name?.use) === use)).find(Boolean) || current[0] || list(all)[0];
};
const NAME_USES = { maiden: 'Nom de jeune fille', old: 'Ancien nom', nickname: 'Surnom', usual: 'Nom usuel' };
const LANGUAGES = { fr: 'français', nl: 'néerlandais', de: 'allemand', en: 'anglais' };
const PATIENT_FIELDS = ['identifier', 'active', 'name', 'telecom', 'gender', 'birthDate', 'deceasedBoolean', 'deceasedDateTime', 'address', 'maritalStatus', 'contact', 'communication', 'generalPractitioner', 'link', 'photo'];

function readAddress(address) {
  const part = (name) => list(address._line).map((line) => str(choice(extension(line, `iso21090-ADXP-${name}`), 'value'))).find(Boolean);
  const box = part('postBox');
  const street = join(list(address.line).map(str)) || join([part('streetName'), part('houseNumber'), box && `bte ${box}`], ' ') || (!str(address.city) && str(address.text)) || '';
  const country = str(address.country);
  return { line: street ? [street] : [], city: str(address.city), postalCode: str(address.postalCode), ...(country && { country: country.length === 2 ? country.toUpperCase() : country }) };
}

/** Plusieurs fiches pour la même personne : la plus récente encore active donne l'identité. */
const isReplaced = ({ resource }) => str(resource.active) === 'false' || list(resource.link).some((link) => str(link?.type) === 'replaced-by');
const byRelevance = (patients) => [...patients].sort((a, b) => Number(isReplaced(a)) - Number(isReplaced(b)) || version(b)[0] - version(a)[0] || version(b)[1] - version(a)[1]);

function readIdentity(resource, rest, { today, warn, others, show, fields, find, names }) {
  const isFormer = (item) => isOld(item, today);
  const identifiers = list(resource.identifier).filter((id) => str(id?.value));
  const isNiss = (id) => /\/NamingSystem\/ssin$/.test(str(id.system));
  const isInsurance = (id) => /\/insuranc(e|y)(number|membership)$/.test(str(id.system));
  const masked = identifiers.filter((id) => isNiss(id) && str(id.value).startsWith('urn:'));
  const official = [...new Set(identifiers.filter((id) => isNiss(id) && !masked.includes(id)).sort((a, b) => Number(isFormer(a)) - Number(isFormer(b))).map((id) => str(id.value)))];
  const local = identifiers.filter((id) => !isNiss(id) && !isInsurance(id));
  const name = bestName(resource.name, today);
  const family = list(name?.family).map(str).join(' ');
  const birth = readWhen(resource.birthDate);
  const deceased = choice(resource, 'deceased');
  const death = typeof deceased === 'string' && !['true', 'false'].includes(deceased) ? readWhen(deceased) : null;
  const insurance = (kind) => str(identifiers.find((id) => str(id.system).endsWith(`/${kind}`))?.value);

  const identity = {
    given: list(name?.given).map(str).filter(Boolean),
    family: family || (typeof name === 'string' ? name : str(name?.text)),
    niss: null,
    nissRaw: official[0] || '',
    localId: str(local[0]?.value) || str(resource.id),
    birthDate: birth?.iso || null,
    birthText: birth?.text || '',
    gender: ['male', 'female', 'other'].includes(str(resource.gender)) ? str(resource.gender) : 'unknown',
    deceased: isTrue(deceased) || Boolean(death),
    address: [], telecom: [],
    mutuelle: insurance('insurancenumber'), numero_mutuelle: insurance('insurancymembership'), attending_physician: '', care_wishes: '', allergiesText: '',
  };
  finishIdentity(identity, official, warn);
  if (masked.length && !identity.niss) warn("Le NISS est masqué dans ce fichier : il n'a pas été repris, lisez la carte eID.");
  if (!family && identity.family) warn("Nom et prénom ne sont pas séparés dans l'ancien logiciel. À corriger sur la fiche.");

  const addresses = list(resource.address).filter(isObject);
  identity.address = addresses.filter((address) => !isFormer(address)).sort((a, b) => Number(str(b.use) === 'home') - Number(str(a.use) === 'home')).map(readAddress).filter((address) => address.line.length || address.city || address.postalCode);
  addresses.filter(isFormer).forEach((address) => others.push(`Ancienne adresse : ${addressText(address)}`));

  list(resource.telecom).filter((contact) => str(contact?.value)).forEach((contact) => {
    const [system, value, use] = [str(contact.system), str(contact.value), str(contact.use)];
    if (isFormer(contact) || !['phone', 'sms', 'email'].includes(system)) { others.push(`Contact du patient (${isFormer(contact) ? 'ancien' : system || 'type non précisé'}) : ${value}`); return; }
    identity.telecom.push({ system: system === 'email' ? 'email' : 'phone', value, use: use === 'mobile' || system === 'sms' ? 'mobile' : use === 'work' ? 'work' : 'home' });
  });
  // Le GSM d'abord : c'est le numéro affiché sur la fiche et utilisé pour les rappels
  identity.telecom.sort((a, b) => (b.use === 'mobile') - (a.use === 'mobile'));

  const doctors = list(resource.generalPractitioner).filter(isObject);
  const practitioner = doctors.find((doctor) => /Practitioner/.test(find(doctor)?.resourceType || str(doctor.reference))) || doctors[0];
  identity.attending_physician = practitioner ? names(practitioner) : '';
  if (names(doctors)) others.push(`Médecin traitant : ${names(doctors)}`);

  if (identity.deceased) others.push(`Décès : ${death?.text || 'date inconnue'}`);
  if (str(resource.active) === 'false') warn("Dossier marqué inactif dans l'ancien logiciel.");
  if (list(resource.link).some((link) => str(link?.type) === 'replaced-by')) warn("Dossier remplacé par un autre dans l'ancien logiciel. Vérifiez qu'il n'est pas en double.");
  if (hasModifier(resource) || str(resource.implicitRules)) warn("La fiche du patient dépend d'une règle propre à l'ancien logiciel. Vérifiez l'identité sur la carte eID.");
  others.push(
    ...list(resource.name).filter((other) => other !== name).map((other) => `${pick(NAME_USES, str(other?.use)) || 'Autre nom'} : ${personText(other)}`),
    local.length ? `Numéro dans l'ancien logiciel : ${[...new Set(local.map((id) => str(id.value)))].join(', ')}` : '',
    ...official.filter((number) => number.replace(/\D/g, '') !== identity.niss && identity.niss).map((number) => `Autre NISS : ${number}`),
    resource.maritalStatus ? `État civil : ${conceptText(resource.maritalStatus)}` : '',
    ...list(resource.communication).map((speech) => `Langue : ${join([str(speech?.language?.text) || pick(LANGUAGES, codeOf(speech?.language).slice(0, 2)) || conceptText(speech?.language), isTrue(speech?.preferred) && 'préférée'])}`),
    ...list(resource.contact).filter(isObject).map((contact) => `Personne de contact : ${join([personText(contact.name), ...list(contact.relationship).map(conceptText), ...list(contact.telecom).map((telecom) => str(telecom?.value)), contact.address && addressText(contact.address), names(contact.organization)])}`),
    list(resource.photo).length ? "Une photo du patient était dans l'ancien logiciel. Elle n'est pas reprise." : '',
    ...fields(resource, PATIENT_FIELDS),
    ...rest.filter((other) => str(other.resource.id) !== str(resource.id)).map(({ resource: other }) => `Autre fiche du même patient : ${join([personText(bestName(other.name, today)), show(other.birthDate), ...list(other.address).map(addressText), ...list(other.telecom).map((telecom) => str(telecom?.value))])}`),
  );
  return identity;
}
