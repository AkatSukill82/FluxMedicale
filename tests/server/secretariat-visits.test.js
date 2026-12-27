import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Le secrétariat prépare une consultation ; le médecin la termine. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const desk2 = person('desk2', 'user', OAK);
const elsewhere = person('elsewhere', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const elmDesk = person('elmDesk', 'user', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const PEOPLE = [anne, ben, boss, desk, desk2, elsewhere, elmDesk];
const patient = (id, fields) => ({ id, created_by_id: 'anne', created_by: anne.email, cabinet_id: 'oak', name: [{ family: 'Test', given: ['Patient'] }], ...fields });
const NOW = '2026-12-28T09:00:00Z';
const note = (fields) => ({ action: 'save_consultation', patient_id: 'p', doctor_id: 'anne', ref: 'essai-1', at: '2026-12-28T08:30:00.000Z', motif: 'Toux', anamnese: 'Depuis 3 jours', ...fields });
const start = (t) => {
  const clock = stopClock(t, NOW);
  const app = setUp({ User: PEOPLE, Patient: [patient('p'), patient('closed', { cabinet_id: '', partage_medecin_id: 'anne' }), patient('far', { cabinet_id: 'elm' })] }, desk);
  const as = async (who, body) => { app.signIn(who); return call('secretariat', body); };
  const mine = async (who = desk) => (await as(who, { action: 'consultations', patient_id: 'p' })).data.consultations;
  return { ...app, as, mine, clock };
};

test('une consultation préparée est un brouillon au nom du médecin, qui seul le lit et le termine', async (t) => {
  const { as, mine, database, tables } = start(t);
  const { status, data } = await as(desk, note());
  assert.equal(status, 200, JSON.stringify(data));
  const [row] = tables.Consultation;
  assert.deepEqual([row.statut, row.medecin_email, row.encode_par, row.encode_par_id, row.cabinet_id, row.motif], ['Brouillon', anne.email, 'desk', 'desk', 'oak', 'Toux']);
  const readers = [];
  for (const who of PEOPLE) if ((await database.entity('Consultation', who).list()).length) readers.push(who.id);
  assert.deepEqual(readers, ['anne'], 'un brouillon n’est qu’à son médecin');
  const [alert] = tables.Notification;
  assert.deepEqual([alert.recipient_email, alert.link], [anne.email, `Patients?patient=p&action=consultation&reprise=${row.id}`]);
  assert.deepEqual((await mine()).map(({ state, motif }) => [state, motif]), [['waiting', 'Toux']]);
  assert.deepEqual(await mine(desk2), [], 'le texte d’une collègue ne se lit pas');

  await refused(database.entity('Consultation', ben).update(row.id, { motif: 'x' }));
  await refused(database.entity('Consultation', anne).update(row.id, { encode_par: 'autre' }));
  await database.entity('Consultation', anne).update(row.id, { diagnostic: 'Bronchite', draft_data: '{"revision":"1"}' });
  assert.deepEqual(await mine(), [{ id: row.id, date_consultation: '2026-12-28T08:30:00.000Z', medecin_nom: 'anne', state: 'opened' }], 'ce que le médecin écrit ne revient pas au secrétariat');
  assert.equal((await as(desk, note({ motif: 'Autre' }))).status, 409);
  assert.equal((await as(desk, { action: 'cancel_consultation', consultation_id: row.id })).status, 409);
  await database.entity('Consultation', anne).update(row.id, { statut: 'Completee', draft_data: '' });
  assert.equal((await as(desk, note({ motif: 'Autre' }))).status, 409, 'terminée, elle ne se rouvre pas');
  assert.equal((await mine())[0].state, 'done');
  assert.equal(tables.Consultation[0].motif, 'Toux');
  await database.entity('Consultation', anne).update(row.id, { diagnostic: 'Bronchite aiguë' });
  assert.ok(!/Toux|Patient Test/.test(JSON.stringify(tables.AuditLog)), 'rien de médical dans le journal');
  assert.ok(tables.DataAccessLog.some((log) => log.user_email === desk.email && log.patient_id === 'p' && log.action === 'CREATE'));
});

test('corriger, retirer, et recommencer après une coupure', async (t) => {
  const { as, mine, tables } = start(t);
  await as(desk, note());
  await as(desk, note());
  assert.equal(tables.Consultation.length, 1, 'la même demande, une seule consultation');
  const [{ id }] = tables.Consultation;
  await as(desk, note({ consultation_id: id, ref: 'essai-2', motif: 'Fièvre' }));
  assert.deepEqual([tables.Consultation.length, tables.Consultation[0].motif, tables.Notification.length], [1, 'Fièvre', 1]);
  await as(desk, note({ consultation_id: id, ref: 'essai-3', doctor_id: 'ben' }));
  assert.deepEqual([tables.Consultation[0].medecin_email, tables.Notification.map((n) => n.recipient_email).sort()], [ben.email, [anne.email, ben.email]], 'un autre médecin est prévenu');
  assert.equal((await as(desk2, { action: 'cancel_consultation', consultation_id: id })).status, 404);
  assert.equal((await as(desk, { action: 'cancel_consultation', consultation_id: id })).status, 200);
  assert.deepEqual([tables.Consultation, await mine()], [[], []]);
});

test('ni pour un médecin d’ailleurs, ni dans un dossier fermé, ni n’importe quand', async (t) => {
  const { as, tables } = start(t);
  for (const patient_id of ['closed', 'far', 'inconnu', { $ne: null }]) assert.equal((await as(desk, note({ patient_id }))).status, 404, JSON.stringify(patient_id));
  const wrong = [{ doctor_id: 'elsewhere' }, { doctor_id: 'desk2' }, { doctor_id: '' }, { motif: '' }, { motif: { $ne: 1 } }, { ref: '' }, { at: '' }, { at: '2027-01-02T08:00:00Z' }, { at: '2024-01-01T08:00:00Z' }];
  for (const fields of wrong) assert.equal((await as(desk, note(fields))).status, 400, JSON.stringify(fields));
  for (const who of [anne, boss]) assert.equal((await as(who, note())).status, 403, `${who.id} écrit sa consultation lui-même`);
  assert.equal((await as(elmDesk, note())).status, 404);
  assert.deepEqual(tables.Consultation, []);
});
