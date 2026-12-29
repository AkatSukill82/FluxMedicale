/**
 * Écriture des dossiers repris.
 *
 * Trois patients à la fois, une requête à la fois par patient. Chaque fiche porte une clé
 * stable (`import_ref`) tirée du fichier : après une coupure, le même fichier reprend où il
 * s'était arrêté sans rien créer deux fois. Une fiche existante n'est jamais modifiée,
 * seuls ses champs vides sont remplis.
 */
import { plainError } from '../../lib/plainError.js';
import { UNFINISHED, nissOf } from './matching.js';
import { newReport, readPatients } from './parse/index.js';
import { SSIN_SYSTEM, addIgnored, hash, plain } from './parse/values.js';
import { tr } from '../../i18n/translate.js';
import { COLON } from '../../i18n/language.js';

const WORKERS = 3;
const BULK = 50;
const DOCUMENT_BULK = 10;
const AUDIT_BATCH = 20;
const MAX_TRIES = 6;
// Autant d'échecs de suite ne viennent pas des dossiers : session finie, droits ou panne
const GIVE_UP_AFTER = 5;

const compact = (record) => Object.fromEntries(Object.entries(record)
  .filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length)));
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const lines = (parts) => parts.filter(Boolean).join('\n');

export const explain = (error) => {
  const status = error?.status ?? error?.response?.status;
  if (status === 401) return 'Votre session est finie. Reconnectez-vous, puis relancez la reprise.';
  if (status === 403) return "Votre compte n'a pas le droit d'écrire dans ce dossier.";
  if (status === 413) return 'Un fichier est trop lourd pour le serveur.';
  if (status === 422 || status === 400) return `Le serveur a refusé une donnée. ${plainError(error)}`;
  return plainError(error);
};

/** Nouvel essai après une limite de débit ou une panne passagère, en commun à toutes les écritures. */
export function createRetry(wait) {
  let pause = null;
  return async function retry(write, find) {
    let check = false; // une réponse s'est perdue : regarder ce que le serveur a reçu avant de réécrire
    for (let attempt = 1; ; attempt += 1) {
      await pause;
      try {
        if (check) {
          const written = await find();
          if (written) return written;
          check = false;
        }
        return await write();
      } catch (error) {
        const status = error?.status ?? error?.response?.status;
        const limited = status === 429;
        const unsure = !status || status >= 500; // l'écriture a peut-être eu lieu
        if ((!limited && !unsure) || attempt >= MAX_TRIES || error instanceof TypeError) throw error;
        if (unsure && find) check = true;
        const delay = Math.min(30_000, 1000 * 2 ** (attempt - 1));
        if (limited) {
          // Le serveur est chargé : tout le monde attend, pas seulement ce dossier
          const mine = wait(delay);
          pause = mine;
          await mine;
          if (pause === mine) pause = null;
        } else await wait(delay);
      }
    }
  };
}

const treatments = (patient, list) => list.map(({ ref, ...medication }) => ({
  id: `med-${patient.ref}-${ref}`, ...medication, isCustom: false, interactionCategory: '',
}));

function patientRecord(patient, birthDate) {
  const { identity } = patient;
  return {
    ...compact({
      identifier: identity.niss ? [{ system: SSIN_SYSTEM, value: identity.niss }] : [],
      telecom: identity.telecom,
      address: identity.address,
      mutuelle: identity.mutuelle,
      numero_mutuelle: identity.numero_mutuelle,
      attending_physician: identity.attending_physician,
      care_wishes: identity.care_wishes,
      allergies: identity.allergiesText,
      medicaments_actuels: patient.medications.length ? JSON.stringify(treatments(patient, patient.medications)) : '',
    }),
    name: [{ use: 'official', family: identity.family, given: identity.given }],
    birthDate: birthDate || identity.birthDate,
    gender: identity.gender,
    statut: identity.deceased ? 'Décédé' : 'Actif',
  };
}

const hasTreatment = (value) => {
  if (!value?.trim()) return false;
  try {
    const list = JSON.parse(value);
    return !Array.isArray(list) || list.length > 0;
  } catch { return true; }
};

const alreadyListed = (value, name) => {
  try {
    return JSON.parse(value).some((m) => plain(m.name) === plain(name));
  } catch { return plain(value).includes(plain(name)); }
};

