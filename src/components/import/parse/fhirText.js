/**
 * Mise en texte lisible des valeurs FHIR R4 : ce qui n'a pas de champ dans l'app reste lisible.
 *
 * Spécification : https://hl7.org/fhir/R4/ ; profils belges : https://www.ehealth.fgov.be/standards/fhir
 * Un code absent d'ici est gardé tel quel, jamais interprété.
 */
import { dayAndTime, join } from './kmehrText.js';
import { SSIN_SYSTEM, isoDateTime, readDate } from './values.js';

// Une valeur reçue peut avoir une autre forme qu'attendu : un champ répété peut être seul, un texte peut être un objet
export const list = (value) => (Array.isArray(value) ? value : [value]).filter((item) => item !== null && item !== undefined);
export const str = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Valeur d'une table pour un code reçu : jamais ce qu'un objet porte de lui-même. */
export const pick = (table, code) => (Object.hasOwn(table, code) ? table[code] : undefined);
export const isTrue = (value) => value === true || value === 'true';

const STATES = {
  active: 'actif', inactive: 'inactif', resolved: 'résolu', remission: 'rémission', recurrence: 'récidive', relapse: 'rechute', completed: 'terminé', finished: 'terminé', stopped: 'arrêté',
  'on-hold': 'suspendu', cancelled: 'annulé', 'entered-in-error': 'noté par erreur', draft: 'brouillon', unknown: 'inconnu', 'not-taken': 'non pris', intended: 'prévu', planned: 'prévu', plan: 'prévu',
  arrived: 'arrivé', triaged: 'trié', onleave: 'absent', 'in-progress': 'en cours', registered: 'enregistré', preliminary: 'provisoire', final: 'définitif', amended: 'modifié', corrected: 'corrigé',
  appended: 'complété', partial: 'partiel', 'not-done': 'non fait', preparation: 'en préparation', proposal: 'proposé', proposed: 'proposé', order: 'demandé', option: 'au choix', pending: 'en attente',
  booked: 'fixé', fulfilled: 'honoré', noshow: 'non venu', waitlist: "en liste d'attente", accepted: 'accepté', rejected: 'refusé', declined: 'refusé', revoked: 'révoqué', suspended: 'suspendu',
  current: 'actuel', superseded: 'remplacé par une version plus récente', confirmed: 'confirmé', unconfirmed: 'non confirmé', provisional: 'provisoire', differential: 'hypothèse', presumed: 'présumé',
  refuted: 'écarté', taking: 'pris', 'taking-as-directed': 'pris comme prévu', 'taking-not-as-directed': 'pris autrement que prévu', 'not-taking': 'non pris', 'on-hold-as-directed': 'suspendu comme prévu',
  'on-hold-not-as-directed': 'suspendu autrement que prévu', 'stopped-as-directed': 'arrêté comme prévu', 'stopped-not-as-directed': 'arrêté autrement que prévu', high: 'élevé', low: 'bas',
  'unable-to-assess': 'non évaluable', mild: 'léger', moderate: 'modéré', severe: 'grave', routine: 'normal', urgent: 'urgent', asap: 'dès que possible', stat: 'immédiat', available: 'disponible', permit: 'accordé', deny: 'refusé', male: 'homme', female: 'femme',
};
export const stateText = (code) => pick(STATES, code) ?? code;

/** Nom des ressources, pour l'écran et pour les textes repris. */
const TYPES = {
  AdverseEvent: 'Effet indésirable', AllergyIntolerance: 'Allergie', Appointment: 'Rendez-vous', Binary: 'Fichier', CarePlan: 'Plan de soins', CareTeam: 'Équipe de soins',
  ClinicalImpression: 'Évaluation clinique', Communication: 'Message', Composition: 'Document', Condition: 'Problème de santé', Consent: 'Consentement ou volonté', Coverage: 'Assurabilité',
  DetectedIssue: 'Alerte', Device: 'Appareil ou implant', DeviceRequest: 'Demande de matériel', DeviceUseStatement: "Utilisation d'un appareil", DiagnosticReport: 'Résultat', DocumentReference: 'Document',
  Encounter: 'Contact', EpisodeOfCare: 'Épisode de soins', FamilyMemberHistory: 'Antécédent familial', Flag: 'Alerte', Goal: 'Objectif', ImagingStudy: 'Imagerie', Immunization: 'Vaccin',
  ImmunizationRecommendation: 'Vaccin conseillé', List: 'Liste', Media: 'Image ou média', MedicationAdministration: 'Médicament administré', MedicationDispense: 'Médicament délivré',
  MedicationRequest: 'Médicament prescrit', MedicationStatement: 'Médicament', NutritionOrder: 'Régime', Observation: 'Observation', Procedure: 'Intervention', QuestionnaireResponse: 'Questionnaire',
  RelatedPerson: 'Personne de contact', RiskAssessment: 'Évaluation du risque', ServiceRequest: 'Demande', Specimen: 'Prélèvement', SupplyDelivery: 'Matériel livré', SupplyRequest: 'Demande de matériel',
  Task: 'Tâche', VisionPrescription: 'Prescription de lunettes',
};
export const typeText = (type) => pick(TYPES, type) || type.slice(0, 40);

