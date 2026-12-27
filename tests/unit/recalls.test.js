import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueBaseVaccines, dueScreenings, dueTasks, dueVaccines, groupByPatient, horizon, isMine, nextScreening } from '../../src/components/recalls/recalls.js';

const today = new Date(2026, 11, 24);
const person = (birthDate, gender = 'female', more) => ({ id: 'p', birthDate, gender, ...more });
const programs = (patient, records) => dueScreenings(patient, records, today).map((s) => s.program);

test('programmes selon l’âge et le sexe', () => {
  assert.deepEqual(programs(person('2002-12-24')), [], '24 ans');
  assert.deepEqual(programs(person('2001-12-24')), ['COL_UTERUS'], '25 ans aujourd’hui');
  assert.deepEqual(programs(person('1976-12-24')), ['SEIN', 'COLORECTAL', 'COL_UTERUS'], '50 ans aujourd’hui');
  assert.deepEqual(programs(person('1976-12-25')), ['COL_UTERUS'], '50 ans demain');
  assert.deepEqual(programs(person('1960-01-01')), ['SEIN', 'COLORECTAL'], '66 ans');
  assert.deepEqual(programs(person('1956-01-01')), ['COLORECTAL'], '70 ans');
  assert.deepEqual(programs(person('1951-12-24')), [], '75 ans');
  assert.deepEqual(programs(person('1966-01-01', 'male')), ['COLORECTAL']);
});

test('rien à proposer sans date de naissance, ni à un patient décédé, inactif ou au traitement limité', () => {
  assert.deepEqual(programs(person(undefined)), []);
  for (const more of [{ statut: 'Décédé' }, { statut: 'Inactif' }, { processing_restricted: true }]) {
    assert.deepEqual(programs(person('1966-01-01', 'female', more)), []);
  }
});

test('un dépistage noté repousse le rappel, le plus récent compte', () => {
  const patient = person('1966-01-01', 'male');
  const done = (done_at, next_due, status = 'FAIT') => ({ program: 'COLORECTAL', status, done_at, next_due });
  assert.deepEqual(programs(patient, [done('2026-06-01', '2028-06-01')]), []);
  assert.deepEqual(programs(patient, [done('2024-12-20', '2026-12-20')]), ['COLORECTAL'], 'échu');
  assert.deepEqual(programs(patient, [done('2025-01-24', '2027-01-24')]), ['COLORECTAL'], 'un mois à l’avance');
  assert.deepEqual(programs(patient, [done('2025-01-25', '2027-01-25')]), []);
  assert.deepEqual(programs(patient, [done('2022-01-01', '2024-01-01'), done('2026-01-01', '2028-01-01')]), []);
  assert.deepEqual(programs(patient, [done('2024-01-01', '')]), [], 'après une coloscopie, le médecin décide');
  assert.deepEqual(programs(patient, [done('', '', 'NON_CONCERNE')]), []);
});

test('date du dépistage suivant', () => {
  assert.equal(nextScreening('SEIN', 'Mammotest', '2026-06-10'), '2028-06-10');
  assert.equal(nextScreening('COL_UTERUS', 'Test HPV', '2026-06-10'), '2031-06-10');
  assert.equal(nextScreening('COL_UTERUS', 'Cytologie (frottis)', '2026-06-10'), '2029-06-10');
  assert.equal(nextScreening('COLORECTAL', 'Coloscopie', '2026-06-10'), '');
  assert.equal(nextScreening('SEIN', 'Mammotest', '2028-02-29'), '2030-02-28');
});

test('vaccins : dose due, sauf si la suivante est déjà encodée ou si la fiche est effacée', () => {
  const dose = (id, vaccination_date, next_dose_date, more) => ({ id, patient_id: 'p', vaccine_name: 'Tedivax', vaccination_date, next_dose_date, ...more });
  assert.deepEqual(dueVaccines([dose('a', '2016-12-01', '2026-12-01')], today).map((v) => v.id), ['a']);
  assert.deepEqual(dueVaccines([dose('a', '2016-12-01', '2027-03-01')], today), []);
  assert.deepEqual(dueVaccines([dose('a', '2016-12-01', '2026-12-01'), dose('b', '2026-12-02', '', { vaccine_name: ' tedivax ' })], today), []);
  assert.equal(dueVaccines([dose('a', '2016-12-01', '2026-12-01'), dose('b', '2026-12-02', '', { patient_id: 'autre' })], today).length, 1);
  assert.deepEqual(dueVaccines([dose('a', '2016-12-01', '2026-12-01', { deleted_at: '2026-01-01' })], today), []);
});

test('tâches ouvertes, regroupées par patient, les plus en retard d’abord', () => {
  assert.equal(horizon(today), '2027-01-24');
  const task = (id, patient_id, due_date, status = 'PENDING') => ({ id, patient_id, title: id, due_date, status });
  const due = dueTasks([
    task('tard', 'a', '2027-01-20'), task('retard', 'b', '2026-11-01'), task('sans date', 'a'),
    task('loin', 'a', '2027-02-01'), task('faite', 'a', '2026-01-01', 'COMPLETED'), task('décédé', 'c', '2026-01-01'), task('illisible', 'z', '2026-01-01'),
  ], today);
  const groups = groupByPatient(due, [{ id: 'a' }, { id: 'b' }, { id: 'c', statut: 'Décédé' }]);
  assert.deepEqual(groups.map((g) => [g.patient.id, g.items.map((i) => i.id)]), [['b', ['retard']], ['a', ['tard', 'sans date']]]);
});

