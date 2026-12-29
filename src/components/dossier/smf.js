/**
 * Écrit le dossier d'un patient au format belge KMEHR, pour un autre logiciel médical.
 *
 *  - SMF (gpsoftwaremigration) : le format publié pour changer de logiciel ;
 *  - PMF (gppatientmigration)  : le même contenu, pour un patient qui change de médecin.
 *
 * Règles suivies : https://www.ehealth.fgov.be/standards/kmehr/en/page/migration-formats
 * L'ordre des éléments est celui du schéma officiel : un essai valide le fichier produit.
 *
 * Une donnée qui a un code KMEHR va dans son champ. Le reste est écrit en clair, avec son
 * libellé : l'autre logiciel ne devine rien, et rien ne se perd en silence.
 */
import { realCnk } from '../medications/inventedCnk.js';
import { mergeAllergies } from '../prescriptions/drugSafety.js';
import { plain, readNiss, SSIN_SYSTEM } from '../import/parse/values.js';

export const FORMATS = { SMF: 'gpsoftwaremigration', PMF: 'gppatientmigration' };
const STANDARD = '20240801';

const escapeXml = (value) => String(value ?? '')
  // Un signe interdit en XML rendrait tout le fichier illisible.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '') // eslint-disable-line no-control-regex
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attributes = (attrs) => Object.entries(attrs).filter(([, value]) => value).map(([name, value]) => ` ${name}="${escapeXml(value)}"`).join('');
/** Élément contenant d'autres éléments ; rien s'il est vide. */
const box = (name, ...inside) => { const content = inside.flat(3).filter(Boolean).join(''); return content && `<${name}>${content}</${name}>`; };
const leaf = (name, value, attrs = {}) => (value === undefined || value === null || value === '' ? '' : `<${name}${attributes(attrs)}>${escapeXml(value)}</${name}>`);

const cd = (scheme, code, more) => leaf('cd', code, { S: scheme, SV: '1.0', ...more });
const kmehrId = (number) => leaf('id', number, { S: 'ID-KMEHR', SV: '1.0' });
const localId = (id) => leaf('id', id, { S: 'LOCAL', SV: '1.0', SL: 'MF-ID' });
const text = (value) => leaf('text', String(value ?? '').trim(), { L: 'fr' });
const coded = (name, scheme, code) => box(name, code && cd(scheme, code));
const lines = (...parts) => parts.flat().filter(Boolean).join('\n');

const pad = (number) => String(number).padStart(2, '0');
/** Jour et heure de ce poste. Un jour seul reste ce jour : aucun fuseau ne le décale. */
function moment(value) {
  const day = /^(\d{4}-\d\d-\d\d)(?:T00:00:00(?:\.0+)?Z?)?$/.exec(String(value ?? ''))?.[1];
  if (day) return { day, time: '' };
  const date = new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) return null;
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  };
}
const when = (name, value) => {
  const at = moment(value);
  return at ? box(name, leaf('date', at.day), leaf('time', at.time)) : '';
};
const decimal = (value) => {
  const number = typeof value === 'number' ? value : Number(String(value ?? '').trim().replace(',', '.') || NaN);
  return Number.isFinite(number) && /^-?\d+(\.\d+)?$/.test(String(number)) ? String(number) : '';
};
const digits = (value) => String(value ?? '').replace(/\D/g, '');

// ---------- Personnes

/** « Claire Van den Berg » : le premier mot est le prénom. */
const splitName = (name) => {
  const [first = '', ...rest] = String(name || '').replace(/^dr\.?\s+/i, '').trim().split(/\s+/);
  return rest.length ? leaf('firstname', first) + leaf('familyname', rest.join(' ')) : leaf('name', first);
};
const physician = (person) => box(
  'hcparty',
  digits(person?.numero_inami).length === 11 && leaf('id', digits(person.numero_inami), { S: 'ID-HCPARTY', SV: '1.0' }),
  cd('CD-HCPARTY', 'persphysician'),
  splitName(person?.full_name),
);
const laboratory = (report) => {
  const number = digits(report.laboratory_code);
  return box(
    'hcparty',
    [8, 11].includes(number.length) ? leaf('id', number, { S: 'ID-HCPARTY', SV: '1.0' }) : leaf('id', report.laboratory_code, { S: 'LOCAL', SV: '1.0', SL: 'LABO' }),
    cd('CD-HCPARTY', 'orglaboratory'), leaf('name', report.laboratory_name || 'Laboratoire non précisé'),
  );
};