const FIELDS = {
  abatement: 'Fin', active: 'Actif', activity: 'Activité', actor: 'Personne', additionalInstruction: 'Consigne', address: 'Adresse', addresses: 'Pour', age: 'Âge', answer: 'Réponse', appointmentType: 'Type',
  asserter: 'Signalé par', author: 'Auteur', authoredOn: 'Date', authored: 'Date', basedOn: 'Demande', batch: 'Lot', birthPlace: 'Lieu de naissance', bodySite: 'Localisation', category: 'Catégorie',
  cause: 'Cause', class: 'Genre', clinicalStatus: 'État', code: 'Code', collected: 'Date', collection: 'Prélevé', comment: 'Remarque', complication: 'Complication', component: 'Détail', conclusion: 'Conclusion',
  conclusionCode: 'Conclusion', contact: 'Contact', content: 'Contenu', contributedToDeath: 'A contribué au décès', created: 'Créé le', criticality: 'Risque', date: 'Date', dateAsserted: 'Noté le',
  daysSupply: 'Durée', dataAbsentReason: 'Pas de valeur', deceased: 'Décès', derivedFrom: "D'après", description: 'Description', destination: 'Destination', detail: 'Détail', device: 'Appareil', deviceName: 'Nom', distinctIdentifier: 'Identifiant', diagnosis: 'Diagnostic',
  dispenseRequest: 'Délivrance', doNotPerform: 'À ne pas faire', docStatus: 'État du document', dosage: 'Posologie', dosageInstruction: 'Posologie', dose: 'Dose', due: 'Échéance', dueTo: 'Dû à', duration: 'Durée',
  effective: 'Date', end: 'Fin', event: 'Événement', evidence: 'Arguments', expirationDate: 'Expire le', expectedSupplyDuration: 'Durée', exposureRoute: "Voie d'exposition", finding: 'Constat',
  followUp: 'Suivi', gender: 'Sexe', goal: 'Objectif', hasMember: 'Contient', hospitalization: 'Hospitalisation', initialFill: 'Première délivrance', instantiates: 'Protocole', intent: 'Nature', interpretation: 'Interprétation',
  investigation: 'Examen', issued: 'Publié le', item: 'Élément', itemReference: 'Élément', laterality: 'Côté', language: 'Langue', lastOccurrence: 'Dernière fois', length: 'Durée', lifecycleStatus: 'État',
  location: 'Lieu', lotNumber: 'Lot', manifestation: '', manufactureDate: 'Fabriqué le', manufacturer: 'Fabricant', medication: 'Produit', member: 'Personne', managingOrganization: 'Dossier tenu par', method: 'Méthode', modality: 'Modalité',
  mothersMaidenName: 'Nom de jeune fille de la mère', multipleBirth: 'Naissance multiple', name: 'Nom', nationality: 'Nationalité', notDone: 'Non fait', notGiven: 'Non donné', note: 'Remarque', number: 'Numéro', numberOfInstances: "Nombre d'images", numberOfSeries: 'Nombre de séries', numberOfRepeatsAllowed: 'Renouvellements', occurrence: 'Date', onset: 'Début', outcome: 'Issue',
  partOf: 'Partie de', participant: 'Participants', payload: 'Contenu', performed: 'Date', performer: 'Réalisé par', period: 'Période', prediction: 'Prévision', priority: 'Priorité', probability: 'Probabilité',
  procedureCode: 'Examen', protocolApplied: 'Schéma', prognosisCodeableConcept: 'Pronostic', quantity: 'Quantité', reaction: 'Réaction', reason: 'Raison', reasonCode: 'Raison', reasonReference: 'Raison',
  received: 'Reçu le', recipient: 'Destinataire', recorded: 'Noté le', recordedDate: 'Noté le', recorder: 'Noté par', referenceRange: 'Référence', referredDocument: 'Document', relationship: 'Lien',
  request: 'Demande', requester: 'Demandé par', resultsInterpreter: 'Interprété par', role: 'Rôle', route: 'Voie', section: 'Rubrique', seriousness: 'Gravité', serviceProvider: 'Établissement', serviceType: 'Service', serialNumber: 'Numéro de série', series: 'Séries',
  severity: 'Gravité', sex: 'Sexe', 'simple-note': 'Remarque', site: 'Site', specimen: 'Prélèvement', stage: 'Stade', start: 'Début', started: 'Date', status: 'État', statusReason: "Raison de l'état", substance: 'Substance',
  suppliedItem: 'Matériel', taken: 'Pris', target: 'Cible', targetDisease: 'Contre', telecom: 'Contact', timing: 'Moment', title: 'Titre', type: 'Type', use: 'Usage', validityPeriod: 'Valable', value: 'Valeur',
  vaccineCode: 'Vaccin', verificationStatus: 'Certitude', wasNotGiven: 'Non donné', whenHandedOver: 'Délivré le', whenPrepared: 'Préparé le', doseNumber: 'Dose', onBehalfOf: 'Pour',
};
const CHOICE = /(?:Boolean|Integer|Decimal|String|DateTime|Date|Time|Instant|Quantity|CodeableConcept|Coding|Reference|Period|Range|Ratio|Age|Duration|Timing|Uri|Url|Canonical|PositiveInt|UnsignedInt|Code|SampledData|Attachment|Identifier|Annotation|Markdown|Address|HumanName|ContactPoint|Money)$/;
const fieldLabel = (key) => {
  const name = Object.hasOwn(FIELDS, key) ? key : key.replace(CHOICE, '');
  return pick(FIELDS, name) ?? (name || key);
};

