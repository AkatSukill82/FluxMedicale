/**
 * Ce que la mutuelle rembourse et ce qui reste au patient, d'après les tarifs officiels de
 * l'INAMI à la date de la prestation. Les codes du généraliste (src/data/tarifs/officiel.js) sont
 * toujours là ; ceux des autres médecins, bien plus nombreux, arrivent avec specialistRates.js.
 *
 * Module sans écran ni réseau. Tous les montants sont en centimes.
 *
 * Deux choses ne changent pas la part de la mutuelle, et ne sont donc pas demandées :
 *  - l'accréditation : le médecin accrédité a ses propres codes (101076 au lieu de 101032) ;
 *  - la convention : un médecin non conventionné peut demander plus, mais la mutuelle
 *    rembourse autant, et la différence reste au patient.
 */
import { READ_ON, SOURCES, TARIFFS, VALID_UNTIL } from '../../data/tarifs/officiel.js';
import { LANG } from '../../i18n/language.js';
import { addPhrases } from '../../i18n/translate.js';

/** L'INAMI publie ses libellés en français et en néerlandais. En anglais, ils restent en français. */
const addLabels = (rates) => { if (LANG === 'nl') addPhrases(Object.values(rates).map(({ fr, nl }) => [fr, nl])); };
addLabels(TARIFFS);

/** Codes des autres médecins, une fois chargés : même forme que TARIFFS, avec `competences`. */
let specialists = {};
let specialistSources = [];
let shared = {};

/** Range le fichier des spécialistes (src/data/tarifs/specialistes.js), appelé par specialistRates.js. */
export function addSpecialistRates({ TARIFFS: rows, GROUPS, SHARED, SOURCES: sources }) {
  specialists = Object.fromEntries(Object.entries(rows).map(([code, [fr, nl, category, group, periods]]) => (
    [code, { fr, nl, category, periods, competences: GROUPS[group].split(' ') }]
  )));
  addLabels(specialists);
  specialistSources = sources;
  shared = SHARED;
}

const tariffOf = (code) => TARIFFS[code] || specialists[code];

/**
 * Qui peut attester ce code, d'après l'INAMI : noms de compétences, avec MEDECIN pour « tout
 * médecin » et GENERALISTE. Null pour un code personnel, ou tant que le fichier n'est pas chargé.
 */
export const competencesOf = (code) => (TARIFFS[code]
  ? ['GENERALISTE', ...(shared[code]?.split(' ') || [])]
  : specialists[code]?.competences || null);

const pad = (n) => String(n).padStart(2, '0');
/** AAAA-MM-JJ, à l'heure du cabinet pour une date sans texte. */
const dayOf = (value) => (typeof value === 'string'
  ? value.slice(0, 10)
  : `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`);

const showDay = (day) => day.split('-').reverse().join('/');

/** Âge ce jour-là, ou null sans date de naissance. */
export function ageOn(birthDate, date = new Date()) {
  if (!birthDate) return null;
  const day = dayOf(date);
  return Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (day.slice(5) < birthDate.slice(5, 10) ? 1 : 0);
}

