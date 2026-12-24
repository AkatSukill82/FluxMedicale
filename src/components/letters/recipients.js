import { differenceInYears, parseISO } from 'date-fns';
import { usageRefusal } from '../../lib/patientChoices.js';
import { isInPractice } from '../analysis/criteria.js';

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const ageOf = (patient, today) => (patient.birthDate ? differenceInYears(today, parseISO(patient.birthDate)) : null);

/** Groupes qui n'ont pas besoin du dossier médical. */
export const GROUPS = [
  { key: 'all', label: 'Tous les patients', has: () => true },
  { key: 'senior', label: '65 ans et plus', has: (age) => age !== null && age >= 65 },
  { key: 'child', label: 'Moins de 16 ans (aux parents)', has: (age) => age !== null && age < 16 },
];

/**
 * Patients d'un groupe à qui on peut écrire. Un courrier de groupe n'est pas un soin : il
 * respecte ceux qui refusent les rappels et ceux dont l'usage du dossier est limité.
 *
 * @returns {{ patients, left: string[] }} `left` : qui n'est pas repris, et pourquoi
 */
export function writable(patients, user) {
  const left = { dead: 0, inactive: 0, refused: 0 };
  const kept = patients.filter((patient) => {
    if (!isInPractice(patient, user)) return false;
    const reason = patient.statut === 'Décédé' ? 'dead' : patient.statut === 'Inactif' ? 'inactive' : usageRefusal(patient, 'rappels') ? 'refused' : null;
    if (reason) left[reason] += 1;
    return !reason;
  });
  return {
    patients: kept,
    left: [
      left.refused && plural(left.refused, 'patient qui refuse les rappels ou limite l’usage de son dossier', 'patients qui refusent les rappels ou limitent l’usage de leur dossier'),
      left.inactive && plural(left.inactive, 'patient inactif', 'patients inactifs'),
      left.dead && plural(left.dead, 'patient décédé', 'patients décédés'),
    ].filter(Boolean),
  };
}

export const groupOf = (key, patients, user, today = new Date()) => {
  const group = GROUPS.find((g) => g.key === key);
  return writable(patients.filter((patient) => group.has(ageOf(patient, today))), user);
};

const KEPT = 'fluxmed_destinataires';
/** Sélection gardée le temps de la session, sans aucun nom : effacée à la déconnexion. */
export const keepRecipients = (letterId, ids) => {
  try {
    if (ids.length) sessionStorage.setItem(KEPT, JSON.stringify({ letterId, ids }));
    else sessionStorage.removeItem(KEPT);
  } catch { /* mémoire du navigateur pleine ou bloquée : la sélection vaut pour cette page */ }
};
export const keptRecipients = (letterId) => {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEPT));
    return kept && kept.letterId === letterId ? kept.ids : [];
  } catch {
    return [];
  }
};