/** Champs vides à remplir, et ce que le fichier dit d'autre que la fiche. */
export function completion(existing, patient) {
  const { identity } = patient;
  const updates = {};
  const differences = [];
  const field = (name, label, value, current = existing[name]) => {
    if (!value || plain(String(current)) === plain(value)) return;
    if (!current) updates[name] = value;
    else differences.push(`${tr(label)}${COLON}${value}`);
  };
  field('mutuelle', 'Mutuelle', identity.mutuelle);
  field('numero_mutuelle', "Numéro d'affiliation", identity.numero_mutuelle);
  field('attending_physician', 'Médecin traitant', identity.attending_physician);
  field('care_wishes', 'Volontés de soins', identity.care_wishes);
  field('allergies', 'Allergies', identity.allergiesText);
  if (identity.gender !== 'unknown' && (!existing.gender || existing.gender === 'unknown')) updates.gender = identity.gender;
  if (identity.niss && !nissOf(existing) && !existing.identifier?.some((id) => id.system === SSIN_SYSTEM && id.value)) {
    updates.identifier = [{ system: SSIN_SYSTEM, value: identity.niss }, ...(existing.identifier || [])];
  }

  const digits = (value) => String(value).replace(/\D/g, '').replace(/^(0032|32)/, '0');
  const same = (a, b) => a.system === b.system && (a.system === 'phone' ? digits(a.value) === digits(b.value) : plain(a.value) === plain(b.value));
  const contacts = (existing.telecom || []).filter((contact) => contact?.value);
  const extra = identity.telecom.filter((contact) => !contacts.some((known) => same(known, contact)));
  const missing = extra.filter((contact) => !contacts.some((known) => known.system === contact.system));
  if (missing.length) updates.telecom = [...contacts, ...missing];
  extra.filter((contact) => !missing.includes(contact)).forEach((contact) => differences.push(`Autre contact : ${contact.value}`));

  const place = (address) => [...(address.line || []), address.postalCode, address.city].filter(Boolean).join(' ');
  const addresses = (existing.address || []).filter((address) => place(address));
  if (identity.address.length && !addresses.length) updates.address = identity.address;
  else identity.address.filter((address) => !addresses.some((known) => plain(place(known)) === plain(place(address)))).forEach((address) => differences.push(`Autre adresse : ${place(address)}`));

  if (patient.medications.length) {
    if (!hasTreatment(existing.medicaments_actuels)) updates.medicaments_actuels = JSON.stringify(treatments(patient, patient.medications));
    else patient.medications.filter((m) => !alreadyListed(existing.medicaments_actuels, m.name)).forEach((m) => differences.push(`${m.archived ? 'Ancien traitement' : 'Traitement en cours'} : ${[m.name, m.dosage, m.frequency].filter(Boolean).join(', ')}`));
  }
  if (identity.deceased && existing.statut !== 'Décédé') differences.push("Patient noté décédé dans l'ancien logiciel");
  return { updates, differences };
}

/** Le même élément est-il déjà dans le dossier, encodé à la main ou repris d'un autre fichier ? */
const NATURAL_KEYS = {
  MedicalHistory: (r) => `${r.type === 'allergie' ? 'allergie' : 'histoire'}|${plain(r.title)}`,
  Vaccination: (r) => `${plain(r.vaccine_name)}|${r.vaccination_date}`,
  Consultation: (r) => new Date(r.date_consultation).getTime(),
  LabResult: (r) => r.import_ref, // déjà triés par `sortLabs`
  VitalSigns: (r) => new Date(r.measured_at).getTime(),
  PatientDocument: (r) => (r.import_ref ? r.import_ref : `${plain(r.title)}|${r.document_date || ''}|${r.file_name}`),
};

/** Ce que dit un rapport de laboratoire, analyse par analyse. Une analyse encore en attente ne dit rien. */
const resultsOf = (lab) => (lab.results || []).map(({ name, unit, value }) => [plain(name), plain(unit), String(value ?? '').trim()].join('|'));
const remarkOf = (lab) => plain(String(lab.notes || '').replace(/^Sans valeur dans le message : .*$/gm, ''));
const hasResultsOf = (lab, other) => { const have = new Set(resultsOf(lab)); return resultsOf(other).every((line) => have.has(line)); };
const hasRemarkOf = (lab, other) => remarkOf(lab).includes(remarkOf(other));

