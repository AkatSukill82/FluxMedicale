/**
 * Dossier KMEHR (SMF, PMF, SumEHR) vers les fiches de l'app.
 *
 * Spécifications : https://www.ehealth.fgov.be/standards/kmehr/en/page/migration-formats
 *
 * Règle suivie partout : une donnée codée ou structurée va dans son champ ; le reste est
 * gardé en texte lisible, dans la consultation ou dans un document du patient. Chaque
 * élément du fichier reçoit un sort (repris, gardé en texte, doublon, non repris) : ce qui
 * n'en a pas à la fin est compté comme non repris.
 */
import { ITEM_LABELS, LABELS, TRANSACTION_LABELS, VACCINE_TYPES, label } from './codes.js';
import { deepText, elements, kid, kids, textOf } from './xml.js';
import {
  POSOLOGY_FIELDS, addressLine, codeOf, codeText, dayAndTime, fieldText, join, partyName, partyNumber, partyText, readCode, readContents, readMoment, readPosology,
} from './kmehrText.js';
import { addIgnored, hash, isoDateTime, plain, readNiss } from './values.js';

export const lines = (parts) => parts.filter(Boolean).join('\n');
export const shorten = (text, length = 160) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);
export const oneLine = (text) => text.replace(/\s*\n\s*/g, ' ; ');
const kindOf = (node, scheme) => {
  const cds = kids(node, 'cd');
  return textOf(cds.find((cd) => (cd.attrs.S || '').startsWith(scheme)) || cds[0]) || 'inconnu';
};

/** Le laboratoire parmi les auteurs d'un résultat ; à défaut l'organisation, puis la personne qui l'a signé. */
function readLaboratory(parties) {
  const is = (pattern) => parties.find((party) => pattern.test(codeOf(party, 'CD-HCPARTY')) && partyName(party));
  const found = is(/^(org|dept)laboratory$/) || is(/^org/) || parties.find((party) => codeOf(party, 'CD-HCPARTY') !== 'application' && partyName(party));
  if (!found) return null;
  const isPlace = /^(org|dept)/.test(codeOf(found, 'CD-HCPARTY'));
  return { name: partyName(found), number: partyNumber(found), contact: isPlace ? partyText(found) : '', isPlace };
}

/** Logiciel d'origine et format, lus dans l'en-tête du message. */
export function readHeader(header) {
  const message = kids(kid(header, 'standard', 'specialisation'), 'cd').map(textOf)[0] || '';
  const senders = kids(kid(header, 'sender'), 'hcparty');
  const application = senders.find((party) => codeOf(party, 'CD-HCPARTY') === 'application');
  const laboratory = readLaboratory(senders);
  return {
    format: { gpsoftwaremigration: 'SMF', gppatientmigration: 'PMF' }[message] || 'KMEHR',
    software: application ? partyName(application) : '',
    date: readMoment(header)?.iso || null,
    laboratory: laboratory?.isPlace ? laboratory : null,
  };
}

// États qui changent le sens d'un élément
const NEVER_HAPPENED = ['cancelled', 'retracted', 'excluded', 'notpresent', 'refused', 'planned', 'proposed', 'scheduled', 'todo', 'postponed', 'pending', 'expected', 'ordered'];
const OVER = ['inactive', 'completed', 'stopped', 'aborted', 'suspended', 'substituted', 'switched'];

const HISTORY_ITEMS = ['healthcareelement', 'problem', 'healthissue', 'diagnosis', 'treatment', 'risk', 'socialrisk', 'professionalrisk', 'habit', 'familyrisk', 'careplansubscription'];
const TITLE_PREFIX = {
  treatment: 'Traitement', risk: 'Facteur de risque', socialrisk: 'Facteur de risque social', professionalrisk: 'Facteur de risque professionnel',
  habit: 'Habitude de vie', careplansubscription: 'Trajet de soins',
};
const WILL_ITEMS = ['patientwill', 'ntbr', 'bloodtransfusionrefusal'];

// Place d'un élément dans une consultation ; à défaut, celle de sa rubrique
const SECTION_OF_ITEM = {
  transactionreason: 'motif', complaint: 'motif', clinical: 'examen_clinique', technical: 'examen_clinique', parameter: 'examen_clinique', lab: 'examen_clinique',
  healthcareelement: 'diagnostic', problem: 'diagnostic', healthissue: 'diagnostic', diagnosis: 'diagnostic', conclusion: 'diagnostic',
  medication: 'prescriptions', treatment: 'prescriptions', acts: 'prescriptions', actionplan: 'prescriptions', incapacity: 'prescriptions',
  careplansubscription: 'prescriptions', vaccine: 'prescriptions', requestedrecipient: 'prescriptions', healthcareapproach: 'prescriptions',
};
const SECTION_OF_HEADING = {
  anamnesis: 'anamnese', history: 'anamnese', familyhistory: 'anamnese', examination: 'examen_clinique', clinical: 'examen_clinique', technical: 'examen_clinique',
  assessment: 'diagnostic', outcomeevaluation: 'diagnostic', plan: 'prescriptions', clinicalplan: 'prescriptions', technicalplan: 'prescriptions',
  treatment: 'prescriptions', medication: 'prescriptions', prescription: 'prescriptions',
};

// Paramètres repris en mesures : seulement avec l'unité attendue
const VITALS = {
  weight: ['weight', ['kg']], height: ['height', ['cm']], bmi: ['bmi', ['kg/m²', 'kg/m2']], sbp: ['systolic_bp', ['mmhg', 'mm hg', 'mm[hg]']],
  dbp: ['diastolic_bp', ['mmhg', 'mm hg', 'mm[hg]']], heartrate: ['heart_rate', ['/min', 'bpm', 'ctr/min', 'bitperminute']],
};

export const MEDIA = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/tiff': 'tif', 'application/msword': 'doc',
  'text/rtf': 'rtf', 'application/rtf': 'rtf', 'text/plain': 'txt', 'image/dicom': 'dcm',
};

export const SOURCE_TEXT = /^(text\/(html|xml|sgml|x-hl7-ft)|multipart\/x-hl7-cda-level1|application\/(hl7-sda\+xml|fhir\+(json|xml)))$/;

