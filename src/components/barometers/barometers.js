import { addDays, addMonths, differenceInYears, format, parseISO, subMonths } from 'date-fns';
import { compile, dayOf, posedOnly, runAnalysis } from '../analysis/criteria.js';
import { codesIn, isDrug } from '../analysis/vocabulary.js';
import { getDrugName, normalizeText } from '../prescriptions/drugSafety.js';

/**
 * Baromètres de médecine générale (INAMI, KU Leuven, healthdata.be) : FluxMed calcule les totaux du cabinet, comme le
 * demandent les rapports officiels du 2026. Fonctions pures. Rien n'est envoyé : voir docs/barometres.md, qui donne
 * les sources, les équivalences choisies par FluxMed et ce qu'il faut pour relier l'app.
 */

const YEAR = { when: 'last', count: 12, unit: 'months' };
const HALF_YEAR = { when: 'last', count: 6, unit: 'months' };
const lab = (name) => ({ type: 'lab', name, unit: '', op: 'done', period: YEAR });
const measure = (id, name, period) => ({ type: 'measure', key: `base:${id}`, name, unit: '', op: 'done', period });
const noted = (what, period) => ({ type: 'noted', what, period });

const DMG = { type: 'dmg' };
const DIABETES = { type: 'coded', text: 'Diabète' };
const KIDNEY = { type: 'coded', text: 'Insuffisance rénale' };

/** `days` : jours officiels de collecte, mois-jour. `sharing` : dénominateur des chiffres de `prevalence`. */
export const BAROMETERS = [
  {
    id: 'diabete', name: 'Diabète', every: 'tous les 6 mois', days: ['05-28', '11-28'],
    about: 'Patients de 40 ans et plus, avec un diabète codé et leur DMG au cabinet.',
    sharing: [[DMG]],
    prevalence: [['Diabète codé', [DIABETES]], ['Statut BIM', [{ type: 'bim' }]]],
    population: [[DIABETES], [DMG], [{ type: 'age', min: 40 }]],
    indicators: [
      ['HbA1c', 'depuis 1 an', lab('HbA1c')],
      ['Albumine dans les urines', 'depuis 1 an', lab('Albuminurie')],
      ['eGFR', 'depuis 1 an', lab('eGFR')],
      ['Tension', 'depuis 6 mois', measure('systolic', 'Tension maximum', HALF_YEAR)],
      ['IMC', 'depuis 1 an', measure('bmi', 'IMC', YEAR)],
      ['Tour de taille', 'depuis 1 an', noted('waist', YEAR)],
      ['Cholestérol LDL', 'depuis 1 an', lab('Cholestérol LDL')],
      ['Examen des pieds', 'depuis 1 an', noted('feet', YEAR)],
      ['Tabac', 'noté au moins une fois', noted('smoking', null)],
      ['Vaccin contre la grippe', 'depuis 1 an', { type: 'vaccine', vaccine: 'GRIPPE', period: YEAR }],
    ],
    hasAll: true,
    uncoded: { text: 'Diabète', lines: [[{ type: 'problem', text: 'Diabète' }], [{ ...DIABETES, not: true }], [DMG]] },
  },
  {
    id: 'reins', name: 'Insuffisance rénale', every: 'tous les 6 mois', days: ['06-12', '12-12'],
    about: 'Patients avec une insuffisance rénale codée et leur DMG au cabinet.',
    limits: 'La liste officielle complète n\'est pas publique : FluxMed montre seulement les chiffres décrits par Domus Medica.',
    sharing: [[DMG]],
    prevalence: [['Insuffisance rénale codée', [KIDNEY]], ['D\'après le labo', [{ type: 'kidney' }]]],
    population: [[KIDNEY], [DMG]],
    indicators: [['eGFR', 'depuis 1 an', lab('eGFR')]],
    uncoded: { text: 'Insuffisance rénale', lines: [[{ type: 'problem', text: 'Insuffisance rénale' }, { type: 'kidney' }], [{ ...KIDNEY, not: true }], [DMG]] },
  },
  { id: 'antibiotiques', name: 'Antibiotiques', every: 'tous les 3 mois', days: ['03-21', '06-21', '09-21', '12-21'], about: 'Patients vus pour une infection codée, et antibiotique prescrit le même jour.' },
  {
    id: 'dmi', name: 'Qualité du dossier', every: 'tous les 3 mois', days: ['02-16', '05-16', '08-16', '11-16'],
    limits: 'Les 40 indicateurs officiels ne sont pas publics : FluxMed ne les calcule pas encore.',
  },
];
export const barometerOf = (id) => BAROMETERS.find((barometer) => barometer.id === id);

