import { base44 } from '@/api/base44Client';
import { hasSamePerson, samePersonQuery } from './duplicates';

/** Naissances d'un même jour dans une patientèle : bien moins. */
const LIMIT = 200;

/** Autres dossiers de la même personne, parmi ceux que l'on peut lire. */
export async function findDuplicates(person) {
  const query = samePersonQuery(person);
  if (!query) return [];
  const found = await base44.entities.Patient.filter(query, 'created_date', LIMIT);
  return found.filter((other) => other.id !== person.id)
    .map((patient) => ({ patient, kind: hasSamePerson(person, patient) })).filter(({ kind }) => kind);
}

const call = async (action, patientId, otherId, more) => (await base44.functions.invoke('patientMerge', { action, patient_id: patientId, other_id: otherId, ...more })).data;

export const previewMerge = (patientId, otherId) => call('preview', patientId, otherId);

/**
 * Range l'autre dossier dans celui-ci. Après une coupure, le même appel reprend où le serveur s'était arrêté.
 *
 * @param {Record<string, 'other'>} [choices]  lignes où la valeur de l'autre dossier est gardée
 * @param {(percent: number) => void} [onProgress]
 */
export async function mergePatients(patientId, otherId, choices = {}, onProgress = () => {}) {
  for (;;) {
    const { done, step, total } = await call('merge', patientId, otherId, { choices });
    if (done) break;
    onProgress(Math.round((100 * step) / total));
  }
  base44.forgetPatientSharing(otherId);
}
