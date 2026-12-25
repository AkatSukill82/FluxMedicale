/**
 * Contrôle du prix d'une attestation, d'après les tarifs officiels de l'INAMI.
 *
 * L'écran calcule avec src/components/facturation/tarifs.js et priceCheck.js. Le serveur ne peut pas les importer,
 * et l'écran ne peut pas importer base44/ : Base44 refuse de servir ce dossier dans son aperçu. Les règles sont donc
 * écrites deux fois ; tests/unit/officialRates.test.js les compare pour chaque code et chaque situation.
 */
import { GENERAL, RANGES, SITUATIONS, SPECIALIST } from './officialRatesData.ts';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
/** Ce qui change le tarif d'un patient. Un point absent n'est pas connu. */
export const FLAGS = ['preferential', 'hasDmg', 'hasGpDmg', 'referred', 'careTrajectory', 'chronic', 'palliative'] as const;
export type Situation = Partial<Record<typeof FLAGS[number], boolean>>;
/** `from` : premier jour de ce tarif. */
type Rate = { honorarium: number; reimbursed: number; from: string };

const rowsOf = (text: string) => new Map(text.trim().split('\n').map((line): [string, string] => [line.slice(0, 6), line.slice(7)]));
const general = rowsOf(GENERAL);
const specialist = rowsOf(SPECIALIST);

/** Ce code figure-t-il dans la nomenclature, avec ou sans tarif ce jour-là ? */
export const isKnownCode = (code: string): boolean => general.has(code) || specialist.has(code);

type Variants = Record<string, (number | null)[]>;
const readVariants = (text: string): Variants => Object.fromEntries([...text.matchAll(/([a-w])([\dx/]+)/g)].map(([, letter, amounts]) => {
  const [fee, bim = fee, std = bim] = amounts.split('/').map((amount) => (amount === 'x' ? null : Number(amount)));
  return [SITUATIONS[letter.charCodeAt(0) - 97], [fee, bim, std]];
}));

/** Tarifs d'un code ce jour-là ; null si le code est inconnu, supprimé, ou si l'année n'est pas encore publiée. */
function periodOn(code: string, day: string): { from: string; variants: Variants } | null {
  const periods = (general.get(code) || specialist.get(code) || '').split(' ').filter(Boolean).map((text) => {
    const [, index, variants] = /^(\d+)(.*)$/.exec(text)!;
    const [from, to] = RANGES[Number(index)].split(' ');
    return { from, to, variants };
  });
  const period = periods.findLast(({ from }) => from <= day);
  return period && day <= period.to ? { from: period.from, variants: readVariants(period.variants) } : null;
}

const yearsOn = (birthDate: string, day: string): number => Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (day.slice(5) < birthDate.slice(5, 10) ? 1 : 0);
const monthsOn = (birthDate: string, day: string): number => (Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4))) * 12
  + Number(day.slice(5, 7)) - Number(birthDate.slice(5, 7)) - (day.slice(8) < birthDate.slice(8, 10) ? 1 : 0);

/** Tarifs à essayer dans l'ordre, du plus précis au plus général. */
function situationsFor(variants: Variants, { preferential, hasDmg, referred, careTrajectory, chronic, palliative }: Situation, birthDate: string, day: string): string[] {
  const [age, months] = [yearsOn(birthDate, day), monthsOn(birthDate, day)];
  const names = [palliative && 'palliatif', careTrajectory && 'trajet', months < 6 && 'moins6mois', age < 5 && 'moins5', age < 7 && 'moins7'];
  if (!variants.sansDmg) {
    const isYoung = hasDmg && age < 25;
    return [...names, referred && !(isYoung && preferential) && 'envoi', isYoung && 'jeuneDmg', hasDmg && 'dmg', 'base'].filter(Boolean) as string[];
  }
  // Visites à domicile : l'âge et l'affection chronique comptent aussi.
  const isFragile = chronic || age >= 75;
  return [
    ...names, age < 10 && (hasDmg ? 'enfantDmg' : 'enfant'), hasDmg && age < 25 && (preferential || !chronic) && 'dixAns',
    hasDmg && isFragile && 'fragileDmg', hasDmg || isFragile ? 'adulte' : 'sansDmg',
  ].filter(Boolean) as string[];
}

/** Honoraire et part de la mutuelle ; null si le tarif n'est pas connu avec certitude. */
export function officialRate(code: string, situation: Situation, { day, birthDate }: { day: string; birthDate?: string }): Rate | null {
  const period = birthDate ? periodOn(code, day) : null;
  if (!period) return null;
  const { from, variants } = period;
  const hasDmg = situation.hasDmg || (!general.has(code) && situation.hasGpDmg);
  const column = situation.preferential ? 1 : 2;
  const name = situationsFor(variants, { ...situation, hasDmg }, birthDate!, day).find((variant) => Number.isInteger(variants[variant]?.[column]));
  return name ? { honorarium: variants[name][0]!, reimbursed: variants[name][column]!, from } : null;
}

