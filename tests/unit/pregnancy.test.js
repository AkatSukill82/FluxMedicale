import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { askRecord } from '../../src/components/patients/record/askRecord.js';
import { ageOn, ageText, OUTCOMES, pregnancyOn, problemOf, SOURCES, STATUSES, termFrom, weekDates } from '../../src/components/pregnancy/pregnancy.js';

const today = '2026-12-29';
const values = (fields) => ({ statut: 'EN_COURS', dernieres_regles: '2026-07-11', terme: '2027-04-17', terme_source: 'regles', gestite: '', parite: '', fin: '', issue: '', ...fields });

test('le terme est à 40 semaines, et les semaines se comptent jour par jour, heure d’été comprise', () => {
  assert.equal(termFrom('2026-07-11'), '2027-04-17');
  assert.equal(termFrom(''), '');
  assert.equal(ageText(ageOn({ terme: '2027-04-17' }, today)), '24 semaines + 3 jours');
  assert.equal(ageText(ageOn({ terme: '2027-04-17' }, '2026-07-18')), '1 semaine');
  assert.equal(ageText(ageOn({ terme: '2027-04-17' }, '2027-04-18')), '40 semaines + 1 jour');
  assert.deepEqual([ageOn({ terme: '2027-04-17' }, '2026-07-10'), ageOn({ terme: '2027-04-17' }, '2027-06-30'), ageOn({}, today)], [null, null, null]);
  for (const { week, date } of weekDates({ terme: '2027-04-17' })) assert.deepEqual([ageOn({ terme: '2027-04-17' }, date).weeks, ageOn({ terme: '2027-04-17' }, date).rest], [week, 0]);
});

test('une consultation retrouve la grossesse de ce jour-là, pas après sa fin', () => {
  const before = { id: 'a', terme: '2024-03-10', statut: 'TERMINEE', fin: '2024-03-02' };
  const now = { id: 'b', terme: '2027-04-17', statut: 'EN_COURS' };
  const found = (date) => pregnancyOn([now, before], date)?.id;
  assert.deepEqual([found('2024-01-15'), found('2024-03-02'), found('2024-03-05'), found('2025-06-01'), found(today)], ['a', 'a', undefined, undefined, 'b']);
});

test('le formulaire refuse des dates impossibles, et n’accepte qu’une grossesse en cours', () => {
  const problem = (fields, others = []) => problemOf(values(fields), others, today);
  assert.equal(problem({}), '');
  assert.equal(problem({ dernieres_regles: '', terme: '2027-02-01', terme_source: 'medecin', gestite: '2', parite: '1' }), '');
  assert.match(problem({ dernieres_regles: '2027-01-02' }), /futur/);
  assert.match(problem({ dernieres_regles: '', terme: '' }), /Écrivez la date/);
  assert.match(problem({ terme: '2028-04-17' }), /Vérifiez les dates/);
  assert.match(problem({ terme: '2026-01-17' }), /Vérifiez les dates/);
  assert.match(problem({}, [{ statut: 'EN_COURS' }]), /déjà en cours/);
  assert.equal(problem({}, [{ statut: 'TERMINEE' }]), '');
  assert.match(problem({ gestite: '0' }), /compte dans/);
  assert.match(problem({ parite: '1,5' }), /entier/);
  assert.match(problem({ statut: 'TERMINEE' }), /date de fin/);
  assert.match(problem({ statut: 'TERMINEE', fin: '2026-06-01', issue: 'NAISSANCE' }), /ne va pas avec le terme/);
  assert.match(problem({ statut: 'TERMINEE', fin: '2026-12-20' }), /Choisissez/);
  assert.equal(problem({ statut: 'TERMINEE', fin: '2026-12-20', issue: 'ARRET' }), '');
});

test('l’écran et la table disent la même chose', () => {
  const { statut, issue, terme_source } = JSON.parse(readFileSync(new URL('../../base44/entities/Pregnancy.jsonc', import.meta.url), 'utf8')).properties;
  assert.deepEqual([statut.enum, issue.enum, terme_source.enum], [Object.keys(STATUSES), Object.keys(OUTCOMES), Object.keys(SOURCES)]);
});

test('l’assistant du dossier montre la grossesse, dans les trois langues', () => {
  for (const question of ['Quel est le terme de la grossesse ?', 'Est-elle enceinte ?', 'Is ze zwanger?', 'Is she pregnant?']) {
    assert.deepEqual(askRecord(question, []), { type: 'faits', fact: 'grossesse' }, question);
  }
});
