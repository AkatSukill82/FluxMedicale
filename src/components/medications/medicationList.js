import { getDrugName, normalizeText } from '../prescriptions/drugSafety.js';
import { realCnk } from './inventedCnk.js';

const isSame = (a, b) => (a.cnk && b.cnk && String(a.cnk) === String(b.cnk))
  || normalizeText(a.product_name) === normalizeText(b.product_name);

/** Le médecin a déjà écrit cette posologie : habitude ou renouvellement. Ailleurs, elle reste vide, c'est à lui de la fixer. */
const isOwnPosology = ({ source }) => source === 'usual' || source === 'renewal';

/** Ajoute un médicament, sans doublon. */
export function addDrug(list, drug) {
  if (list.some((m) => isSame(m, drug))) return list;
  const isOwn = isOwnPosology(drug);
  return [...list, {
    ...drug,
    cnk: realCnk(drug.cnk),
    id: crypto.randomUUID(),
    dosage_prescribed: !isOwn && drug.strength ? `${drug.strength}${drug.unit || ''}` : '',
    frequency: (isOwn && drug.frequency) || '',
    duration: (isOwn && drug.duration) || '',
  }];
}

export const addDrugs = (list, drugs) => drugs.reduce(addDrug, list);

/**
 * Médicaments que ce médecin prescrit le plus, avec sa dernière posologie.
 *
 * @param {object[]} prescriptions  ses ordonnances, la plus récente d'abord
 */
export function usualDrugs(prescriptions, limit = 6) {
  const known = new Map();
  prescriptions.filter((p) => p.statut_recip_e !== 'Annulé').flatMap((p) => p.medicaments || []).forEach((medicine) => {
    const name = getDrugName(medicine);
    const key = normalizeText(name);
    if (!key) return;
    const found = known.get(key);
    if (found) found.count += 1;
    else {
      known.set(key, {
        count: 1,
        drug: {
          product_name: name,
          ...(medicine.cnk && { cnk: String(medicine.cnk) }),
          frequency: medicine.posologie || '',
          duration: medicine.duree_traitement || '',
          source: 'usual',
        },
      });
    }
  });
  return [...known.values()].sort((a, b) => b.count - a.count).slice(0, limit).map(({ drug }) => drug);
}