/** Prochaine collecte officielle, le jour même compris. */
export function nextCollection({ days }, today) {
  const year = Number(today.slice(0, 4));
  return [year, year + 1].flatMap((y) => days.map((day) => `${y}-${day}`)).find((day) => day >= today);
}

/** Dernière collecte officielle passée, le jour même compris. */
export function lastCollection({ days }, today) {
  const year = Number(today.slice(0, 4));
  return [year - 1, year].flatMap((y) => days.map((day) => `${y}-${day}`)).findLast((day) => day <= today);
}

/** Chaque chiffre est une analyse de patients : elle s'ouvre, se relit et sert à rappeler. */
export function analysesOf(barometer) {
  const { name, prevalence, sharing, population, indicators = [], hasAll, uncoded } = barometer;
  if (!population) return null;
  const analysis = (title, people, lines) => ({ name: `${name} : ${title}`, scope: 'practice', population: people, indicator: lines });
  return {
    base: analysis('patients suivis', population, []),
    prevalence: prevalence.map(([label, line]) => ({ label, analysis: analysis(label, sharing, [line]) })),
    indicators: [
      ...indicators.map(([label, when, criterion]) => ({ label, when, analysis: analysis(label, population, [[criterion]]) })),
      ...(hasAll ? [{ label: 'Tout est fait', when: `les ${indicators.length} contrôles`, analysis: analysis('tout est fait', population, indicators.map(([, , criterion]) => [criterion])) }] : []),
    ],
    uncoded: { text: uncoded.text, analysis: analysis('sans code', uncoded.lines, []) },
  };
}

const counted = (entry, records, options) => {
  const { yes, population } = runAnalysis(entry.analysis, records.patients, records.index, options);
  return { ...entry, count: yes.length, total: population.length };
};
/** @param {{ patients: object[], index: object }} records  @param {{ user, doctors, at }} options */
export function computeBarometer(barometer, records, options) {
  const { base, prevalence, indicators, uncoded } = analysesOf(barometer);
  return {
    total: runAnalysis(base, records.patients, records.index, options).population.length,
    prevalence: prevalence.map((entry) => counted(entry, records, options)),
    indicators: indicators.map((entry) => counted(entry, records, options)),
    uncoded: { ...uncoded, count: runAnalysis(uncoded.analysis, records.patients, records.index, options).population.length },
  };
}

/** Maladie codée → contrôles du baromètre officiel, pour un seul patient. */
const FOLLOWED = BAROMETERS.filter(({ indicators }) => indicators).map(({ name, population, indicators }) => ({
  name, hasIllness: compile([population[0]]), controls: indicators.map(([label, when, criterion]) => ({ label, when, type: criterion.type, isDone: compile([[criterion]]) })),
}));

/**
 * Contrôles qu'on ne trouve pas dans le dossier d'un patient suivi pour un diabète ou une insuffisance rénale.
 *
 * @returns {{ label: string, when: string, type: string, illness: string }[]}  chaque contrôle une fois
 */
export function missingControls(patient, index, at) {
  const seen = new Set();
  return FOLLOWED.filter(({ hasIllness }) => hasIllness(patient, index, at).ok)
    .flatMap(({ name, controls }) => controls.filter(({ label, isDone }) => {
      if (seen.has(label)) return false;
      seen.add(label);
      const { ok, exempt } = isDone(patient, index, at);
      return !ok && !exempt;
    }).map(({ label, when, type }) => ({ label, when, type, illness: name })));
}

// ─── Antibiotiques ───

const [RATHER_FEW, RATHER_MANY] = [['max', 20], ['min', 80]];
/**
 * Les sept infections : code CISP-2 officiel, codes CIM-10 équivalents (choisis par FluxMed), âges officiels, âges
 * visés par la cible (`aim`), premier choix de la BAPCOC et cible d'Adriaenssens et al.
 */
