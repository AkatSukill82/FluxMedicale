import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHEET_LANGUAGES, sheetRows, treatmentSheet } from '../../src/components/medications/treatmentSheet.js';

const lines = [
  { title: 'Metformine 850 mg', posology: '1 matin et soir', text: '' },
  { title: 'Medrol 16 mg', posology: '16 mg le matin pendant 5 jours, puis 8 mg le matin pendant 1 semaine', text: '' },
  { title: 'Paracétamol 1 g', posology: '1 à 3 par jour si douleur', text: '' },
  { title: 'Sintrom', text: 'Sintrom selon INR' },
];

test('une posologie claire va dans les cases, une autre reste telle quelle', () => {
  const [clear, stepped, unclear, free] = sheetRows(lines, SHEET_LANGUAGES.nl);
  assert.deepEqual(clear, ['Metformine 850 mg', '1', '', '1', '', '']);
  assert.equal(stepped[5], '16 mg le matin pendant 5 jours\npuis 8 mg le matin pendant 1 semaine');
  assert.deepEqual(unclear, ['Paracétamol 1 g', '', '', '', '', '1 à 3 par jour si douleur']);
  assert.equal(free[0], 'Sintrom selon INR');
  const [meal] = sheetRows([{ title: 'Metformine', posology: '1 matin, 1 soir, avant repas' }], SHEET_LANGUAGES.nl);
  assert.deepEqual(meal, ['Metformine', '1', '', '1', '', 'Voor de maaltijd'], 'la mention des repas n’est jamais perdue');
  for (const words of Object.values(SHEET_LANGUAGES)) assert.equal(words.head.length, 6);
});

test('la feuille s’imprime, même sans traitement', () => {
  const sheet = (list) => treatmentSheet({ patient: { birthDate: '1954-03-08' }, name: 'Georges Essai', allergies: 'Pénicilline', lines: list, doctor: { full_name: 'Dr Essai' }, language: 'fr' }).output();
  assert.match(sheet(lines), /Metformine 850 mg/);
  assert.match(sheet([]), /Aucun traitement/);
});