const GENDER = { male: 'male', female: 'female', other: 'undefined' };
function person(patient, now) {
  const name = patient.name?.find((n) => n.use === 'official') || patient.name?.[0] || {};
  const number = readNiss(patient.identifier?.find((id) => id.system === SSIN_SYSTEM)?.value, patient.birthDate)?.niss;
  return box(
    'patient',
    number && leaf('id', number, { S: 'ID-PATIENT', SV: '1.0' }), localId(patient.id),
    (name.given?.length ? name.given : ['?']).map((given) => leaf('firstname', given)),
    leaf('familyname', name.family || '?'),
    when('birthdate', patient.birthDate?.slice(0, 10)),
    coded('sex', 'CD-SEX', GENDER[patient.gender] || 'unknown'),
    (patient.address || []).map((address) => box(
      'address', cd('CD-ADDRESS', 'home'),
      /^[a-z]{2}$/i.test(address.country || '') && box('country', cd('CD-FED-COUNTRY', address.country.toLowerCase())),
      leaf('zip', address.postalCode), leaf('city', address.city), text((address.line || []).join(' ')),
    )),
    (patient.telecom || []).filter((contact) => contact?.value).map(({ system, use, value }) => box(
      'telecom', cd('CD-ADDRESS', use === 'work' ? 'work' : 'home'),
      cd('CD-TELECOM', system === 'email' ? 'email' : use === 'mobile' ? 'mobile' : 'phone'), leaf('telecomnumber', value),
    )),
    leaf('usuallanguage', patient.langue || 'fr'),
    leaf('recorddatetime', `${moment(patient.updated_date || now).day}T${moment(patient.updated_date || now).time || '12:00:00'}`),
  );
}

// ---------- Éléments

/** Un élément. Les champs sont rangés ici dans l'ordre imposé par le schéma. */
/** « Pour ce médecin seulement ». Le PMF ne connaît pas cette marque : elle y reste écrite en clair. */
const secret = (isSecret) => isSecret && box('confidentiality', box('hcparty', cd('CD-HCPARTY', 'persphysician')));
const item = (number, type, { id, isSecret, kinds = [], contents = [], note, begin, end, life, severity, temporality, posology, batch }) => box(
  'item', secret(isSecret), kmehrId(number), localId(id), cd('CD-ITEM', type), kinds, contents.map((content) => box('content', content)), text(note),
  when('beginmoment', begin), when('endmoment', end), coded('lifecycle', 'CD-LIFECYCLE', life), coded('severity', 'CD-SEVERITY', severity),
  coded('temporality', 'CD-TEMPORALITY', temporality), box('posology', text(posology)), leaf('batch', batch),
);
/** Numérote les éléments d'une transaction ; un élément vide ne prend pas de numéro. */
const number = (makers) => makers.reduce((all, make) => { const made = make(all.length + 1); return made ? [...all, made] : all; }, []);

const isKept = (record) => !record.deleted_at;
const HISTORY = {
  maladie_chronique: ['healthcareelement', 'chronic'], maladie_passee: ['healthcareelement'], chirurgie: ['treatment'], antecedent_familial: ['familyrisk'],
};
const FAMILY = {
  pere: 'père', mere: 'mère', frere: 'frère', soeur: 'sœur', grand_parent_paternel: 'grand-parent paternel', grand_parent_maternel: 'grand-parent maternel', oncle_tante: 'oncle ou tante', autre: 'autre parent',
};
const SEVERITY_WORDS = {
  legere: 'légère', moderee: 'modérée', severe: 'sévère', critique: 'critique', MILD: 'légère', MODERATE: 'modérée', SEVERE: 'sévère', LIFE_THREATENING: 'vitale',
};
const VACCINES = {
  COVID: 'covid19', GRIPPE: 'seasonalinfluenza', TETANOS: 'tetanus', HEPATITE_B: 'hepatitisb', PNEUMOCOQUE: 'pneumonia23', HPV: 'papillomavirus',
};
const RELATIONS = {
  PARENT: ['mother', 'father', 'familymember'], EPOUX: ['spouse', 'husband', 'spouse'], ENFANT: ['daughter', 'son', 'child'], FRATRIE: ['sister', 'brother', 'familymember'],
  PARTENAIRE: ['partner', 'partner', 'partner'], GRAND_PARENT: ['grandparent', 'grandparent', 'grandparent'], PETIT_ENFANT: ['grandchild', 'grandchild', 'grandchild'], TUTEUR: ['tutor', 'tutor', 'tutor'],
};
const labelled = (label, value) => value && `${label} : ${value}`;

