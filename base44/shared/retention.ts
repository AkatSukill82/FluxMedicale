import { brusselsDate } from './brussels.ts';
import { isDoctor } from './auth.ts';
import { notifyPerson } from './notify.ts';
import { isMember, keeperOf, NOT_MERGED, OFFICE_ENTITIES, PATIENT_ENTITIES } from './practice.ts';
import { batches, findAll } from './records.ts';

/**
 * Fin de conservation d'un dossier : au moins 30 ans et au plus 50 ans après le dernier contact (loi du
 * 22 avril 2019, art. 35). Rien ne s'efface tout seul : un médecin qui tient le dossier le décide.
 *
 * Une facture compte comme un contact. Une facture de moins de 10 ans, que le fisc peut encore demander, bloque
 * donc l'effacement, sans règle à part.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export const MIN_YEARS = 30;
export const MAX_YEARS = 50;
/** Les traces d'accès de moins de 10 ans restent, sans texte : elles servent de preuve en cas de plainte. */
export const KEEP_TRACES_YEARS = 10;

/** Fiches qui portent `patient_id`, en plus de celles du dossier et de la facturation. */
const OTHERS = [
  'RendezVous', 'ClinicalCalculator', 'ClinicalNote', 'ClinicalRecommendation', 'ConsultationNote', 'MessageThread', 'MyCareNetTransaction',
  'Notification', 'PatientCommunication', 'PatientMessage', 'PatientPortalAccess', 'SecureDocument', 'SignatureRequest', 'TeleconsultationSession', 'TriageAssessment',
  'EHealthBoxMessage', 'PatientMerge', 'PatientOnboarding',
];
const LINKS: Record<string, string[]> = {
  FamilyLink: ['patient_id', 'related_patient_id'], EHealthBoxMessage: ['assigned_to_patient_id'], PatientMerge: ['existing_patient_id'], PatientOnboarding: ['created_patient_id'],
};
/** Sans patient : elles suivent la fiche dont elles dépendent, et partent avant elle. */
export const CHILDREN: Record<string, { entity: string; field: string }> = {
  Invoice: { entity: 'InvoiceLine', field: 'invoice_id' }, MessageThread: { entity: 'InternalMessage', field: 'thread_id' },
  TeleconsultationSession: { entity: 'TeleconsultationMessage', field: 'session_id' },
};
/** Tout ce qui s'efface avec un patient, sa fiche exceptée. Un essai compare cette liste aux schémas. */
export const ERASED = [...PATIENT_ENTITIES, ...OFFICE_ENTITIES.filter((name) => !['InvoiceLine', 'InvoiceBatch', 'TiersPayantLot'].includes(name)), ...OTHERS];
export const linksOf = (entity: string): string[] => LINKS[entity] || ['patient_id'];

/** Écrites sans que le patient soit soigné : elles ne repoussent pas la fin du délai. */
const NOT_A_CONTACT = ['Notification', 'FamilyLink', 'PatientRightsRequest', 'PatientReminder', 'PaymentReminder', 'FollowUpTask', 'PatientMerge', 'NursingOrder'];
const CONTACTS = ERASED.filter((name) => !NOT_A_CONTACT.includes(name));
/** Date du soin d'une fiche reprise d'un autre logiciel. Ailleurs, la date d'encodage dans FluxMed suffit. */
const CARE_DATES: Record<string, string[]> = {
  Consultation: ['date_consultation'], LabResult: ['sample_date', 'result_date'], Vaccination: ['vaccination_date'], VitalSigns: ['measured_at'], PatientDocument: ['document_date'],
  NursingCare: ['fait_le'], Prescription: ['date_prescription'], EPrescription: ['date_prescription'], RendezVous: ['date'], Invoice: ['invoice_date'],
};
/** Un antécédent repris dit quand une maladie a commencé, pas quand le patient est venu. */
const NO_CARE_DATE = ['MedicalHistory'];

export const yearsBefore = (day: string, years: number): string => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;

/** Jour plausible, entre la naissance et aujourd'hui ; '' s'il est douteux. */
function soundDay(value: unknown, birth: string, today: string): string {
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value)) ? value.slice(0, 10) : '';
  return day && day >= '1900-01-01' && day >= birth && day <= today ? day : '';
}

type Found = { entity: string; record: Row };

/** Jour où cette fiche a été encodée dans FluxMed. */
const written = (record: Row, today: string): string => soundDay(record.created_date, '', today) || today;

/**
 * Jours de contact, d'après la fiche du patient et ses autres fiches. Une date absente, future ou d'avant la
 * naissance est remplacée par le jour de l'encodage, plus récent : elle ne raccourcit jamais le délai.
 */
