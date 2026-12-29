/**
 * Dossier partagé entre les médecins d'un cabinet, côté navigateur.
 *
 * Les règles du serveur décident de qui voit quoi, en comparant le `cabinet_id` de la
 * fiche à celui de l'utilisateur. Ici, chaque fiche créée le reçoit automatiquement :
 * aucun écran n'a à y penser, et aucun ne peut l'oublier.
 *  - identifiant d'un cabinet : ses médecins y ont accès ;
 *  - identifiant d'un médecin, ou valeur absente (anciennes fiches) : à lui seul. Il est
 *    rattaché quand il rejoint un cabinet, sauf si le patient refuse le partage ;
 *  - valeur vide ('') sur la fiche du patient : il refuse le partage. Ses autres fiches portent
 *    alors l'identifiant du médecin qui le garde.
 *
 * Même liste que base44/shared/practice.ts ; tests/unit/practice.test.js le vérifie.
 */
import { isDoctorAccount } from './staff.js';

export const PATIENT_ENTITIES = [
  'Allergy', 'MedicalHistory', 'Vaccination', 'VitalSigns', 'GrowthMeasurement', 'LabResult', 'Screening',
  'Prescription', 'PrescriptionReminder', 'PrescriptionRenewalRequest', 'EPrescription', 'ChapterIVRequest',
  'Consultation', 'MedicalReport', 'MedexCertificate', 'Annexe82', 'GeneratedReport', 'FollowUpReport',
  'Document', 'PatientDocument', 'Sumehr', 'TimelineEvent',
  'FollowUpTask', 'PatientReminder', 'DMG', 'Assurabilite',
  'CareGoal', 'TherapeuticGoal', 'TreatmentPlan', 'TreatmentProgress', 'PatientPathwayEnrollment', 'FamilyLink',
  'VisitQuestionnaire', 'PatientChat', 'PatientChatMessage', 'CareTrajectory', 'NursingOrder', 'NursingCare', 'Pregnancy',
];
export const TEAM_ENTITIES = ['RendezVous', 'CalendarSlot', 'GardeService', 'ChatMessage', 'Letter', 'Stock', 'StockMovement', 'StockOrder', 'ReportTemplate', 'PracticeRoom'];
/** Factures et demandes des patients : lues par leur auteur et par l'administrateur de son cabinet, jamais par les collègues. */
export const OFFICE_ENTITIES = [
  'Invoice', 'InvoiceLine', 'InvoiceBatch', 'CreditNote', 'Payment', 'PaymentReminder', 'RecurringInvoice', 'TiersPayantFacture', 'TiersPayantLot',
  'PatientRightsRequest',
];
const AGENDA = new Set(['RendezVous', 'CalendarSlot']);
/** Un médecin n'écrit ces fiches qu'en son nom ; le serveur le vérifie. Celles du secrétariat passent par la fonction « secretariat ». */
const IN_DOCTORS_NAME = new Set(['Invoice', 'InvoiceLine', 'InvoiceBatch', 'Payment']);

const PATIENT_BOUND = new Set(PATIENT_ENTITIES);
const PRACTICE_BOUND = new Set([...TEAM_ENTITIES, ...OFFICE_ENTITIES, 'Patient']);
/** Une facture suit le choix du patient : s'il refuse le partage, seul son auteur la lit. Pas une demande RGPD : le cabinet doit y répondre. */
const FOLLOWS_PATIENT = new Set([...PATIENT_ENTITIES, ...OFFICE_ENTITIES].filter((name) => name !== 'PatientRightsRequest'));
/** Juste assez pour une série de fiches créées d'un coup : un refus noté sur un autre appareil compte aussitôt. */
const PATIENT_TTL = 3_000;
/** Une page restée ouverte apprend l'entrée ou le départ du cabinet en une minute. */
const SESSION_TTL = 60_000;
/** Durée d'une reprise de dossiers : chaque numéro n'est vérifié qu'une fois. */
const REFUSAL_TTL = 10 * 60_000;