function allergies(patient, records) {
  const known = [
    ...(records.MedicalHistory || []).filter((r) => r.type === 'allergie').map((r) => ({
      id: r.id, isSecret: r.isSecret, title: r.title, isDrug: r.allergen_type === 'medicament', begin: r.date_onset, end: r.date_end, isOver: r.is_active === false,
      note: lines(r.description, labelled('Réaction', r.reaction), labelled('Gravité', SEVERITY_WORDS[r.severity]), r.notes),
    })),
    ...(records.Allergy || []).map((r) => ({
      id: r.id, title: r.allergen, isDrug: r.allergen_type === 'MEDICATION', begin: r.onset_date, isOver: ['INACTIVE', 'RESOLVED'].includes(r.status),
      note: lines(labelled('Réaction', r.reaction), labelled('Gravité', SEVERITY_WORDS[r.severity]), r.notes),
    })),
  ];
  const names = new Set(known.map(({ title }) => plain(title)));
  // Allergies écrites seulement sur la fiche du patient.
  const written = mergeAllergies({ freeText: patient.allergies }).filter(({ label }) => !names.has(plain(label)))
    .map(({ label, reaction }, i) => ({ id: `fiche-allergie-${i + 1}`, title: label, note: labelled('Réaction', reaction) }));
  return [...known, ...written].map((r) => (n) => item(n, r.isDrug ? 'adr' : 'allergy', {
    id: r.id, isSecret: r.isSecret, contents: [text(r.title || 'Allergie à préciser')], note: r.note, begin: r.begin, end: r.end, life: r.isOver ? 'inactive' : 'active',
  }));
}

const history = (records) => (records.MedicalHistory || []).filter((r) => r.type !== 'allergie').map((r) => (n) => {
  const [type, temporality] = HISTORY[r.type] || HISTORY.maladie_passee;
  const isActive = r.is_active !== false && r.type === 'maladie_chronique';
  return item(n, type, {
    id: r.id, isSecret: r.isSecret,
    contents: [/^[A-Z]\d\d(\.\d{1,2})?$/.test(r.icd10_code || '') && cd('ICD', r.icd10_code, { SV: '10' }), text([r.title, FAMILY[r.family_member] && `(${FAMILY[r.family_member]})`].filter(Boolean).join(' '))].filter(Boolean),
    note: lines(r.description, labelled('Gravité', SEVERITY_WORDS[r.severity]), labelled('Hôpital', r.hospital), labelled('Chirurgien', r.surgeon), r.notes),
    begin: r.date_onset, end: r.date_end, life: isActive ? 'active' : r.type === 'antecedent_familial' ? '' : 'inactive', temporality,
  });
});

const medicine = (id, m, life) => (n) => item(n, 'medication', {
  id,
  contents: [/^\d{7}$/.test(realCnk(digits(m.cnk))) && box('medicinalproduct', leaf('intendedcd', digits(m.cnk), { S: 'CD-DRUG-CNK', SV: '1.0' }), leaf('intendedname', m.name)) || text(m.name)],
  note: m.notes, begin: m.startDate, end: m.endDate, life, posology: [m.dosage, m.frequency, m.duration && `pendant ${m.duration}`].filter(Boolean).join(', '),
});

const MEASURES = [
  ['weight', 'weight', 'kg'], ['height', 'height', 'cm'], ['bmi', 'bmi', 'kg/m2'], ['systolic_bp', 'sbp', 'mmhg'], ['diastolic_bp', 'dbp', 'mmhg'], ['heart_rate', 'heartrate', 'bpm'],
];
const measures = (vitals) => vitals.flatMap((r) => MEASURES.filter(([field]) => decimal(r[field]) && r[field] > 0).map(([field, code, unit]) => (n) => item(n, 'parameter', {
  id: `${r.id}-${code}`, kinds: cd('CD-PARAMETER', code), contents: [leaf('decimal', decimal(r[field])) + box('unit', cd('CD-UNIT', unit))], begin: r.measured_at,
})));
/** Mesures sans code KMEHR : température, saturation, valeurs propres au médecin. */
const otherMeasures = (vitals) => vitals.map((r) => [
  labelled('Température', r.temperature && `${r.temperature} °C`), labelled('Saturation', r.oxygen_saturation && `${r.oxygen_saturation} %`), labelled('Respiration', r.respiratory_rate && `${r.respiratory_rate} par minute`),
  labelled('Glycémie', r.glycemia && `${r.glycemia} mg/dL`), labelled('Douleur', r.pain_score != null && `${r.pain_score} sur 10`),
  ...(r.own_values || []).map((own) => labelled(own.name, own.text || [own.value, own.unit].filter((v) => v !== undefined && v !== '').join(' '))), r.notes,
].filter(Boolean).join('\n'));

