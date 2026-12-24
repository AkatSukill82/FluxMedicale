/**
 * Ce que la mutuelle rembourse et ce qui reste au patient, d'après les tarifs officiels de
 * l'INAMI à la date de la prestation (src/data/tarifs/officiel.js).
 *
 * Module sans écran ni réseau. Tous les montants sont en centimes.
 *
 * Deux choses ne changent pas la part de la mutuelle, et ne sont donc pas demandées :
 *  - l'accréditation : le médecin accrédité a ses propres codes (101076 au lieu de 101032) ;
 *  - la convention : un médecin non conventionné peut demander plus, mais la mutuelle
 *    rembourse autant, et la différence reste au patient.
 */
import { READ_ON, SOURCES, TARIFFS, VALID_UNTIL } from '../../data/tarifs/officiel.js';

const pad = (n) => String(n).padStart(2, '0');
/** AAAA-MM-JJ, à l'heure du cabinet pour une date sans texte. */
const dayOf = (value) => (typeof value === 'string'
  ? value.slice(0, 10)
  : `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`);

const showDay = (day) => day.split('-').reverse().join('/');

const ageOn = (birthDate, day) => (birthDate
  ? Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (day.slice(5) < birthDate.slice(5, 10) ? 1 : 0)
  : null);

/** Période de tarif d'un code ce jour-là, ou null si le code n'est pas couvert. */
const periodOf = (code, day) => {
  const period = TARIFFS[code]?.periods.findLast(([from]) => from <= day);
  if (!period || (day > period[1] && period[1] < VALID_UNTIL)) return null;
  return period;
};

/** Tarifs à essayer dans l'ordre, du plus précis au plus général. */
function situationsFor(variants, { age, preferential, hasDmg, careTrajectory, chronic, palliative }) {
  const names = [];
  if (palliative) names.push('palliatif');
  if (careTrajectory) names.push('trajet');
  if (age !== null && age < 7) names.push('moins7');
  if (!variants.sansDmg) {
    if (hasDmg && age !== null && age < 25) names.push('jeuneDmg');
    if (hasDmg) names.push('dmg');
    return [...names, 'base'];
  }
  // Visites à domicile : l'âge et l'affection chronique comptent aussi.
  const isFragile = chronic || age >= 75;
  if (age !== null && age < 10) names.push(hasDmg ? 'enfantDmg' : 'enfant');
  // De 10 à 24 ans avec un DMG, le malade chronique qui n'est pas BIM a un meilleur tarif.
  if (hasDmg && age !== null && age < 25 && (preferential || !chronic)) names.push('dixAns');
  if (hasDmg && isFragile) names.push('fragileDmg');
  return [...names, hasDmg || isFragile ? 'adulte' : 'sansDmg'];
}

const DMG_VARIANTS = ['dmg', 'jeuneDmg', 'sansDmg'];
const AGE_LABELS = {
  moins7: 'moins de 7 ans', enfant: 'moins de 10 ans', enfantDmg: 'moins de 10 ans', dixAns: 'moins de 25 ans', jeuneDmg: 'moins de 25 ans',
};

/** Pourquoi ce montant, en quelques mots. */
function explain(variants, name, { age, preferential, hasDmg, chronic }) {
  const [fee, bim, std] = variants[name];
  if (fee === 0) return "Honoraire fixé à 0 € par l'INAMI";
  if (Object.keys(variants).length === 1 && bim === fee && std === fee) return 'Entièrement remboursé, pour tous les patients';
  const dependsOnDmg = !['palliatif', 'trajet', 'moins7'].includes(name) && DMG_VARIANTS.some((variant) => variants[variant]);
  return [
    preferential ? 'Tarif BIM' : 'Tarif normal',
    name === 'palliatif' && 'soins palliatifs',
    name === 'trajet' && 'trajet de soins',
    dependsOnDmg && (hasDmg ? 'avec DMG' : 'sans DMG'),
    AGE_LABELS[name],
    ['adulte', 'fragileDmg'].includes(name) && (chronic ? 'affection chronique' : age >= 75 && '75 ans ou plus'),
  ].filter(Boolean).join(', ');
}

