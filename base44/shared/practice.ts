/**
 * Dossier partagé entre les médecins d'un même cabinet.
 *
 * Chaque fiche porte `cabinet_id` ; les règles d'accès le comparent à celui de l'utilisateur.
 *  - identifiant d'un cabinet : ses médecins y ont accès ;
 *  - identifiant d'un médecin, ou valeur absente (anciennes fiches) : à lui seul. Il est
 *    rattaché quand il rejoint un cabinet, sauf si le patient refuse le partage ;
 *  - valeur vide ('') sur la fiche du patient : il refuse le partage. Ses autres fiches portent
 *    alors l'identifiant du médecin qui le garde.
 *
 * `cabinet_id` et `cabinet_membre` d'un utilisateur ne s'écrivent que d'ici ou par
 * l'administrateur : pouvoir choisir son cabinet donnerait accès à tous ses dossiers.
 *
 * La même liste existe dans src/lib/practice.js ; un essai vérifie qu'elles concordent.
 */
export const PATIENT_ENTITIES = [
  'Allergy', 'MedicalHistory', 'Vaccination', 'VitalSigns', 'GrowthMeasurement', 'LabResult', 'Screening',
  'Prescription', 'PrescriptionReminder', 'PrescriptionRenewalRequest', 'EPrescription', 'ChapterIVRequest',
  'Consultation', 'MedicalReport', 'MedexCertificate', 'Annexe82', 'GeneratedReport', 'FollowUpReport',
  'Document', 'PatientDocument', 'Sumehr', 'TimelineEvent',
  'FollowUpTask', 'PatientReminder', 'DMG', 'Assurabilite',
  'CareGoal', 'TherapeuticGoal', 'TreatmentPlan', 'TreatmentProgress', 'PatientPathwayEnrollment', 'FamilyLink',
  'VisitQuestionnaire', 'PatientChat', 'PatientChatMessage', 'CareTrajectory', 'NursingOrder', 'NursingCare', 'Pregnancy',
];

/** Fiches qui suivent leur patient. Un lien de parenté en a deux : voir `familyHome`. */
export const PATIENT_RECORDS = PATIENT_ENTITIES.filter((name) => name !== 'FamilyLink');

/** L'agenda, les gardes, le chat et le stock appartiennent au cabinet, quel que soit le choix du patient pour son dossier. */
export const TEAM_ENTITIES = ['RendezVous', 'CalendarSlot', 'GardeService', 'ChatMessage', 'Letter', 'Stock', 'StockMovement', 'StockOrder', 'ReportTemplate', 'PracticeRoom'];
/** Factures et demandes des patients : lues par leur auteur et par l'administrateur de son cabinet, jamais par les collègues. */
export const OFFICE_ENTITIES = [
  'Invoice', 'InvoiceLine', 'InvoiceBatch', 'CreditNote', 'Payment', 'PaymentReminder', 'RecurringInvoice', 'TiersPayantFacture', 'TiersPayantLot',
  'PatientRightsRequest',
];

/** Celles qui ne désignent aucun patient, et ses demandes RGPD : le cabinet doit y répondre dans le délai, même s'il refuse le partage. */
const ALWAYS_IN_PRACTICE = ['InvoiceLine', 'InvoiceBatch', 'TiersPayantLot', 'PatientRightsRequest'];
/** Tout ce qui suit le choix du patient : son dossier, et les factures à son nom. */
export const FOLLOWING_PATIENT = [...PATIENT_RECORDS, ...OFFICE_ENTITIES.filter((name) => !ALWAYS_IN_PRACTICE.includes(name))];

/** À augmenter quand une liste ci-dessus grandit : chaque cabinet rattache alors ses anciennes fiches. */
export const ATTACH_VERSION = 2;

/**
 * Avant ce jour, une fiche pouvait être encodée au nom d'un médecin d'un autre cabinet. Depuis, une telle
 * fiche est refusée ou fausse : elle n'entre pas dans un dossier.
 */
export const SEPARATED_SINCE = '2026-12-27T00:00:00.000Z';

/**
 * Champs qui désignent une personne et lui ouvrent la fiche, tant que celle-ci est dans son cabinet.
 * Une fiche encodée par un autre (secrétariat, administrateur, réservation en ligne) la suit aussi.
 */