test('ni vaccin ni dépistage proposé à qui s’y oppose ou est parti, mais une tâche du médecin reste', () => {
  const items = [{ kind: 'vaccine', id: 'v', patientId: 'p', due: '' }, { kind: 'task', id: 't', patientId: 'p', due: '' }];
  const kinds = (patient) => groupByPatient(items, [{ id: 'p', ...patient }]).flatMap((g) => g.items.map((i) => i.kind));
  assert.deepEqual(kinds({}), ['vaccine', 'task']);
  assert.deepEqual(kinds({ statut: 'Inactif' }), ['task']);
  assert.deepEqual(kinds({ processing_restricted: true }), ['task']);
  assert.deepEqual(kinds({ objections: [{ subject: 'Rappels de vaccins et de dépistages' }] }), ['task']);
  assert.deepEqual(kinds({ statut: 'Décédé' }), []);
  // Un rappel né d'une analyse n'est pas une tâche de soin : un refus noté ensuite l'enlève.
  const fromAnalysis = (patient) => groupByPatient([{ kind: 'task', id: 't', patientId: 'p', due: '', task: { source: 'ANALYSE' } }], [{ id: 'p', ...patient }]).length;
  assert.equal(fromAnalysis({}), 1);
  assert.equal(fromAnalysis({ objections: [{ subject: 'Rappels de vaccins et de dépistages' }] }), 0);
});

test('vaccins de base : les manquants des enfants, regroupés par âge', () => {
  const kid = (birthDate, more) => person(birthDate, 'male', { address: [{ postalCode: '5000' }], ...more });
  const dose = (vaccine_name, vaccination_date, more) => ({ vaccine_name, vaccination_date, ...more });
  const baby = ['2025-12-08', '2026-02-05'].flatMap((date) => [dose('Vaxelis', date), dose('Prevenar 13', date)]);
  const due = (patient, records) => dueBaseVaccines(patient, records, today).map(({ title, age, due: until }) => [title, age, until]);
  assert.deepEqual(due(kid('2025-10-10'), baby), [['Hexavalent, RRO', '12 mois', '2026-11-09'], ['Pneumocoques, Méningocoques ACWY', '15 mois', '2027-02-09']], 'manquants, puis ceux du mois prochain');
  assert.deepEqual(due(kid('2025-10-10'), [...baby, dose('Vaxelis', '2026-10-12'), dose('Priorix', '2026-10-12'), dose('Prevenar 13', '2026-12-10'), dose('Nimenrix', '2026-12-10')]), [], 'à jour');
  assert.deepEqual(due(kid('2025-10-10'), baby.map((v) => ({ ...v, next_dose_date: '2026-10-10' }))).map(([title]) => title), ['RRO', 'Méningocoques ACWY'], 'une date de rappel notée est déjà suivie ailleurs');
  assert.deepEqual(due(kid('2016-01-10'), []), [], 'rien d’encodé : le passé se vérifie dans le dossier, sans appeler');
  assert.deepEqual(due(kid('2019-01-10'), []).map(([title, age]) => [title, age]), [['RRO', '7-8 ans']], 'mais le vaccin de son âge est proposé');
  assert.equal(dueBaseVaccines(kid('2025-10-10'), baby, today)[0].kind, 'base');
});

test('vaccins de base des adultes : tétanos et grippe, rien d’autre', () => {
  const due = (birthDate, records = [], more) => dueBaseVaccines(person(birthDate, 'male', more), records, today).map((i) => [i.title, i.due, i.last]);
  const [tetanus, flu] = ['Diphtérie, tétanos, coqueluche', 'Grippe'];
  assert.deepEqual(due('2002-12-24'), [], '24 ans');
  assert.deepEqual(due('1980-01-01'), [[tetanus, '', '']]);
  assert.deepEqual(due('1980-01-01', [{ vaccine_name: 'Boostrix', vaccination_date: '2016-12-01' }]), [[tetanus, '2026-12-01', '2016-12-01']]);
  assert.deepEqual(due('1980-01-01', [{ vaccine_name: 'Boostrix', vaccination_date: '2017-01-20' }]), [[tetanus, '2027-01-20', '2017-01-20']], 'un mois à l’avance');
  assert.deepEqual(due('1980-01-01', [{ vaccine_name: 'Boostrix', vaccination_date: '2017-01-25' }]), []);
  assert.deepEqual(due('1950-01-01').map(([title]) => title), [tetanus, flu]);
  for (const more of [{ statut: 'Décédé' }, { statut: 'Inactif' }, { processing_restricted: true }]) assert.deepEqual(due('1950-01-01', [], more), []);
});

test('« mes patients » n’oublie personne', () => {
  const me = { id: 'tom', email: 'tom@test.be' };
  const members = [{ email: 'tom@test.be', role: 'editor' }, { email: 'ann@test.be', role: 'admin' }, { email: 'desk@test.be', role: 'user' }];
  const mine = (created_by, task) => isMine({ patient: { created_by }, items: task ? [{ task }] : [] }, me, members);
  assert.equal(mine('tom@test.be'), true);
  assert.equal(mine('ann@test.be'), false, 'patient d’une collègue');
  assert.equal(mine('ann@test.be', { assigned_to: 'tom@test.be' }), true, 'tâche confiée');
  assert.equal(mine('desk@test.be'), true, 'dossier créé par le secrétariat');
  assert.equal(mine('gone@test.be'), true, 'médecin parti');
});