/** La personne travaille-t-elle dans un cabinet dont les dossiers sont partagés ? */
export const isMember = (user) => !!user?.cabinet_id && user.cabinet_membre === 'oui';

/**
 * Un compte de secrétariat ou de soins infirmiers n'ouvre rien tant que l'administrateur ne l'a pas mis dans un cabinet :
 * c'est aussi l'état d'un compte que quelqu'un se serait créé tout seul.
 */
export const isWaitingForPractice = (user) => !!user && !isDoctorAccount(user) && !isMember(user);

/** Le patient a-t-il refusé que son dossier soit partagé ? */
export const isPrivatePatient = (patient) => patient?.cabinet_id === '';

/** Médecin qui garde seul un dossier que le patient ne veut pas partager. */
export const keeperOf = (patient) => patient.partage_medecin_id || patient.created_by_id || '';

/** `cabinet_id` d'une nouvelle fiche. Le choix du patient l'emporte. */
export const practiceStamp = (user, patient) => {
  if (patient?.cabinet_id === '') {
    // Dossier non partagé : la fiche revient au médecin qui le garde, si l'auteur a le droit de la lui confier.
    const holder = keeperOf(patient);
    return { cabinet_id: holder === user?.id ? holder : '' };
  }
  if (!isMember(user)) return { cabinet_id: user?.id || '' };
  const elsewhere = patient?.cabinet_id && ![user.cabinet_id, user.id].includes(patient.cabinet_id);
  return { cabinet_id: elsewhere ? '' : user.cabinet_id };
};

/**
 * `cabinet_id` d'un lien entre deux patients : il suit le plus fermé des deux dossiers, pour ne pas
 * trahir auprès des collègues celui qui refuse le partage. Vide si aucun médecin ne suit les deux.
 */
export const familyHome = (one, other) => {
  const [first, second] = [one, other].map((patient) => patient.cabinet_id || keeperOf(patient));
  if (first === second) return first;
  if (!one.cabinet_id === !other.cabinet_id) return '';
  return one.cabinet_id ? second : first;
};

/** Une consultation terminée ne se corrige que par son auteur, tant qu'il suit encore ce dossier. */
export const canCorrect = (user, record) => !!user
  && (record.created_by_id === user.id || record.created_by === user.email)
  && [user.cabinet_id ?? null, user.id, ''].includes(record.cabinet_id ?? null);

const digits = (value) => String(value || '').replace(/\D/g, '');