/**
 * Un laboratoire renvoie souvent la même demande, avec la suite des résultats. Le rapport du dossier est alors complété.
 * S'il change une valeur, les deux rapports restent, et le second le dit. Sans rien de nouveau, rien n'est écrit.
 *
 * @param {object[]} known  rapports du dossier
 * @param {boolean} isReceived  reçu d'un labo ; sinon, reprise d'un autre logiciel, qui ne change jamais une fiche
 */
export function sortLabs(known, incoming, isReceived) {
  const refs = new Set(known.map((lab) => lab.import_ref));
  // Un rapport retiré du dossier peut y revenir si le médecin l'ajoute à nouveau
  const present = isReceived ? known.filter((lab) => lab.status !== 'archived') : known;
  const sorted = { fresh: [], completed: [], unchanged: 0 };
  incoming.forEach((lab) => {
    const isSameLab = (other) => plain(other.laboratory_name) === plain(lab.laboratory_name);
    const isSameOrder = (other) => other.import_ref === lab.import_ref || other.import_ref?.startsWith(`${lab.import_ref}+`) || (lab.order_number && other.order_number === lab.order_number && isSameLab(other));
    const isRelated = (other) => isSameOrder(other) || (isSameLab(other) && new Date(other.sample_date).getTime() === new Date(lab.sample_date).getTime());
    const isIn = (other) => isRelated(other) && hasResultsOf(other, lab) && hasRemarkOf(other, lab);
    if (present.some(isIn) || sorted.fresh.some(isIn) || (!isReceived && refs.has(lab.import_ref))) { sorted.unchanged += 1; return; }
    // Un rapport en texte n'est complété que si le nouveau contient tout son texte
    const isBefore = (other) => isSameOrder(other) && hasResultsOf(lab, other) && (other.results?.length > 0 || hasRemarkOf(lab, other));
    const report = isReceived && present.find((other) => other.source !== 'manual' && isBefore(other) && !sorted.completed.some((entry) => entry.report === other));
    if (report) { sorted.completed.push({ report, lab: { ...lab, notes: lines([lab.notes, !hasRemarkOf(lab, report) && report.notes]) } }); return; }
    const waiting = isReceived ? sorted.fresh.findIndex(isBefore) : -1;
    if (waiting >= 0) { sorted.fresh[waiting] = { ...lab, import_ref: sorted.fresh[waiting].import_ref }; return; }
    const isChanged = isReceived && [...present, ...sorted.fresh].some(isSameOrder);
    const used = new Set([...refs, ...sorted.fresh.map((other) => other.import_ref)]);
    let ref = lab.import_ref;
    for (let n = 2; used.has(ref); n += 1) ref = `${lab.import_ref}+${n}`;
    sorted.fresh.push({ ...lab, import_ref: ref, ...(isChanged && { notes: lines(['Ce rapport change un résultat déjà reçu pour la même demande : comparez les deux.', lab.notes]) }) });
  });
  return sorted;
}

const toFile = ({ name, mime, base64, text }) => {
  // La marque d'ordre fait reconnaître l'UTF-8 à l'ouverture dans le navigateur
  if (text !== undefined) return new File([`\uFEFF${text}`], name, { type: 'text/plain' });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type: mime });
};

/**
 * @param api   { entities, upload(file) → identifiant privé, audit(entrées) }
 * @param plan  Map : clé du patient → { action: 'create' | 'complete', matchId?, birthDate?, parts? }
 *              `parts` : nombre de fois où il figure dans les fichiers. Un patient absent du plan n'est pas repris.
 *              Avec `matchId`, le dossier existant est complété, y compris après une coupure.
 * @returns bilan : `created`, `completed` et `finished` sont des listes de clés de patients,
 *          `started` donne le dossier de chaque patient commencé
 * @param user  compte du médecin : il devient l'auteur des consultations reprises
 * @param patients  patients déjà lus et relus par le médecin, à la place des `sources`
 * @param origin    d'où vient le fichier : { source, source_message_id } pour les résultats de laboratoire
 */
