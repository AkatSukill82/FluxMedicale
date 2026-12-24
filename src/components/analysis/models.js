import { PROGRAMS } from '../recalls/recalls.js';

const last = (count, unit) => ({ when: 'last', count, unit });
const age = (min, max) => ({ type: 'age', min, ...(max && { max }) });
const vaccine = (name, period) => ({ type: 'vaccine', vaccine: name, period });
const problem = (text) => ({ type: 'problem', text });
const drug = (family) => ({ type: 'drug', family, period: null });
const screening = (program) => ({
  name: `Dépistage du ${PROGRAMS[program].label.toLowerCase()}`,
  population: [[age(PROGRAMS[program].from, PROGRAMS[program].to)], ...(PROGRAMS[program].gender ? [[{ type: 'gender', value: PROGRAMS[program].gender }]] : [])],
  indicator: [[{ type: 'screening', program, period: last(program === 'COL_UTERUS' ? 5 : 2, 'years') }]],
});

/**
 * Analyses prêtes à l'emploi. Ce sont des recherches fréquentes, pas des recommandations :
 * chaque âge et chaque délai se change.
 */
export const MODELS = [
  ['Vaccins', [
    { name: 'Grippe, 65 ans et plus', population: [[age(65)]], indicator: [[vaccine('GRIPPE', { when: 'season' })]] },
    { name: 'COVID-19, 65 ans et plus', population: [[age(65)]], indicator: [[vaccine('COVID', { when: 'season' })]] },
    { name: 'Pneumocoque, 65 ans et plus', population: [[age(65)]], indicator: [[vaccine('PNEUMOCOQUE', null)]] },
    { name: 'Tétanos, depuis 10 ans', population: [[age(18)]], indicator: [[vaccine('TETANOS', last(10, 'years'))]] },
    { name: 'Rappels de vaccins dépassés', population: [], indicator: [[{ type: 'vaccineDue' }]] },
  ]],
  ['Maladies chroniques', [
    { name: 'Diabète : HbA1c depuis 6 mois', population: [[problem('Diabète')]], indicator: [[{ type: 'lab', name: 'HbA1c', unit: '%', op: 'done', period: last(6, 'months') }]] },
    { name: 'Hypertension : tension depuis 1 an', population: [[problem('Hypertension artérielle')]], indicator: [[{ type: 'measure', key: 'base:systolic', name: 'Tension maximum', unit: 'mmHg', op: 'done', period: last(12, 'months') }]] },
    { name: 'BPCO : vaccin contre la grippe', population: [[problem('BPCO')]], indicator: [[vaccine('GRIPPE', { when: 'season' })]] },
  ]],
  ['Médicaments', [
    { name: '75 ans et plus, 5 médicaments ou plus', population: [[age(75)]], indicator: [[{ type: 'drugCount', min: 5 }]] },
    { name: 'Benzodiazépine en cours, 65 ans et plus', population: [[age(65)]], indicator: [[drug('benzodiazepine')]] },
  ]],
  ['Dépistages', Object.keys(PROGRAMS).map(screening)],
  ['Cabinet', [
    { name: 'Pas vus depuis 2 ans', population: [], indicator: [[{ type: 'visit', min: 1, period: last(2, 'years'), not: true }]] },
    { name: 'Sans DMG au cabinet', population: [], indicator: [[{ type: 'dmg', not: true }]] },
  ]],
].map(([group, list]) => ({ group, list }));