const PREFERENTIAL = /\b(bim|omnio|rvv)\b|increased|majorée|préférentiel/i;
/** Mentions qui valent un statut BIM ; les autres droits du patient ne regardent pas le prix. */
export const isPreferentialRight = (right: string): boolean => PREFERENTIAL.test(right);

const digits = (value: unknown): string => String(value || '').replace(/\D/g, '').slice(0, 8);

/** Ce que les fiches disent du patient ce jour-là, comme patientStatus (tarifs.js), et quand son statut BIM a été vu. */
export function knownSituation({ patient, insured, dmgs, doctorInami, day }: { patient: Row; insured?: Row; dmgs: Row[]; doctorInami?: string; day: string }): { situation: Situation; checkedOn: string } {
  const insuredOn = insured?.last_checked_at?.slice(0, 10) || '';
  const isNoted = typeof patient.bim === 'boolean' && (!insured || (patient.bim_note_le || '') >= insuredOn);
  const active = dmgs.filter((dmg) => dmg.statut === 'ACTIF' && !(dmg.date_expiration && dmg.date_expiration.slice(0, 10) < day));
  const isMine = (dmg: Row) => !dmg.medecin_dmg_nihii || !doctorInami || digits(dmg.medecin_dmg_nihii) === digits(doctorInami);
  const preferential = isNoted ? patient.bim : insured && (insured.special_rights || []).some(isPreferentialRight);
  const hasDmg = active.some(isMine) || (patient.dmg_au_cabinet ?? (dmgs.length > 0 && !active.length ? false : undefined));
  const hasGpDmg = active.length > 0 || hasDmg || (patient.dmg_generaliste ?? (dmgs.length > 0 ? false : undefined));
  return {
    situation: Object.fromEntries(Object.entries({ preferential, hasDmg, hasGpDmg }).filter(([, value]) => value !== undefined)),
    checkedOn: (isNoted ? patient.bim_note_le : insuredOn) || '',
  };
}

/** Toutes les situations possibles : un point que personne n'a précisé vaut oui ou non. */
const possible = (known: Situation): Situation[] => FLAGS.reduce<Situation[]>((list, flag) => (
  typeof known[flag] === 'boolean' ? list : list.flatMap((situation) => [{ ...situation, [flag]: false }, { ...situation, [flag]: true }])
), [known]);

const EUROS = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });
const euros = (cents: number): string => EUROS.format(cents / 100).replace(/\u202f/g, '\u00a0');

export type PriceLine = { code: string; price: number; quantity: number };
export type Billed = { day: string; birthDate?: string; isConventioned: boolean; insurance: number; situation: Situation };
export type Verdict = { refusal: string | null; unverified: string[]; most: number };

function judge(lines: PriceLine[], { day, birthDate, isConventioned, insurance }: Billed, situation: Situation, skipped: string[]): Verdict {
  const unverified = new Set<string>();
  let refusal: string | null = null;
  let most = 0;
  for (const { code, price, quantity } of lines) {
    const rate = skipped.includes(code) ? null : officialRate(code, situation, { day, birthDate });
    // Sans tarif connu, le prix passe et le code est signalé.
    if (!rate) unverified.add(code);
    most += quantity * Math.min(price, rate ? rate.reimbursed : price);
    if (!rate || price <= rate.honorarium || refusal) continue;
    // Aucun supplément pour un patient BIM en ambulatoire depuis 2026, même sans convention.
    if (situation.preferential && day >= '2026-01-01') refusal = `Code ${code} : ${euros(price)} demandés, le tarif officiel est de ${euros(rate.honorarium)}. Patient BIM : aucun supplément n'est permis.`;
    else if (isConventioned) refusal = `Code ${code} : ${euros(price)} demandés, le tarif officiel est de ${euros(rate.honorarium)}. Un médecin conventionné garde le tarif officiel.`;
  }
  if (!refusal && insurance > most) refusal = `La mutuelle rembourse au plus ${euros(most)}, pas ${euros(insurance)}. Vérifiez le statut BIM et le DMG du patient.`;
  return { refusal, unverified: [...unverified], most };
}

/**
 * Ces montants tiennent-ils ? Un point inconnu de la situation du patient profite au médecin : la facture ne
 * garde ni le DMG, ni l'envoi par le généraliste.
 *
 * @param lines      prestations de la nomenclature seulement, en centimes ; un frais fixe n'a pas de tarif officiel
 * @param [skipped]  codes dont la base a un tarif plus récent que la liste
 * @returns  `refusal` : la phrase à montrer, ou null ; `unverified` : codes sans tarif connu ce jour-là ; `most` :
 *   ce que la mutuelle rembourse au plus
 */
export function checkAmounts(lines: PriceLine[], billed: Billed, skipped: string[] = []): Verdict {
  const verdicts = possible(billed.situation).map((situation) => judge(lines, billed, situation, skipped));
  return verdicts.find(({ refusal }) => !refusal) || verdicts.reduce((best, verdict) => (verdict.most > best.most ? verdict : best));
}
