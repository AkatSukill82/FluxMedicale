import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingPage, CODE } from '../support/booking.js';
import { allows } from '../support/rules.js';
import { call, setUp, stopClock } from '../support/server.js';

/** Ce que pourrait faire quelqu'un qui n'a rien à faire ici : compte créé tout seul, confrère d'un autre cabinet, médecin parti. */
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const gone = person('gone', 'editor', { cabinet_id: '', cabinet_membre: '' });
const stranger = person('stranger', 'user');
const PEOPLE = [anne, ben, desk, eva, gone, stranger];
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const refused = (promise) => assert.rejects(promise, { status: 403 });

/** Tables de référence, sans personne ni cabinet dedans. */
const PUBLIC_LISTS = ['Drug', 'NomenCode', 'Nomenclature', 'NomenclatureAuto', 'ReleaseEdit', 'Tarif'];

test('un compte sans cabinet ne lit aucune fiche des autres, quelle que soit la table', () => {
  const { schemas } = setUp({ User: PEOPLE }).database;
  const record = {
    ...by(anne, 'r', OAK), is_shared: true, statut: 'Completee', status: 'open', medecin_email: anne.email, recipient_email: anne.email, participants: [anne.email],
  };
  // Même une fois connecté pour de bon : un accès fermé ne lit rien du tout.
  const opened = { ...stranger, acces_dossiers: 'ouvert' };
  const readable = (who) => Object.values(schemas).filter(({ name, rls }) => name !== 'User' && allows(rls?.read, record, who)).map(({ name }) => name).sort();
  assert.deepEqual([readable(opened), readable(stranger)], [PUBLIC_LISTS, []]);
  const writable = Object.values(schemas)
    .filter(({ name, rls }) => name !== 'User' && ['update', 'delete'].some((operation) => allows(rls?.[operation], record, opened))).map(({ name }) => name);
  assert.deepEqual(writable, []);
});

test('un compte sans cabinet n’écrit rien qu’un autre verrait', () => {
  const { schemas } = setUp({ User: PEOPLE }).database;
  // Sans accès ouvert, tout serait refusé et l'essai ne dirait rien.
  const [writer, reader] = [stranger, anne].map((who) => ({ ...who, acces_dossiers: 'ouvert' }));
  const forged = {
    ...by(stranger, 'r', {}), sender_email: stranger.email, participants: [stranger.email, anne.email], recipient_email: anne.email,
    medecin_email: anne.email, medecin_assigne: anne.email, author_id: stranger.id, user_email: stranger.email, requested_by: stranger.email,
  };
  const creatable = Object.values(schemas).filter(({ name, rls }) => name !== 'User' && [undefined, '', 'oak', stranger.id]
    .some((home) => {
      const record = { ...forged, cabinet_id: home };
      return allows(rls?.create, record, writer) && allows(rls?.read, record, reader);
    })).map(({ name }) => name);
  assert.deepEqual(creatable, []);
});

test('les appels de garde se lisent chez le médecin, son remplaçant et ses confrères du cabinet', async () => {
  const night = {
    date_debut: '2026-12-24T18:00:00Z', date_fin: '2026-12-25T07:00:00Z', type_garde: 'semaine_nuit', medecin_email: anne.email,
    appels: [{ patient_nom: 'Test', motif: 'Fièvre' }],
  };
  const { database } = setUp({
    User: PEOPLE,
    GardeService: [by(anne, 'shared', { ...night, cabinet_id: 'oak' }), by(anne, 'old', night), by(anne, 'lent', { ...night, remplacant_email: eva.email })],
  });
  const seen = async (who) => (await database.entity('GardeService', who).list()).map(({ id }) => id).sort();
  assert.deepEqual(await seen(anne), ['lent', 'old', 'shared']);
  assert.deepEqual(await seen(ben), ['shared']);
  assert.deepEqual(await seen(eva), ['lent'], 'la garde qu’elle remplace, et rien d’autre');
  for (const who of [desk, gone, stranger]) assert.deepEqual(await seen(who), [], who.id);
  await refused(database.entity('GardeService', eva).create({ ...night, cabinet_id: 'elm' }));
});