/** Lecture d'un élément : son type, son titre, et tout ce qui l'accompagne en texte. */
function readItem(node) {
  const type = kindOf(node, 'CD-ITEM');
  const contents = readContents(node);
  const kinds = kids(node, 'cd').slice(1).map(readCode).filter((code) => code.code && code.code !== type);
  const life = codeOf(kid(node, 'lifecycle'), 'CD-LIFECYCLE');
  const certainty = codeOf(kid(node, 'certainty'), 'CD-CERTAINTY');
  const item = {
    node, type, ...contents, kinds, life, certainty,
    severity: codeOf(kid(node, 'severity'), 'CD-SEVERITY'),
    temporality: codeOf(kid(node, 'temporality'), 'CD-TEMPORALITY'),
    absent: [...kids(node, 'cd'), ...kids(node, 'content')].some((part) => part.attrs.nullFlavor),
    irrelevant: textOf(kid(node, 'isrelevant')) === 'false',
    begin: readMoment(kid(node, 'beginmoment')),
    end: readMoment(kid(node, 'endmoment')),
    confidential: kids(node, 'confidentiality').length > 0,
    localId: kids(node, 'id').filter((id) => id.attrs.S === 'LOCAL').map(textOf)[0] || '',
  };

  // Titre : texte du médecin, sinon nom du produit, sinon texte du code. Jamais un code deviné.
  const named = contents.codes.filter((code) => code.name);
  const known = [contents.texts[0], contents.products[0]?.name, named.map((code) => code.name).join(', ')].find(Boolean);
  item.title = known || '';
  item.fallback = contents.codes.map((code) => code.raw)[0] || contents.values.map((value) => value.text).join(', ');

  const handled = ['id', 'cd', 'content', 'text', 'beginmoment', 'endmoment', 'lifecycle', 'isrelevant', 'iscomplete', 'isvalidated', 'certainty', 'temporality',
    'severity', 'lnk', 'confidentiality', 'recorddatetime', ...POSOLOGY_FIELDS];
  const posology = readPosology(node);
  item.posology = posology;
  item.details = [
    ...contents.texts,
    ...contents.products.map((product) => product.name),
    ...contents.products.flatMap((product) => [...product.codes, ...product.others]),
    ...contents.codes.filter((code) => code.raw !== item.fallback || known).map((code) => (label(code.scheme, code.code) ? '' : code.raw)),
    known && named.map((code) => code.name).filter((name) => !known.includes(name)).join(', '),
    ...contents.values.filter(() => item.fallback !== contents.values.map((value) => value.text).join(', ') || known).map((value) => value.text),
    ...contents.parties.map(partyText),
    contents.moment && dayAndTime(contents.moment),
    certainty && `Certitude : ${label('CD-CERTAINTY', certainty) || certainty}`,
    item.severity && `Gravité : ${label('CD-SEVERITY', item.severity) || item.severity}`,
    item.temporality && `Évolution : ${label('CD-TEMPORALITY', item.temporality) || item.temporality}`,
    textOf(kid(node, 'iscomplete')) === 'false' && "Incomplet dans l'ancien logiciel",
    textOf(kid(node, 'isvalidated')) === 'false' && "Non validé dans l'ancien logiciel",
    item.confidential && "Marqué confidentiel dans l'ancien logiciel",
    ...elements(node).filter((child) => !handled.includes(child.name)).map(fieldText),
  ].filter((detail, i, all) => detail && detail !== known && all.indexOf(detail) === i);
  return item;
}

const period = ({ begin, end }) => join([begin && `début ${dayAndTime(begin)}`, end && `fin ${dayAndTime(end)}`]);
const state = ({ life }) => life && (label('CD-LIFECYCLE', life) || life);

/** Une ligne complète, pour les textes repris. */
function itemLine(item) {
  const measure = item.type === 'parameter' && item.kinds[0]?.name;
  const what = measure || ITEM_LABELS[item.type] || item.type;
  const kinds = (measure ? item.kinds.slice(1) : item.kinds).map((code) => code.name || code.raw).join(', ');
  const title = item.title || item.fallback;
  const rest = join([
    ...item.details.filter((detail) => detail !== title), item.posology.dosage, item.posology.frequency, period(item), state(item), item.irrelevant && 'non pertinent',
  ]);
  const body = join([title, rest && (title ? `(${rest})` : rest)], ' ');
  if (item.absent && !body.replace(/[()]/g, '').replace(state(item) || '', '').trim()) return `${what} : aucun, selon l'ancien logiciel`;
  return `${join([what, kinds && `(${kinds})`], ' ')} : ${body || 'sans contenu dans le fichier'}`;
}

/**
 * @param folder  élément `folder` du message
 * @param source  { format, software, date } lus dans l'en-tête
 * @param today   AAAA-MM-JJ
 */
