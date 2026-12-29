import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as lab from '../../src/components/lab/labData.js';

test('graduations rondes, et toutes les valeurs dedans', () => {
  assert.deepEqual(lab.scaleFor([4.2, 5.6, 3.5, 5.1]), [3, 4, 5, 6]);
  assert.deepEqual(lab.scaleFor([0.31, 0.62]), [0.3, 0.4, 0.5, 0.6, 0.7]);
  assert.deepEqual(lab.scaleFor([140, 140]), [140, 145], 'une valeur constante garde un axe proche');
  assert.deepEqual(lab.scaleFor([0, 0]).at(0), 0);
  for (const values of [[1200, 45000], [-3, 4], [0.002, 0.0071], [99.9, 100.1]]) {
    const ticks = lab.scaleFor(values);
    assert.ok(ticks[0] <= Math.min(...values) && ticks.at(-1) >= Math.max(...values), `${values} dans ${ticks}`);
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${ticks.length} graduations`);
  }
});

test('lecture d’une valeur telle que le labo l’imprime', () => {
  for (const [text, number] of [['6,8', 6.8], ['6.8', 6.8], ['1 250', 1250], ['1\u202f250,5', 1250.5], ['-2', -2], ['0', 0]]) assert.equal(lab.readNumber(text), number, text);
  for (const text of ['<5', '> 90', 'négatif', '', '  ', null, '1,2,3', '5 %']) assert.equal(lab.readNumber(text), null, String(text));
});

test('position par rapport aux normes, limites comprises', () => {
  assert.equal(lab.flagOf(3.5, 3.5, 5.1), 'normal');
  assert.equal(lab.flagOf(5.1, 3.5, 5.1), 'normal');
  assert.equal(lab.flagOf(5.2, 3.5, 5.1), 'high');
  assert.equal(lab.flagOf(0, 3.5, null), 'low');
  assert.equal(lab.flagOf(-1, 0, null), 'low', 'une norme à zéro compte');
  assert.equal(lab.flagOf(5, null, null), undefined, 'sans norme, on ne juge pas');
  assert.equal(lab.flagOf(null, 3.5, 5.1), undefined);
});

test('une saisie donne une fiche propre, et la relecture redonne la saisie', () => {
  const row = { name: ' Potassium ', value: '5,6', unit: 'mmol/L', low: '3,5', high: '5,1', code: '2823-3' };
  const [result] = lab.toResults([row, lab.emptyRow(), { ...lab.emptyRow(), name: 'TSH' }]);
  assert.deepEqual(result, {
    name: 'Potassium', value: '5,6', unit: 'mmol/L', code: '2823-3', numeric_value: 5.6, reference_low: 3.5, reference_high: 5.1, flag: 'high',
  });
  assert.deepEqual(lab.toRow(result), { ...row, name: 'Potassium' });
  assert.deepEqual(lab.toResults([{ ...lab.emptyRow(), name: 'CRP', value: '<1', high: '5' }]), [{ name: 'CRP', value: '<1', reference_high: 5 }]);
});

test('erreurs de saisie dites en clair', () => {
  const row = (fields) => ({ ...lab.emptyRow(), ...fields });
  assert.equal(lab.findMistake([row({ name: 'TSH', value: '2' }), row({})]), null);
  assert.match(lab.findMistake([row({ value: '2' })]), /à quelle analyse/);
  assert.match(lab.findMistake([row({ name: 'TSH', value: '2', low: 'abc' })]), /n'est pas un nombre/);
  assert.match(lab.findMistake([row({ name: 'TSH', value: '2', low: '5', high: '1' })]), /dépasse/);
  assert.match(lab.findMistake([row({ name: 'TSH', value: '2' }), row({ name: 'tsh ', value: '3' })]), /deux fois/);
});

test('évolution : par date, une courbe par unité, l’anormal d’abord', () => {
  const report = (id, sample_date, results, status = 'validated') => ({ id, sample_date, results, status });
  const series = lab.buildSeries([
    report('b', '2026-06-01', [{ name: 'Potassium', value: '5,6', unit: 'mmol/L', flag: 'high' }, { name: 'CRP', value: '<1', unit: 'mg/L' }]),
    report('a', '2026-01-01', [{ name: 'potassium', value: '4,2', unit: 'mmol/l', flag: 'normal' }, { name: 'CRP', value: '3', unit: 'mg/L' }]),
    report('c', '2026-07-01', [{ name: 'Potassium', value: '9', unit: 'mmol/L' }], 'archived'),
    report('d', '2026-07-02', [{ name: 'CRP', value: '0,2', unit: 'mg/dL' }]),
  ]);
  assert.deepEqual(series.map((s) => [s.name, s.unit, s.points.map((p) => p.number), s.values.length]), [
    ['Potassium', 'mmol/L', [4.2, 5.6], 2], ['CRP', 'mg/L', [3], 2], ['CRP', 'mg/dL', [0.2], 1],
  ]);
});

test('l’unité et les normes viennent du dernier bilan du patient, jamais de l’app', () => {
  const series = lab.buildSeries([{ id: 'a', sample_date: '2026-01-01', results: [{ name: 'TSH', value: '2', unit: 'mU/L', reference_low: 0.4, reference_high: 4 }] }]);
  assert.deepEqual(lab.suggestFor('tsh', series), { unit: 'mU/L', low: '0,4', high: '4', code: '' });
  assert.deepEqual(lab.suggestFor('Ferritine', series), { unit: 'µg/L', code: '2276-4' });
  assert.deepEqual(lab.suggestFor('Analyse rare', series), {});
});

test('un indicateur inconnu reste signalé, avec un texte lisible', () => {
  assert.equal(lab.isAbnormal({ flag: 'H' }), true);
  assert.equal(lab.flagLabel('H'), 'À vérifier');
  assert.equal(lab.flagLabel('high'), 'Trop haut');
});

test('une valeur écrite avec un point se lit avec une virgule ; le reste ne change pas', () => {
  assert.deepEqual([{ value: '7.1', numeric_value: 7.1 }, { value: '7,1', numeric_value: 7.1 }, { value: '< 0.5' }, { value: '1.234', numeric_value: 1234 }, { value: '12', numeric_value: 12 }, {}].map(lab.shownValue), ['7,1', '7,1', '< 0.5', '1.234', '12', '']);
});
