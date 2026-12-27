import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { READ_ON, STATUSES, TRAJECTORIES } from '../../src/data/careTrajectories.js';
import { currentYear, deadlinesOf, mentionsFor, mentionTexts, problemOf, yearOf } from '../../src/components/trajectories/trajectories.js';

const TODAY = '2026-12-27';
const schemaOf = (name) => JSON.parse(readFileSync(new URL(`../../base44/entities/${name}.jsonc`, import.meta.url), 'utf8'));
const trajectory = (more) => ({ id: 't', kind: 'DIABETE', status: 'EN_COURS', start_date: '2025-10-05', ...more });
const visit = (day, more) => ({ id: day, date_consultation: `${day}T10:00:00.000Z`, statut: 'Completee', medecin_email: 'claire@example.be', ...more });
const byKey = (list) => Object.fromEntries(list.map((deadline) => [deadline.key, deadline]));

test('chaque règle garde son adresse officielle et son jour de lecture', () => {
  assert.match(READ_ON, /^\d{4}-\d{2}-\d{2}$/);
  for (const { page, rules } of Object.values(TRAJECTORIES)) {
    for (const url of [page, ...Object.values(rules)]) assert.match(url, /^https:\/\/www\.(inami\.fgov|ejustice\.just\.fgov)\.be\//);
  }
});

test('l’écran et la base connaissent les mêmes trajets, les mêmes états et les mêmes mentions', () => {
  const { kind, status } = schemaOf('CareTrajectory').properties;
  assert.deepEqual([kind.enum, status.enum], [Object.keys(TRAJECTORIES), Object.keys(STATUSES)]);
  assert.deepEqual(schemaOf('Prescription').properties.trajectory_mentions.items.enum, Object.values(TRAJECTORIES).flatMap(({ mention }) => mention?.code || []));
});

test('l’exemple daté de la circulaire INAMI 2014/489', () => {
  assert.deepEqual(yearOf('2010-10-05', 2), { from: '2012-10-05', to: '2013-10-04', specialistTo: '2014-04-04' });
});

test('l’année du trajet change le jour anniversaire', () => {
  assert.equal(currentYear('2025-12-28', TODAY), 0, 'veille du premier anniversaire');
  assert.equal(currentYear('2025-12-27', TODAY), 1, 'jour anniversaire');
  assert.equal(currentYear('2026-12-27', TODAY), 0, 'premier jour');
  assert.equal(currentYear('2026-12-28', TODAY), -1, 'pas encore commencé');
  // Un 29 février : l'anniversaire tombe le 28 les autres années, sans jour perdu ni compté deux fois.
  assert.deepEqual([yearOf('2024-02-29', 0).to, yearOf('2024-02-29', 1).from], ['2025-02-27', '2025-02-28']);
  assert.deepEqual([currentYear('2024-02-29', '2025-02-27'), currentYear('2024-02-29', '2025-02-28')], [0, 1]);
});

test('contacts chez le généraliste : consultations terminées de l’année du trajet, une par jour', () => {
  const contacts = (consultations, more) => byKey(deadlinesOf(trajectory(), { consultations, ...more }, TODAY)).contacts;
  assert.deepEqual(contacts([visit('2026-10-05'), visit('2026-12-20')]), { key: 'contacts', found: 2, wanted: 2, from: '2026-10-05', to: '2027-10-04' });
  assert.equal(contacts([visit('2026-10-04')]).found, 0, 'veille de l’anniversaire');
  assert.equal(contacts([visit('2026-11-02'), visit('2026-11-02', { id: 'b' })]).found, 1);
  assert.equal(contacts([visit('2026-11-02', { statut: 'Brouillon' }), visit('2026-11-03', { deleted_at: TODAY }), { id: 'x' }]).found, 0);
  assert.equal(contacts([visit('2026-11-02', { medecin_email: 'cardio@example.be' })], { specialists: ['cardio@example.be'] }).found, 0, 'un collègue spécialiste');
  assert.equal(contacts(undefined).isUnread, true, 'illisible n’est pas zéro');
});

test('spécialiste : l’année en cours, et l’année précédente tant que les six mois courent', () => {
  const read = (more, today = TODAY) => byKey(deadlinesOf(trajectory(more), {}, today));
  assert.deepEqual(read().specialist, { key: 'specialist', day: '', from: '2026-10-05', to: '2028-04-04' });
  assert.deepEqual(read().specialistBefore, { key: 'specialistBefore', day: '', from: '2025-10-05', to: '2027-04-04' });
  assert.equal(read({ specialist_seen_on: '2026-03-01' }).specialist.day, '');
  assert.equal(read({ specialist_seen_on: '2026-03-01' }).specialistBefore, undefined, 'trouvée pour l’année précédente');
  assert.equal(read({ specialist_seen_on: '2026-11-12' }).specialist.day, '2026-11-12');
  assert.ok(read({}, '2027-04-04').specialistBefore, 'dernier jour');
  assert.equal(read({}, '2027-04-05').specialistBefore, undefined);
  assert.equal(read({ start_date: '2026-10-05' }).specialistBefore, undefined, 'première année');
});

test('DMG et code 400374', () => {
  const start = trajectory({ kind: 'DIABETE_DEMARRAGE' });
  const invoice = (day, code, status = 'SENT') => ({ invoice_date: day, status, invoice_lines: [{ nomenclature_code: code }] });
  const read = (known) => byKey(deadlinesOf(start, known, TODAY));
  assert.deepEqual(Object.keys(read({})), ['opening', 'dmg'], 'ni contacts ni spécialiste : aucune règle ne le demande');
  assert.equal(read({ invoices: [invoice('2026-05-02', '400374'), invoice('2024-03-12', '400374'), invoice('2024-01-02', '400374', 'CANCELLED'), invoice('2023-01-02', '101032')] }).opening.day, '2024-03-12');
  assert.deepEqual([read({ invoices: [] }).opening.day, read({}).opening.isUnread], ['', true]);
  assert.deepEqual([true, false, null].map((hasDmg) => read({ hasDmg }).dmg.hasDmg), [true, false, null]);
  assert.equal(read({}).dmg.isUnread, true);
});

test('aucune échéance avant le début, sans date, en attente ou terminé', () => {
  for (const more of [{ start_date: '2027-01-05' }, { start_date: '' }, { start_date: 'bientôt' }, { status: 'EN_ATTENTE' }, { status: 'TERMINE' }, { kind: 'INCONNU' }]) {
    assert.deepEqual(deadlinesOf(trajectory(more), { consultations: [], hasDmg: true }, TODAY), [], JSON.stringify(more));
  }
});

test('mention de l’ordonnance : proposée seulement pour un trajet en cours, et jamais inventée', () => {
  const codes = (...list) => mentionsFor(list, TODAY).map(({ code }) => code);
  assert.deepEqual(codes(trajectory(), trajectory({ kind: 'RENAL' })), ['TSD', 'TSI']);
  assert.deepEqual(codes(trajectory({ kind: 'DIABETE_DEMARRAGE' }), trajectory({ status: 'EN_ATTENTE' }), trajectory({ status: 'TERMINE' }), trajectory({ start_date: '2027-01-05' })), []);
  assert.deepEqual(mentionTexts(['TSI', 'TSD']), ['trajet de soins diabète (TSD)', 'trajet de soins insuffisance rénale chronique (TSI)']);
  for (const value of [undefined, null, 'TSD', ['XXX'], [{ code: 'TSD' }]]) assert.deepEqual(mentionTexts(value), [], JSON.stringify(value));
});

test('ce qui empêche d’enregistrer un trajet', () => {
  const values = { kind: 'DIABETE', status: 'EN_COURS', start_date: '2025-10-05', end_date: '', specialist_name: '', specialist_seen_on: '' };
  const problem = (more, others = []) => problemOf({ ...values, ...more }, others, TODAY);
  assert.equal(problem({}), '');
  assert.equal(problem({ status: 'EN_ATTENTE', start_date: '' }), '', 'la mutualité n’a pas encore confirmé la date');
  assert.match(problem({ kind: '' }), /Choisissez le trajet/);
  assert.match(problem({ kind: 'constructor' }), /Choisissez le trajet/);
  assert.match(problem({ start_date: '' }), /date de début/);
  assert.match(problem({ start_date: '2026-12-28' }), /date de début/);
  assert.match(problem({ start_date: '0205-10-05' }), /n'existait pas encore/);
  assert.match(problem({ kind: 'DIABETE_DEMARRAGE', start_date: '2023-12-31' }), /n'existait pas encore/);
  assert.match(problem({ specialist_seen_on: '2026-12-28' }), /spécialiste/);
  assert.match(problem({ status: 'TERMINE', end_date: '2025-10-04' }), /date de fin/);
  assert.match(problem({ status: 'TERMINE', end_date: '' }), /date de fin/);
  assert.match(problem({}, [trajectory({ id: 'other' })]), /déjà noté/);
  assert.equal(problem({}, [trajectory({ id: 'other', status: 'TERMINE' }), trajectory({ id: 'renal', kind: 'RENAL' })]), '');
  assert.match(problem({}, [trajectory({ kind: 'DIABETE_DEMARRAGE' })]), /Terminez d'abord/);
  assert.match(problem({ kind: 'DIABETE_DEMARRAGE' }, [trajectory()]), /Terminez d'abord/);
});
