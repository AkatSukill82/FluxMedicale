import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as brussels from '../../base44/shared/brussels.ts';
import { call, setUp, stopClock, stubNetwork } from '../support/server.js';

const DR = 'dr@test.be';
const visitor = { medecin_assigne: DR, patient_nom: 'Du Pont', patient_prenom: 'É', patient_telephone: '+32470000000', patient_email: 'a@b.be', captcha_token: 't' };
const book = (fields) => call('publicBooking', { action: 'book_appointment', data: { ...visitor, ...fields } });
const freeTimes = async (date) => (await call('publicBooking', { action: 'get_available_slots', data: { date, medecin_email: DR } })).data.slots.map((s) => s.time);
/** Turnstile accepte, Google répond. */
const openNetwork = (t) => stubNetwork(t, ({ url }) => (url.includes('turnstile') ? { success: true } : { id: 'g' }));

test('heure belge, été, hiver et jour du changement', () => {
  assert.equal(brussels.brusselsDate(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
  assert.equal(brussels.brusselsMidnight('2026-07-01').toISOString(), '2026-06-30T22:00:00.000Z');
  assert.equal(brussels.brusselsMidnight('2026-12-23').toISOString(), '2026-12-22T23:00:00.000Z');
  assert.equal(brussels.brusselsMidnight('2026-03-29').toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(brussels.localDateTime('2026-07-01', 1450), '2026-07-02T00:10:00');
  assert.equal(brussels.addDays('2026-02-28', 1), '2026-03-01');
});

test('réservation en ligne : ni dans le passé, ni deux fois, ni identité chez Google', async (t) => {
  stopClock(t, '2026-07-01T07:10:00Z');
  setUp();
  const calls = openNetwork(t);
  assert.equal((await freeTimes('2026-07-01'))[0], '09:30', 'il est 9 h 10 à Bruxelles');
  assert.equal((await book({ date: '2026-07-01', heure_debut: '09:00' })).status, 400);
  assert.equal((await book({ date: '2026-02-31', heure_debut: '09:00' })).status, 400);
  assert.equal((await book({ date: '2026-07-02', heure_debut: '09:00', type_consultation: 'Consultation' })).status, 200);
  assert.equal((await book({ date: '2026-07-02', heure_debut: '09:00' })).status, 409);
  const { body } = calls.find(({ url }) => url.includes('googleapis'));
  assert.doesNotMatch(JSON.stringify(body), /Pont|Consultation/);
  assert.deepEqual(body.start, { dateTime: '2026-07-02T09:00:00', timeZone: 'Europe/Brussels' });
});

test('réservation en ligne : seulement chez un médecin du cabinet, dans son cabinet', async (t) => {
  stopClock(t, '2026-10-20T07:10:00Z');
  openNetwork(t);
  for (const [email, expected] of [['inconnu@test.be', 409], ['sec@test.be', 409], [DR, 200]]) {
    const { tables } = setUp();
    assert.equal((await book({ medecin_assigne: email, date: '2026-10-26', heure_debut: '14:00' })).status, expected, email);
    assert.equal(tables.RendezVous.length, expected === 200 ? 1 : 0, email);
  }
  const member = { id: 'u1', email: DR, role: 'admin', cabinet_id: 'oak', cabinet_membre: 'oui' };
  const { tables } = setUp({ User: [member] });
  await book({ date: '2026-10-26', heure_debut: '14:00' });
  assert.equal(tables.RendezVous[0].cabinet_id, 'oak', 'visible par le secrétariat du cabinet');
});

test('réservation en ligne : congés et pauses respectés', async (t) => {
  stopClock(t, '2026-10-20T07:10:00Z');
  openNetwork(t);
  const blocked = (id, start, end, email = DR) => ({ id, medecin_email: email, type: 'Bloque', statut: 'Indisponible', start_time: `${start}.000Z`, end_time: `${end}.000Z` });
  setUp({ CalendarSlot: [
    blocked('pause', '2026-10-26T11:00:00', '2026-10-26T12:00:00'),
    blocked('collègue', '2026-10-26T07:00:00', '2026-10-26T17:00:00', 'autre@test.be'),
    blocked('congé', '2026-10-27T23:00:00', '2026-10-30T22:59:00'),
    blocked('changement', '2026-10-25T09:00:00', '2026-10-25T10:00:00'),
  ] });
  const monday = await freeTimes('2026-10-26');
  assert.deepEqual(['11:30', '12:00', '12:30', '13:00'].map((time) => monday.includes(time)), [true, false, false, true]);
  assert.equal(monday.length, 18);
  assert.equal((await freeTimes('2026-10-29')).length, 0);
  const sunday = await freeTimes('2026-10-25');
  assert.deepEqual(['09:30', '10:00', '10:30', '11:00'].map((time) => sunday.includes(time)), [true, false, false, true]);
  assert.equal((await book({ date: '2026-10-26', heure_debut: '12:00' })).status, 409);
});

const appointment = { id: 'r1', date: '2026-07-01', heure_debut: '09:00', type_consultation: 'Consultation', motif: 'VIH', statut: 'Planifié', patient_nom: 'Dupont', medecin_assigne: DR };
const sync = (id = 'r1') => call('googleCalendarSync', { action: 'sync_appointment', data: { appointment_id: id } });

test('Google Agenda ne reçoit que la date et l’heure', async (t) => {
  let answer = ({ body }) => ({ ...body, id: 'g1', items: [], extendedProperties: { private: { fluxmed_rdv: 'r1' } } });
  const calls = stubNetwork(t, (request) => answer(request));
  const { tables } = setUp({ RendezVous: [appointment] });
  assert.equal((await sync()).data.success, true);
  assert.doesNotMatch(JSON.stringify(calls[0].body), /VIH|Dupont|Consultation/);
  assert.equal(calls[0].body.summary, 'Rendez-vous');
  assert.equal(calls[0].body.end.dateTime, '2026-07-01T09:30:00');
  assert.equal(tables.RendezVous[0].google_calendar_event_id, 'g1');

  calls.length = 0;
  await sync();
  assert.deepEqual(calls.map((c) => c.method), ['GET', 'PUT']);
  assert.equal((await sync('inconnu')).status, 404);
  for (const action of ['create_event', 'update_event', 'delete_event', 'list_calendars']) {
    assert.equal((await call('googleCalendarSync', { action, data: { calendarId: 'autre@x', event: {} } })).status, 400, action);
  }
  answer = () => [{ error: { message: 'quota' } }, { status: 403 }];
  const refusal = await call('googleCalendarSync', { action: 'list_events' });
  assert.equal(refusal.status, 502);
  assert.match(refusal.data.error, /^Google Agenda a refusé/, 'le texte technique de Google reste dans le journal');
});

test('Google Agenda : un événement étranger n’est jamais modifié', async (t) => {
  const events = [
    [{ extendedProperties: { private: { fluxmed_rdv: 'r1' } } }, true],
    [{ extendedProperties: { private: { fluxmed_rdv: 'autre' } } }, false],
    [{ summary: 'Réunion privée' }, false],
    [{ summary: 'RDV: X - Consultation' }, true],
    [{ description: 'Détails dans FluxMed.' }, true],
  ];
  let event;
  const calls = stubNetwork(t, ({ method }) => (method === 'POST' ? { id: 'e2' } : { id: 'e1', ...event }));
  for (const [candidate, isOurs] of events) {
    event = candidate;
    calls.length = 0;
    setUp({ RendezVous: [{ ...appointment, google_calendar_event_id: 'e1' }] });
    assert.equal((await sync()).status, 200);
    const methods = calls.map((c) => c.method);
    assert.deepEqual([methods.includes('PUT'), methods.includes('POST')], [isOurs, !isOurs], JSON.stringify(candidate));
  }
});
