import assert from 'node:assert/strict';
import { test } from 'node:test';
import { momentsOf, readSteps, scheduleText, stepLines, stepsDuration, stepsText, withFood } from '../../src/components/medications/posology.js';

test('la posologie s’écrit dans la langue du médecin et se relit dans les trois', () => {
  const twice = { morning: 1, noon: 0, evening: 2, night: 0 };
  assert.equal(scheduleText(twice, 'after', 'fr'), '1 matin, 2 soir, après repas');
  assert.equal(scheduleText(twice, 'after', 'nl'), '1 ochtend, 2 avond, na de maaltijd');
  assert.equal(scheduleText({ morning: 1 }, '', 'fr'), '1x/jour (1 matin)');
  assert.equal(scheduleText({}, 'after', 'fr'), '');
  for (const lang of ['fr', 'nl', 'en']) {
    assert.deepEqual(momentsOf(scheduleText(twice, 'before', lang)), { matin: '1', soir: '2' }, lang);
    assert.deepEqual(momentsOf(scheduleText({ night: 1 }, '', lang)), { coucher: '1' }, lang);
  }
  assert.deepEqual(momentsOf('1 matin et soir'), { matin: '1', soir: '1' });
  assert.deepEqual([momentsOf('1 matin, si douleur'), momentsOf('1 à 2 le soir'), momentsOf('1 matin, 2 matin'), momentsOf('')], [null, null, null, null]);
});

test('la mention des repas se remplace sans toucher au reste', () => {
  assert.equal(withFood('2 gélules le soir, avant repas', 'after', 'fr'), '2 gélules le soir, après repas');
  assert.equal(withFood('2 gélules le soir', 'indifferent', 'fr'), '2 gélules le soir');
  assert.equal(withFood('2 gélules le soir, avant repas', 'indifferent', 'fr'), '2 gélules le soir');
});

test('une dose par paliers s’écrit, se compte et se relit', () => {
  const steps = [{ dose: '16 mg le matin', count: '5', unit: 'jours' }, { dose: '8 mg le matin', count: '1', unit: 'semaines' }, { dose: ' ', count: '3', unit: 'jours' }];
  const text = stepsText(steps, 'fr');
  assert.equal(text, '16 mg le matin pendant 5 jours, puis 8 mg le matin pendant 1 semaine');
  assert.equal(stepsDuration(steps), '12 jours');
  assert.equal(stepsDuration(steps.map((step) => ({ ...step, unit: 'semaines' }))), '6 semaines');
  assert.deepEqual(stepLines(text), ['16 mg le matin pendant 5 jours', 'puis 8 mg le matin pendant 1 semaine']);
  for (const lang of ['fr', 'nl', 'en']) assert.deepEqual(readSteps(stepsText(steps, lang)), steps.slice(0, 2), lang);
  assert.deepEqual([readSteps('1 matin'), readSteps('1 matin, puis on verra'), stepLines('1 matin')], [null, null, null]);
});