// ---------- Transactions

function summary({ patient, records, medications, doctor, people = [], vitals }) {
  const keeper = [doctor, ...people].find(({ id }) => id && id === patient.dmg_medecin_id) || doctor;
  const insurer = patient.mutuelle || patient.numero_mutuelle;
  const relatives = (records.FamilyLink || []).filter((link) => !link.related_patient_id && link.related_name);
  const items = number([
    patient.dmg_au_cabinet && ((n) => item(n, 'gmdmanager', { id: 'fiche-dmg', contents: [physician(keeper)] })),
    !patient.dmg_au_cabinet && patient.attending_physician && ((n) => item(n, 'gmdmanager', { id: 'fiche-medecin', contents: [physician({ full_name: patient.attending_physician })] })),
    insurer && ((n) => item(n, 'insurancystatus', {
      id: 'fiche-mutuelle', contents: [box('insurance', leaf('id', patient.mutuelle || '?', { S: /^\d{3}$/.test(patient.mutuelle || '') ? 'ID-INSURANCE' : 'LOCAL', SV: '1.0' }), `<membership>${escapeXml(patient.numero_mutuelle)}</membership>`)],
    })),
    ...relatives.map((link) => (n) => item(n, 'contactperson', {
      id: link.id, kinds: cd('CD-CONTACT-PERSON', (RELATIONS[link.relation] || ['other', 'other', 'other'])[{ female: 0, male: 1 }[link.related_gender] ?? 2]),
      contents: [box(
        'person', localId(link.id), leaf('firstname', link.related_name.split(/\s+/)[0]), leaf('familyname', link.related_name.split(/\s+/).slice(1).join(' ') || '?'),
        coded('sex', 'CD-SEX', GENDER[link.related_gender] || 'unknown'),
        link.related_phone && box('telecom', cd('CD-ADDRESS', 'home'), cd('CD-TELECOM', 'phone'), leaf('telecomnumber', link.related_phone)),
      )],
    })),
    patient.care_wishes && ((n) => item(n, 'patientwill', { id: 'fiche-volontes', contents: [text(patient.care_wishes)] })),
    ...allergies(patient, records),
    ...history(records),
    ...medications.map((m, i) => medicine(m.id || `fiche-traitement-${i + 1}`, m, m.archived ? 'stopped' : 'active')),
    ...(records.Vaccination || []).map((r) => (n) => item(n, 'vaccine', {
      id: r.id, contents: [VACCINES[r.vaccine_type] && cd('CD-VACCINEINDICATION', VACCINES[r.vaccine_type]), text(r.vaccine_name)].filter(Boolean),
      note: lines(labelled('Dose', r.dose_number), labelled('Prochaine dose', moment(r.next_dose_date)?.day), labelled('Effets observés', r.side_effects), r.notes),
      begin: r.vaccination_date, life: 'administrated', batch: r.lot_number,
    })),
    ...measures(vitals),
  ].filter(Boolean));
  return [...items, text(lines(
    labelled('Groupe sanguin', patient.groupe_sanguin), labelled('Antécédents notés sur la fiche', patient.antecedents_medicaux), labelled('Notes importantes', patient.notes_importantes),
    /^\s*aucune\b/i.test(patient.allergies || '') && `Allergies : ${patient.allergies}`,
    vitals.length > 0 && otherMeasures(vitals).map((other, i) => other && `Mesures du ${moment(vitals[i].measured_at)?.day || 'jour inconnu'}\n${other}`),
  )) || text('Dossier exporté de FluxMed')];
}

