import { getPatientDisplayName } from '../agenda/agendaUtils';

/** Sans majuscules ni accents : « lea » trouve « Léa ». */
const simplify = (text) => (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Le patient répond-il à la recherche ? Nom et prénom dans les deux sens, ou NISS avec ou sans séparateurs. */
export function matchesPatient(patient, search) {
  const term = simplify(search.trim());
  if (!term) return true;
  const name = simplify(getPatientDisplayName(patient));
  if (term.split(/\s+/).every((word) => name.includes(word))) return true;
  const digits = term.replace(/[\s.-]/g, '');
  if (!/^\d{2,}$/.test(digits)) return false;
  const niss = patient.identifier?.find((id) => id.system?.includes('ssin'))?.value || '';
  return niss.replace(/\D/g, '').includes(digits);
}