test('personne ne ferme l’agenda public d’un médecin d’un autre cabinet', async (t) => {
  stopClock(t, '2026-12-20T09:00:00Z');
  const block = { medecin_email: anne.email, type: 'Bloque', statut: 'Indisponible', start_time: '2026-12-28T06:00:00Z', end_time: '2026-12-28T20:00:00Z' };
  const { database, tables } = setUp({ User: PEOPLE, BookingPage: [bookingPage(anne)] });
  const freeOn = async () => (await call('publicBooking', { action: 'get_available_slots', data: { date: '2026-12-28', code: CODE } })).data.slots.length;
  const open = await freeOn();
  assert.ok(open > 0);

  for (const home of ['', 'oak']) for (const who of [stranger, eva]) await refused(database.entity('CalendarSlot', who).create({ ...block, cabinet_id: home }));
  await database.entity('CalendarSlot', eva).create({ ...block, cabinet_id: 'elm' });
  assert.equal(tables.CalendarSlot.length, 1);
  assert.equal(await freeOn(), open, 'écrit dans un autre cabinet, il ne compte pas');

  await database.entity('CalendarSlot', ben).create({ ...block, cabinet_id: 'oak' });
  assert.equal(await freeOn(), 0, 'encodé par son cabinet, il compte');
});

test('un compte sans cabinet ne relie aucun agenda, et n’en voit aucun', async () => {
  const { tables } = setUp({ User: PEOPLE, AgendaLink: [{ id: 'l', sens: 'entrant', medecin_id: 'anne', cree_par_id: 'desk', cabinet_id: 'oak' }] }, stranger);
  for (const action of ['list', 'add', 'read', 'remove', 'create_feed', 'cut_feed']) {
    assert.equal((await call('agendaLinks', { action, id: 'l', medecin_id: 'anne', adresse: 'https://calendar.google.com/a.ics' })).status, 403, action);
  }
  assert.equal(tables.AgendaLink.length, 1);
});

test('le schéma de traitement d’un inconnu n’apparaît chez personne, et un confrère ne change pas l’adresse d’un spécialiste', async () => {
  const { database } = setUp({ User: PEOPLE, ExternalDoctor: [by(anne, 'cardio', { nom: 'Test', email: 'vrai@test.be' })] });
  await database.entity('TherapeuticScheme', eva).create({ name: 'Angine', condition: 'Angine', medications: [] });
  assert.deepEqual(await database.entity('TherapeuticScheme', anne).list(), []);
  await refused(database.entity('ExternalDoctor', eva).update('cardio', { email: 'faux@test.be' }));
  await database.entity('ExternalDoctor', anne).update('cardio', { email: 'nouveau@test.be' });
});

test('un médecin parti relit ce qu’il a écrit, mais ne prépare plus rien pour ce patient', async () => {
  const patient = by(gone, 'p', { name: [{ family: 'Test', given: ['A'] }], birthDate: '1980-01-01', cabinet_id: 'oak' });
  const { signIn, database } = setUp({ User: PEOPLE, Patient: [patient] }, gone);
  assert.equal((await database.entity('Patient', gone).list()).length, 1);
  assert.equal((await call('questionnaire', { action: 'create', kind: 'avant_visite', patient_id: 'p' })).status, 404);
  signIn(anne);
  assert.notEqual((await call('questionnaire', { action: 'create', kind: 'avant_visite', patient_id: 'p' })).status, 404);
});

test('personne ne change son propre rôle', async () => {
  const { database } = setUp({ User: PEOPLE });
  for (const who of [stranger, anne]) await refused(database.updateSelf(who, { role: 'admin' }));
});