const SECTIONS = [['anamnese', 'anamnesis'], ['examen_clinique', 'examination'], ['diagnostic', 'assessment'], ['prescriptions', 'plan']];
function contact(record, vitals) {
  const others = lines(otherMeasures(vitals));
  const parts = SECTIONS.map(([field, code]) => (n) => {
    const written = lines(record[field], field === 'examen_clinique' && others);
    const inside = [text(written), ...(field === 'examen_clinique' ? number(measures(vitals)) : [])].filter(Boolean);
    return inside.length > 0 && box('heading', kmehrId(n), cd('CD-HEADING', code), inside);
  });
  return number([record.motif && ((n) => item(n, 'transactionreason', { contents: [text(record.motif)] })), ...parts].filter(Boolean));
}

const FLAGS = { normal: 'normal', low: 'low', high: 'high', critical_low: 'extremelylow', critical_high: 'extremelyhigh', abnormal: 'abnormal' };
const UNITS = ['kg', 'cm', 'mmhg', '%', 'mg/dl', 'g/dl', 'mm/h'];
const unitOf = (unit) => (unit ? box('unit', cd('CD-UNIT', UNITS.includes(unit.toLowerCase()) ? unit.toLowerCase() : unit, { DN: unit })) : '');
const labItems = (report) => number([
  report.order_number && ((n) => item(n, 'requestnumber', { contents: [text(report.order_number)] })),
  moment(report.sample_date) && ((n) => item(n, 'specimendatetime', { contents: [leaf('date', moment(report.sample_date).day) + leaf('time', moment(report.sample_date).time)] })),
  ...(report.results || []).map((r, i) => (n) => {
    const written = String(r.value ?? '').trim();
    // « < 0,5 » ou « positif » n'est pas un nombre : la valeur garde son texte.
    const value = decimal(written || r.numeric_value);
    const bound = (name, limit) => (decimal(limit) ? box(name, leaf('decimal', decimal(limit))) : '');
    const hasBounds = decimal(r.reference_low) || decimal(r.reference_high);
    return item(n, 'lab', {
      id: `${report.id}-${i + 1}`,
      kinds: leaf('cd', r.code || r.name || 'analyse', { S: 'LOCAL', SV: '1.0', SL: 'LABO', DN: r.name, L: 'fr' }),
      contents: [value ? leaf('decimal', value) + unitOf(r.unit) + bound('minref', r.reference_low) + bound('maxref', r.reference_high) : text([written || 'sans valeur', r.unit].filter(Boolean).join(' '))],
      note: lines(!hasBounds && labelled('Normes', r.reference_range), r.interpretation, r.comment), severity: FLAGS[r.flag],
    });
  }),
].filter(Boolean));

const MEDIA = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/tiff', 'application/msword', 'text/rtf', 'application/rtf', 'text/plain', 'image/dicom'];
export const isMedia = (mime) => MEDIA.includes(String(mime || '').toLowerCase());
const attachment = (file) => (file && isMedia(file.mime) ? `<lnk${attributes({ TYPE: 'multimedia', MEDIATYPE: file.mime.toLowerCase() })}>${file.base64.replace(/[^A-Za-z0-9+/=]/g, '')}</lnk>` : '');

const DOCUMENTS = { resultat_labo: 'labresult', radiographie: 'result', scanner: 'result', irm: 'result', echographie: 'result', ecg: 'result', compte_rendu: 'result' };

/**
 * @param {object} data
 * @param {object} data.patient
 * @param {Record<string, object[]>} data.records  fiches par entité ; les brouillons et les fiches archivées sont écartés ici.
 *   `isSecret` : marquée confidentielle, elle le reste chez le destinataire
 * @param {object[]} data.medications  traitements : { id, name, dosage, frequency, startDate, endDate, notes, cnk, archived }
 * @param {{ id: string, date?: string, title: string, text: string, type?: string }[]} [data.notes]  fiches sans équivalent KMEHR, déjà mises en texte
 * @param {Map<string, { mime: string, base64: string }>} [data.files]  contenu des documents, par identifiant de fiche
 * @param {object} data.doctor  médecin qui exporte
 * @param {object[]} [data.people]  médecins du cabinet, pour nommer l'auteur de chaque fiche
 * @param {'SMF'|'PMF'} [data.format]
 * @returns {string} fichier XML
 */
