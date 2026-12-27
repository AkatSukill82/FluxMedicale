import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as server from '../../base44/shared/practice.ts';
import { ageText, familyOf, linkProblem, relationChoices, relationLabel } from '../../src/components/patients/family.js';
import { familyHome, sharePracticeRecords } from '../../src/lib/practice.js';

const person = (id, given, gender, birthDate, fields) => ({ id, name: [{ use: 'official', family: 'Dubois', given: [given] }], gender, birthDate, ...fields });
const zoe = person('zoe', 'Zoé', 'female', '2018-03-01');
const anne = person('anne', 'Anne', 'female', '1985-01-01', { telecom: [{ system: 'phone', value: '0470 00 00 10' }] });
const luc = person('luc', 'Luc', 'male', '1984-01-01');
const max = person('max', 'Max', 'unknown', '2020-01-01');
const link = (id, patient_id, relation, fields) => ({ id, patient_id, relation, ...fields });
const links = [
  link('l1', 'zoe', 'FRATRIE', { related_patient_id: 'max' }),
  link('l2', 'zoe', 'PARENT', { related_patient_id: 'anne' }),
  link('l3', 'luc', 'ENFANT', { related_patient_id: 'zoe' }),
  link('l4', 'zoe', 'GRAND_PARENT', { related_name: 'Rose Dubois', related_phone: '081 00 00 10', related_gender: 'female' }),
  link('l5', 'zoe', 'AUTRE', { related_patient_id: 'ailleurs', relation_note: 'marraine' }),
  link('l6', 'anne', 'EPOUX', { related_patient_id: 'luc' }),
];
const all = [zoe, anne, luc, max];
const seen = (patient, patients = all) => familyOf(patient, links, patients).map((m) => [m.name, m.label]);

test('un seul lien se lit des deux côtés, avec le bon mot', () => {
  assert.deepEqual(seen(zoe), [['Luc Dubois', 'Père'], ['Anne Dubois', 'Mère'], ['Max Dubois', 'Frère ou sœur'], ['Rose Dubois', 'Grand-mère']]);
  assert.deepEqual(seen(anne), [['Luc Dubois', 'Mari'], ['Zoé Dubois', 'Fille']]);
  assert.deepEqual(seen(luc), [['Anne Dubois', 'Épouse'], ['Zoé Dubois', 'Fille']]);
  assert.deepEqual(seen(max), [['Zoé Dubois', 'Sœur']]);
  const [, mother, , grandmother] = familyOf(zoe, links, all);
  assert.deepEqual([mother.phone, mother.patient.id, mother.relation], ['0470 00 00 10', 'anne', 'PARENT']);
  assert.deepEqual([grandmother.phone, grandmother.patient], ['081 00 00 10', null]);
});

test('un dossier que la personne ne peut pas lire n’est pas mentionné', () => {
  assert.doesNotMatch(JSON.stringify(seen(zoe)), /marraine|ailleurs/);
  assert.deepEqual(seen(zoe, []), [['Rose Dubois', 'Grand-mère']]);
});

test('tous les liens ont un inverse qui revient au premier', () => {
  for (const { relation } of relationChoices('female')) {
    const [back] = familyOf(anne, [link('x', 'zoe', relation, { related_patient_id: 'anne' })], all);
    const [again] = familyOf(zoe, [link('y', 'anne', back.relation, { related_patient_id: 'zoe' })], all);
    assert.equal(again.relation, relation);
  }
});

test('« Autre lien » reste vrai des deux côtés', () => {
  const godmother = [link('x', 'zoe', 'AUTRE', { related_patient_id: 'anne', relation_note: 'marraine' })];
  assert.equal(familyOf(zoe, godmother, all)[0].label, 'marraine');
  assert.equal(familyOf(anne, godmother, all)[0].label, 'Lien noté dans son dossier : marraine');
});

