import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Le secrétariat prépare une consultation ; le médecin la termine. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const anne = person('anne', 'editor', { ...OAK, numero_inami: '10000104004' });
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

const plain = person('plain', 'user', { ...OAK, fonction: 'secretaire' });
const rdv = (id, fields) => ({ id, cabinet_id: 'oak', patient_id: 'p', medecin_assigne: anne.email, date: '2027-01-04', heure_debut: '10:00', heure_fin: '10:15', statut: 'Planifié', ...fields });
const chain = (t) => {
  const app = start(t);
  app.tables.User.push({ ...plain });
  app.tables.RendezVous = [rdv('r1'), rdv('gone', { statut: 'Annulé' }), rdv('other', { patient_id: 'far' })];
  return app;
};
const ahead = (fields) => note({ rendez_vous_id: 'r1', at: '2027-01-04T09:00:00.000Z', ...fields });

test('préparée depuis un rendez-vous à venir : une seule par rendez-vous, sans déranger le médecin', async (t) => {
  const { as, tables } = chain(t);
  assert.equal((await as(plain, note({ at: '2027-01-04T09:00:00.000Z' }))).status, 400, 'sans rendez-vous, pas de jour à venir');
  for (const id of ['gone', 'other', 'inconnu']) assert.equal((await as(plain, ahead({ rendez_vous_id: id }))).status, 409, id);
  const { status, data } = await as(plain, ahead({ examen_clinique: 'Râles', diagnostic: 'Bronchite', prescriptions: 'Sirop' }));
  assert.equal(status, 200, JSON.stringify(data));
  const [row] = tables.Consultation;
  assert.deepEqual([row.rendez_vous_id, row.motif, row.anamnese, row.diagnostic, row.examen_clinique, row.prescriptions], ['r1', 'Toux', 'Depuis 3 jours', undefined, undefined, undefined], 'une secrétaire note le motif et ce que dit le patient');
  assert.equal(tables.Notification?.length || 0, 0, 'elle se voit dans l’agenda');
  assert.equal((await as(desk, ahead({ ref: 'essai-2' }))).status, 409);
  const ask = { action: 'prepared', rendez_vous_ids: ['r1', 'gone'] };
  assert.deepEqual((await as(plain, ask)).data.prepared, [{ rendez_vous_id: 'r1', par: 'plain', id: row.id, patient_id: 'p' }]);
  assert.deepEqual((await as(desk, ask)).data.prepared, [{ rendez_vous_id: 'r1', par: 'plain' }], 'une collègue voit seulement qu’elle est prête');
  assert.deepEqual((await as(elmDesk, ask)).data.prepared, []);
  assert.equal((await as(desk, ahead({ ref: 'essai-1', rendez_vous_id: 'r1' }))).status, 409);
  tables.Consultation[0].draft_data = '{"revision":"1"}';
  assert.deepEqual((await as(plain, ask)).data.prepared, [{ rendez_vous_id: 'r1', par: 'plain' }], 'ouverte par le médecin, elle ne se retire plus');
});

test('terminée, la visite attend sa facture chez la secrétaire médicale autorisée', async (t) => {
  const { as, tables } = chain(t);
  const visit = (id, fields) => ({ id, cabinet_id: 'oak', patient_id: 'p', medecin_email: anne.email, statut: 'Completee', date_consultation: '2026-12-24T10:00:00.000Z', motif: 'Toux', diagnostic: 'Bronchite', ...fields });
  tables.Consultation = [visit('v1'), visit('v2', { date_consultation: '2026-12-23T10:00:00.000Z' }), visit('draft', { statut: 'Brouillon' }), visit('old', { date_consultation: '2026-11-01T10:00:00.000Z' }), visit('ben', { medecin_email: ben.email }), visit('elm', { cabinet_id: 'elm' })];
  assert.equal((await as(anne, { action: 'set_mandate', secretary_id: 'plain', on: true })).status, 404, 'une secrétaire ne facture pas');
  await as(anne, { action: 'set_mandate', secretary_id: 'desk', on: true });
  assert.equal((await as(plain, { action: 'to_bill' })).status, 403);
  assert.equal((await as(desk2, { action: 'to_bill' })).status, 403, 'sans autorisation');
  const waiting = async () => (await as(desk, { action: 'to_bill' })).data.visits;
  const list = await waiting();
  assert.deepEqual(list.map(({ id }) => id), ['v1', 'v2']);
  assert.ok(!/Toux|Bronchite/.test(JSON.stringify(list)), 'rien de médical');

  const bill = { action: 'bill', doctor_id: 'anne', patient_id: 'p', ref: 'facture-1', type: 'EATTEST', payment_method: 'CARD', lines: [{ code: '101032', label: 'Consultation', price: 2350 }] };
  assert.equal((await as(desk, { ...bill, consultation_id: 'ben' })).status, 404);
  const { status, data } = await as(desk, { ...bill, consultation_id: 'v1' });
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual([tables.Invoice[0].invoice_date, tables.Invoice[0].medecin_nom, tables.Invoice[0].encode_par], ['2026-12-24', 'anne', 'desk'], 'le jour de la visite, au nom du médecin');
  assert.deepEqual((await waiting()).map(({ id }) => id), ['v2']);
  assert.equal((await as(desk, { action: 'no_bill', consultation_id: 'v2' })).status, 200);
  assert.deepEqual(await waiting(), []);
  assert.equal((await as(desk, { action: 'cancel', invoice_id: data.invoice.id })).status, 200);
  assert.deepEqual((await waiting()).map(({ id }) => id), ['v1'], 'annulée le jour même, la visite attend à nouveau');
});
