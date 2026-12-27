import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barometersToSend, isToSend, managesBarometers } from '../../src/components/barometers/due.js';
import { BAROMETERS, lastCollection } from '../../src/components/barometers/barometers.js';
import { eachInTurn } from '../../src/lib/inTurn.js';
import { indexData, runAnalysis } from '../../src/components/analysis/criteria.js';
import { dmgAnalyses, leavesWith, sortDmg } from '../../src/components/dmg/dmg.js';
import { DMG_ELSEWHERE, DMG_HERE, formFromPatient, patientChanges } from '../../src/components/patients/patientFields.js';

test('le rappel des baromètres : un mois après chaque collecte, jusqu’à l’envoi', () => {
  const barometer = BAROMETERS[0];
  const day = lastCollection(barometer, '2026-12-31');
  const plus = (days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
  const report = (fields) => [{ barometer: barometer.id, collecte: day, ...fields }];
  assert.equal(lastCollection(barometer, day), day, 'le jour même compte');
  assert.equal(isToSend(barometer, undefined, day), false, 'pas encore lu : pas de rappel');
  assert.deepEqual([0, 30, 31].map((days) => isToSend(barometer, [], plus(days))), [true, true, false]);
  assert.equal(isToSend(barometer, report({ cree_le: day }), day), true, 'créé n’est pas envoyé');
  assert.equal(isToSend(barometer, report({ envoye_le: day }), day), false);
  assert.equal(isToSend(barometer, report({ sans_suite: true }), day), false);
  assert.ok(barometersToSend([], day).includes(barometer));
});

test('les baromètres sont pour l’administrateur, ou le médecin qui travaille seul', () => {
  const oak = { cabinet_id: 'oak', cabinet_membre: 'oui' };
  const cases = [[{ role: 'admin', ...oak }, true], [{ role: 'editor', ...oak }, false], [{ role: 'user', ...oak }, false], [{ role: 'editor' }, true], [{ role: 'admin', ...oak, specialite: 'Cardiologie' }, false], [null, false]];
  for (const [user, expected] of cases) assert.equal(managesBarometers(user), expected, JSON.stringify(user));
});

test('un serveur qui freine : l’attente s’allonge, et rien ne se perd', async () => {
  let refusals = 2;
  const seen = [];
  const waits = [];
  const { done, failed } = await eachInTurn(['a', 'b', 'c'], async (item) => {
    if (item === 'b' && refusals-- > 0) throw Object.assign(new Error('trop vite'), { status: 429 });
    if (item === 'c') throw new Error('refusé');
    seen.push(item);
  }, { workers: 1, wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual([seen, done, failed], [['a', 'b'], ['a', 'b'], ['c']]);
  assert.equal(waits.length, 2);
});

const AT = '2026-12-28';
const oak = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const claire = { id: 'claire', email: 'claire@test', numero_inami: '1-00000-01-004', ...oak };
const tom = { id: 'tom', email: 'tom@test', numero_inami: '10000002004', ...oak };
const patient = (id, fields) => ({ id, created_by: claire.email, cabinet_id: 'oak', statut: 'Actif', ...fields });
const visit = (patient_id, medecin_email, fields) => ({ patient_id, medecin_email, date_consultation: '2026-06-01T09:00:00Z', statut: 'Completee', ...fields });
const idsOf = (list) => list.map((item) => (item.patient || item).id);

test('les DMG se rangent chez le médecin noté ; les autres sont proposés, jamais attribués', () => {
  const patients = [
    patient('noted', { dmg_au_cabinet: true, dmg_medecin_id: 'claire' }),
    patient('colleague', { dmg_au_cabinet: true, dmg_medecin_id: 'tom' }),
    patient('gone', { dmg_au_cabinet: true, dmg_medecin_id: 'parti' }),
    patient('seen', { dmg_au_cabinet: true }),
    patient('tie', { dmg_au_cabinet: true }),
    patient('elsewhere', { dmg_au_cabinet: false, dmg_medecin_id: 'claire' }),
    patient('dead', { dmg_au_cabinet: true, dmg_medecin_id: 'claire', statut: 'Décédé' }),
    patient('otherPractice', { dmg_au_cabinet: true, dmg_medecin_id: 'claire', cabinet_id: 'elm', created_by: 'lena@test' }),
  ];
  const Consultation = [
    visit('seen', claire.email), visit('seen', claire.email), visit('seen', tom.email),
    visit('tie', claire.email), visit('tie', tom.email), visit('tie', claire.email, { statut: 'Brouillon' }), visit('tie', claire.email, { date_consultation: '2020-01-01T09:00:00Z' }),
  ];
  const data = { patients, index: indexData({ Consultation }) };
  const { mine, unknown } = sortDmg(data, { user: claire, doctors: [claire, tom], at: AT });
  assert.deepEqual(idsOf(mine), ['noted']);
  assert.deepEqual(unknown.map(({ patient: { id }, seenBy, isLikelyMine }) => [id, seenBy?.id, isLikelyMine]), [['gone', undefined, false], ['seen', 'claire', true], ['tie', undefined, false]]);
  assert.deepEqual(idsOf(sortDmg(data, { user: claire, doctors: [claire], at: AT }).mine), ['noted', 'colleague', 'gone', 'seen', 'tie'], 'seul médecin : tous les DMG du cabinet');

  const { base, figures } = dmgAnalyses(claire, true);
  const { population } = runAnalysis(base, patients.filter(({ statut }) => statut !== 'Décédé'), data.index, { user: claire, at: AT });
  assert.deepEqual(idsOf(population), idsOf(mine), 'l’analyse compte les mêmes patients');
  assert.ok(figures.length > 0);
});

test('un patient qui a limité l’usage de son dossier ne part pas sans qu’on lui demande', () => {
  const { going, staying } = leavesWith([{ id: 'a' }, { id: 'b', processing_restricted: true }]);
  assert.deepEqual([idsOf(going), idsOf(staying)], [['a'], ['b']]);
});

test('la fiche administrative : au cabinet avec ou sans médecin, ou ailleurs', () => {
  const cases = [
    [{}, ''], [{ dmg_au_cabinet: true }, DMG_HERE], [{ dmg_au_cabinet: true, dmg_medecin_id: 'tom' }, 'tom'], [{ dmg_au_cabinet: false, dmg_medecin_id: '' }, DMG_ELSEWHERE],
  ];
  for (const [fields, expected] of cases) assert.equal(formFromPatient(patient('p', fields)).dmg, expected);
  const before = formFromPatient(patient('p', { dmg_au_cabinet: true, dmg_medecin_id: 'tom' }));
  const change = (dmg) => patientChanges(patient('p', {}), { ...before, dmg }, before);
  assert.deepEqual(change('claire'), { dmg_au_cabinet: true, dmg_medecin_id: 'claire' });
  assert.deepEqual(change(DMG_HERE), { dmg_au_cabinet: true, dmg_medecin_id: '' });
  assert.deepEqual(change(DMG_ELSEWHERE), { dmg_au_cabinet: false, dmg_medecin_id: '' });
  assert.deepEqual(change('tom'), {});
});