export function readFolder(folder, source, today) {
  const patient = {
    format: source.format, identity: null, allergies: [], history: [], medications: [], vaccinations: [], labs: [], vitals: [], consultations: [], documents: [],
    embedded: [], // résultats au format FHIR contenus dans le KMEHR, lus ensuite par index.js
    warnings: [], ignored: [], missing: [], counts: { elements: 0, taken: 0, text: 0, duplicates: 0, ignored: 0 },
  };
  const fates = new Map(); // élément → 'taken' | 'text' | 'duplicates' | 'ignored'
  const seen = new Set(); // éléments déjà classés : le même revient dans plusieurs contacts
  const wishes = [];
  const others = []; // informations sans champ dans l'app
  const names = new Map(); // identifiant local → titre, pour rendre lisibles les liens
  const seenIds = new Set();
  let summaryMedications = 0;
  let contactMedications = 0;

  const warn = (message) => { if (!patient.warnings.includes(message)) patient.warnings.push(message); };
  const settle = (node, fate) => { if (fate === 'taken' || !fates.has(node)) fates.set(node, fate); };
  const drop = (node, what, reason) => { settle(node, 'ignored'); addIgnored(patient.ignored, what, reason); };

  // Ce que FluxMed ajoute pour lui-même : un labo déjà lu le reste chez le destinataire
  const isReadMark = (code) => code.attrs.S === 'LOCAL' && code.attrs.SL === 'FluxMed' && textOf(code) === 'lu';
  const transactions = kids(folder, 'transaction').map((node) => ({
    node,
    readAt: kids(node, 'cd').filter(isReadMark).map((code) => code.attrs.DN).find((at) => /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(at)),
    type: kindOf(node, 'CD-TRANSACTION'),
    moment: readMoment({ name: 'transaction', attrs: {}, parts: elements(node).filter((c) => c.name === 'date' || c.name === 'time') }),
    author: join(kids(kid(node, 'author'), 'hcparty').map((party) => join([partyName(party) || kids(party, 'id').filter((id) => id.attrs.S === 'ID-HCPARTY').map((id) => `INAMI ${textOf(id)}`)[0], kids(party, 'cd').length && `(${kids(party, 'cd').map(codeText).join(', ')})`], ' '))),
    laboratory: readLaboratory(kids(kid(node, 'author'), 'hcparty')),
    confidential: kids(node, 'confidentiality').length > 0,
    localId: kids(node, 'id').filter((id) => id.attrs.S === 'LOCAL').map(textOf)[0] || '',
    title: kids(node, 'cd').slice(1).filter((code) => !isReadMark(code)).map(readCode).map((code) => code.name || code.code).filter(Boolean).join(', '),
  }));
  if (source.format === 'KMEHR' && transactions.some((t) => t.type === 'sumehr')) patient.format = 'SUMEHR';

  // Le résumé le plus récent dit ce qui est en cours. Un plus ancien réveillerait un traitement
  // arrêté depuis : il est gardé comme document.
  const isSummary = ({ type }) => type === 'clinicalsummary' || type === 'sumehr';
  const latest = transactions.filter(isSummary).map((t) => t.moment?.iso || '').sort().pop();
  const isCurrent = (t) => isSummary(t) && (t.moment?.iso || '') === latest;
  const ordered = [...transactions.filter(isCurrent), ...transactions.filter((t) => !isCurrent(t))];

  const items = new Map();
  const collect = (node, t) => elements(node).forEach((child) => {
    if (child.name === 'item') {
      const item = readItem(child);
      items.set(child, item);
      t.items.push(item);
      patient.counts.elements += 1;
      if (item.localId) names.set(item.localId, item.title || item.fallback);
    } else if (child.name === 'heading') collect(child, t);
  });
  transactions.forEach((t) => {
    t.items = [];
    if (t.localId) names.set(t.localId, `${TRANSACTION_LABELS[t.type] || t.type}${t.moment ? ` du ${t.moment.text}` : ''}`);
    collect(t.node, t);
  });

  /** Clé stable d'un élément. Des identifiants locaux répétés à tort ne font pas perdre un élément différent. */
  const keyOf = (item, ...more) => [item.type, item.localId, plain(item.title || item.fallback), ...(item.localId ? [] : [item.begin?.text, item.end?.text, item.life]), ...more].join('|');
  const isNew = (item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    if (item.localId) seenIds.add(`${item.type}|${item.localId}`);
    return true;
  };

  const notesOf = (item) => lines([
    ...item.details,
    item.begin && !item.begin.iso && `Début : ${dayAndTime(item.begin)}`,
    item.end && !item.end.iso && `Fin : ${dayAndTime(item.end)}`,
    item.life && !['active', 'inactive'].includes(item.life) && `État dans l'ancien logiciel : ${state(item)}`,
    ...relations(item.node),
  ]);
  const linked = new Map();
  function relations(node) {
    if (!linked.has(node)) linked.set(node, readRelations(node));
    return linked.get(node);
  }
  function readRelations(node) {
    return kids(node, 'lnk').filter((link) => !['multimedia', 'thumbnail'].includes(link.attrs.TYPE)).map((link) => {
      const target = names.get((link.attrs.URL || '').match(/\.\s*=\s*["']([^"']+)["']/)?.[1]);
      if (!target) addIgnored(patient.ignored, 'Lien entre deux éléments', "l'élément lié n'est pas dans le fichier");
      return target && target !== items.get(node)?.title && `Lié à : ${target}`;
    }).filter(Boolean);
  }

  // « Actif » écrit noir sur blanc l'emporte sur une date de fin passée : mieux vaut un élément
  // à vérifier qu'un élément caché
  const endPassed = (item) => Boolean(item.end?.last && item.end.last < today);
  const over = (item) => OVER.includes(item.life) || (item.life !== 'active' && endPassed(item));

  // Éléments structurés

  function addAllergy(item) {
    if (item.absent) {
      others.push("Allergies : l'ancien logiciel indique « aucune » ou « non applicable ». À confirmer avec le patient.");
      warn("Allergies : « aucune » ou « non applicable » dans l'ancien logiciel, à confirmer avec le patient.");
      return settle(item.node, 'text');
    }
    if (NEVER_HAPPENED.includes(item.life) || item.certainty === 'excluded') {
      others.push(itemLine(item));
      warn(`Allergie écartée ou annulée dans l'ancien logiciel : ${item.title || item.fallback || 'sans nom'}. Gardée en texte seulement.`);
      return settle(item.node, 'text');
    }
    const title = item.title || item.fallback;
    if (!item.title) warn(title ? `Allergie donnée par un code sans texte : ${title}. À préciser.` : "Allergie sans nom dans l'ancien logiciel. À préciser avec le patient.");
    const isDrug = item.type === 'adr' || item.products.length > 0 || item.codes.some((code) => ['CD-ATC', 'CD-DRUG-CNK'].includes(code.scheme));
    const ended = over(item);
    if (ended) warn(`Allergie indiquée comme terminée dans l'ancien logiciel : ${title || 'sans nom'}. À vérifier.`);
    patient.allergies.push({
      ref: hash(keyOf(item)),
      type: 'allergie',
      title: shorten(oneLine(title)) || 'Allergie à préciser',
      description: title.length > 160 ? title : '',
      ...(isDrug && { allergen_type: 'medicament' }),
      ...(item.begin?.iso && { date_onset: item.begin.iso }),
      ...(item.end?.iso && { date_end: item.end.iso }),
      is_active: !ended,
      notes: lines([!title && "Une allergie est notée dans l'ancien logiciel, sans dire laquelle.", notesOf(item)]),
    });
    return settle(item.node, 'taken');
  }

  function addHistory(item) {
    if (item.absent || NEVER_HAPPENED.includes(item.life) || item.certainty === 'excluded') {
      others.push(itemLine(item));
      return settle(item.node, 'text');
    }
    const title = item.title || item.fallback;
    if (!title) {
      warn(`${ITEM_LABELS[item.type]} sans contenu dans l'ancien logiciel.`);
      return drop(item.node, ITEM_LABELS[item.type], "l'élément est vide dans le fichier");
    }
    if (!item.title) warn(`Donné par un code sans texte : ${title}. À préciser.`);
    if (item.life === 'active' && endPassed(item)) warn(`Noté actif mais avec une date de fin passée : ${title}. À vérifier.`);
    const ended = over(item);
    const disease = !TITLE_PREFIX[item.type] && item.type !== 'familyrisk';
    // L'app range les maladies en cours sous « chronique », les autres sous « passée »
    const lasting = disease && !ended && !['acute', 'subacute', 'oneshot'].includes(item.temporality) && (item.life === 'active' || item.temporality === 'chronic');
    patient.history.push({
      ref: hash(keyOf(item)),
      type: item.type === 'familyrisk' ? 'antecedent_familial' : lasting ? 'maladie_chronique' : 'maladie_passee',
      title: shorten(oneLine(join([TITLE_PREFIX[item.type], title], ' : '))),
      description: title.length > 160 ? title : '',
      ...(item.begin?.iso && { date_onset: item.begin.iso }),
      ...(item.end?.iso && { date_end: item.end.iso }),
      is_active: !ended,
      ...(item.codes.find((code) => code.scheme === 'ICD') && { icd10_code: item.codes.find((code) => code.scheme === 'ICD').code }),
      notes: lines([notesOf(item), !item.life && !ended && "État non précisé dans l'ancien logiciel", item.irrelevant && "Marqué non pertinent dans l'ancien logiciel"]),
    });
    return settle(item.node, 'taken');
  }

  function addMedication(item, inSummary) {
    const name = item.title || item.fallback;
    if (item.absent || NEVER_HAPPENED.includes(item.life)) {
      others.push(itemLine(item));
      return settle(item.node, 'text');
    }
    if (!name) {
      warn("Médicament sans nom dans l'ancien logiciel. Traitement à vérifier avec le patient.");
      return drop(item.node, 'Médicament', "l'élément est vide dans le fichier");
    }
    if (inSummary) summaryMedications += 1;
    const archived = item.life !== 'active' && (over(item) || item.irrelevant);
    if (item.life === 'active' && (endPassed(item) || item.irrelevant)) warn(`Traitement noté actif mais terminé ou non pertinent : ${name}. À vérifier.`);
    if (!inSummary) warn(`Traitement actif trouvé dans un contact, absent du résumé : ${name}. À vérifier.`);
    patient.medications.push({
      ref: hash(keyOf(item)),
      name: shorten(oneLine(name), 200),
      dosage: item.posology.dosage,
      frequency: oneLine(item.posology.frequency),
      startDate: item.begin?.iso || '',
      endDate: item.end?.iso || '',
      notes: lines([name.length > 200 && name, notesOf(item)]),
      archived,
    });
    return settle(item.node, 'taken');
  }

  function addVaccine(item) {
    const given = !item.life || item.life === 'administrated' || item.life === 'completed';
    const name = item.title || item.fallback;
    if (item.absent || !given || !name || !item.begin?.iso) {
      others.push(itemLine(item));
      if (given && !item.absent) warn(`Vaccin sans date complète ou sans nom : ${name || 'sans nom'}. Gardé en texte dans les documents.`);
      return settle(item.node, 'text');
    }
    const indications = item.codes.filter((code) => code.scheme === 'CD-VACCINEINDICATION');
    const against = indications.map((code) => code.name || code.code).join(', ');
    const title = item.products[0]?.name || item.texts[0] || `Vaccin : ${name}`;
    patient.vaccinations.push({
      ref: hash(keyOf(item, item.begin.iso)),
      vaccine_name: shorten(oneLine(title)),
      vaccine_type: VACCINE_TYPES.find(([start]) => indications.some((code) => code.code.startsWith(start)))?.[1] || 'AUTRE',
      ...(item.codes.find((code) => code.scheme === 'CD-ATC') && { vaccine_code: item.codes.find((code) => code.scheme === 'CD-ATC').code }),
      vaccination_date: item.begin.iso,
      ...(kid(item.node, 'batch') && { lot_number: textOf(kid(item.node, 'batch')) }),
      notes: lines([against && `Contre : ${against}`, ...[name, ...notesOf(item).split('\n')].filter((line) => ![against, title].includes(line) && !line.startsWith('Lot : '))]),
    });
    return settle(item.node, 'taken');
  }

  function addWish(item) {
    const wish = [...item.codes.map((code) => code.name || code.raw), ...item.texts].filter(Boolean).join(', ')
      || { ntbr: LABELS['CD-PATIENTWILL'].ntbr, bloodtransfusionrefusal: LABELS['CD-PATIENTWILL'].bloodtransfusionrefusal }[item.type];
    if (item.codes.some((code) => code.code === 'omissionofmedicaldata')) {
      warn(`${LABELS['CD-PATIENTWILL'].omissionofmedicaldata}.`);
      return settle(item.node, 'taken');
    }
    if (!wish || over(item) || NEVER_HAPPENED.includes(item.life)) others.push(itemLine(item));
    else wishes.push(join([wish, join([item.begin && `depuis ${dayAndTime(item.begin)}`, item.certainty && label('CD-CERTAINTY', item.certainty)]) && `(${join([item.begin && `depuis ${dayAndTime(item.begin)}`, item.certainty && label('CD-CERTAINTY', item.certainty)])})`], ' '));
    return settle(item.node, wish ? 'taken' : 'text');
  }

  const measures = new Map();
  /** Mesure reconnue avec son unité : une fiche par moment. Sinon elle reste en texte. */
  function addMeasure(item, at, consultation) {
    const parameter = [...item.kinds, ...item.codes].find((code) => code.scheme === 'CD-PARAMETER')?.code;
    const [field, units] = VITALS[parameter] || [];
    const { number, unit = '' } = item.values.find((value) => value.number) || {};
    if (!field || !at || !(Number(number) > 0) || !units.includes(unit.toLowerCase())) return false;
    const key = `${at}|${consultation?.ref || ''}`;
    if (!measures.has(key)) {
      const record = { ref: hash(`vitals|${key}`), measured_at: at, ...(consultation && { consultation: consultation.ref }), measured_by: "Repris de l'ancien logiciel" };
      measures.set(key, record);
      patient.vitals.push(record);
    }
    const record = measures.get(key);
    if (record[field] !== undefined) return record[field] === Number(number);
    record[field] = Number(number);
    return true;
  }

  function addIdentityItem(item) {
    const party = item.parties[0];
    if (item.type === 'gmdmanager' && party && !patient.identity.attending_physician) {
      patient.identity.attending_physician = partyName(party) || partyText(party);
      others.push(itemLine(item));
      return settle(item.node, 'taken');
    }
    if (item.type === 'insurancystatus') {
      const insurance = kids(item.node, 'content').map((content) => kid(content, 'insurance')).find(Boolean);
      const [code, membership] = [textOf(kid(insurance, 'id')), textOf(kid(insurance, 'membership'))];
      patient.identity.mutuelle ||= code;
      patient.identity.numero_mutuelle ||= membership;
      others.push(join([itemLine(item), code && `code ${code}`]));
      return settle(item.node, code || membership ? 'taken' : 'text');
    }
    others.push(itemLine(item));
    return settle(item.node, 'text');
  }

  /** Élément d'un résumé : il décrit l'état du patient, pas un contact. */
  function readSummaryItem(item) {
    if (!isNew(item)) { settle(item.node, 'duplicates'); return; }
    if (item.type === 'allergy' || item.type === 'adr') addAllergy(item);
    else if (HISTORY_ITEMS.includes(item.type)) addHistory(item);
    else if (item.type === 'medication') addMedication(item, true);
    else if (item.type === 'vaccine') addVaccine(item);
    else if (WILL_ITEMS.includes(item.type)) addWish(item);
    else if (item.type === 'parameter' && addMeasure(item, item.begin?.iso && isoDateTime(item.begin.iso, item.begin.time))) settle(item.node, 'taken');
    else addIdentityItem(item);
  }

  /** Une mesure datée d'un autre jour garde sa date, sans se rattacher au contact. */
  const measuredIn = (item, moment, date, consultation) => (item.begin?.iso && item.begin.iso !== moment?.iso
    ? [isoDateTime(item.begin.iso, item.begin.time)]
    : [date, consultation]);

  /** Ailleurs que dans un résumé, seul ce qui engage la sécurité ou l'état actuel sort du texte. */
  function promote(item) {
    if (seenIds.has(`${item.type}|${item.localId}`)) return;
    const active = item.life === 'active';
    const wanted = item.type === 'allergy' || item.type === 'adr' || WILL_ITEMS.includes(item.type)
      || (item.type === 'vaccine' && ['administrated', 'completed'].includes(item.life))
      || (active && (item.type === 'medication' || HISTORY_ITEMS.includes(item.type)));
    if (!wanted || !isNew(item)) return;
    if (item.type === 'allergy' || item.type === 'adr') addAllergy(item);
    else if (item.type === 'medication') addMedication(item, false);
    else if (item.type === 'vaccine') addVaccine(item);
    else if (WILL_ITEMS.includes(item.type)) addWish(item);
    else addHistory(item);
  }

  // Pièces jointes

  function attach(node, { title, type, date, confidential, key, laboratory }) {
    let added = 0;
    const links = [...kids(node, 'lnk'), ...(items.get(node)?.links || [])];
    links.filter((link) => ['multimedia', 'thumbnail'].includes(link.attrs.TYPE)).forEach((link, i) => {
      const data = textOf(link).replace(/\s+/g, '');
      const announced = (link.attrs.MEDIATYPE || '').toLowerCase();
      // Une page HTML ou XML est gardée en texte simple : lisible, et sans rien qui s'exécute
      const mime = SOURCE_TEXT.test(announced) ? 'text/plain' : announced;
      if (link.attrs.TYPE === 'thumbnail') addIgnored(patient.ignored, 'Miniature', "simple aperçu d'une pièce jointe");
      else if (!data) {
        addIgnored(patient.ignored, 'Pièce jointe', "le fichier n'est pas dans l'export, seulement son adresse");
        warn(`Pièce jointe absente de l'export : ${title}.`);
      } else if (!MEDIA[mime]) {
        addIgnored(patient.ignored, 'Pièce jointe', `format non accepté (${mime || 'non précisé'})`);
        warn(`Pièce jointe non reprise, format « ${mime || 'non précisé'} » : ${title}.`);
      } else {
        added += 1;
        const document = {
          ref: hash(['file', key, i, data.length, data.slice(0, 500), data.slice(-500)].join('|')),
          title, document_type: type, ...(date && { document_date: date }), is_confidential: confidential,
          file: { name: `${fileName(title)}.${MEDIA[mime]}`, mime, base64: data },
        };
        // Un labo récent met ses valeurs dans un fichier FHIR, à côté du PDF à lire
        if (type === 'resultat_labo' && /fhir/.test(announced)) patient.embedded.push({ base64: data, document, laboratory });
        else patient.documents.push(document);
      }
    });
    return added;
  }

  const transactionKey = (t) => [t.type, t.localId || [t.moment?.text, t.moment?.time, t.author].join('|')].join('|');
  const handledInTransaction = ['id', 'cd', 'date', 'time', 'author', 'iscomplete', 'isvalidated', 'confidentiality', 'recorddatetime', 'heading', 'item', 'text', 'text-with-layout', 'lnk'];
  const originLine = (t) => join([
    `${TRANSACTION_LABELS[t.type] || t.type} du ${t.moment ? dayAndTime(t.moment) : 'date inconnue'}`,
    t.moment?.iso && !t.moment.time && 'heure non indiquée',
    t.title,
    t.author && `par ${t.author}`,
    source.software && `repris de ${source.software}`,
    textOf(kid(t.node, 'iscomplete')) === 'false' && "incomplet dans l'ancien logiciel",
    textOf(kid(t.node, 'isvalidated')) === 'false' && "non validé dans l'ancien logiciel",
    t.confidential && "marqué confidentiel dans l'ancien logiciel",
    ...elements(t.node).filter((child) => !handledInTransaction.includes(child.name)).map(fieldText),
    ...relations(t.node),
  ]);

  /** Parcourt une transaction dans l'ordre : textes, éléments, rubriques et pièces jointes. */
  function walk(node, { onText, onItem, onFile, heading = null }) {
    elements(node).forEach((child) => {
      if (child.name === 'item') {
        const item = items.get(child);
        onItem(item, heading);
        if (child.parts.some((part) => part.name === 'lnk') || item.links.length) onFile(child, item.title || ITEM_LABELS[item.type] || item.type);
      } else if (child.name === 'text' || child.name === 'text-with-layout') onText(deepText(child), heading);
      else if (child.name === 'heading') {
        const code = kids(child, 'cd').map(readCode)[0];
        walk(child, { onText, onItem, onFile, heading: code?.code || heading });
        onFile(child, code?.name || code?.code || 'Rubrique');
      } else if (node.name === 'heading' && !['id', 'cd', 'lnk'].includes(child.name)) onText(fieldText(child), heading);
    });
  }

  function readSummary(t) {
    const where = { type: 'autre', date: t.moment?.iso, confidential: t.confidential };
    walk(t.node, {
      onText: (text) => text && others.push(text),
      onItem: readSummaryItem,
      onFile: (node, title) => attach(node, { ...where, title: shorten(title, 100), key: `${transactionKey(t)}|${title}` }),
    });
    attach(t.node, { ...where, title: TRANSACTION_LABELS[t.type], key: transactionKey(t) });
    others.push(originLine(t));
  }

  function readContact(t) {
    const at = t.items.find((item) => item.type === 'encounterdatetime')?.moment;
    const moment = at?.iso ? at : t.moment;
    const date = moment?.iso && isoDateTime(moment.iso, moment.time);
    const sections = { motif: [], anamnese: [], examen_clinique: [], diagnostic: [], prescriptions: [] };
    const consultation = { ref: hash(transactionKey(t)), date_consultation: date };
    const put = (section, text) => { if (text && !sections[section].includes(text)) sections[section].push(text); };
    const files = [];
    walk(t.node, {
      onText: (text, heading) => put(SECTION_OF_HEADING[heading] || 'anamnese', text),
      onItem: (item, heading) => {
        const section = SECTION_OF_ITEM[item.type] || SECTION_OF_HEADING[heading] || 'anamnese';
        const simple = ['transactionreason', 'complaint'].includes(item.type) && item.title && !item.details.length && !period(item) && !item.life;
        if (item.type === 'encounterdatetime' && item.moment === at) settle(item.node, 'taken');
        else put(section, join([simple ? item.title : itemLine(item).replace(/^Motif : /, ''), ...relations(item.node)]));
        if (item.type === 'medication' && !item.absent) contactMedications += 1;
        settle(item.node, 'text');
        if (item.type === 'parameter' && addMeasure(item, ...measuredIn(item, moment, date, consultation))) settle(item.node, 'taken');
        promote(item);
      },
      onFile: (node, title) => files.push([node, title]),
    });
    const reason = oneLine(sections.motif.join(' ; '));
    const texts = {
      motif: shorten(reason, 300) || "Contact repris de l'ancien logiciel",
      anamnese: lines([reason.length > 300 && reason, ...sections.anamnese, originLine({ ...t, moment }), at?.iso && t.moment?.iso && t.moment.iso !== at.iso && `Encodé le ${t.moment.text}`]),
      examen_clinique: lines(sections.examen_clinique),
      diagnostic: lines(sections.diagnostic),
      prescriptions: lines(sections.prescriptions),
    };
    if (date) patient.consultations.push({ ...consultation, ...texts });
    else {
      warn('Un contact sans date a été gardé comme document.');
      addText({ title: 'Contact sans date', type: 'compte_rendu', key: transactionKey(t), confidential: t.confidential, text: lines(Object.values(texts)) });
    }
    const where = { type: 'autre', date: moment?.iso, confidential: t.confidential };
    files.forEach(([node, title]) => attach(node, { ...where, title: shorten(title, 100), key: `${transactionKey(t)}|${title}` }));
    attach(t.node, { ...where, title: 'Pièce jointe au contact', key: transactionKey(t) });
  }

  const FLAGS = { normal: 'normal', low: 'low', verylow: 'low', extremelylow: 'critical_low', high: 'high', veryhigh: 'high', extremelyhigh: 'critical_high', abnormal: 'abnormal', veryabnormal: 'abnormal' };
  function readLab(t) {
    const results = [];
    const texts = [];
    const laboratory = t.laboratory?.isPlace ? t.laboratory : source.laboratory || t.laboratory;
    let order = '';
    let sampled = null;
    const bound = (item, name) => kids(item.node, name).concat(kids(item.node, 'content').flatMap((c) => kids(c, name))).map((ref) => textOf(kid(ref, 'decimal')))[0];
    walk(t.node, {
      onText: (text) => text && texts.push(text),
      onItem: (item) => {
        if (item.type === 'requestnumber' && !order && (item.title || item.fallback)) {
          order = item.title || item.fallback;
          settle(item.node, 'taken');
          return;
        }
        if (item.type === 'specimendatetime' && !sampled && item.moment?.iso) {
          sampled = item.moment;
          settle(item.node, 'taken');
          return;
        }
        const measured = item.values.find((value) => value.number);
        const code = [...item.kinds, ...item.codes][0];
        const analysis = [...item.kinds, ...item.codes].map((c) => c.name).find(Boolean) || item.texts[0];
        if (item.type !== 'lab' || !analysis) {
          texts.push(itemLine(item));
          settle(item.node, 'text');
          promote(item);
          return;
        }
        const [low, high] = [bound(item, 'minref'), bound(item, 'maxref')];
        // Le texte de `content` est la valeur ; celui posé à côté la commente, sauf s'il est seul
        const beside = kids(item.node, 'text').map(deepText);
        const written = item.texts.filter((text) => text !== analysis);
        const inside = written.filter((text) => !beside.includes(text));
        const value = measured?.number ?? (inside.length ? inside : written).join('\n');
        const norms = !low && !high && beside.map((text) => /^Normes : (.+)$/m.exec(text)?.[1]).find(Boolean);
        results.push({
          name: oneLine(analysis),
          ...(code?.code && { code: code.code }),
          value,
          ...(measured && Number.isFinite(Number(measured.number)) && { numeric_value: Number(measured.number) }),
          ...(measured?.unit && { unit: measured.unit }),
          ...(low && { reference_low: Number(low) }),
          ...(high && { reference_high: Number(high) }),
          ...((low || high) && { reference_range: low && high ? `${low} - ${high}` : low ? `> ${low}` : `< ${high}` }),
          ...(norms && { reference_range: norms }),
          ...(FLAGS[item.severity] && { flag: FLAGS[item.severity] }),
          comment: join([...item.details.filter((detail) => ![value, measured?.text, analysis, norms && `Normes : ${norms}`].includes(detail) && !/^(Minimum|Maximum) : /.test(detail) && !(FLAGS[item.severity] === item.severity && detail.startsWith('Gravité'))), state(item)]),
        });
        settle(item.node, 'taken');
      },
      onFile: (node, title) => attach(node, { type: 'resultat_labo', date: t.moment?.iso, confidential: t.confidential, title: shorten(title, 100), key: `${transactionKey(t)}|${title}`, laboratory }),
    });
    const title = `Résultat de laboratoire${t.moment ? ` du ${t.moment.text}` : ''}`;
    const files = attach(t.node, { type: 'resultat_labo', date: t.moment?.iso, confidential: t.confidential, title, key: transactionKey(t), laboratory });
    if (results.length && t.moment?.iso) {
      const when = isoDateTime(t.moment.iso, t.moment.time);
      patient.labs.push({
        ref: hash(transactionKey(t)),
        laboratory_name: laboratory?.name || 'Laboratoire non précisé',
        ...(laboratory?.number && { laboratory_code: laboratory.number }),
        ...(order && { order_number: order }),
        sample_date: sampled ? isoDateTime(sampled.iso, sampled.time) : when,
        result_date: when,
        // Validé par son auteur dans l'ancien logiciel ; la lecture par le médecin, elle, n'est pas connue
        status: textOf(kid(t.node, 'isvalidated')) === 'true' ? 'validated' : 'complete',
        ...(t.readAt && { read_at: t.readAt }),
        results,
        has_abnormal: results.some((r) => r.flag && r.flag !== 'normal'),
        has_critical: results.some((r) => r.flag?.startsWith('critical')),
        notes: lines([originLine(t), laboratory?.contact && laboratory.contact !== laboratory.name && `Laboratoire : ${laboratory.contact}`]),
      });
    } else if (results.length) texts.push(...results.map((r) => join([r.name, join([r.value, r.unit], ' '), r.reference_range && `référence ${r.reference_range}`, r.comment], ' : ')));
    // Protocole en texte : lisible tel quel dans les documents, sans en tirer de valeurs
    if (texts.length || (!files && !results.length)) addText({ title, type: 'resultat_labo', date: t.moment?.iso, key: transactionKey(t), confidential: t.confidential, text: lines([...texts, originLine(t)]) });
  }

  const DOCUMENT_TYPES = { note: 'courrier', referral: 'courrier', result: 'compte_rendu', dischargereport: 'compte_rendu', radiologyreport: 'compte_rendu', pharmaceuticalprescription: 'ordonnance', prescription: 'ordonnance', labresult: 'resultat_labo' };
  function readOther(t, old = false) {
    const texts = [];
    const type = DOCUMENT_TYPES[t.type] || 'autre';
    const title = shorten(`${TRANSACTION_LABELS[t.type] || `Document (${t.type})`}${t.moment ? ` du ${t.moment.text}` : ''}${t.title ? `, ${t.title}` : ''}`, 200);
    walk(t.node, {
      onText: (text) => text && texts.push(text),
      onItem: (item) => {
        texts.push(join([itemLine(item), ...relations(item.node)]));
        settle(item.node, 'text');
        if (!old) promote(item);
      },
      onFile: (node, name) => attach(node, { type, date: t.moment?.iso, confidential: t.confidential, title: shorten(name, 100), key: `${transactionKey(t)}|${name}` }),
    });
    const files = attach(t.node, { type, date: t.moment?.iso, confidential: t.confidential, title, key: transactionKey(t) });
    // Un petit mot à côté d'un seul fichier : il le décrit, sans faire un deuxième document
    const note = oneLine(lines([...texts, originLine(t)]));
    if (files === 1 && texts.length && note.length <= 300) Object.assign(patient.documents.at(-1), { description: note });
    else if (texts.length || !files) addText({ title, type, date: t.moment?.iso, key: transactionKey(t), confidential: t.confidential, text: lines([...texts, originLine(t)]) });
  }

  function addText({ title, type, date, key, confidential, text }) {
    patient.documents.push({
      ref: hash(`text|${key}`),
      title, document_type: type, ...(date && { document_date: date }), is_confidential: Boolean(confidential),
      description: shorten(oneLine(text), 300),
      file: { name: `${fileName(title)}.txt`, mime: 'text/plain', text },
    });
  }

  patient.identity = readIdentity(kid(folder, 'patient'), { warn, others });
  const done = new Map();
  ordered.forEach((t) => {
    const key = transactionKey(t);
    const same = (done.get(key) || []).some((node) => JSON.stringify(node.parts) === JSON.stringify(t.node.parts));
    if (same) {
      t.items.forEach((item) => settle(item.node, 'duplicates'));
      addIgnored(patient.ignored, TRANSACTION_LABELS[t.type] || t.type, "répété à l'identique dans le fichier");
      return;
    }
    done.set(key, [...(done.get(key) || []), t.node]);
    if (isCurrent(t)) readSummary(t);
    else if (isSummary(t)) {
      readOther(t, true);
      warn(`Un résumé plus ancien (${t.moment?.text || 'sans date'}) est gardé comme document, sans changer le dossier.`);
    } else if (t.type === 'contactreport' || t.type === 'contact') readContact(t);
    else if (t.type === 'labresult') readLab(t);
    else readOther(t);
  });
  kids(folder, 'text').concat(kids(folder, 'text-with-layout')).forEach((text) => others.push(deepText(text)));
  attach(folder, { type: 'autre', title: 'Pièce jointe au dossier', key: 'folder' });
  elements(folder).filter((child) => !['id', 'patient', 'transaction', 'text', 'text-with-layout', 'lnk', 'confidentiality'].includes(child.name))
    .forEach((child) => others.push(fieldText(child)));

  if (!summaryMedications) patient.missing.push('medications');
  if (!summaryMedications && contactMedications) warn("Le résumé ne donne aucun traitement en cours, mais des médicaments figurent dans les contacts. Traitement à encoder avec le patient.");
  if (!patient.allergies.length) patient.missing.push('allergies');
  if (wishes.length) patient.identity.care_wishes = lines([...new Set(wishes)]);

  // Une même consultation ou un même document arrivé deux fois garde deux clés distinctes
  ['allergies', 'history', 'medications', 'vaccinations', 'labs', 'vitals', 'consultations', 'documents'].forEach((name) => distinctRefs(patient[name]));

  items.forEach((item) => {
    const fate = fates.get(item.node);
    if (!fate) drop(item.node, ITEM_LABELS[item.type] || item.type, 'élément non reconnu');
    patient.counts[fates.get(item.node)] += 1;
  });

  const remaining = [...new Set(others.filter(Boolean))];
  if (remaining.length || patient.warnings.length) {
    addText({
      title: "Autres informations de l'ancien logiciel", type: 'autre', key: 'others', confidential: folder.parts.some((part) => part.name === 'confidentiality'),
      text: lines([...remaining, patient.warnings.length && `${remaining.length ? '\n' : ''}À vérifier après la reprise :`, ...patient.warnings.map((w) => `- ${w}`)]),
    });
  }
  return patient;
}