const monthsOn = (birthDate, day) => (birthDate
  ? (Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(birthDate.slice(5, 7))
    - (day.slice(8) < birthDate.slice(8, 10) ? 1 : 0)
  : null);

/** Période de tarif d'un code ce jour-là, ou null si le code n'est pas couvert. */
const periodOf = (code, day) => {
  const period = tariffOf(code)?.periods.findLast(([from]) => from <= day);
  if (!period || (day > period[1] && period[1] < VALID_UNTIL)) return null;
  return period;
};

/** Tarifs à essayer dans l'ordre, du plus précis au plus général. */
function situationsFor(variants, { age, months, preferential, hasDmg, careTrajectory, chronic, palliative, referred }) {
  const names = [];
  if (palliative) names.push('palliatif');
  if (careTrajectory) names.push('trajet');
  if (months !== null && months < 6) names.push('moins6mois');
  if (age !== null && age < 5) names.push('moins5');
  if (age !== null && age < 7) names.push('moins7');
  if (!variants.sansDmg) {
    const isYoung = hasDmg && age !== null && age < 25;
    // Jusqu'à 24 ans avec un DMG, un patient BIM ne paie rien : c'est mieux que d'avoir été envoyé.
    if (referred && !(isYoung && preferential)) names.push('envoi');
    if (isYoung) names.push('jeuneDmg');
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
  moins6mois: 'moins de 6 mois', moins5: 'moins de 5 ans', moins7: 'moins de 7 ans', enfant: 'moins de 10 ans', enfantDmg: 'moins de 10 ans', dixAns: 'moins de 25 ans', jeuneDmg: 'moins de 25 ans',
};

/** Pourquoi ce montant, en quelques mots. */
function explain(variants, name, { age, preferential, hasDmg, chronic }) {
  const [fee, bim, std] = variants[name];
  if (fee === 0) return "Honoraire fixé à 0 € par l'INAMI";
  if (Object.keys(variants).length === 1 && bim === fee && std === fee) return 'Entièrement remboursé, pour tous les patients';
  const dependsOnDmg = !['palliatif', 'trajet', 'moins7', 'envoi'].includes(name) && DMG_VARIANTS.some((variant) => variants[variant]);
  return [
    preferential ? 'Tarif BIM' : 'Tarif normal',
    name === 'palliatif' && 'soins palliatifs',
    name === 'trajet' && 'trajet de soins',
    name === 'envoi' && 'envoyé par son généraliste',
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
 * @param {boolean} [options.hasGpDmg]      DMG chez n'importe quel généraliste : c'est ce qui compte pour un
 *   code de spécialiste
 * @param {string} [options.birthDate]      AAAA-MM-JJ
 * @param {boolean} [options.careTrajectory] trajet de soins, conditions remplies
 * @param {boolean} [options.chronic]       statut d'affection chronique (visites)
 * @param {boolean} [options.palliative]    patient palliatif à domicile (AR du 16/02/2009)
 * @param {boolean} [options.referred]      envoyé chez ce spécialiste par son généraliste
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
  const hasDmg = TARIFFS[code] ? patient.hasDmg : patient.hasDmg || patient.hasGpDmg;
  const situation = { ...patient, hasDmg, age, months: monthsOn(birthDate, day) };

  const column = patient.preferential ? 1 : 2;
  const name = situationsFor(variants, situation).find((variant) => Number.isInteger(variants[variant]?.[column]));
  if (!name) return null;
  const [honorarium] = variants[name];
  const reimbursed = variants[name][column];

  const isOutdated = day > validTo;
  const needsAge = age === null && (variants.enfant || variants.moins7 || variants.moins5 || variants.moins6mois || (hasDmg && patient.preferential && variants.jeuneDmg));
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
    source: (TARIFFS[code] ? SOURCES : specialistSources)[source],
  };
}

/** Ce qui change le tarif de ces codes : 'dmg', 'gpDmg', 'referred', 'careTrajectory', 'chronic', 'palliative'. */
export function rateFactors(codes, date = new Date()) {
  const variantsOf = (list) => new Set(list.flatMap((code) => Object.keys(periodOf(code, dayOf(date))?.[3] || {})));
  const variants = variantsOf(codes);
  const hasDmgVariant = (list) => { const names = variantsOf(list); return DMG_VARIANTS.some((name) => names.has(name)); };
  return [
    hasDmgVariant(codes.filter((code) => TARIFFS[code])) && 'dmg',
    // Chez un spécialiste, le DMG ne compte que jusqu'à 24 ans.
    hasDmgVariant(codes.filter((code) => !TARIFFS[code])) && 'gpDmg',
    variants.has('envoi') && 'referred',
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
 * @param {object} [known.patient]  ce que le médecin a noté dans la fiche (bim, bim_note_le,
 *   dmg_au_cabinet, dmg_generaliste)
 * @param {object[]} [known.dmgs]   fiches DMG du patient
 * @param {string} [known.doctorInami]  sans correspondance, un DMG tenu ailleurs ne compte pas
 * @param {string|Date} [known.date]
 * @returns {{ preferential: boolean|null, hasDmg: boolean|null, hasGpDmg: boolean|null, checkedOn: string|null, isOld: boolean }}
 *   `hasGpDmg` : DMG chez n'importe quel généraliste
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
    hasGpDmg: active.length > 0 || hasDmg ? true : patient?.dmg_generaliste ?? (dmgs.length > 0 ? false : null),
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
  for (const [code, { fr, nl, category }] of Object.entries({ ...specialists, ...TARIFFS })) {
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
 * @param {object} situation  { preferential, hasDmg, hasGpDmg, referred, careTrajectory, chronic, palliative, isManual }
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
const GP_CONSULTATIONS = new Set(['101010', '101032', '101076', '101673', '101710', '107435', '107472']);
/**
 * Pour tous les médecins et tous les patients, une consultation à distance passe aussi par le tiers
 * payant depuis le 1er août 2022. https://www.inami.fgov.be/fr/professionnels/info-pour-tous/appliquer-le-tiers-payant
 */
const REMOTE_CONSULTATIONS = new Set(['101673', '101695', '101710', '107472']);

/** Pourquoi le tiers payant est obligatoire : 'distance', 'bim', ou null s'il ne l'est pas. */
export function thirdPartyReason(lines) {
  if (lines.some(({ code }) => REMOTE_CONSULTATIONS.has(code))) return 'distance';
  return lines.some(({ code, situation }) => situation?.preferential && GP_CONSULTATIONS.has(code)) ? 'bim' : null;
}

/**
 * Depuis le 1er janvier 2026, aucun supplément pour un patient BIM en ambulatoire, que le médecin
 * soit conventionné ou non. https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/medecins/exercice-du-metier/medecins-interdiction-de-facturer-des-supplements-en-ambulatoire-aux-beneficiaires-de-l-intervention-majoree
 */
export const forbidsBimSupplement = (date = new Date()) => dayOf(date) >= '2026-01-01';
export const hasForbiddenSupplement = (line, amount, date = new Date()) => forbidsBimSupplement(date)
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
    .flatMap((preferential) => [true, false].flatMap((hasDmg) => [true, false].map((referred) => ({ preferential, hasDmg, referred }))))
    .filter((situation) => shareOf(before, situation) === insurance)
    .map((situation) => shareOf(after, situation)));
  return results.size === 1 ? [...results][0] : null;
}
