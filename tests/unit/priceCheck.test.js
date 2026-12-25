import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPrices, insuranceProblems, isChecked } from '../../src/components/facturation/priceCheck.js';

const date = '2026-12-24';
const plain = (text) => text.replace(/\u00a0/g, ' ');
const check = (lines, options) => {
  const result = checkPrices(lines, { date, birthDate: '1986-05-01', ...options });
  return { ...result, texts: result.lines.map(({ text }) => plain(text)), verdicts: result.lines.map(({ verdict }) => verdict) };
};
const CONSULTATION = { code: '101032', price: 2350 };

test('tout se vérifie, sauf un eAttest', () => {
  assert.deepEqual(['EATTEST', 'EFACT', 'PAPER', 'STANDARD'].map(isChecked), [false, true, true, true]);
});

test('un bon prix, avec ce que paient la mutuelle et le patient', () => {
  const normal = check([CONSULTATION]);
  assert.deepEqual([normal.isGood, normal.insurer, normal.patient], [true, 1750, 600]);
  assert.match(normal.texts[0], /^Code 101032 : 23,50 €, c'est le tarif officiel\.$/);
  const bim = check([CONSULTATION], { situation: { preferential: true } });
  assert.deepEqual([bim.isGood, bim.insurer, bim.patient], [true, 2200, 150]);
  const twice = check([{ ...CONSULTATION, quantity: 2 }]);
  assert.deepEqual([twice.insurer, twice.patient], [3500, 1200]);
});

test('un prix trop haut : interdit au médecin conventionné et pour un patient BIM, permis sinon', () => {
  const lines = [{ ...CONSULTATION, price: 3000 }];
  const conventioned = check(lines);
  assert.deepEqual([conventioned.isGood, conventioned.verdicts, conventioned.lines[0].official], [false, ['wrong'], 2350]);
  assert.match(conventioned.texts[0], /30,00 € demandés, le tarif officiel est de 23,50 €\. Un médecin conventionné/);
  const free = check(lines, { isConventioned: false });
  assert.deepEqual([free.isGood, free.verdicts, free.insurer, free.patient], [true, ['extra'], 1750, 1250], 'la mutuelle ne rembourse pas plus');
  const bim = check(lines, { isConventioned: false, situation: { preferential: true } });
  assert.deepEqual([bim.isGood, bim.verdicts], [false, ['wrong']]);
  assert.match(bim.texts[0], /aucun supplément n'est permis/);
});

test('un prix trop bas, ou une part de la mutuelle fausse', () => {
  assert.deepEqual(check([{ ...CONSULTATION, price: 2000 }]).verdicts, ['wrong']);
  const share = check([{ ...CONSULTATION, reimbursed: 1763 }]);
  assert.deepEqual(share.verdicts, ['wrong']);
  assert.match(share.texts[0], /la mutuelle rembourse 17,50 €, pas 17,63 €/);
  assert.deepEqual(check([{ ...CONSULTATION, reimbursed: 1750 }]).verdicts, ['good']);
});

test('un code inconnu ou absent ne passe jamais pour vérifié', () => {
  const unknown = check([CONSULTATION, { code: '999999', price: 1000 }]);
  assert.deepEqual([unknown.isGood, unknown.verdicts, unknown.insurer, unknown.patient], [false, ['good', 'unsure'], null, null]);
  const uncoded = check([CONSULTATION, { label: 'Certificat pour assurance', price: 2000 }]);
  assert.deepEqual([uncoded.isGood, uncoded.verdicts, uncoded.insurer, uncoded.patient], [true, ['good', 'free'], 1750, 2600]);
  assert.match(uncoded.texts[1], /^Certificat pour assurance : sans code INAMI/);
  const noAge = check([{ code: '103132', price: 4856 }], { birthDate: undefined });
  assert.deepEqual([noAge.isGood, noAge.verdicts], [false, ['unsure']], 'sans date de naissance, le tarif dépend d’une information qui manque');
  const nextYears = check([CONSULTATION], { date: '2029-03-01' });
  assert.equal(nextYears.isGood, false, 'tarif périmé');
});

test('la fiche du patient : ce qui ferait refuser la facture', () => {
  const patient = { identifier: [{ system: 'x/ssin', value: '85073003328' }], mutuelle: 'Solidaris' };
  const status = { preferential: false, isOld: false };
  const problems = (more = {}) => insuranceProblems({ patient, status, date, isPreferential: false, ...more });
  assert.deepEqual(problems(), []);
  assert.match(problems({ patient: { ...patient, identifier: [] } })[0], /numéro national manque/);
  assert.match(problems({ patient: { ...patient, identifier: [{ system: 'x/ssin', value: '85073003329' }] } })[0], /pas valable/);
  assert.match(problems({ patient: { ...patient, mutuelle: ' ' } })[0], /mutuelle n'est pas notée/);
  assert.match(problems({ patient: { ...patient, statut: 'Décédé' } })[0], /décédé/);
  assert.match(problems({ insured: { insurance_period_end: '2026-06-30' } })[0], /s'arrêtait le 30\/06\/2026/);
  assert.deepEqual(problems({ insured: { insurance_period_end: '2026-12-31' } }), []);
  assert.match(problems({ status: { preferential: null } })[0], /BIM n'est pas noté/);
  assert.match(problems({ status: { preferential: false, isOld: true } })[0], /à revérifier/);
  assert.match(problems({ status: { preferential: true, isOld: false } })[0], /La fiche dit que le patient est BIM/);
});