export const INFECTIONS = [
  { code: 'R74', name: 'Rhume, pharyngite', cisp: ['R74'], cim: ['J00', 'J02', 'J06'], not: ['J02.0'], ages: [0, 1, 2, 18, 65], aim: { from: 1, text: '1 an et plus' }, first: ['pheneticillin'], target: RATHER_FEW },
  { code: 'R75', name: 'Sinusite', cisp: ['R75'], cim: ['J01', 'J32'], ages: [0, 2, 18, 65], aim: { from: 18, text: '18 ans et plus' }, first: ['amoxicillin'], target: RATHER_FEW },
  { code: 'R76', name: 'Angine', cisp: ['R76', 'R72'], cim: ['J03', 'J02.0', 'J36'], ages: [0, 1, 2, 18, 65], aim: { from: 1, text: '1 an et plus' }, first: ['pheneticillin'], target: RATHER_FEW },
  { code: 'R78', name: 'Bronchite, bronchiolite', cisp: ['R78'], cim: ['J20', 'J21', 'J22', 'J40'], ages: [0, 2, 18, 65, 75], aim: { from: 18, to: 75, text: '18 à 74 ans' }, first: ['amoxicillin'], firstChild: ['amoxicillin', 'azithromycin'], firstAdult: ['amoxicillin', 'amoxiclav'], target: ['max', 30] },
  { code: 'R81', name: 'Pneumonie', cisp: ['R81'], cim: ['J12', 'J13', 'J14', 'J15', 'J16', 'J17', 'J18'], ages: [0, 2, 18, 65], aim: { from: 18, to: 65, text: '18 à 64 ans' }, firstChild: ['amoxicillin', 'azithromycin'], firstAdult: ['amoxicillin', 'amoxiclav'], target: ['min', 90] },
  { code: 'H71', name: 'Otite moyenne', cisp: ['H71'], cim: ['H65.0', 'H65.1', 'H66.0', 'H66.4', 'H66.9'], ages: [0, 2, 18, 65], aim: { from: 2, text: '2 ans et plus' }, first: ['amoxicillin'], target: RATHER_FEW },
  { code: 'U71', name: 'Cystite', cisp: ['U71'], cim: ['N30', 'N39.0'], ages: [0, 2, 18, 65], womenFrom: 18, aim: { from: 18, text: 'Femmes de 18 ans et plus' }, first: ['nitrofurantoin'], target: RATHER_MANY },
];
export const FIRST_CHOICE_TARGET = 80;
export const QUINOLONE_TARGET = 5;

const ANTIBIOTICS = [
  ['pheneticillin', 'J01CE05', /\b(ph?eneticill?in|broxil)/], ['amoxiclav', 'J01CR02', /\b(amoxi ?clav|augmentin)|\bamoxicill?in\w* .*\bclavula/], ['amoxicillin', 'J01CA04', /\b(amoxicill?in|clamoxyl)/],
  ['azithromycin', 'J01FA10', /\b(azith?romyc|zith?romax)/], ['nitrofurantoin', 'J01XE', /\b(nitrofuranto|furadantin)/], ['quinolone', 'J01M', /\b\w*floxacin/],
];
/** Pas des antibiotiques du baromètre, même si leur famille chimique en fait partie. */
const NOT_ANTIBIOTIC = /\b(sulfasalazin|salazopyrin|sulfadiazin|flammazine)/;

/** « amoxicillin », « other »… ; null si ce n'est pas un antibiotique. Le code ATC décide, le nom à défaut. */
export function antibioticKind(drug) {
  const atc = String(drug?.atc_code || '').toUpperCase();
  if (atc) return atc.startsWith('J01') ? ANTIBIOTICS.find(([, code]) => atc.startsWith(code))?.[0] || 'other' : null;
  const name = normalizeText([getDrugName(drug), drug?.substance_name, drug?.dci].filter(Boolean).join(' '));
  const known = ANTIBIOTICS.find(([, , pattern]) => pattern.test(name))?.[0];
  return known || (isDrug(drug, 'antibiotique') && !NOT_ANTIBIOTIC.test(name) ? 'other' : null);
}

const iso = (date) => format(date, 'yyyy-MM-dd');
/** Le trimestre en cours, et le dernier terminé : chacun va du 21 au 20, trois mois plus tard. */
export function antibioticPeriods(today) {
  const next = nextCollection(barometerOf('antibiotiques'), iso(addDays(parseISO(today), 1)));
  const start = subMonths(parseISO(next), 3);
  const periodFrom = (from) => ({ from: iso(from), to: iso(addDays(addMonths(from, 3), -1)) });
  return { current: periodFrom(start), last: periodFrom(subMonths(start, 3)) };
}

