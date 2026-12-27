import { subYears } from 'date-fns';
import { hasDmg, isInPractice, keepsDmg } from '../analysis/criteria.js';

/** Chiffres montrés sur les patients dont le médecin tient le DMG. Chacun est une analyse, qui s'ouvre et sert à rappeler. */
const FIGURES = [
  ['Pas vus depuis un an', { type: 'visit', min: 1, period: { when: 'last', count: 12, unit: 'months' }, not: true }],
  ['65 ans et plus', { type: 'age', min: 65 }],
  ['Moins de 18 ans', { type: 'age', max: 17 }],
  ['Statut BIM', { type: 'bim' }],
];

/** @param {{ id: string, numero_inami?: string }} user  @param {boolean} hasColleagues  seul, tous les DMG du cabinet sont les siens */
export function dmgAnalyses(user, hasColleagues) {
  const population = [[{ type: 'dmg', ...(hasColleagues && { keeper: user.id, inami: user.numero_inami || '' }) }]];
  const analysis = (name, indicator) => ({ name, scope: 'practice', population, indicator });
  return {
    base: analysis('Mes patients DMG', []),
    figures: FIGURES.map(([label, criterion]) => ({ label, analysis: analysis(`Mes patients DMG : ${label.toLowerCase()}`, [[criterion]]) })),
  };
}

/**
 * Trie les DMG du cabinet : ceux de ce médecin, et ceux dont personne n'a noté le médecin.
 *
 * `doctors` : médecins du cabinet, l'appelant compris. Un DMG noté chez un médecin parti est à noter à nouveau.
 * Le médecin qui a vu le patient le plus souvent en deux ans est proposé, jamais écrit tout seul.
 *
 * @returns {{ mine: object[], unknown: { patient: object, seenBy?: object, isLikelyMine: boolean }[] }}
 */
export function sortDmg({ patients, index }, { user, doctors, at }) {
  const here = patients.filter((patient) => patient.statut !== 'Décédé' && isInPractice(patient, user) && hasDmg(patient, index));
  const colleagues = doctors.filter(({ id }) => id !== user.id);
  if (!colleagues.length) return { mine: here, unknown: [] };
  const since = subYears(new Date(at), 2).toISOString();
  const seenMostBy = (patient) => {
    const visits = index.of('Consultation', patient).filter((x) => x.statut !== 'Brouillon' && x.date_consultation >= since);
    const counts = doctors.map((doctor) => ({ doctor, count: visits.filter((x) => x.medecin_email === doctor.email).length })).sort((a, b) => b.count - a.count);
    return counts[0].count > (counts[1]?.count || 0) ? counts[0].doctor : undefined;
  };
  const mine = [];
  const unknown = [];
  here.forEach((patient) => {
    if (keepsDmg(user, patient, index)) mine.push(patient);
    else if (!colleagues.some(({ id }) => id === patient.dmg_medecin_id)) {
      const seenBy = seenMostBy(patient);
      unknown.push({ patient, seenBy, isLikelyMine: seenBy?.id === user.id });
    }
  });
  return { mine, unknown };
}

/** Le patient a demandé de limiter l'usage de son dossier : il ne suit pas le médecin sans qu'on le lui demande. */
export const leavesWith = (patients) => ({ going: patients.filter((p) => !p.processing_restricted), staying: patients.filter((p) => p.processing_restricted) });
