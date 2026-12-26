/**
 * Range un résultat de laboratoire reçu dans le bon dossier.
 *
 * Sans hésitation possible sur le patient, il est rangé d'office et reste « à lire ». Au moindre doute, le médecin choisit.
 */
import { compareIdentity, findRecords, joinPeople } from '../dossier/receive.js';
import { runImport } from '../import/importRun.js';
import { nissOf } from '../import/matching.js';

export const UNKNOWN_LAB = 'Laboratoire non précisé';
export const NO_RECORD = 'Aucun dossier ne correspond à ce patient.';
const OTHER_LISTS = ['allergies', 'history', 'medications', 'vaccinations', 'vitals', 'consultations'];

/** Un fichier de laboratoire porte souvent plusieurs patients : une entrée pour chacun. */
export function splitPeople(people) {
  const joined = joinPeople(people);
  if (joined) return [{ patient: joined, isPdf: people.every(({ pdf }) => pdf) }];
  return people.map(({ patient, pdf }) => ({ patient, isPdf: Boolean(pdf) }));
}

/** Autre chose que du laboratoire, ou un PDF à relire ligne par ligne : la fenêtre de réception s'en charge. */
export const needsReview = ({ patient, isPdf }) => isPdf || OTHER_LISTS.some((name) => patient[name].length > 0)
  || patient.documents.some((document) => document.document_type !== 'resultat_labo') || !(patient.labs.length || patient.documents.length);

/**
 * @param {{ patient: object, isPdf: boolean }} entry
 * @param {object[]} records  dossiers de l'app
 * @param {{ sender?: string, niss?: string, isIncomplete?: boolean }} [about]  ce que dit le message autour du fichier
 * @returns {{ record: object | null, reason: string | null }}  sans `reason`, le résultat peut être rangé d'office dans `record`
 */
export function judge(entry, records, { sender = '', niss = '', isIncomplete = false } = {}) {
  const { patient, isPdf } = entry;
  const found = findRecords(patient, records);
  const record = found.length === 1 ? found[0].record : null;
  const announced = String(niss || '').replace(/\D/g, '');
  const reason = isPdf ? 'Un PDF peut être mal compris. Relisez-le avant de le ranger.'
    : needsReview(entry) ? 'Ce fichier contient autre chose qu\'un résultat de laboratoire.'
      : !found.length ? NO_RECORD
        : found.length > 1 ? 'Plusieurs dossiers correspondent à ce patient.'
          : found[0].match !== 'same' ? 'Le fichier ne suffit pas pour être certain du patient.'
            : announced && [patient.identity.niss, nissOf(record)].some((number) => number && number !== announced) ? 'Le message et son fichier ne donnent pas le même numéro national.'
              : isIncomplete ? 'Une partie de ce message n\'a pas pu être lue.'
                : patient.warnings.length ? 'Un détail est à vérifier.'
                  : !sender && patient.labs.some((lab) => lab.laboratory_name === UNKNOWN_LAB) ? 'Le nom du laboratoire manque.' : null;
  return { record, reason };
}

/** Le résultat seul : l'adresse ou le téléphone écrits par le laboratoire ne changent pas la fiche du patient. */
const resultsOnly = (patient) => ({
  ...patient,
  identity: { ...patient.identity, niss: null, gender: 'unknown', deceased: false, telecom: [], address: [], mutuelle: '', numero_mutuelle: '', attending_physician: '', care_wishes: '', allergiesText: '' },
});

/**
 * @param {object} patient  patient lu dans le fichier
 * @param {{ record?: { id: string }, laboratory?: string, origin: object, user: object, api: object }} options
 *   sans `record`, un nouveau dossier est créé ; `laboratory` remplace un nom absent
 * @returns {Promise<{ patientId: string, isNew: boolean }>}  `isNew` : faux si le dossier l'avait déjà
 */
export async function fileResult(patient, { record, laboratory = '', origin, user, api, wait }) {
  if (record && compareIdentity(patient, record) === 'other') throw new Error('Ce résultat concerne une autre personne.');
  const labs = patient.labs.map((lab) => (lab.laboratory_name === UNKNOWN_LAB && laboratory ? { ...lab, laboratory_name: laboratory } : lab));
  const ready = { ...(record ? resultsOnly(patient) : patient), labs };
  const outcome = await runImport({
    patients: [ready], origin, user, api, sessionId: origin.source_message_id || origin.source, ...(wait && { wait }),
    plan: new Map([[ready.ref, record ? { action: 'complete', matchId: record.id } : { action: 'create', birthDate: patient.identity.birthDate }]]),
  });
  const patientId = outcome.started[ready.ref];
  if (!patientId || outcome.failed.length) throw Object.assign(new Error(outcome.failed[0]?.message || outcome.fatal || 'Le résultat n\'a pas été enregistré.'), { patientId });
  return { patientId, isNew: outcome.written.labs + outcome.written.documents > 0 };
}