test('le choix du lien suit le sexe de la personne', () => {
  const words = (...args) => relationChoices(...args).map((c) => c.label);
  assert.ok(words('female').includes('Sa mère') && !words('female').includes('Son père'));
  assert.ok(words('male').includes('Son père') && words(undefined).includes('Son parent'));
  assert.deepEqual(words(undefined, false).slice(0, 2), ['Sa mère', 'Son père'], 'sans dossier, les deux mots sont proposés');
  assert.equal(new Set(words(undefined, false)).size, words(undefined, false).length);
  assert.equal(relationLabel('PARENT', 'female'), 'Mère');
});

test('liens refusés : soi-même, deux fois la même paire, un parent plus jeune', () => {
  const problem = (person_, relation) => linkProblem({ patient: zoe, person: person_, relation, links });
  assert.match(problem(zoe, 'FRATRIE'), /lui-même/);
  assert.match(problem(anne, 'TUTEUR'), /déjà liés/);
  assert.match(problem(luc, 'PARENT'), /déjà liés/, 'même si le lien a été noté de l’autre côté');
  const [young, old] = [person('jeune', 'Tom', 'male', '2022-01-01'), person('vieux', 'Paul', 'male', '1950-01-01')];
  assert.equal(problem(young, 'PARENT'), 'Tom Dubois n\'est pas plus âgé que Zoé Dubois. Vérifiez le lien ou les dates de naissance.');
  assert.match(problem(old, 'ENFANT'), /Zoé Dubois n'est pas plus âgée/);
  for (const [who, relation] of [[old, 'PARENT'], [young, 'ENFANT'], [young, 'FRATRIE'], [young, undefined], [null, 'PARENT']]) assert.equal(problem(who, relation), '');
});

test('âge en mois avant deux ans', () => {
  const today = new Date('2026-12-24');
  assert.deepEqual(['2026-10-01', '2024-12-01', '2027-01-01', '', undefined].map((d) => ageText(d, today)), ['2 mois', '2 ans', '', '', '']);
});

test('un lien suit le plus fermé des deux dossiers, côté navigateur comme côté serveur', () => {
  const shared = { cabinet_id: 'oak', created_by_id: 'ann' };
  const refused = { cabinet_id: '', created_by_id: 'ann', partage_medecin_id: 'tom' };
  const cases = [
    [shared, shared, 'oak'], [shared, refused, 'tom'], [refused, shared, 'tom'], [refused, refused, 'tom'],
    [refused, { cabinet_id: '', created_by_id: 'ann' }, ''], [shared, { cabinet_id: 'elm' }, ''],
    [{ created_by_id: 'ann' }, { cabinet_id: 'ann' }, 'ann'], [shared, { created_by_id: 'ann' }, 'ann'], [shared, { cabinet_id: '' }, ''],
  ];
  for (const [one, other, expected] of cases) {
    assert.equal(familyHome(one, other), expected, JSON.stringify([one, other]));
    assert.equal(server.familyHome(one, other), expected, JSON.stringify([one, other]));
  }
});

test('un nouveau lien ne trahit pas un patient qui refuse le partage', async () => {
  const records = { a: { id: 'a', cabinet_id: 'oak' }, b: { id: 'b', cabinet_id: '', partage_medecin_id: 'tom' }, c: { id: 'c', cabinet_id: 'oak' } };
  const client = sharePracticeRecords({
    auth: { me: async () => ({ id: 'tom', role: 'editor', cabinet_id: 'oak', cabinet_membre: 'oui' }) },
    entities: { FamilyLink: { create: async (r) => r, update: async (_, r) => r }, Patient: { filter: async ({ id }) => [records[id]].filter(Boolean) } },
  });
  const home = async (related_patient_id) => (await client.entities.FamilyLink.create({ patient_id: 'a', related_patient_id })).cabinet_id;
  assert.deepEqual([await home('b'), await home('c'), await home(undefined), await home('illisible')], ['tom', 'oak', 'oak', '']);
  assert.deepEqual(await client.entities.FamilyLink.update('x', { patient_id: 'a', related_patient_id: 'c', relation: 'PARENT' }), { relation: 'PARENT' }, 'un lien ne change pas de dossier');
});