/** Valeur d'un champ à choix : `onset` donne onsetDateTime, onsetAge, onsetString… */
export function choice(node, name) {
  const key = isObject(node) && Object.keys(node).find((k) => k.startsWith(name) && (k === name || CHOICE.test(k.slice(name.length))));
  return key ? node[key] : undefined;
}

/** Extension, reconnue à la fin de son adresse. */
export const extension = (node, name) => list(node?.extension).find((item) => str(item?.url) === name || str(item?.url).endsWith(`/${name}`));

/**
 * Date FHIR : année, mois, jour ou instant. Un instant est ramené à l'heure du poste : un jour écrit
 * à minuit en temps universel serait sinon celui de la veille.
 */
export function readWhen(value) {
  const text = str(value);
  if (!text) return null;
  const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(text) && new Date(text);
  if (instant && !Number.isNaN(instant.getTime())) {
    const [day, time] = new Date(instant - instant.getTimezoneOffset() * 60_000).toISOString().split('T');
    return { ...readDate(day), time: time.slice(0, 8), at: instant.toISOString() };
  }
  const date = readDate(text);
  const time = text.match(/T(\d\d:\d\d(?::\d\d)?)/)?.[1] || '';
  return { ...date, time, at: date.iso && isoDateTime(date.iso, time) };
}
export const whenText = (value) => dayAndTime(readWhen(value));

/** Début et fin d'un champ à choix ; `text` garde ce qui n'est pas une date (un âge, une saison). */
export function readSpan(node, name) {
  const value = choice(node, name);
  if (isObject(value) && (value.start || value.end)) return { begin: readWhen(value.start), end: readWhen(value.end), text: '' };
  if (typeof value === 'string' && /^\d{4}(-|$)/.test(value.trim())) return { begin: readWhen(value), end: null, text: '' };
  return { begin: null, end: null, text: isObject(value) || typeof value === 'string' ? value : '' };
}