export function toKmehr({ patient, records: all, medications = [], notes = [], files = new Map(), doctor, people = [], format = 'SMF', now = new Date() }) {
  const records = Object.fromEntries(Object.entries(all).map(([entity, list]) => [entity, list.filter(isKept).map((r) => (format === 'PMF' && entity === 'MedicalHistory' ? { ...r, isSecret: false } : r))]));
  const consultations = (records.Consultation || []).filter((r) => r.statut !== 'Brouillon' && moment(r.date_consultation));
  const visited = new Set(consultations.map((r) => r.id));
  const vitals = (records.VitalSigns || []).filter((r) => moment(r.measured_at));
  const authorOf = (email) => physician(people.find((one) => one.email === email) || (email && email !== doctor.email ? null : doctor));

  const transactions = [
    { id: 'resume', type: 'clinicalsummary', at: now, inside: summary({ patient, records, medications, doctor, people, vitals: vitals.filter((r) => !visited.has(r.consultation_id)) }) },
    ...consultations.map((r) => ({
      id: r.id, isSecret: r.isSecret, type: 'contactreport', at: r.date_consultation, by: r.medecin_email, inside: contact(r, vitals.filter((v) => v.consultation_id === r.id)),
    })),
    ...(records.LabResult || []).filter((r) => r.status !== 'archived').map((r) => ({
      id: r.id, isSecret: r.isSecret, type: 'labresult', at: r.result_date || r.sample_date || r.received_date, author: laboratory(r), isValidated: r.status === 'validated', readAt: r.read_at,
      isComplete: !['pending', 'partial'].includes(r.status), inside: [...labItems(r), text(r.notes), attachment(files.get(r.id))],
    })),
    ...[...(records.Prescription || []), ...(records.EPrescription || []).filter((r) => r.statut !== 'brouillon')].map((r) => ({
      id: r.id, type: 'pharmaceuticalprescription', at: r.date_prescription, by: r.medecin_email,
      inside: number((r.medicaments || []).map((m, i) => medicine(`${r.id}-${i + 1}`, {
        name: m.nom_produit || m.nom || 'Médicament sans nom', cnk: m.cnk || m.code_cnk, frequency: m.posologie, duration: m.duree_traitement || (m.duree_jours && `${m.duree_jours} jours`),
      }, 'prescribed'))),
    })),
    ...(records.PatientDocument || []).map((r) => ({
      id: r.id, isSecret: r.isSecret, type: DOCUMENTS[r.document_type] || 'note', at: r.document_date || r.created_date, by: r.medecin_email, title: r.title || r.file_name,
      inside: [text(lines(r.description, r.isSecret && 'Document confidentiel', !attachment(files.get(r.id)) && `Fichier non joint : ${r.file_name || r.title}`)), attachment(files.get(r.id))],
    })),
    ...notes.map((note) => ({ id: note.id, isSecret: note.isSecret, type: note.type || 'note', at: note.date, by: note.by, title: note.title, inside: [text(note.text)] })),
  ].map((t) => ({ ...t, inside: t.inside.filter(Boolean) })).filter((t) => t.inside.length > 0);

  const [first, ...rest] = transactions;
  rest.sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0));
  const body = [first, ...rest].map((t, i) => {
    const at = moment(t.at) || moment(now);
    return box(
      'transaction', secret(t.isSecret && format !== 'PMF'), kmehrId(i + 1), localId(t.id), cd('CD-TRANSACTION', t.type), t.title && cd('LOCAL', 'document', { SL: 'FluxMed', DN: t.title.slice(0, 200) }), t.readAt && cd('LOCAL', 'lu', { SL: 'FluxMed', DN: t.readAt }),
      leaf('date', at.day), leaf('time', at.time || '12:00:00'), box('author', t.author || authorOf(t.by)),
      leaf('iscomplete', String(t.isComplete !== false)), leaf('isvalidated', String(t.isValidated !== false)), t.inside,
    );
  });

  const sender = digits(doctor.numero_inami) || '0';
  const created = moment(now);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kmehrmessage xmlns="http://www.ehealth.fgov.be/standards/kmehr/schema/v1">${box(
    'header',
    box('standard', cd('CD-STANDARD', STANDARD), box('specialisation', cd('CD-MESSAGE', FORMATS[format]), leaf('version', format === 'PMF' ? '1.0' : '2.0'))),
    kmehrId(`${sender}.${now.getTime()}`), leaf('date', created.day), leaf('time', created.time),
    box('sender', box('hcparty', cd('CD-HCPARTY', 'application'), leaf('name', 'FluxMed')), physician(doctor)),
    box('recipient', box('hcparty', cd('CD-HCPARTY', 'application'), leaf('name', format === 'PMF' ? 'gp-patient-migration' : 'gp-software-migration'))),
  )}${box('folder', kmehrId(1), person(patient, now), body)}</kmehrmessage>\n`;
}
