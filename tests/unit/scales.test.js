import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GOLD_GRADES, GOLD_GROUPS, goldValues, KATZ, katzCareHome, katzHome, katzValues, MMRC, ORIENTATION } from '../../src/components/measures/scales.js';
import { entriesOf, measureSeries, rowsOf } from '../../src/components/measures/measureSeries.js';
import { measureReport } from '../../src/components/measures/measurePdf.js';

const IDS = ['wash', 'dress', 'transfer', 'toilet', 'continence', 'eat'];
/** « 334411 » : se laver, s'habiller, transfert, toilette, continence, manger. */
const scores = (text) => Object.fromEntries(IDS.map((id, i) => [id, Number(text[i])]));

test('Katz : six critères de quatre réponses', () => {
  assert.deepEqual(KATZ.map((c) => c.id), IDS);
  for (const { levels } of [...KATZ, ...ORIENTATION]) assert.equal(new Set(levels).size, 4);
});

test('Katz à domicile : forfaits de l’article 8', () => {
  const cases = {
    111111: 'Aucun', 222222: 'Aucun', 441111: 'Aucun', 314444: 'Aucun', 134444: 'Aucun',
    333111: 'A', 331311: 'A', 333311: 'A', 443411: 'A', 333133: 'A', 331344: 'A', 444422: 'A',
    333331: 'B', 333313: 'B', 333333: 'B', 444431: 'B', 444441: 'B', 344444: 'B', 443444: 'B', 444433: 'B',
    444443: 'C', 444434: 'C', 444444: 'C',
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(katzHome(scores(text)), expected, text);
  assert.equal(katzHome({ ...scores('333333'), eat: undefined }), null, 'incomplet');
  assert.equal(katzHome({ ...scores('333333'), eat: 5 }), null, 'réponse inconnue');
});

test('Katz en maison de repos : catégories de l’annexe 41', () => {
  const of = (text, time = 1, space = 1, hasDementia = false) => katzCareHome({ ...scores(text), time, space }, hasDementia);
  const cases = [
    [['111111'], 'O'], [['222222'], 'O'],
    [['311111'], 'A'], [['131111'], 'A'], [['331111'], 'A'], [['331133'], 'A'], [['111111', 3, 3], 'A'],
    [['333111'], 'B'], [['331311'], 'B'], [['333133'], 'B'], [['311111', 3, 4], 'B'], [['331111', 4, 4], 'B'], [['333311'], 'B'],
    [['333331'], 'C'], [['333313'], 'C'], [['333313', 3, 3], 'C'],
    [['333331', 3, 3], 'Cd'], [['331133', 3, 3], 'Cd'], [['333131', 4, 3], 'Cd'],
    [['333331', 1, 1, true], 'Cd'], [['111111', 1, 1, true], 'D'], [['333311', 1, 1, true], 'D'],
    // Désorienté dans le temps seulement : ce n'est pas la règle.
    [['111111', 4, 2], 'O'], [['333331', 4, 1], 'C'],
    // Le texte officiel ne dit pas où classer ces situations.
    [['113111'], 'À vérifier'], [['111131'], 'À vérifier'], [['111131', 3, 3], 'À vérifier'], [['333313', 1, 1, true], 'À vérifier'],
  ];
  for (const [args, expected] of cases) assert.equal(of(...args), expected, args.join(' '));
  assert.equal(katzCareHome(scores('111111'), false), null, 'sans l’orientation, pas de catégorie');
  assert.equal(katzCareHome(scores('111111'), true), 'D', 'après un bilan spécialisé, l’orientation ne se remplit pas');
});

test('Katz : gardé comme une mesure, avec le détail, sans total', () => {
  const values = katzValues({ ...scores('333331'), time: 1, space: 1 }, false);
  assert.deepEqual(values.map(({ name, text }) => [name, text]), [['Katz, forfait à domicile', 'B'], ['Katz, catégorie en maison de repos', 'C']]);
  assert.match(values[0].formula, /^Se laver 3, S'habiller 3, .*Manger 1$/);
  assert.match(values[1].formula, /Orientation dans le temps 1, Orientation dans l'espace 1$/);
  assert.equal(katzValues(scores('333331'), false).length, 1);
  assert.equal(katzValues({}, false), null);
});

test('GOLD : le médecin choisit, l’app ne classe jamais à sa place', () => {
  const typed = { ratio: 55, fev1: 60, cat: 12, mmrc: 2, exacerbations: 0 };
  assert.equal(goldValues(typed), null);
  assert.equal(goldValues({ ...typed, grade: '2' }), null);
  assert.equal(goldValues({ ...typed, grade: '3', group: 'A' })[0].text, 'GOLD 3, A', 'son choix reste, même s’il s’écarte des chiffres');
  assert.deepEqual(goldValues({ grade: '1', group: 'E' }).map((v) => [v.text, v.formula]), [['GOLD 1, E', undefined]]);
  assert.deepEqual([GOLD_GRADES.map(([code]) => code), GOLD_GROUPS.map(([code]) => code), MMRC.length], [['1', '2', '3', '4'], ['A', 'B', 'E'], 5]);
});

test('GOLD : une valeur impossible est refusée', () => {
  for (const wrong of [{ fev1: 0 }, { fev1: 500 }, { ratio: 0.55 }, { cat: 41 }, { cat: -1 }, { cat: 5.5 }, { mmrc: 5 }, { exacerbations: -1 }, { fev1: NaN }]) assert.equal(goldValues({ grade: '1', group: 'A', ...wrong }), null, JSON.stringify(wrong));
});

test('GOLD : résultat et chiffres comparables dans le temps', () => {
  const at = (id, measured_at, fev1, grade) => ({ id, measured_at, own_values: goldValues({ grade, group: 'B', ratio: 55, fev1, cat: 12, mmrc: 2, exacerbations: 0 }) });
  const rows = rowsOf(measureSeries([at('v2', '2026-12-01T10:00:00Z', 48, '3'), at('v1', '2025-12-01T10:00:00Z', 62, '2')], []));
  const row = (name) => rows.find((r) => r.name === name);
  assert.deepEqual(entriesOf(row('BPCO, degré et groupe GOLD')).map((e) => e.text), ['GOLD 3, B', 'GOLD 2, B']);
  assert.deepEqual(row('VEMS par rapport à la valeur prédite').lines[0].points.map((p) => p.number), [62, 48]);
  assert.equal(row('CAT').lines[0].points.length, 2);
});

test('les échelles s’impriment dans le bilan des mesures', async () => {
  const own_values = [...katzValues({ ...scores('333331'), time: 1, space: 1 }, false), ...goldValues({ grade: '2', group: 'B', ratio: 55, fev1: 62, cat: 12, mmrc: 2, exacerbations: 0 })];
  const doc = await measureReport({ rows: rowsOf(measureSeries([{ id: 'v1', measured_at: '2026-12-01T10:00:00Z', own_values }], [])), patientName: 'Patient Essai', birthDate: '1950-01-01', doctor: {} });
  const printed = doc.output();
  for (const text of ['Katz, forfait', 'Katz, cat', 'GOLD 2, B', 'Se laver 3', 'CAT 12']) assert.ok(printed.includes(text), text);
});