function contactDays(patient: Row, records: Found[], today: string): string[] {
  const birth = soundDay(patient.birthDate, '', today);
  const days = records.flatMap(({ entity, record }) => {
    const cares = (CARE_DATES[entity] || []).map((field) => record[field]).filter((value) => value !== undefined && value !== null && value !== '');
    const sound = cares.map((value) => soundDay(value, birth, today));
    if (!record.import_ref) return [written(record, today), ...sound];
    if (NO_CARE_DATE.includes(entity)) return [];
    return cares.length && sound.every(Boolean) ? sound : [written(record, today), ...sound];
  });
  if (patient.last_contact_at) days.push(soundDay(patient.last_contact_at, birth, today) || written(patient, today));
  if (!patient.import_ref) days.push(written(patient, today));
  return days.filter(Boolean);
}

/**
 * Dernier contact. Sans aucun soin repris d'un autre logiciel : le jour où le dossier est arrivé dans FluxMed. La
 * fiche du patient se corrige à la main : seule, elle ne prouve pas que le dossier est ancien.
 */
export function lastContact(patient: Row, records: Found[], today = brusselsDate()): string {
  const isProven = records.some(({ entity, record }) => record.import_ref && !NO_CARE_DATE.includes(entity));
  return [...contactDays(patient, records, today), ...(isProven ? [] : [written(patient, today)])].sort().at(-1)!;
}

/** Qui tient ce dossier, et peut donc décider de sa fin. Celui qui a quitté le cabinet ne décide plus. */
export const holdsPatient = (user: Row, patient: Row): boolean => isDoctor(user) && (patient.cabinet_id
  ? patient.cabinet_id === user.id || (isMember(user) && patient.cabinet_id === user.cabinet_id)
  : keeperOf(patient) === user.id || (!keeperOf(patient) && patient.created_by === user.email));

const FIELDS = ['patient_id', 'created_date', 'import_ref'];

/** Dernier contact d'un seul patient, relu en entier juste avant d'effacer. `ids` : son dossier et ses doubles archivés. */
export async function lastContactOf(db: Row, patient: Row, ids: string[] = [patient.id]): Promise<string> {
  const records: Found[] = [];
  for (const names of batches(CONTACTS, 8)) {
    const found = await Promise.all(names.map((entity) => findAll(db[entity], { [linksOf(entity)[0]]: { $in: ids } })));
    names.forEach((entity, i) => found[i].forEach((record) => records.push({ entity, record })));
  }
  return lastContact(patient, records);
}

/** Une fiche de soin ajoutée depuis cet instant : le patient est revenu. */
export async function hasNewContact(db: Row, ids: string[], since: string): Promise<boolean> {
  for (const names of batches(CONTACTS, 8)) {
    const found = await Promise.all(names.map((entity) => db[entity].filter({ [linksOf(entity)[0]]: { $in: ids }, created_date: { $gt: since } }, 'created_date', 1)));
    if (found.some((rows) => rows.length)) return true;
  }
  return false;
}

/** Où l'app garde l'adresse d'un fichier. */
const FILE_FIELDS: [string, string][] = [['PatientDocument', 'file_uri'], ['SecureDocument', 'file_uri'], ['Document', 'file_uri'], ['Document', 'file_ref_pdf'], ['LabResult', 'pdf_url']];
/** Adresses que le dossier d'un autre patient utilise encore : elles ne sont pas à effacer. */
export async function usedElsewhere(db: Row, files: string[], patientIds: string[]): Promise<Set<string>> {
  const found = await Promise.all(FILE_FIELDS.map(async ([entity, field]) => (await db[entity].filter({ [field]: { $in: files }, patient_id: { $nin: patientIds } }, 'created_date', 500)).map((row: Row) => row[field])));
  return new Set(found.flat());
}

const PAGE = 200;

/**
 * Dossiers de plus de 30 ans parmi ceux que `query` trouve, à partir de `skip`. S'arrête à `deadline` : `next`
 * dit où reprendre, ou null si tout est lu. Une consultation récente écarte un patient sans lire le reste.
 */