/** Ajoute le cabinet à toutes les créations faites avec ce client. */
export function sharePracticeRecords(client) {
  const { auth, entities } = client;
  const readMe = auth.me.bind(auth);
  let session = null;
  let sessionAt = 0;
  const patients = new Map();

  // Chaque lecture du compte rafraîchit le cabinet : un départ ou une arrivée compte aussitôt.
  auth.me = async () => {
    const user = await readMe();
    session = user;
    sessionAt = Date.now();
    return user;
  };

  // La promesse est gardée, pas son résultat : cent fiches créées ensemble ne font qu'une lecture.
  const patientOf = (id) => {
    const known = patients.get(id);
    if (known && Date.now() - known.at < PATIENT_TTL) return known.patient;
    // Illisible par cet utilisateur : la fiche reste à lui seul.
    const patient = entities.Patient.filter({ id }, undefined, 1, 0, ['id', 'cabinet_id', 'created_by_id', 'partage_medecin_id', 'fusionne_dans'])
      .then(([found = { cabinet_id: '' }]) => found);
    patients.set(id, { patient, at: Date.now() });
    // Une lecture ratée ne doit pas rester en mémoire.
    patient.catch(() => { if (patients.get(id)?.patient === patient) patients.delete(id); });
    return patient;
  };

  /** Numéros nationaux de patients qui refusent le partage : vrai, faux, ou inconnu. */
  const refusals = new Map();
  client.checkSharingRefusals = async (numbers) => {
    const unknown = [...new Set(numbers.map(digits))].filter((n) => n && !(Date.now() - refusals.get(n)?.at < REFUSAL_TTL));
    for (let i = 0; i < unknown.length; i += 500) {
      const batch = unknown.slice(i, i + 500);
      const { data } = await client.functions.invoke('patientLookup', { action: 'sharing_refusals', numbers: batch });
      batch.forEach((n) => refusals.set(n, { refused: data.refused.includes(n), at: Date.now() }));
    }
  };

  /**
   * Un collègue peut suivre un patient qui a refusé le partage : le nouveau dossier ne doit
   * pas être partagé non plus. Sans réponse du serveur, il reste à son auteur.
   */
  const patientStamp = async (user, patient) => {
    const number = digits((patient.identifier || []).find((i) => /ssin/i.test(i?.system || ''))?.value);
    if (!isMember(user) || !number) return practiceStamp(user);
    try {
      await client.checkSharingRefusals([number]);
    } catch {
      return { cabinet_id: user.id };
    }
    return refusals.get(number)?.refused ? { cabinet_id: '', partage_medecin_id: user.id } : practiceStamp(user);
  };

  const stamp = async (name, record) => {
    // Un refus déjà noté ne s'efface pas, même en restaurant une sauvegarde.
    if (record?.cabinet_id === '' && !TEAM_ENTITIES.includes(name)) return record;
    const user = session && Date.now() - sessionAt < SESSION_TTL ? session : await auth.me();
    // Une sauvegarde restaurée rend chaque fiche à son cabinet. Le serveur refuse celles d'un autre cabinet.
    if (user?.role === 'admin' && record?.cabinet_id) return record;
    // Hors d'un cabinet, un rendez-vous suit la personne à qui il est donné.
    if (AGENDA.has(name) && !isMember(user)) return { ...record, cabinet_id: '', ...(name === 'RendezVous' && !record.medecin_assigne && { medecin_assigne: user.email }) };
    if (name === 'Patient') return { ...record, ...(await patientStamp(user, record)) };
    // Un assistant atteste aussi au nom de son maître de stage, qui l'y autorise ; la règle du serveur le revérifie.
    const isForSupervisor = user?.maitre_stage_lien === 'oui' && !!user.maitre_stage_id && record?.medecin_id === user.maitre_stage_id;
    const author = IN_DOCTORS_NAME.has(name) && !isForSupervisor ? { medecin_id: user?.id } : {};
    const found = FOLLOWS_PATIENT.has(name) && record?.patient_id ? await patientOf(record.patient_id) : null;
    // Réuni avec un autre dossier pendant que cet écran restait ouvert : la fiche va dans le dossier gardé.
    if (found?.fusionne_dans) return stamp(name, { ...record, patient_id: found.fusionne_dans });
    // Un médecin seul n'a pas de partage à vérifier.
    const patient = isMember(user) ? found : null;
    if (patient && record.related_patient_id) return { ...record, cabinet_id: familyHome(patient, await patientOf(record.related_patient_id)) };
    return { ...record, ...author, ...practiceStamp(user, patient) };
  };

  client.entities = new Proxy(entities, {
    get(target, name) {
      const entity = target[name];
      if (!PATIENT_BOUND.has(name) && !PRACTICE_BOUND.has(name)) return entity;
      return {
        ...entity,
        create: async (record) => entity.create(await stamp(name, record)),
        bulkCreate: async (records) => entity.bulkCreate(await Promise.all(records.map((r) => stamp(name, r)))),
        // Une fiche médicale ne change jamais de patient ; le champ est aussi verrouillé côté serveur.
        ...(PATIENT_BOUND.has(name) && { update: (id, { patient_id: _, related_patient_id: __, ...values }) => entity.update(id, values) }),
      };
    },
  });

  /** À appeler quand le partage d'un patient change. */
  client.forgetPatientSharing = (id) => patients.delete(id);
  return client;
}
