/**
 * Contrôle d'une facture avant de la créer : les prix, d'après les tarifs officiels, et ce que la
 * fiche du patient dit de son assurance. Sans réseau ni écran.
 *
 * Le serveur refait le contrôle des prix avec les mêmes mots : base44/shared/officialRates.ts.
 *
 * Pas pour un eAttest : le patient paie comptant et sa mutuelle calcule elle-même. MyCareNet range
 * d'ailleurs sa « consultation des tarifs » sous le tiers payant.
 * https://fra.mycarenet.be/services-par-secteur/médecins/services-disponibles/tiers-payant/consultation-des-tarifs
 */
import { formatCents } from '../../lib/money.js';
import { readNiss } from '../import/parse/values.js';
import { forbidsBimSupplement, getOfficialRate } from './tarifs.js';

export const isChecked = (type) => type !== 'EATTEST';

const showDay = (day) => String(day).slice(0, 10).split('-').reverse().join('/');

/** Ce qu'il faut savoir d'un prix plus haut que le tarif officiel. */
const aboveRate = ({ preferential }, isConventioned, date) => {
  if (preferential && forbidsBimSupplement(date)) return { verdict: 'wrong', why: "Patient BIM : aucun supplément n'est permis." };
  if (isConventioned) return { verdict: 'wrong', why: 'Un médecin conventionné garde le tarif officiel.' };
  return { verdict: 'extra', why: 'Le patient paie la différence.' };
};

/**
 * @param {{ code?: string, label?: string, quantity?: number, price: number, reimbursed?: number }[]} lines
 *   `price` : prix demandé pour une prestation, en centimes ; `reimbursed` : part de la mutuelle déjà
 *   calculée pour elle, quand l'écran en donne une
 * @param {object} situation  voir getOfficialRate : preferential, hasDmg, referred…
 * @returns {{ isGood: boolean, lines: { code: string, verdict: 'good' | 'extra' | 'wrong' | 'unsure' | 'free', text: string, official: number | null }[],
 *   patient: number | null, insurer: number | null }}
 *   `isGood` : rien à corriger ni à vérifier ; `patient` et `insurer` : null si un code n'est pas connu
 */
export function checkPrices(lines, { situation = {}, date, birthDate, isConventioned = true } = {}) {
  let total = 0;
  let insurer = 0;
  const checked = lines.map(({ code = '', label = '', quantity = 1, price, reimbursed }) => {
    total += quantity * price;
    if (!code) return { code, official: null, verdict: 'free', text: `${label || 'Ligne'} : sans code INAMI, prix libre et non remboursé.` };
    const rate = getOfficialRate(code, { ...situation, date, birthDate });
    if (!rate) {
      insurer = null;
      return { code, official: null, verdict: 'unsure', text: `Code ${code} : absent des tarifs officiels connus de FluxMed. Vérifiez le code.` };
    }
    if (insurer !== null) insurer += quantity * Math.min(price, rate.reimbursed);
    const official = rate.honorarium;
    const result = (verdict, text) => ({ code, official, verdict, text: [`Code ${code} : ${text}`, rate.aVerifier].filter(Boolean).join(' ') });
    if (price > official) {
      const { verdict, why } = aboveRate(situation, isConventioned, date);
      return result(verdict, `${formatCents(price)} demandés, le tarif officiel est de ${formatCents(official)}. ${why}`);
    }
    if (price < official) return result('wrong', `${formatCents(price)} demandés, le tarif officiel est de ${formatCents(official)}.`);
    if (reimbursed !== undefined && reimbursed !== rate.reimbursed) {
      return result('wrong', `la mutuelle rembourse ${formatCents(rate.reimbursed)}, pas ${formatCents(reimbursed)}.`);
    }
    return result(rate.aVerifier ? 'unsure' : 'good', `${formatCents(price)}, c'est le tarif officiel.`);
  });
  return {
    isGood: checked.every(({ verdict }) => ['good', 'extra', 'free'].includes(verdict)),
    lines: checked,
    patient: insurer === null ? null : total - insurer,
    insurer,
  };
}

/**
 * Ce qui ferait refuser la facture, d'après la fiche. Ce n'est pas la réponse de la mutuelle.
 *
 * @param {object} known
 * @param {object} known.patient
 * @param {object} known.status     voir patientStatus (tarifs.js)
 * @param {object} [known.insured]  dernière fiche Assurabilite
 * @param {string} known.date       jour des soins, AAAA-MM-JJ
 * @param {boolean} [known.isPreferential]  statut BIM choisi pour cette facture
 * @returns {string[]}
 */
export function insuranceProblems({ patient, status, insured, date, isPreferential }) {
  const niss = patient.identifier?.find(({ system }) => /ssin/i.test(system || ''))?.value;
  const end = insured?.insurance_period_end?.slice(0, 10);
  return [
    patient.statut === 'Décédé' && 'Le patient est noté décédé.',
    !niss ? 'Le numéro national manque.' : !readNiss(niss) && "Le numéro national n'est pas valable : vérifiez-le sur la carte eID.",
    !patient.mutuelle?.trim() && "La mutuelle n'est pas notée.",
    end && end < date && `Son assurance s'arrêtait le ${showDay(end)}.`,
    status.preferential === null ? "Le statut BIM n'est pas noté : le prix du patient peut être faux."
      : status.isOld && 'Le statut BIM est à revérifier pour cette année.',
    status.preferential === true && isPreferential === false && 'La fiche dit que le patient est BIM, pas cette facture.',
    status.preferential === false && isPreferential === true && "La facture dit que le patient est BIM, pas sa fiche.",
  ].filter(Boolean);
}
