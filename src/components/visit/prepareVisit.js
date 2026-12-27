import { addDays, format, parseISO } from 'date-fns';
import { indexData } from '../analysis/criteria.js';
import { missingControls } from '../barometers/barometers.js';
import { getPatientDue } from '../facturation/invoiceRules.js';
import { patientStatus } from '../facturation/tarifs.js';
import { isAbnormal } from '../lab/labData.js';
import { buildEntries } from '../patients/record/entries.js';
import { normalizeText, parseDurationDays } from '../prescriptions/drugSafety.js';
import { renewableMedicines } from '../prescriptions/renewals.js';
import { dueScreenings, dueTasks, dueVaccines } from '../recalls/recalls.js';

/**
 * Visite préparée : tout ce qui attend un patient avant qu'il entre, trouvé dans son dossier. Fonctions pures.
 * L'app rassemble et compte ; elle ne conseille aucun traitement, et rien ne s'écrit sans le médecin.
 */
const iso = (date) => format(date, 'yyyy-MM-dd');
/** Un traitement qui finit dans le mois est coché d'avance. */
const SOON_DAYS = 30;

/** Fiches lues pour préparer une visite. `isOptional` : son absence n'empêche rien, le médecin n'a pas toujours ce droit. */
export const SOURCES = [
  ['Consultation', 'consultations', '-date_consultation'], ['Prescription', 'ordonnances', '-date_prescription'], ['LabResult', 'labo', '-sample_date'],
  ['Document', 'documents', '-created_date'], ['PatientDocument', 'fichiers ajoutés', '-document_date'], ['VisitQuestionnaire', 'questionnaires', '-submitted_at'],
  ['FollowUpTask', 'tâches', 'due_date'], ['Vaccination', 'vaccins', '-vaccination_date'], ['Screening', 'dépistages', '-done_at'],
  ['MedicalHistory', 'antécédents', '-created_date'], ['VitalSigns', 'mesures', '-measured_at'], ['GrowthMeasurement', 'mesures', '-date_mesure'],
  ['Invoice', 'factures', '-invoice_date'], ['DMG', 'DMG', '-created_date'],
];

/** Chaque médicament de fond avec le jour où sa dernière ordonnance se termine ; '' quand la durée n'est pas écrite. */
function renewals(prescriptions, now) {
  const seen = new Set();
  const limit = iso(addDays(now, SOON_DAYS));
  return prescriptions.flatMap((prescription) => renewableMedicines([prescription], now).flatMap((medicine) => {
    const key = normalizeText(medicine.product_name);
    if (seen.has(key)) return [];
    seen.add(key);
    const days = parseDurationDays(medicine.duration);
    const until = days && prescription.date_prescription ? iso(addDays(parseISO(prescription.date_prescription.slice(0, 10)), days)) : '';
    return [{ medicine, until, isSoon: !!until && until <= limit }];
  })).sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999'));
}

/**
 * @param {object} patient
 * @param {Record<string, object[]>} records  fiches du patient par entité ; une entité absente n'a pas pu être lue
 * @returns {{ since, news, answers, renewals, controls, reminders, due, isDmgUnknown, unread, count }}
 *   `since` : jour de la dernière consultation terminée, avant aujourd'hui
 */
export function prepareVisit(patient, records, now = new Date()) {
  const today = iso(now);
  const of = (entity) => (records[entity] || []).filter((record) => !record.deleted_at);
  const isRead = (...entities) => entities.every((entity) => records[entity]);
  const entries = buildEntries({
    consultations: of('Consultation').filter((c) => c.statut !== 'Brouillon'), reports: of('LabResult').filter((r) => r.status !== 'archived'),
    documents: of('Document'), files: of('PatientDocument'),
  });
  const visits = entries.filter((e) => e.kind === 'consultation' && e.day && e.day < today);
  const since = visits[0]?.day || '';
  const news = entries.filter((e) => (e.kind === 'labo' && !e.record.read_at) || (e.day > since && since && (e.kind !== 'consultation' || e.day < today)))
    .map((e) => ({ id: e.id, kind: e.kind, day: e.day, title: e.title, isUnread: e.kind === 'labo' && !e.record.read_at, abnormal: e.kind === 'labo' ? (e.record.results || []).filter(isAbnormal) : [] }));
  const answers = of('VisitQuestionnaire').find((q) => q.status === 'rempli' && String(q.submitted_at).slice(0, 10) >= (since || '0')) || null;

  // Une fiche illisible ne veut pas dire « jamais fait » : dans le doute, rien n'est proposé.
  const controls = isRead('MedicalHistory', 'Consultation', 'LabResult', 'VitalSigns', 'GrowthMeasurement', 'Vaccination')
    ? missingControls(patient, indexData({ ...records, ConsultationText: records.Consultation }), today) : [];
  const reminders = [
    ...dueTasks(of('FollowUpTask'), now),
    ...(isRead('Vaccination') ? dueVaccines(of('Vaccination'), now) : []),
    ...(isRead('Screening') ? dueScreenings(patient, of('Screening'), now) : []),
  ].map(({ kind, id, title, due }) => ({ kind, id, title, due, isLate: !!due && due < today }));

  const toRenew = isRead('Prescription') ? renewals(of('Prescription'), now) : [];
  const due = of('Invoice').reduce((sum, invoice) => sum + getPatientDue(invoice), 0);
  const { hasGpDmg } = patientStatus({ patient, dmgs: of('DMG'), date: now });
  const unread = [...new Set(SOURCES.filter(([entity]) => !records[entity]).map(([, name]) => name))];
  return {
    since, news, answers, renewals: toRenew, controls, reminders, due, isDmgMissing: isRead('DMG') && hasGpDmg === false, unread,
    count: news.length + (answers ? 1 : 0) + toRenew.filter((r) => r.isSoon).length + controls.length + reminders.length + (due > 0 ? 1 : 0),
  };
}

/** Ce que les coches ajoutent à la consultation : une ordonnance à relire. */
export const chosenFor = ({ renewals: drugs }, ticked) => ({ medications: drugs.filter(({ medicine }) => ticked.has(`drug:${medicine.product_name}`)).map(({ medicine }) => medicine) });