export function distinctRefs(records) {
  const used = new Set();
  records.forEach((record) => {
    const base = record.ref;
    for (let n = 2; used.has(record.ref); n += 1) record.ref = `${base}-${n}`;
    used.add(record.ref);
  });
}

/** Nom de fichier sans accents ni caractères interdits. */
export const fileName = (title) => plain(title).replace(/ /g, '-').slice(0, 80) || 'document';

const CODED_GENDER = { male: 'male', female: 'female', changed: 'other', undefined: 'other' };

function readIdentity(node, { warn, others }) {
  const ids = kids(node, 'id');
  const official = ids.filter((id) => ['ID-PATIENT', 'INSS'].includes(id.attrs.S)).map(textOf).filter(Boolean);
  const local = ids.filter((id) => id.attrs.S === 'LOCAL').map(textOf).filter(Boolean);
  const birth = readMoment(kid(node, 'birthdate'));
  const death = readMoment(kid(node, 'deathdate'));
  const identity = {
    given: kids(node, 'firstname').map(textOf).filter(Boolean),
    family: textOf(kid(node, 'familyname')),
    niss: null,
    nissRaw: official[0] || '',
    localId: local[0] || '',
    birthDate: birth?.iso || null,
    birthText: birth?.text || '',
    gender: CODED_GENDER[codeOf(kid(node, 'sex'), 'CD-SEX')] || 'unknown',
    deceased: Boolean(kid(node, 'deathdate')),
    address: kids(node, 'address').map((address) => {
      const country = textOf(kid(address, 'country', 'cd')) || textOf(kid(address, 'country'));
      return {
        line: [addressLine(address)].filter(Boolean),
        city: textOf(kid(address, 'city')),
        postalCode: textOf(kid(address, 'zip')),
        ...(country && { country: country.length === 2 ? country.toUpperCase() : country }),
      };
    }).filter((address) => address.line.length || address.city || address.postalCode),
    telecom: [],
    mutuelle: '', numero_mutuelle: '', attending_physician: '', care_wishes: '', allergiesText: '',
  };
  finishIdentity(identity, official, warn);

  kids(node, 'telecom').forEach((telecom) => {
    const kind = codeOf(telecom, 'CD-TELECOM');
    const place = codeOf(telecom, 'CD-ADDRESS');
    const value = textOf(kid(telecom, 'telecomnumber'));
    if (!value) return;
    if (!['phone', 'mobile', 'email'].includes(kind)) { others.push(`Contact du patient (${kind || 'type non précisé'}) : ${value}`); return; }
    identity.telecom.push({ system: kind === 'email' ? 'email' : 'phone', value, use: kind === 'mobile' ? 'mobile' : place === 'work' ? 'work' : 'home' });
  });
  // Le GSM d'abord : c'est le numéro affiché sur la fiche et utilisé pour les rappels
  identity.telecom.sort((a, b) => (b.use === 'mobile') - (a.use === 'mobile'));

  const insurance = kid(node, 'insurancystatus');
  identity.mutuelle = textOf(kid(insurance, 'id'));
  identity.numero_mutuelle = textOf(kid(insurance, 'membership'));
  if (death) others.push(`Décès : ${death.text}`);
  if (local.length) others.push(`Numéro dans l'ancien logiciel : ${[...new Set(local)].join(', ')}`);
  ids.filter((id) => !['ID-PATIENT', 'INSS', 'LOCAL'].includes(id.attrs.S)).forEach((id) => others.push(`${id.attrs.S} : ${textOf(id)}`));
  const known = ['id', 'firstname', 'familyname', 'birthdate', 'deathdate', 'sex', 'address', 'telecom', 'recorddatetime'];
  elements(node).filter((child) => !known.includes(child.name)).forEach((child) => others.push(child.name === 'text' ? deepText(child) : fieldText(child)));
  return identity;
}

/** Contrôle du NISS et de la date de naissance, commun au KMEHR et au CSV. */
export function finishIdentity(identity, numbers, warn) {
  const checked = numbers.map((number) => readNiss(number, identity.birthDate)).find(Boolean);
  if (checked) {
    identity.niss = checked.niss;
    if (checked.restored) warn('Le zéro de tête du NISS manquait. Il a été remis : le contrôle et la date de naissance concordent.');
    if (!identity.birthDate && checked.birthDate) {
      identity.birthDate = checked.birthDate;
      warn(`Date de naissance ${identity.birthText ? 'incomplète' : 'absente'} dans le fichier : reprise du NISS.`);
    } else if (checked.birthDate && checked.birthDate !== identity.birthDate) {
      warn(`La date de naissance du fichier (${identity.birthText}) ne correspond pas au NISS. À vérifier sur la carte eID.`);
      identity.mismatch = true;
    }
  } else if (numbers.length) {
    warn(`NISS invalide dans l'ancien logiciel : ${numbers.join(', ')}. Il n'a pas été repris, lisez la carte eID.`);
  }
}
