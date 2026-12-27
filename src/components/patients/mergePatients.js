import { base44 } from '@/api/base44Client';
import { fetchAll } from '../gdpr/fetchAll';
import { choicesFor, combinePreviews, groupDuplicates, isSurelySame, samePeople, samePersonQuery } from './duplicates';

/** Naissances d'un même jour dans une patientèle : bien moins. */
const LIMIT = 200;
/** De quoi comparer, sans rien de médical. */
const COMPARED = ['id', 'name', 'birthDate', 'gender', 'identifier', 'address', 'created_date', 'dossiers_distincts', 'fusion_avec'];

/** Autres dossiers de la même personne, parmi ceux que l'on peut lire. */
export async function findDuplicates(person) {
  const query = samePersonQuery(person);
  return query ? samePeople(person, await base44.entities.Patient.filter(query, 'created_date', LIMIT)) : [];
}

/** Toutes les personnes de la patientèle qui ont plusieurs dossiers. Une réunion coupée se termine depuis son dossier. */
export async function scanDuplicates() {
  const { records } = await fetchAll('Patient', {}, 'created_date', COMPARED);
  return groupDuplicates(records.filter(({ fusion_avec: unfinished }) => !unfinished));
}

const call = async (action, patientId, otherId, more) => (await base44.functions.invoke('patientMerge', { action, patient_id: patientId, other_id: otherId, ...more })).data;

export const previewMerge = async (patientId, otherIds) => combinePreviews(await Promise.all(otherIds.map((id) => call('preview', patientId, id))));

/** Range un dossier dans un autre. Après une coupure, le même appel reprend où le serveur s'était arrêté. */
async function mergeOne(patientId, otherId, more, onProgress = () => {}) {
  for (;;) {
    const { done, step, total } = await call('merge', patientId, otherId, more);
    if (done) break;
    onProgress(step / total);
  }
  base44.forgetPatientSharing(otherId);
}

/**
 * Range ces dossiers, l'un après l'autre, dans celui du patient.
 *
 * @param {string[]} otherIds
 * @param {Record<string, number>} [choices]  par ligne, le numéro du dossier dont la valeur est gardée ; 0 : celui du patient
 * @param {(percent: number) => void} [onProgress]
 */
export async function mergePatients(patientId, otherIds, choices = {}, onProgress = () => {}) {
  for (const [index, otherId] of otherIds.entries()) {
    const show = (part) => onProgress(Math.round((100 * (index + part)) / otherIds.length));
    await mergeOne(patientId, otherId, { choices: choicesFor(choices, index + 1) }, show);
    show(1);
  }
}

/** Essayés depuis l'ouverture de l'app : un refus du serveur ne se redemande pas à chaque écran, le médecin tranche. */
const tried = new Set();
const pairOf = (one, other) => [one.id, other.id].sort().join('|');
/** Dossiers en tout point pareils au premier, à réunir sans rien demander. */
export const surelySame = ([keep, ...others]) => others.filter((other) => isSurelySame(keep, other) && !tried.has(pairOf(keep, other)));

/** @returns {Promise<boolean>}  faux si le serveur a refusé : les dossiers restent tels quels, et l'écran demande */
export async function mergeAutomatically(keep, other) {
  tried.add(pairOf(keep, other));
  try {
    await mergeOne(keep.id, other.id, { auto: true });
    return true;
  } catch (error) {
    console.warn('Fusion automatique refusée :', error?.message);
    return false;
  }
}

/** Le médecin répond que ce sont des personnes différentes : la question ne revient plus. */
export async function tellApart(patients) {
  for (const [index, patient] of patients.slice(0, -1).entries()) {
    const others = patients.slice(index + 1).map(({ id }) => id);
    await base44.entities.Patient.update(patient.id, { dossiers_distincts: [...new Set([...(patient.dossiers_distincts || []), ...others])] });
  }
}
