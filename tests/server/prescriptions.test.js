import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, DOCTOR, setUp, stopClock, stubNetwork } from '../support/server.js';

const patient = { id: 'p', name: [{ family: 'Test', given: ['Patient'] }], created_by: 'dr2@test.be', cabinet_id: DOCTOR.id };
const chapter4 = {
  action: 'submit_request', patient_id: 'p', patient_niss: '1', medication: { cnk: '1', product_name: 'E' }, paragraph: '4',
  diagnosis: { code: 'I48', description: 'FA' }, justification: 'j',
};

test('ordonnance : simulée et dite comme telle, valable trois jours à l’heure belge', async (t) => {
  const clock = stopClock(t, '2026-12-23T22:30:00Z');
  const { tables } = setUp({ Patient: [patient] });
  const { status, data } = await call('recipE', {
    action: 'create_prescription', patient_id: 'p', patient_niss: '1',
    medications: [{ product_name: 'DAFALGAN', cnk: 12345, posology: '1x' }, { nom_produit: 'X', posologie: '2x' }],
  });
  assert.equal(status, 200);
  assert.deepEqual([data.simulated, data.rid, data.status], [true, null, 'NOT_SENT']);
  const [record] = tables.Prescription;
  assert.deepEqual([record.statut_recip_e, record.recip_e_rid, record.recip_e_validity_end, record.medicaments[1].nom_produit], ['Brouillon', undefined, '2026-12-26', 'X']);

  const history = async () => (await call('recipE', { action: 'get_history', patient_id: 'p' })).data.prescriptions[0];
  record.recip_e_response = '{cassé';
  clock.setTime('2026-12-26T22:00:00Z');
  assert.equal((await history()).is_valid, true, 'dernier jour');
  clock.setTime('2026-12-26T23:30:00Z');
  assert.equal((await history()).is_valid, false, 'lendemain en Belgique');

  const extend = (days) => call('recipE', { action: 'extend_validity', prescription_id: record.id, additional_days: days });
  assert.equal((await extend(3)).data.new_validity_end, '2026-12-30');
  assert.equal((await extend('abc')).status, 400);
  assert.equal((await call('recipE', { action: 'cancel_prescription', prescription_id: record.id, reason: 'x' })).status, 200);
  assert.equal(record.statut_recip_e, 'Annulé');
});

test('Chapitre IV : demande gardée, numéro INAMI pris dans la session', async () => {
  const { tables } = setUp({ Patient: [patient] });
  assert.equal((await call('myCareNetChapter4', { action: 'check_eligibility', cnk: '1', product_name: 'ELIQUIS 5mg' })).data.chapter_iv_required, true);
  assert.equal((await call('myCareNetChapter4', { action: 'check_eligibility', cnk: '1234567' })).data.chapter_iv_required, null);
  const { status, data } = await call('myCareNetChapter4', { ...chapter4, prescriber_nihii: '999' });
  assert.deepEqual([status, data.status, data.mycarenet_reference], [200, 'PENDING', null]);
  assert.equal(tables.ChapterIVRequest[0].prescriber_nihii, '1');
  assert.equal((await call('myCareNetChapter4', { action: 'list_requests', patient_id: 'p', status_filter: 'all' })).data.total, 1);
  assert.equal((await call('myCareNetChapter4', { action: 'cancel_request', request_id: data.request_id, reason: 'r' })).status, 200);
});

test('Chapitre IV : impossible pour un patient qu’on ne peut pas lire', async () => {
  const stranger = { id: 'u9', email: 'autre@test.be', role: 'editor' };
  const { tables, signIn } = setUp({ Patient: [patient], User: [stranger] });
  signIn(stranger);
  assert.equal((await call('myCareNetChapter4', chapter4)).status, 404);
  assert.equal(tables.ChapterIVRequest.length, 0);
});

test('base des médicaments injoignable : l’app le dit au lieu d’inventer', async (t) => {
  setUp();
  t.mock.method(globalThis, 'fetch', () => Promise.reject(new Error('panne')));
  t.mock.method(console, 'error', () => {});
  const sam = (action, fields) => call('samV2Search', { action, ...fields });
  assert.equal((await sam('search')).data.total, 0);
  const { data } = await sam('search', { query: 'dafalgan', limit: 1 });
  assert.deepEqual([data.source, data.results.length], ['fallback', 1]);
  assert.equal((await sam('details', { cnk: '123' })).status, 503);
  assert.equal((await sam('details', { cnk: '../x' })).status, 400);
  assert.equal((await sam('alternatives', { cnk: '123' })).data.status, 'unavailable');
  assert.equal((await sam('interactions', { cnk_list: ['1', '2'] })).status, 503);
});

test('renouvellements : une alerte par échéance, à la bonne date belge', async (t) => {
  const clock = stopClock(t, '2026-12-23T10:00:00Z');
  stubNetwork(t, () => ({}));
  const alerts = async () => (await call('notificationScheduler', {})).data.results.prescriptionAlerts;
  const { tables } = setUp({ Prescription: [{ id: 'rx', patient_id: 'p', medecin_email: 'dr@test.be', is_recurring: true, tracking_status: 'ACTIVE', next_renewal_date: '2026-12-25' }] });
  assert.equal(await alerts(), 1);
  assert.equal(await alerts(), 0, 'pas deux fois');
  tables.Prescription[0].next_renewal_date = '2027-01-25';
  clock.setTime('2027-01-20T10:00:00Z');
  assert.equal(await alerts(), 1, 'échéance suivante');

  clock.setTime('2026-12-23T23:30:00Z');
  const { tables: night } = setUp({ RendezVous: [{ id: 'r', date: '2026-12-24', heure_debut: '09:00', statut: 'Planifié', medecin_assigne: 'dr@test.be' }] });
  await call('notificationScheduler', {});
  assert.match(night.Notification[0].title, /^RDV aujourd'hui/);
});

test('anciens enregistrements : le propriétaire est retrouvé, jamais écrasé', async () => {
  const { tables } = setUp({
    MessageThread: [{ id: 't', participants: ['a@x', 'b@x'] }],
    InternalMessage: [{ id: 'm1', thread_id: 't', sender_email: 'a@x' }, { id: 'm2', thread_id: 't', participants: ['z@x'] }, { id: 'm3', thread_id: 'perdu' }],
    Patient: [{ id: 'p', created_by: 'dr2@test.be' }, { id: 'q' }],
    Allergy: [{ id: 'a1', patient_id: 'p' }, { id: 'a2', patient_id: 'p', dossier_medecin: 'autre@x' }],
    MedicalHistory: [{ id: 'h1', patient_id: 'p' }, { id: 'h2', patient_id: 'q' }],
    Prescription: [{ id: 'o1', patient_id: 'p', medecin_email: 'admin@x' }],
  });
  assert.equal((await call('notificationScheduler', {})).data.completed, 4);
  assert.deepEqual(tables.InternalMessage.map((m) => m.participants), [['a@x', 'b@x'], ['z@x'], undefined]);
  assert.deepEqual(tables.Allergy.map((a) => a.dossier_medecin), ['dr2@test.be', 'autre@x']);
  assert.deepEqual(tables.MedicalHistory.map((h) => h.dossier_medecin), ['dr2@test.be', undefined]);
  assert.equal((await call('notificationScheduler', {})).data.completed, 0, 'second passage');
});