export async function runImport({
  sources, patients = null, origin = null, plan, api, user, sessionId = '', signal, onProgress, today, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
}) {
  const { entities } = api;
  const retry = createRetry(wait);
  const report = newReport();
  const result = {
    total: plan.size, done: 0, created: [], completed: [], failed: [], finished: [], started: {}, review: [], ignored: [], problems: [], stopped: false, fatal: null,
    written: { allergies: 0, history: 0, medications: 0, vaccinations: 0, labs: 0, vitals: 0, consultations: 0, documents: 0 }, unchanged: 0, differences: 0,
  };
  const running = new Map(); // une écriture à la fois par patient, même s'il revient dans un autre fichier
  const targets = new Map(); // patients déjà traités pendant cette reprise
  const parts = new Map();
  const damaged = new Set();
  let audits = [];
  let failuresInARow = 0;

  const flushAudits = async () => {
    const batch = audits;
    audits = [];
    if (batch.length) await api.audit(batch);
  };

  const trace = (patient, patientId, isNew) => audits.push({
    action: isNew ? 'PATIENT_IMPORTED' : 'PATIENT_IMPORT_COMPLETED',
    target_entity: 'Patient', target_id: patientId, patient_id: patientId, access_action: isNew ? 'CREATE' : 'UPDATE',
    details: origin ? `Fichier reçu (${patient.format}), origine ${sessionId}` : `Reprise d'un autre logiciel (${patient.format}), session ${sessionId}`,
  });

  /** Crée les fiches absentes du dossier, par lots. */
  async function writeAll(entity, records, { patientId, known, size = BULK }) {
    const keyOf = NATURAL_KEYS[entity];
    const refs = new Set(known.map((r) => r.import_ref).filter(Boolean));
    const keys = new Set(known.map(keyOf));
    const fresh = records.filter((r) => !refs.has(r.import_ref) && !keys.has(keyOf(r)));
    result.unchanged += records.length - fresh.length;
    const written = [];
    for (const batch of chunks(fresh, size)) {
      let pending = batch;
      const created = await retry(
        () => (pending.length === 1 ? entities[entity].create(pending[0]).then((r) => [r]) : entities[entity].bulkCreate(pending)),
        async () => {
          // Réponse perdue : ne recréer que ce que le serveur n'a pas reçu
          const saved = await entities[entity].filter({ patient_id: patientId, import_ref: { $in: batch.map((r) => r.import_ref) } }, undefined, batch.length);
          const there = new Set(saved.map((r) => r.import_ref));
          written.push(...saved.filter((r) => pending.some((p) => p.import_ref === r.import_ref)));
          pending = batch.filter((r) => !there.has(r.import_ref));
          return pending.length ? null : [];
        },
      );
      written.push(...(Array.isArray(created) ? created : []));
    }
    return { fresh, written };
  }

  async function writePatient(patient, decision) {
    const problems = [];
    let existing = null;
    const unfinished = async () => (await entities.Patient.filter({ import_ref: `${patient.ref}${UNFINISHED}` }, undefined, 1))[0];
    let patientId = targets.get(patient.ref) || decision.matchId;
    // Création sans réponse la fois précédente : le dossier existe peut-être
    if (!patientId && decision.retried) patientId = (await retry(unfinished))?.id;
    if (patientId) existing = await retry(() => entities.Patient.get(patientId));
    else {
      const created = await retry(
        () => entities.Patient.create({ ...patientRecord(patient, decision.birthDate), import_ref: `${patient.ref}${UNFINISHED}` }),
        unfinished,
      );
      patientId = created.id;
      result.created.push(patient.ref);
    }
    targets.set(patient.ref, patientId);
    result.started[patient.ref] = patientId;

    const read = async (entity) => (existing ? retry(() => entities[entity].filter({ patient_id: patientId }, '-created_date', 5000)) : []);
    const prepare = (list, more = {}) => list.map(({ ref, ...record }) => compact({ ...record, ...more, patient_id: patientId, import_ref: `${patient.ref}.${ref}` }));

    let updates = {};
    let differences = [];
    if (existing) ({ updates, differences } = completion(existing, patient));
    const documents = [...patient.documents];
    if (differences.length) {
      result.differences += differences.length;
      documents.push({
        ref: hash(`differences|${differences.join('|')}`), title: "Informations de l'ancien logiciel différentes de la fiche", document_type: 'autre', is_confidential: false,
        description: differences.join(' ; ').slice(0, 300),
        file: { name: 'informations-differentes.txt', text: lines(["Le dossier existait déjà et n'a pas été modifié. L'ancien logiciel indiquait aussi :", ...differences]) },
      });
    }

    // Allergies et traitements d'abord : si tout s'arrête ici, l'essentiel pour la sécurité est là
    if (Object.keys(updates).length) await retry(() => entities.Patient.update(patientId, updates));
    if (existing ? updates.medicaments_actuels : patient.medications.length) result.written.medications += patient.medications.length;
    // Le compte qui tient le dossier, recopié pour les règles de lecture du serveur
    const holder = { dossier_medecin: existing?.created_by || user.email };
    const problemsAndAllergies = [...patient.allergies, ...patient.history];
    if (problemsAndAllergies.length) {
      const history = await writeAll('MedicalHistory', prepare(problemsAndAllergies, holder), { patientId, known: await read('MedicalHistory') });
      history.fresh.forEach((r) => { result.written[r.type === 'allergie' ? 'allergies' : 'history'] += 1; });
    }
    if (patient.identity.allergiesText && (!existing || updates.allergies)) result.written.allergies += 1;

    const simple = async (entity, list, name, more) => {
      if (!list.length) return { written: [] };
      const known = await read(entity);
      const outcome = await writeAll(entity, prepare(list, more), { patientId, known });
      result.written[name] += outcome.fresh.length;
      return { known, ...outcome };
    };
    await simple('Vaccination', patient.vaccinations, 'vaccinations');
    const contacts = await simple('Consultation', patient.consultations, 'consultations', { medecin_email: user.email, statut: 'Completee' });
    const consultationIds = new Map([...(contacts.known || []), ...contacts.written].map((r) => [r.import_ref, r.id]));
    await simple('VitalSigns', patient.vitals.map(({ consultation, ...vitals }) => ({ ...vitals, consultation_id: consultationIds.get(`${patient.ref}.${consultation}`) })), 'vitals');
    if (patient.labs.length) {
      const { fresh, completed, unchanged } = sortLabs(await read('LabResult'), prepare(patient.labs, origin && { ...origin, received_date: new Date().toISOString(), read_at: null }), Boolean(origin));
      // La suite des résultats est à lire, même si le début l'a déjà été
      for (const { report, lab: { patient_id: _, import_ref: __, ...lab } } of completed) await retry(() => entities.LabResult.update(report.id, { ...lab, read_by: null, read_at: null }));
      const written = await writeAll('LabResult', fresh, { patientId, known: [] });
      result.unchanged += unchanged;
      result.written.labs += written.fresh.length + completed.length;
    }

    if (documents.length) {
      const known = await read('PatientDocument');
      const have = new Set(known.map((r) => r.import_ref));
      const wanted = documents.filter((d) => !have.has(`${patient.ref}.${d.ref}`));
      result.unchanged += documents.length - wanted.length;
      for (const batch of chunks(wanted, DOCUMENT_BULK)) {
        const records = [];
        for (const { file, ...record } of batch) {
          try {
            let content;
            try { content = toFile(file); } catch { throw new Error('la pièce jointe est abîmée dans le fichier'); }
            const uri = await retry(() => api.upload(content));
            records.push({ ...record, file_name: file.name, file_uri: uri, file_type: content.type, file_size: content.size, medecin_email: user.email, source: origin?.source === 'ehealthbox' ? 'ehealthbox' : record.document_type === 'resultat_labo' ? 'labo' : 'autre' });
          } catch (error) {
            const status = error?.status ?? error?.response?.status;
            if (status === 401 || status === 403) throw error;
            problems.push(`${record.title} : ${explain(error)}`);
          }
        }
        const { fresh } = await writeAll('PatientDocument', prepare(records), { patientId, known: [], size: DOCUMENT_BULK });
        result.written.documents += fresh.length;
      }
    }

    // La clé définitive en dernier : elle dit que tout est écrit
    if (problems.length) damaged.add(patient.ref);
    parts.set(patient.ref, (parts.get(patient.ref) || 0) + 1);
    const complete = !damaged.has(patient.ref) && parts.get(patient.ref) >= (decision.parts || 1);
    const reference = complete ? patient.ref : `${patient.ref}${UNFINISHED}`;
    const current = existing ? existing.import_ref : `${patient.ref}${UNFINISHED}`;
    // Un dossier déjà rattaché à une autre reprise garde sa première clé. Un fichier reçu n'est pas une reprise :
    // marquer le dossier « déjà repris » ferait sauter ce patient le jour où l'ancien logiciel est repris.
    if (current !== reference && (current ? current.startsWith(patient.ref) : !origin)) await retry(() => entities.Patient.update(patientId, { import_ref: reference }));
    return { patientId, isNew: !existing, problems, complete };
  }

  const fullName = ({ identity }) => [identity.family, ...identity.given].filter(Boolean).join(' ') || 'Sans nom';

  async function handle(patient, decision) {
    const again = targets.has(patient.ref);
    if (!decision.retried) patient.ignored.forEach((entry) => addIgnored(result.ignored, entry.label, entry.reason, entry.count));
    const who = { ref: patient.ref, name: fullName(patient), birthDate: decision.birthDate || patient.identity.birthDate };
    try {
      const { patientId, isNew, problems, complete } = await writePatient(patient, decision);
      failuresInARow = 0;
      if (!isNew && !again && !decision.ours) result.completed.push(patient.ref);
      if (complete) result.finished.push(patient.ref);
      if (problems.length) result.failed.push({ ...who, patientId, partial: true, message: problems.join(' ; ') });
      if (patient.warnings.length) result.review.push({ ...who, patientId, warnings: patient.warnings });
      trace(patient, patientId, isNew);
    } catch (error) {
      failuresInARow += 1;
      damaged.add(patient.ref);
      const patientId = targets.get(patient.ref);
      if (patientId) trace(patient, patientId, decision.action === 'create');
      result.failed.push({ ...who, patientId, partial: Boolean(patientId), message: explain(error) });
      const status = error?.status ?? error?.response?.status;
      if (status === 401 || failuresInARow >= GIVE_UP_AFTER) result.fatal ||= explain(error);
    }
    if (audits.length >= AUDIT_BATCH) await flushAudits();
  }

  const slots = new Set();
  const seen = new Set();
  const publish = () => onProgress?.({ ...result });
  try {
    for await (const patient of patients || readPatients(sources, report, { today })) {
      const decision = plan.get(patient.ref);
      if (decision && !result.fatal) {
        while (slots.size >= WORKERS) await Promise.race(slots);
        if (signal?.aborted || result.fatal) break;
        const lock = decision.matchId || patient.ref;
        const task = (running.get(lock) || Promise.resolve()).then(() => handle(patient, decision)).then(() => {
          slots.delete(task);
          if (!seen.has(patient.ref)) { seen.add(patient.ref); result.done += 1; }
          publish();
        });
        running.set(lock, task);
        slots.add(task);
      }
      if (signal?.aborted || result.fatal) break;
    }
  } finally {
    // Les dossiers commencés sont toujours menés à leur terme
    await Promise.all(slots);
    await flushAudits();
  }
  result.stopped = Boolean(signal?.aborted);
  result.problems = report.problems.filter((problem) => !problem.minor);
  publish();
  return result;
}