export async function findOldRecords(db: Row, query: Row, { skip = 0, deadline = Infinity } = {}): Promise<{ found: { patient: Row; contact: string }[]; next: number | null }> {
  const today = brusselsDate();
  const oldest = yearsBefore(today, MIN_YEARS);
  const found: { patient: Row; contact: string }[] = [];
  const maybeOld = { $and: [query, NOT_MERGED, { $or: [{ import_ref: { $nin: [null, ''] } }, { created_date: { $lt: `${oldest}T23:59:59.999Z` } }] }] };
  for (;;) {
    const page: Row[] = await db.Patient.filter(maybeOld, 'created_date', PAGE, skip, [
      'id', 'name', 'birthDate', 'created_date', 'created_by', 'created_by_id', 'import_ref', 'last_contact_at', 'cabinet_id', 'partage_medecin_id',
    ]);
    let left = page.filter((patient) => !(soundDay(patient.last_contact_at, '', today) > oldest));
    if (left.length) {
      const recent = await db.Consultation.filter({ patient_id: { $in: left.map(({ id }) => id) }, date_consultation: { $gt: `${oldest}T23:59:59.999Z` } }, '-date_consultation', 5000, 0, ['patient_id']);
      const seen = new Set(recent.map((visit: Row) => visit.patient_id));
      left = left.filter(({ id }) => !seen.has(id));
    }
    const records = new Map<string, Found[]>(left.map(({ id }) => [id, []]));
    for (const names of batches(CONTACTS, 8)) {
      if (!left.length) break;
      await Promise.all(names.map(async (entity) => {
        const [link] = linksOf(entity);
        const rows: Row[] = [];
        for (let at = 0; ; at += 5000) {
          const part = await db[entity].filter({ [link]: { $in: left.map(({ id }) => id) } }, 'created_date', 5000, at, [...FIELDS, link, ...(CARE_DATES[entity] || [])]);
          rows.push(...part);
          if (part.length < 5000) break;
        }
        rows.forEach((record) => records.get(record[link])?.push({ entity, record }));
      }));
      left = left.filter((patient) => contactDays(patient, records.get(patient.id)!, today).every((day) => day <= oldest));
    }
    for (const patient of left) {
      const contact = lastContact(patient, records.get(patient.id)!, today);
      if (contact <= oldest) found.push({ patient, contact });
    }
    skip += page.length;
    if (page.length < PAGE) return { found, next: null };
    if (Date.now() > deadline) return { found, next: skip };
  }
}

/** Les dossiers que cette personne tient. */
export const heldBy = (user: Row): Row => ({ $or: [
  { cabinet_id: { $in: [user.id, ...(isMember(user) ? [user.cabinet_id] : [])] } },
  { $and: [{ cabinet_id: { $in: [null, ''] } }, { $or: [
    { partage_medecin_id: user.id }, { $and: [{ partage_medecin_id: { $in: [null, ''] } }, { $or: [{ created_by_id: user.id }, { created_by: user.email }] }] },
  ] }] },
] });

/**
 * Dix ans après, les dernières traces d'un dossier effacé s'effacent aussi. Le journal de l'effacement dit de
 * quels dossiers il s'agit ; il part en dernier, puisqu'il est le plus récent.
 */
export async function purgeTraces(db: Row): Promise<void> {
  const erased = [...new Set((await db.AuditLog.filter({ action: 'PATIENT_ERASED' }, 'timestamp', 1000)).map((entry: Row) => entry.target_id))];
  if (!erased.length) return;
  const old = { timestamp: { $lt: `${yearsBefore(brusselsDate(), KEEP_TRACES_YEARS)}T00:00:00.000Z` } };
  await db.DataAccessLog.deleteMany({ patient_id: { $in: erased }, ...old });
  await db.AuditLog.deleteMany({ target_id: { $in: erased }, ...old });
}

const MONTH = 30 * 24 * 3_600_000;
const WARN_MS = 10_000;

/**
 * Prévient les médecins, au plus une fois par mois, que des dossiers arrivent en fin de conservation. Un seul
 * cabinet, ou médecin seul, à chaque passage horaire : lire tous les dossiers d'un coup serait trop long.
 */
export async function warnOldRecords(db: Row): Promise<void> {
  const doctors: Row[] = (await db.User.list('email', 1000)).filter(isDoctor);
  const homes = new Map<string, Row[]>();
  for (const doctor of doctors) {
    const home = isMember(doctor) ? doctor.cabinet_id : doctor.id;
    homes.set(home, [...(homes.get(home) || []), doctor]);
  }
  const runs = new Map<string, Row>((await db.AutomationRun.filter({ name: { $in: [...homes.keys()].map((home) => `conservation:${home}`) } }, 'created_date', 1000)).map((run: Row) => [run.name, run]));
  const doneAt = (home: string): string => runs.get(`conservation:${home}`)?.last_success_at || '';
  const [home] = [...homes.keys()].filter((id) => !doneAt(id) || Date.now() - Date.parse(doneAt(id)) >= MONTH).sort((a, b) => doneAt(a).localeCompare(doneAt(b)));
  if (!home) return;
  const now = new Date().toISOString();
  const name = `conservation:${home}`;
  const run = runs.get(name) || await db.AutomationRun.create({ name, watched_since: now });
  const team = homes.get(home)!;
  const { found, next } = await findOldRecords(db, { $or: team.map(heldBy) }, { skip: run.suite || 0, deadline: Date.now() + WARN_MS });
  await db.AutomationRun.update(run.id, found.length || next === null ? { last_success_at: now, suite: 0 } : { suite: next });
  // Un dossier que le patient ne partage pas ne regarde que le médecin qui le garde.
  for (const doctor of team.filter((person) => found.some(({ patient }) => holdsPatient(person, patient)))) {
    await notifyPerson(db, doctor.email, {
      title: 'Des dossiers arrivent en fin de conservation', link: 'ProfilMedecin?onglet=cabinet&conservation=1',
      message: 'Plus de 30 ans sans contact avec le patient. La liste est dans Paramètres, sous « ⋯ ».',
    });
  }
}