/**
 * Tarif officiel d'un code.
 *
 * @param {string} code
 * @param {object} options
 * @param {string|Date} [options.date]      jour de la prestation (aujourd'hui par défaut)
 * @param {boolean} [options.preferential]  patient BIM (intervention majorée)
 * @param {boolean} [options.hasDmg]        DMG chez ce médecin ou dans son cabinet
 * @param {string} [options.birthDate]      AAAA-MM-JJ
 * @param {boolean} [options.careTrajectory] trajet de soins, conditions remplies
 * @param {boolean} [options.chronic]       statut d'affection chronique (visites)
 * @param {boolean} [options.palliative]    patient palliatif à domicile (AR du 16/02/2009)
 * @returns {null | { honorarium: number, reimbursed: number, patient: number, reason: string,
 *   aVerifier: string|null, isOutdated: boolean, validFrom: string, validTo: string,
 *   source: { title: string, url: string } }}
 *   null : l'INAMI ne publie pas ce cas, ou FluxMed ne le connaît pas. `aVerifier` : le montant
 *   est officiel, mais une information manque pour être sûr que c'est le bon.
 */
export function getOfficialRate(code, { date = new Date(), birthDate, ...patient } = {}) {
  const day = dayOf(date);
  const period = periodOf(code, day);
  if (!period) return null;
  const [validFrom, validTo, source, variants] = period;
  const age = ageOn(birthDate, day);
  const situation = { ...patient, age };

  const column = patient.preferential ? 1 : 2;
  const name = situationsFor(variants, situation).find((variant) => Number.isInteger(variants[variant]?.[column]));
  if (!name) return null;
  const [honorarium] = variants[name];
  const reimbursed = variants[name][column];

  const isOutdated = day > validTo;
  const needsAge = age === null && (variants.enfant || variants.moins7 || (patient.hasDmg && patient.preferential && variants.jeuneDmg));
  return {
    honorarium,
    reimbursed,
    patient: honorarium - reimbursed,
    reason: explain(variants, name, situation),
    aVerifier: [
      isOutdated && `Tarif de ${validTo.slice(0, 4)} : celui de ${day.slice(0, 4)} n'était pas encore publié le ${showDay(READ_ON)}.`,
      needsAge && 'Date de naissance absente : tarif adulte.',
    ].filter(Boolean).join(' ') || null,
    isOutdated,
    validFrom,
    validTo,
    source: SOURCES[source],
  };
}

/** Ce qui change le tarif de ces codes : 'dmg', 'careTrajectory', 'chronic', 'palliative'. */
export function rateFactors(codes, date = new Date()) {
  const variants = new Set(codes.flatMap((code) => Object.keys(periodOf(code, dayOf(date))?.[3] || {})));
  return [
    DMG_VARIANTS.some((name) => variants.has(name)) && 'dmg',
    variants.has('trajet') && 'careTrajectory',
    variants.has('sansDmg') && 'chronic',
    variants.has('palliatif') && 'palliative',
  ].filter(Boolean);
}

// --- Le patient ---------------------------------------------------------------

const PREFERENTIAL = /\b(bim|omnio|rvv)\b|increased|majorée|préférentiel/i;
const digits = (value) => String(value || '').replace(/\D/g, '').slice(0, 8);

/**
 * Statut du patient d'après la dernière vérification d'assurabilité et le DMG enregistrés.
 * `null` veut dire « pas renseigné », ce qui n'est pas « non ».
 *
 * @param {object} known
 * @param {object} [known.insured]  dernière fiche Assurabilite
 * @param {object} [known.patient]  ce que le médecin a noté dans la fiche (bim, bim_note_le, dmg_au_cabinet)
 * @param {object[]} [known.dmgs]   fiches DMG du patient
 * @param {string} [known.doctorInami]  sans correspondance, un DMG tenu ailleurs ne compte pas
 * @param {string|Date} [known.date]
 * @returns {{ preferential: boolean|null, hasDmg: boolean|null, checkedOn: string|null, isOld: boolean }}
 */