export const NAMED_FIELDS: Record<string, string[]> = {
  Allergy: ['dossier_medecin'], MedicalHistory: ['dossier_medecin'],
  Prescription: ['medecin_email', 'dossier_medecin'], EPrescription: ['medecin_email', 'dossier_medecin'],
  LabResult: ['prescriber_email'], ChapterIVRequest: ['prescriber_email'], Annexe82: ['medecin_prescripteur'],
  PrescriptionRenewalRequest: ['requested_by'], Sumehr: ['author_email'], FollowUpTask: ['assigned_to'],
  RendezVous: ['medecin_assigne'],
  ...Object.fromEntries([
    'GrowthMeasurement', 'PrescriptionReminder', 'MedicalReport', 'MedexCertificate', 'GeneratedReport', 'FollowUpReport',
    'PatientDocument', 'PatientReminder', 'TherapeuticGoal', 'TreatmentPlan', 'TreatmentProgress', 'PatientPathwayEnrollment',
    'CalendarSlot', 'GardeService', 'ReportTemplate',
  ].map((name) => [name, ['medecin_email']])),
};

/**
 * Ordre du rattachement : la fiche du patient en dernier. Un collègue ne doit jamais
 * voir un patient dont les allergies ne sont pas encore partagées.
 */
export const ATTACH_ORDER = [...TEAM_ENTITIES, ...OFFICE_ENTITIES, ...PATIENT_RECORDS, 'Patient'];

type User = { id?: string; email?: string; role?: string; cabinet_id?: string; cabinet_membre?: string } | null;

export const isMember = (user: User): boolean => !!user?.cabinet_id && user.cabinet_membre === 'oui';

/** Médecin qui garde seul un dossier que le patient ne veut pas partager. */
export const keeperOf = (patient: { created_by_id?: string; partage_medecin_id?: string }): string =>
  patient.partage_medecin_id || patient.created_by_id || '';

type Shared = { cabinet_id?: string | null; created_by_id?: string; created_by?: string; partage_medecin_id?: string; fusionne_dans?: string };

/** Sans les dossiers archivés après leur réunion avec un autre (shared/patientMerge.ts). */
export const NOT_MERGED = { fusionne_dans: { $in: [null, ''] } };

/**
 * `cabinet_id` d'un lien entre deux patients : il suit le plus fermé des deux dossiers, pour ne pas
 * trahir auprès des collègues celui qui refuse le partage. Vide si aucun médecin ne suit les deux.
 */
export const familyHome = (one: Shared, other: Shared): string => {
  const [first, second] = [one, other].map((patient) => patient.cabinet_id || keeperOf(patient));
  if (first === second) return first;
  if (!one.cabinet_id === !other.cabinet_id) return '';
  return one.cabinet_id ? second : first;
};

/** Peut-elle ouvrir cette fiche ? Un rappel ne dit jamais plus que ce que la personne a le droit de lire. */
export const canOpenRecord = (user: User, record: Shared): boolean =>
  // Hors de tout cabinet : à son auteur seul, même si elle désigne un autre médecin.
  (record.cabinet_id === '' && (record.created_by_id === user?.id || record.created_by === user?.email))
  || (record.cabinet_id ?? null) === null || record.cabinet_id === user?.id
  || (isMember(user) && record.cabinet_id === user!.cabinet_id);

/** Même règle que la lecture de la fiche Patient. */
export const canOpenPatient = (user: User, patient: Shared): boolean =>
  patient.created_by_id === user?.id || patient.created_by === user?.email
  || (patient.cabinet_id ? canOpenRecord(user, patient) : patient.cabinet_id === '' && patient.partage_medecin_id === user?.id);

/** Suit-elle encore ce dossier ? Qui a quitté le cabinet relit ce qu'il a écrit, mais n'y ajoute rien. Rien ne s'ajoute à un dossier réuni avec un autre. */
export const canWritePatient = (user: User, patient: Shared): boolean =>
  canOpenPatient(user, patient) && !patient.fusionne_dans && (!patient.cabinet_id || canOpenRecord(user, patient));

/** `cabinet_id` d'une nouvelle fiche. Le choix du patient l'emporte. */
export const practiceStamp = (user: User, patient?: { cabinet_id?: string | null; created_by_id?: string; partage_medecin_id?: string } | null): { cabinet_id: string } => {
  if (patient?.cabinet_id === '') {
    // Dossier non partagé : la fiche revient au médecin qui le garde, si l'auteur a le droit de la lui confier.
    const holder = keeperOf(patient);
    return { cabinet_id: holder === user?.id ? holder : '' };
  }
  if (!isMember(user)) return { cabinet_id: user?.id || '' };
  const elsewhere = patient?.cabinet_id && ![user!.cabinet_id, user!.id].includes(patient.cabinet_id);
  return { cabinet_id: elsewhere ? '' : user!.cabinet_id! };
};

/** L'agenda de ce médecin, sans ce qu'un autre cabinet aurait écrit à son nom. */
export const inAgendaOf = (doctor: User) => ({
  cabinet_id: { $in: [null, '', ...(doctor?.id ? [doctor.id] : []), ...(isMember(doctor) ? [doctor!.cabinet_id] : [])] },
});