/** Ce qu'il reste à faire après un arrêt ou des échecs. Les dossiers commencés sont repris, pas recréés. */
export function remainingPlan(plan, result) {
  const finished = new Set(result.finished);
  const failed = new Set(result.failed.map((failure) => failure.ref));
  return new Map([...plan].filter(([ref]) => !finished.has(ref)).map(([ref, decision]) => {
    const patientId = result.started[ref];
    if (!patientId && !failed.has(ref)) return [ref, decision];
    // Déjà compté une première fois ; `ours` : le dossier a été créé par cette reprise
    const again = { ...decision, retried: true, ours: decision.ours || decision.action === 'create' };
    return [ref, patientId ? { ...again, matchId: patientId, action: 'complete' } : again];
  }));
}

/** Bilan d'une reprise faite en plusieurs fois. Les échecs réessayés ne comptent plus. */
export function mergeResults(previous, next) {
  if (!previous) return next;
  const ignored = previous.ignored.map((entry) => ({ ...entry }));
  next.ignored.forEach((entry) => addIgnored(ignored, entry.label, entry.reason, entry.count));
  const kept = previous.review.filter((entry) => !next.review.some((other) => other.ref === entry.ref));
  // Un échec pas encore réessayé reste un échec
  const treated = new Set([...next.finished, ...next.failed.map((failure) => failure.ref)]);
  return {
    ...next,
    total: previous.total,
    done: previous.finished.length + next.done,
    ...Object.fromEntries(['created', 'completed', 'finished'].map((name) => [name, [...new Set([...previous[name], ...next[name]])]])),
    failed: [...previous.failed.filter((failure) => !treated.has(failure.ref)), ...next.failed],
    started: { ...previous.started, ...next.started },
    review: [...kept, ...next.review],
    ignored,
    written: Object.fromEntries(Object.entries(next.written).map(([name, count]) => [name, count + previous.written[name]])),
    unchanged: previous.unchanged + next.unchanged,
    differences: previous.differences + next.differences,
  };
}