const infectionsIn = (diagnosis) => {
  const codes = codesIn(posedOnly(diagnosis));
  return INFECTIONS.filter(({ cisp, cim, not = [] }) => codes.some(({ code, system }) => (system === 'CISP' ? cisp : cim).some((start) => code.startsWith(start))
    && !(system === 'CIM' && not.some((start) => code.startsWith(start)))));
};
const ageGroup = (ages, age) => ages.findLast((from) => age >= from);
export const ageText = (ages, from) => {
  const to = ages[ages.indexOf(from) + 1];
  return to === undefined ? `${from} ans et plus` : from === 0 ? `moins de ${to === 1 ? '1 an' : `${to} ans`}` : to - from === 1 ? `${from} an` : `${from} à ${to - 1} ans`;
};

/**
 * Un patient compte une fois par infection et par période : traité si un antibiotique est prescrit le jour d'une de
 * ces visites. `cases` : tous ; `count` : ceux de l'âge visé par la cible.
 */
export function antibioticUse(records, { from, to }, options) {
  const { population } = runAnalysis({ scope: 'practice', population: [] }, records.patients, records.index, options);
  const found = new Map(INFECTIONS.map(({ code }) => [code, []]));
  population.forEach(({ patient }) => {
    if (!patient.birthDate) return;
    const visits = records.index.of('Consultation', patient).filter((x) => x.statut !== 'Brouillon' && x.diagnostic)
      .map((x) => ({ day: dayOf(x.date_consultation), infections: infectionsIn(x.diagnostic) })).filter(({ day, infections }) => day >= from && day <= to && infections.length);
    if (!visits.length) return;
    const prescribed = records.index.of('Prescription', patient).filter((p) => p.statut_recip_e !== 'Annulé')
      .flatMap((p) => (p.medicaments || []).map((drug) => ({ day: dayOf(p.date_prescription), kind: antibioticKind(drug), name: getDrugName(drug) }))).filter(({ kind }) => kind);
    INFECTIONS.forEach((infection) => {
      const days = visits.filter(({ infections }) => infections.includes(infection)).map(({ day }) => day).sort();
      if (!days.length) return;
      const age = differenceInYears(parseISO(days[0]), parseISO(patient.birthDate));
      if (infection.womenFrom <= age && patient.gender !== 'female') return;
      const drugs = prescribed.filter(({ day }) => days.includes(day));
      const first = (age < 18 ? infection.firstChild : infection.firstAdult) || infection.first;
      found.get(infection.code).push({
        patient, age, day: days.at(-1), group: ageGroup(infection.ages, age), drugs: [...new Set(drugs.map(({ name }) => name))], isAimed: age >= infection.aim.from && age < (infection.aim.to ?? 200),
        isTreated: drugs.length > 0, isFirst: drugs.some(({ kind }) => first.includes(kind)), isQuinolone: drugs.some(({ kind }) => kind === 'quinolone'),
      });
    });
  });
  const sums = (cases) => {
    const treated = cases.filter(({ isTreated }) => isTreated);
    return { count: cases.length, treated: treated.length, first: treated.filter(({ isFirst }) => isFirst).length, quinolone: treated.filter(({ isQuinolone }) => isQuinolone).length };
  };
  return INFECTIONS.map((infection) => {
    const cases = found.get(infection.code);
    return { infection, cases, ...sums(cases.filter(({ isAimed }) => isAimed)), byAge: infection.ages.map((age) => ({ age: ageText(infection.ages, age), ...sums(cases.filter(({ group }) => group === age)) })) };
  });
}

/** Ce qui partirait : des totaux, jamais un patient. */
export function totalsOf(barometer, { result, use, period }) {
  if (use) {
    return [['Infection', 'Code CISP-2', 'Âge', 'Du', 'Au', 'Patients', 'Avec antibiotique', 'Premier choix', 'Quinolone'],
      ...use.flatMap(({ infection, byAge }) => byAge.map((g) => [infection.name, infection.code, g.age, period.from, period.to, g.count, g.treated, g.first, g.quinolone]))];
  }
  return [['Baromètre', 'Chiffre', 'Patients', 'Sur'],
    ...[...result.prevalence, ...result.indicators].map(({ label, when, count, total }) => [barometer.name, [label, when].filter(Boolean).join(', '), count, total])];
}