export function patientStatus({ insured, patient, dmgs = [], doctorInami, date = new Date() }) {
  const day = dayOf(date);
  const insuredOn = insured?.last_checked_at ? dayOf(insured.last_checked_at) : null;
  // Noté par le médecin et vérifié à la mutuelle : le plus récent l'emporte.
  const isNoted = typeof patient?.bim === 'boolean' && (!insured || (patient.bim_note_le || '') >= (insuredOn || ''));
  const checkedOn = isNoted ? patient.bim_note_le || null : insuredOn;
  const active = dmgs.filter((dmg) => dmg.statut === 'ACTIF' && !(dmg.date_expiration && dmg.date_expiration.slice(0, 10) < day));
  const isMine = (dmg) => !dmg.medecin_dmg_nihii || !doctorInami || digits(dmg.medecin_dmg_nihii) === digits(doctorInami);
  let hasDmg = null;
  if (active.some(isMine)) hasDmg = true;
  // Tenu par un autre médecin : peut-être du même cabinet, la fiche ne le dit pas.
  else if (typeof patient?.dmg_au_cabinet === 'boolean') hasDmg = patient.dmg_au_cabinet;
  else if (dmgs.length > 0 && active.length === 0) hasDmg = false;
  return {
    preferential: isNoted ? patient.bim : insured ? (insured.special_rights || []).some((right) => PREFERENTIAL.test(right)) : null,
    hasDmg,
    checkedOn,
    isOld: (isNoted || !!insured) && (!checkedOn || checkedOn.slice(0, 4) < day.slice(0, 4)
      || (!isNoted && !!insured.insurance_period_end && insured.insurance_period_end.slice(0, 10) < day)),
  };
}

/**
 * D'où vient le statut du patient, en une ou deux phrases.
 *
 * @param {boolean} [options.needsDmg]  le DMG change le tarif de ces prestations
 */
export function statusNote({ preferential, hasDmg, checkedOn, isOld }, { isManual = false, needsDmg = false, date = new Date() } = {}) {
  if (isManual) return 'Choisi par vous. BIM et DMG sont retenus dans la fiche du patient.';
  const isDmgUnknown = needsDmg && hasDmg === null;
  if (preferential === null) return `${isDmgUnknown ? 'BIM et DMG non renseignés' : 'BIM non renseigné'} : cochez ce qui convient.`;
  return [
    checkedOn ? `BIM vérifié le ${showDay(checkedOn)}${isOld ? `, à revérifier pour ${dayOf(date).slice(0, 4)}` : ''}.` : 'BIM jamais vérifié : à contrôler.',
    isDmgUnknown && 'DMG non renseigné.',
  ].filter(Boolean).join(' ');
}

// --- La nomenclature et les prestations -----------------------------------------

/** La base en ligne a-t-elle un tarif plus récent que les documents embarqués ? */
const isMoreRecent = (code, rate, day) => {
  const from = code.valid_from?.slice(0, 10);
  return !!from && from > READ_ON && from > rate.validFrom && from <= day;
};

/**
 * Nomenclature de la base, avec les montants et libellés officiels du jour pour les codes
 * couverts. Les codes personnels et les tarifs plus récents de la base restent tels quels ; un
 * code officiel absent de la base est ajouté.
 */