const SYSTEMS = [
  [/snomed\.info\/sct|2\.16\.840\.1\.113883\.6\.96$/, 'SNOMED'], [/loinc\.org|113883\.6\.1$/, 'LOINC'], [/whocc\.no\/atc|113883\.6\.73$/, 'ATC'], [/icd-?10|113883\.6\.(3|90)$/i, 'CIM-10'], [/icd-?11/i, 'CIM-11'],
  [/icd-?9/i, 'CIM-9'], [/icpc-?2|113883\.6\.139$/i, 'ICPC-2'], [/cnk/i, 'CNK'], [/cti-extended/, 'CTI'], [/rxnorm/, 'RxNorm'], [/sid\/cvx/, 'CVX'], [/^urn:be:samv2/, 'SAM'],
];
export const systemName = (system) => SYSTEMS.find(([pattern]) => pattern.test(str(system)))?.[1] || str(system).split(/[/:#]/).filter(Boolean).pop() || '';

export const codings = (concept) => list(concept?.coding ?? (isObject(concept) && concept.code !== undefined ? concept : null)).filter(isObject);
export const codeOf = (concept) => (typeof concept === 'string' ? concept.trim() : codings(concept).map((coding) => str(coding.code)).find(Boolean) || '');
export const rawCodes = (concept) => [...new Set(codings(concept).filter((coding) => str(coding.code)).map((coding) => join([systemName(coding.system), str(coding.code)], ' ')))];

const KNOWN = {
  'v3-MaritalStatus': { M: 'marié', S: 'célibataire', D: 'divorcé', W: 'veuf', L: 'séparé', T: 'partenariat', U: 'non marié', A: 'mariage annulé', I: 'en instance de divorce', P: 'polygame', C: 'union libre' },
  'cd-civilstate': { 10: 'célibataire', 20: 'marié', 25: 'mariage annulé', 26: 'mariage putatif', 30: 'veuf', 40: 'divorcé', 41: 'divorcé', 50: 'séparé de corps', 51: 'séparé de corps', 60: 'répudiation' },
  'v3-ActCode': { AMB: 'au cabinet', HH: 'à domicile', EMER: 'urgences', IMP: 'hospitalisation', ACUTE: 'hospitalisation', NONAC: 'hospitalisation', OBSENC: 'observation', SS: 'hospitalisation de jour', VR: 'à distance', FLD: 'sur place' },
  'v3-RoleCode': {
    FTH: 'père', NFTH: 'père', MTH: 'mère', NMTH: 'mère', BRO: 'frère', NBRO: 'frère', SIS: 'sœur', NSIS: 'sœur', SON: 'fils', DAU: 'fille', CHILD: 'enfant', GRFTH: 'grand-père', GRMTH: 'grand-mère',
    PGRFTH: 'grand-père paternel', PGRMTH: 'grand-mère paternelle', MGRFTH: 'grand-père maternel', MGRMTH: 'grand-mère maternelle', AUNT: 'tante', UNCLE: 'oncle', SPS: 'conjoint', WIFE: 'épouse', HUSB: 'époux',
  },
  'v3-ObservationInterpretation': {
    N: 'normal', A: 'anormal', AA: 'anormal critique', H: 'élevé', HU: 'très élevé', HH: 'élevé critique', L: 'bas', LU: 'très bas', LL: 'bas critique', S: 'sensible', R: 'résistant', I: 'intermédiaire',
    POS: 'positif', NEG: 'négatif', IND: 'indéterminé', DET: 'détecté', ND: 'non détecté',
  },
};
const knownText = ({ system, code }) => {
  const table = KNOWN[Object.keys(KNOWN).find((name) => str(system).endsWith(`/${name}`))];
  return pick(table || (str(system).startsWith('http://terminology.hl7.org/CodeSystem/') ? STATES : {}), str(code)) || '';
};
const frenchText = (coding) => list(coding._display).concat(list(coding.display)).flatMap((item) => list(item?.extension))
  .filter((item) => str(item?.url).endsWith('/translation') && /^fr/i.test(str(choice(extension(item, 'lang'), 'value'))))
  .map((item) => str(choice(extension(item, 'content'), 'value'))).find(Boolean);

/** Texte d'un code : celui du médecin, sinon un libellé français, sinon le premier libellé. Jamais un code deviné. */
export function conceptName(concept) {
  if (typeof concept === 'string') return stateText(concept.trim());
  const all = codings(concept);
  return str(concept?.text) || all.map(frenchText).find(Boolean) || all.map(knownText).find(Boolean) || all.map((coding) => str(coding.display)).find(Boolean) || '';
}
export const conceptText = (concept) => conceptName(concept) || rawCodes(concept).join(', ');

const TIME_UNITS = { s: 'seconde(s)', min: 'minute(s)', h: 'heure(s)', d: 'jour(s)', wk: 'semaine(s)', mo: 'mois', a: 'an(s)' };
const UNITS = { ...TIME_UNITS, Cel: '°C', 'mm[Hg]': 'mmHg', '[lb_av]': 'livre(s)', '[in_i]': 'pouce(s)', '{score}': '', 1: '' };
export const unitText = (quantity) => {
  const [unit, code] = [str(quantity?.unit), str(quantity?.code)];
  return pick(TIME_UNITS, code) ?? pick(UNITS, unit || code) ?? (unit || code.replace(/^\{(.*)\}$/, '$1'));
};
export const quantityText = (quantity) => join([str(quantity?.comparator), str(quantity?.value), unitText(quantity)], ' ');

const amount = (low, high) => (str(low) && str(high) && str(low) !== str(high) ? `${str(low)} à ${str(high)}` : str(high) || str(low));
const spanText = (start, end) => join([start && `début ${whenText(start)}`, end && `fin ${whenText(end)}`]);

export const personText = (name) => (typeof name === 'string' ? name.trim()
  : join([...list(name?.prefix), ...list(name?.given), ...list(name?.family), ...list(name?.suffix)].map(str), ' ') || str(name?.text));
export const addressText = (address) => join([...list(address?.line).map(str), join([str(address?.postalCode), str(address?.city)], ' '), str(address?.country)]) || str(address?.text);

// Références

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const lower = (url) => (/^urn:uuid:/i.test(url) ? url.toLowerCase() : url);
const typeAndId = (url) => url.match(/(?:^|\/)([A-Z][A-Za-z]+\/[^/?#|]+)$/)?.[1];
// Une affiliation à la mutuelle peut être commune à une famille : elle ne désigne pas un patient
const identifierKey = (type, { system, value } = {}) => {
  const [space, number] = [str(system), str(value)];
  if (!space || !number || /insurance/.test(space)) return null;
  const isNiss = /\/NamingSystem\/ssin$/.test(space) && /^[\d.\s/-]+$/.test(number);
  return `${type}?${isNiss ? `${SSIN_SYSTEM}|${number.replace(/\D/g, '')}` : `${space}|${number}`}`;
};

/** Toutes les façons de désigner un élément : type et numéro, adresse complète, identifiants. */
export function keysOf(resource, fullUrl) {
  const url = lower(str(fullUrl));
  const id = str(resource.id);
  const uuid = url.startsWith('urn:uuid:') && url.slice(9);
  return [...new Set([
    id && `${resource.resourceType}/${id}`, url, typeAndId(url), uuid && `${resource.resourceType}/${uuid}`, UUID.test(id) && `urn:uuid:${id.toLowerCase()}`,
    ...list(resource.identifier).filter(isObject).map((identifier) => identifierKey(resource.resourceType, identifier)),
  ].filter(Boolean))];
}

/** Clés d'une référence, de la plus précise à la plus large. */
export function referenceKeys(reference, type = '') {
  const raw = str(isObject(reference) ? reference.reference : reference);
  const search = raw.match(/^(?:.*\/)?([A-Z][A-Za-z]+)\?identifier=([^&|]*)\|([^&]+)$/);
  const url = lower(raw.replace(/\/_history\/[^/]*$/, ''));
  const identifier = isObject(reference?.identifier) && identifierKey(str(reference.type).split('/').pop() || type, reference.identifier);
  return [search ? identifierKey(search[1], { system: search[2], value: search[3] }) : url, !search && typeAndId(url), identifier].filter(Boolean);
}

// Posologie

const PERIODS = { s: ['seconde', 'toutes les', 'secondes'], min: ['minute', 'toutes les', 'minutes'], h: ['heure', 'toutes les', 'heures'], d: ['jour', 'tous les', 'jours'], wk: ['semaine', 'toutes les', 'semaines'], mo: ['mois', 'tous les', 'mois'], a: ['an', 'tous les', 'ans'] };
const WHEN = {
  MORN: 'matin', 'MORN.early': 'tôt le matin', 'MORN.late': 'en fin de matinée', NOON: 'midi', AFT: 'après-midi', 'AFT.early': "en début d'après-midi", 'AFT.late': "en fin d'après-midi", EVE: 'soir',
  'EVE.early': 'en début de soirée', 'EVE.late': 'en fin de soirée', NIGHT: 'nuit', PHS: 'après le coucher', HS: 'au coucher', WAKE: 'au lever', C: 'pendant les repas', CM: 'pendant le petit-déjeuner',
  CD: 'pendant le repas du midi', CV: 'pendant le repas du soir', AC: 'avant les repas', ACM: 'avant le petit-déjeuner', ACD: 'avant le repas du midi', ACV: 'avant le repas du soir', PC: 'après les repas',
  PCM: 'après le petit-déjeuner', PCD: 'après le repas du midi', PCV: 'après le repas du soir',
};
const DAYS = { mon: 'lundi', tue: 'mardi', wed: 'mercredi', thu: 'jeudi', fri: 'vendredi', sat: 'samedi', sun: 'dimanche' };
const TIMINGS = {
  QD: '1 fois par jour', BID: '2 fois par jour', TID: '3 fois par jour', QID: '4 fois par jour', QOD: 'un jour sur deux', AM: 'le matin', PM: "l'après-midi", BED: 'au coucher', WK: 'chaque semaine', MO: 'chaque mois',
  Q1H: 'toutes les heures', Q2H: 'toutes les 2 heures', Q3H: 'toutes les 3 heures', Q4H: 'toutes les 4 heures', Q6H: 'toutes les 6 heures', Q8H: 'toutes les 8 heures',
};
const word = (table, code) => pick(table, str(code)) || str(code);
const REPEAT_FIELDS = ['frequency', 'frequencyMax', 'period', 'periodMax', 'periodUnit', 'when', 'offset', 'dayOfWeek', 'timeOfDay', 'count', 'countMax', 'duration', 'durationMax', 'durationUnit', 'boundsDuration', 'boundsRange', 'boundsPeriod', 'id', 'extension'];

// Une remarque belge peut dire ce qu'elle décrit : « oui » seul ne voudrait rien dire
const ANNOTATIONS = { 'lab-test-accreditation': 'Accréditation', 'lab-test-subcontractor': 'Sous-traitant', 'lab-referencerange-comment': 'Référence' };
const ANNOTATION_FIELDS = ['text', 'time', 'authorString', 'authorReference', 'extension', 'id'];

const DOSAGE_FIELDS = ['sequence', 'text', 'timing', 'asNeededBoolean', 'asNeededCodeableConcept', 'doseAndRate', 'doseQuantity', 'doseRange', 'patientInstruction', 'additionalInstruction', 'id'];

const NOISE = new Set(['resourceType', 'id', 'meta', 'implicitRules', 'contained', 'subject', 'patient', 'beneficiary', 'encounter', 'identifier', 'data', 'url', 'system', 'userSelected', 'linkId', 'uid', 'instance', 'endpoint', 'udiCarrier']);
const TECHNICAL = /\/(data-absent-reason|translation|language|be-ext-recorder|be-ext-recorded-date|be-ext-business-version|BeExt(RecordedDate|Recorder|BusinessVersion|MedicationLineRegistrationStatus)|extension-MedicationStatement\.adherence)$/;

// Lecture générique

/** Lecture de toute valeur en texte. `nameOf` nomme ce qu'une référence désigne. */
export function textReader(nameOf = () => '') {
  /** « Libellé : contenu » pour chaque champ d'un élément, sauf ceux déjà lus ailleurs. */
  function fields(node, skip = []) {
    return Object.keys(node).flatMap((key) => {
      if (NOISE.has(key) || key.startsWith('_') || skip.includes(key) || (key === 'text' && isObject(node.text))) return [];
      if (key === 'extension' || key === 'modifierExtension') return extensions(node[key]);
      const text = show(node[key]);
      return text ? [key === 'text' ? text : join([fieldLabel(key), text], ' : ')] : [];
    });
  }
  const extensions = (value) => list(value).filter((item) => isObject(item) && !TECHNICAL.test(str(item.url))).flatMap((item) => {
    const text = item.extension ? extensions(item.extension).join(', ') : show(choice(item, 'value'));
    const name = str(item.url).split(/[/:]/).pop().replace(/^(patient|condition|be-ext)-/, '');
    return text ? [`${fieldLabel(name)} : ${text}`] : [];
  });

  /** Toute valeur FHIR en texte, reconnue à ses champs. */
  function show(value) {
    if (Array.isArray(value)) return join([...new Set(value.map(show))]);
    if (!isObject(value)) {
      const text = str(value);
      if (/^\d{4}-\d\d(-\d\d)?(T|$)/.test(text)) return whenText(text);
      return pick({ true: 'oui', false: 'non' }, text) || stateText(text);
    }
    const has = (...names) => names.some((name) => value[name] !== undefined);
    if (has('div')) return htmlText(value.div);
    if (has('reference')) return nameOf(value);
    if (has('coding')) return conceptText(value);
    if (has('family', 'given')) return personText(value);
    if (has('city', 'line', 'postalCode')) return addressText(value);
    if (has('numerator', 'denominator')) return join([show(value.numerator), show(value.denominator)], ' par ');
    if (has('timing', 'doseAndRate')) return posologyText(value);
    if (has('repeat', 'event')) return timingText(value);
    if (has('contentType')) return str(value.title) || 'pièce jointe';
    if (has('value')) return has('unit', 'comparator') || typeof value.value === 'number' ? quantityText(value) : join([show(value.value), str(value.currency)], ' ');
    if (has('code') && has('system', 'display')) return conceptText(value);
    if (has('display')) return nameOf(value);
    if (has('identifier') && Object.keys(value).every((key) => ['identifier', 'type'].includes(key))) return nameOf(value);
    if (has('low', 'high') && !has('text', 'type')) return amount(quantityText(value.low), quantityText(value.high));
    if (has('start', 'end') && Object.keys(value).every((key) => ['start', 'end', 'extension', 'id'].includes(key))) return spanText(value.start, value.end);
    if (has('text') && Object.keys(value).every((key) => ANNOTATION_FIELDS.includes(key))) {
      const kind = codeOf(choice(extension(value, 'annotation-code'), 'value'));
      const origin = join([whenText(value.time), show(choice(value, 'author'))]);
      return join([join([pick(ANNOTATIONS, kind) || kind, str(value.text)], ' : '), origin && `(${origin})`], ' ');
    }
    return fields(value).join(', ');
  }

  function timingText(timing) {
    if (!isObject(timing)) return str(timing);
    const repeat = isObject(timing.repeat) ? timing.repeat : {};
    const times = amount(repeat.frequency, repeat.frequencyMax);
    const period = amount(repeat.period, repeat.periodMax);
    const unit = pick(PERIODS, str(repeat.periodUnit));
    const every = unit && period && (period === '1' ? `par ${unit[0]}` : `${unit[1]} ${period} ${unit[2]}`);
    const bounds = repeat.boundsDuration || repeat.boundsRange;
    const structured = join([
      join([times && `${times} fois`, every], ' '),
      !every && period && `période : ${join([period, str(repeat.periodUnit)], ' ')}`,
      ...list(repeat.dayOfWeek).map((day) => word(DAYS, day)),
      str(repeat.offset) ? `${str(repeat.offset)} minutes ${list(repeat.when).map((when) => word(WHEN, when)).join(', ')}` : join(list(repeat.when).map((when) => word(WHEN, when))),
      ...list(repeat.timeOfDay).map((time) => `à ${str(time).slice(0, 5)}`),
      str(repeat.count) && `${amount(repeat.count, repeat.countMax)} prises au total`,
      str(repeat.duration) && `durée ${amount(repeat.duration, repeat.durationMax)} ${word(TIME_UNITS, repeat.durationUnit)}`,
      bounds && `pendant ${show(bounds)}`,
      repeat.boundsPeriod && spanText(repeat.boundsPeriod.start, repeat.boundsPeriod.end),
      ...Object.keys(repeat).filter((key) => !REPEAT_FIELDS.includes(key) && !key.startsWith('_')).map((key) => `${key} : ${show(repeat[key])}`),
      ...list(timing.event).map(whenText),
    ]);
    const code = codeOf(timing.code);
    return join([structured, str(timing.code?.text) || (!structured && (pick(TIMINGS, code) || conceptText(timing.code)))]);
  }

  function readDosage(dosage) {
    if (!isObject(dosage)) return { dose: '', times: str(dosage) };
    const amounts = [...list(dosage.doseAndRate), dosage].map((part) => join([show(choice(part, 'dose')), choice(part, 'rate') && `débit ${show(choice(part, 'rate'))}`]));
    const text = str(dosage.text);
    const timing = timingText(dosage.timing);
    return {
      dose: join([...new Set(amounts)]),
      times: join([
        // Le texte peut dire autre chose que la posologie : les deux restent visibles
        text && timing && !text.includes(timing) ? `${text} (${timing})` : text || timing,
        dosage.asNeededCodeableConcept ? `si nécessaire : ${conceptText(dosage.asNeededCodeableConcept)}` : isTrue(dosage.asNeededBoolean) && 'si nécessaire',
        ...fields(dosage, DOSAGE_FIELDS), ...list(dosage.additionalInstruction).map(conceptText), str(dosage.patientInstruction),
      ]),
    };
  }

  /** Posologie d'un médicament : { dosage, frequency }, tels que les affiche la liste des traitements. */
  function readPosology(dosages) {
    const steps = list(dosages);
    if (steps.length < 2) {
      const { dose, times } = readDosage(steps[0]);
      return { dosage: dose, frequency: times };
    }
    const ordered = steps.every((step) => str(step?.sequence)) && new Set(steps.map((step) => str(step.sequence))).size > 1;
    if (ordered) steps.sort((a, b) => Number(a.sequence) - Number(b.sequence));
    return { dosage: '', frequency: steps.map(readDosage).map(({ dose, times }) => join([dose, times], ' : ')).filter(Boolean).join(ordered ? ' ; puis ' : ' ; ') };
  }
  const posologyText = (dosages) => { const { dosage, frequency } = readPosology(dosages); return join([dosage, frequency]); };

  return { show, fields, readPosology };
}

// Textes mis en page

const ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', auml: 'ä', ccedil: 'ç', ocirc: 'ô', ouml: 'ö', icirc: 'î', iuml: 'ï',
  ucirc: 'û', ugrave: 'ù', uuml: 'ü', oelig: 'œ', Eacute: 'É', Egrave: 'È', Agrave: 'À', Ccedil: 'Ç', deg: '°', micro: 'µ', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  ndash: '–', mdash: '—', hellip: '…', euro: '€', plusmn: '±', le: '≤', ge: '≥', times: '×', middot: '·', bull: '•', sup2: '²',
};
const decode = (text) => text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (match, name) => {
  if (name[0] !== '#') return pick(ENTITIES, name) ?? match;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
});
const BLOCKS = /^(br|p|div|tr|h\d|table|ul|ol|section|article|paragraph|thead|tbody|title|hr|dl|dt|dd|pre|blockquote)$/;
const HIDDEN = /^(script|style|noscript|template)$/;

const trimCells = (line) => { let end = line.length; while (end && ' |'.includes(line[end - 1])) end -= 1; return line.slice(0, end); };

/** HTML ou XML en texte simple : lisible, et sans rien qui s'exécute. */
export function htmlText(html) {
  const source = str(html);
  const parts = [];
  let hidden = '';
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf('<', at);
    if (!hidden) parts.push(source.slice(at, open < 0 ? undefined : open).replace(/\s+/g, ' '));
    if (open < 0) break;
    if (!/[a-z/!?]/i.test(source[open + 1] || ' ')) { if (!hidden) parts.push('<'); at = open + 1; continue; }
    const comment = source.startsWith('<!--', open);
    const close = source.indexOf(comment ? '-->' : '>', open);
    if (close < 0) { if (!comment && !hidden) parts.push(source.slice(open)); break; }
    const tag = source.slice(open + 1, Math.min(close, open + 40)).match(/^\/?(?:\w+:)?(\w+)/)?.[1].toLowerCase() || '';
    const isEnd = source[open + 1] === '/';
    if (hidden) { if (isEnd && tag === hidden) hidden = ''; }
    else if (HIDDEN.test(tag)) hidden = isEnd || source[close - 1] === '/' ? '' : tag;
    else if (BLOCKS.test(tag)) parts.push('\n');
    else if (tag === 'li' && !isEnd) parts.push('\n- ');
    else if (/^t[dh]$/.test(tag) && isEnd) parts.push(' | ');
    at = close + (comment ? 3 : 1);
  }
  return decode(parts.join('')).split('\n').map((line) => trimCells(line.replace(/[ \t\u00a0]+/g, ' ').trim())).filter(Boolean).join('\n');
}

/** Texte d'une pièce jointe : UTF-8 sauf si elle dit, ou montre, autre chose. */
export function decodeText(base64, charset) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  try { return new TextDecoder(charset || 'utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