export function withOfficialRates(rows, date = new Date()) {
  const day = dayOf(date);
  const byCode = new Map();
  for (const row of rows) byCode.set(row.code, [...(byCode.get(row.code) || []), row]);
  for (const [code, { fr, nl, category }] of Object.entries(TARIFFS)) {
    const rate = getOfficialRate(code, { date: day });
    const known = byCode.get(code) || [];
    if (!rate || known.some((row) => isMoreRecent(row, rate, day))) continue;
    const row = known.findLast((r) => !(r.valid_from && day < r.valid_from.slice(0, 10))) || known[0];
    byCode.set(code, [{
      id: `inami-${code}`,
      ...row,
      code,
      title_fr: fr,
      title_nl: nl,
      // L'ancien libellé reste dans la description : on peut toujours chercher avec.
      description_fr: [...new Set([row?.title_fr, row?.description_fr])].filter((text) => text && text !== fr).join(' '),
      category,
      honorarium: rate.honorarium,
      reimbursed: rate.reimbursed,
      patient_share: rate.patient,
      valid_from: rate.validFrom,
      valid_to: null,
      is_current: true,
    }]);
  }
  return [...byCode.values()].flat().sort((a, b) => String(a.code).localeCompare(String(b.code)));
}

/**
 * Prestation d'une attestation, au bon tarif pour ce patient. Appliquée deux fois, elle ne
 * change plus rien.
 *
 * @param {object} line       voir billingLine (usualBilling.js)
 * @param {object} situation  { preferential, hasDmg, careTrajectory, chronic, palliative, isManual }
 */
export function priceLine(line, situation, { date = new Date(), birthDate } = {}) {
  if (line.is_memo) return line;
  const day = dayOf(date);
  const rate = getOfficialRate(line.code, { ...situation, date: day, birthDate });
  if (!rate || isMoreRecent(line, rate, day)) {
    return {
      ...line,
      situation,
      rate_reason: '',
      rate_check: situation.preferential
        ? `Code ${line.code} : pas de tarif BIM connu, le tarif normal est affiché. Vérifiez la part du patient.`
        : '',
    };
  }
  return {
    ...line,
    honorarium: rate.honorarium,
    original_honorarium: rate.honorarium,
    custom_honorarium: line.is_custom_price ? line.custom_honorarium : rate.honorarium,
    reimbursed: rate.reimbursed,
    patient_share: rate.patient,
    situation,
    rate_reason: rate.reason,
    rate_check: rate.aVerifier || '',
  };
}

/**
 * Le tiers payant est obligatoire chez le généraliste pour la consultation d'un patient BIM, pas
 * pour une visite. https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/exercice-du-metier/regime-du-tiers-payant-pour-medecins-generalistes
 */
const CONSULTATIONS = new Set(['101010', '101032', '101076', '101673', '101710', '107435', '107472']);
export const mustUseThirdParty = (lines) => lines.some((line) => line.situation?.preferential && CONSULTATIONS.has(line.code));

/**
 * Depuis le 1er janvier 2026, aucun supplément pour un patient BIM en ambulatoire, que le médecin
 * soit conventionné ou non. https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/exercice-du-metier/medecins-interdiction-de-facturer-des-supplements-en-ambulatoire-aux-beneficiaires-de-l-intervention-majoree
 */
export const hasForbiddenSupplement = (line, amount, date = new Date()) => dayOf(date) >= '2026-01-01'
  && !line.is_memo && !!line.situation?.preferential && !!line.rate_reason && amount > line.original_honorarium;

/**
 * Part de la mutuelle après une correction des lignes. La facture ne dit pas si le patient est
 * BIM ou a un DMG : on cherche la situation qui explique la part déjà enregistrée. Null si aucune
 * ne convient, si plusieurs donnent des résultats différents, ou si un code n'est pas couvert.
 *
 * @param {{nomenclature_code: string, quantity: number, amount: number}[]} before  lignes d'avant
 */
export function insuranceAfterEdit(before, after, insurance, date) {
  const shareOf = (lines, situation) => lines.reduce((sum, line) => {
    const rate = getOfficialRate(line.nomenclature_code, { ...situation, date });
    if (sum === null || !rate || rate.isOutdated) return null;
    return sum + Math.min(line.amount || 0, (line.quantity || 1) * rate.reimbursed);
  }, 0);
  const results = new Set([true, false]
    .flatMap((preferential) => [true, false].map((hasDmg) => ({ preferential, hasDmg })))
    .filter((situation) => shareOf(before, situation) === insurance)
    .map((situation) => shareOf(after, situation)));
  return results.size === 1 ? [...results][0] : null;
}
