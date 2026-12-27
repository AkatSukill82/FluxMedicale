import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as brussels from '../../base44/shared/brussels.ts';
import { bookingPage, CODE, newCancelCode } from '../support/booking.js';
import { call, DOCTOR, refused, SECRETARY, setUp, stopClock, stubNetwork } from '../support/server.js';

const DR = 'dr@test.be';
const visitor = { code: CODE, patient_nom: 'Du Pont', patient_prenom: 'É', patient_telephone: '+32470000000', patient_email: 'a@b.be', captcha_token: 't' };
const book = (fields) => call('publicBooking', { action: 'book_appointment', data: { ...visitor, annulation: newCancelCode(), ...fields } });
/** Page de ce médecin, ouverte tous les jours : voir booking.test.js pour ses réglages. */
const BookingPage = [bookingPage(DOCTOR)];
const freeTimes = async (date) => (await call('publicBooking', { action: 'get_available_slots', data: { date, code: CODE } })).data.slots.map((s) => s.time);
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
  setUp({ BookingPage });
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

test('réservation en ligne : seulement chez un médecin qui a ouvert sa page, dans son cabinet', async (t) => {
  stopClock(t, '2026-10-20T07:10:00Z');
  openNetwork(t);
  for (const [name, pages, expected] of [['inconnu', [], 404], ['secrétaire', [bookingPage(SECRETARY)], 404], ['médecin', BookingPage, 200]]) {
    const { tables } = setUp({ BookingPage: pages });
    // Une adresse e-mail ne désigne plus personne : seul le code de la page compte.
    assert.equal((await book({ medecin_assigne: DR, date: '2026-10-26', heure_debut: '14:00' })).status, expected, name);
    assert.equal(tables.RendezVous.length, expected === 200 ? 1 : 0, name);
  }
  const member = { id: 'u1', email: DR, role: 'admin', cabinet_id: 'oak', cabinet_membre: 'oui' };
  const { tables } = setUp({ User: [member], BookingPage: [bookingPage(member)] });
  await book({ date: '2026-10-26', heure_debut: '14:00' });
  assert.equal(tables.RendezVous[0].cabinet_id, 'oak', 'visible par le secrétariat du cabinet');
});

test('réservation en ligne : congés et pauses respectés', async (t) => {
  stopClock(t, '2026-10-20T07:10:00Z');
  openNetwork(t);
  const blocked = (id, start, end, email = DR) => ({ id, medecin_email: email, type: 'Bloque', statut: 'Indisponible', start_time: `${start}.000Z`, end_time: `${end}.000Z` });
  setUp({ BookingPage, CalendarSlot: [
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
  for (const action of ['create_event', 'update_event', 'delete_event', 'list_calendars', 'list_events']) {
    assert.equal((await call('googleCalendarSync', { action, data: { calendarId: 'autre@x', event: {} } })).status, 400, action);
  }
  answer = () => [{ error: { message: 'quota' } }, { status: 403 }];
  const refusal = await sync();
  assert.equal(refusal.status, 502);
  assert.match(refusal.data.error, /^Google Agenda a refusé/, 'le texte technique de Google reste dans le journal');
});

test('Google Agenda : un événement étranger n’est jamais modifié', async (t) => {
  const events = [
    [{ extendedProperties: { private: { fluxmed_rdv: 'r1' } } }, true],
    [{ extendedProperties: { private: { fluxmed_rdv: 'autre' } } }, false],
    [{ summary: 'Réunion privée' }, false],
    // Le médecin a pu écrire ce titre lui-même.
    [{ summary: 'RDV: X - Consultation' }, false],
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

const person = (id, role, cabinet_id) => ({ id, email: `${id}@test.be`, full_name: id, role, ...(cabinet_id && { cabinet_id, cabinet_membre: 'oui' }) });
const config = (fields) => ({ CabinetConfig: [{ id: 'cfg', google_calendar_enabled: true, online_booking_enabled: true, ...fields }] });

test('Google Agenda : un seul cabinet s’en sert, celui qui l’a allumé', async (t) => {
  const calls = openNetwork(t);
  const people = [person('boss', 'admin', 'oak'), person('desk', 'user', 'oak'), person('eva', 'editor', 'elm'), person('solo', 'editor')];
  const visits = [['r1', 'oak', 'boss'], ['r2', 'elm', 'eva'], ['r3', 'solo', 'solo']]
    .map(([id, cabinet_id, doctor]) => ({ ...appointment, id, cabinet_id, medecin_assigne: `${doctor}@test.be` }));
  const twoAdmins = [...people, person('chief', 'admin', 'elm')];
  for (const [User, home, allowed] of [
    [people, 'oak', { boss: 200, desk: 200, eva: 403, solo: 403 }], [people, undefined, { boss: 403, desk: 403, eva: 403, solo: 403 }],
    [people, 'elm', { boss: 403, desk: 403, eva: 200, solo: 403 }], [twoAdmins, undefined, { boss: 403, eva: 403 }],
  ]) {
    for (const [id, expected] of Object.entries(allowed)) {
      setUp({ User, RendezVous: visits, ...config({ google_calendar_cabinet_id: home }) }, { id });
      calls.length = 0;
      assert.equal((await sync({ boss: 'r1', desk: 'r1', eva: 'r2', solo: 'r3' }[id])).status, expected, `${id}, réglage de ${home}`);
      assert.equal(calls.length > 0, expected === 200, 'un refus ne parle pas à Google');
    }
  }
});

test('Google Agenda : un administrateur ne prend pas le compte d’un autre cabinet', async (t) => {
  openNetwork(t);
  const { database, signIn, tables } = setUp({ User: [person('boss', 'admin', 'oak'), person('chief', 'admin', 'elm'), person('tom', 'editor', 'oak')], ...config({ google_calendar_enabled: false }) }, { id: 'boss' });
  const use = (id, on) => { signIn({ id }); return call('cabinet', { action: 'use_google', on }); };
  assert.equal((await use('tom', true)).status, 403);
  assert.equal((await use('boss', true)).status, 200);
  assert.equal(tables.CabinetConfig[0].google_calendar_cabinet_id, 'oak');
  for (const on of [true, false]) assert.equal((await use('chief', on)).status, 403);
  await refused(database.entity('CabinetConfig', tables.User.find(({ id }) => id === 'chief')).update('cfg', { google_calendar_cabinet_id: 'elm' }));
  await use('boss', false);
  assert.equal((await use('chief', true)).status, 200, 'libéré, il peut servir ailleurs');
});

test('Google Agenda : la réservation en ligne chez un médecin d’un autre cabinet n’y va pas', async (t) => {
  stopClock(t, '2026-10-20T07:10:00Z');
  const calls = openNetwork(t);
  for (const [home, isSent] of [['oak', true], ['elm', false]]) {
    const tom = { ...person('tom', 'editor', 'oak'), email: DR };
    const { tables } = setUp({ User: [person('boss', 'admin', 'elm'), tom], BookingPage: [bookingPage(tom)], ...config({ google_calendar_cabinet_id: home }) });
    calls.length = 0;
    assert.equal((await book({ date: '2026-10-26', heure_debut: '14:00' })).status, 200);
    assert.equal(calls.some(({ url }) => url.includes('googleapis')), isSent);
    assert.equal(tables.RendezVous[0].google_calendar_event_id, isSent ? 'g' : undefined);
  }
});

test('Google Agenda : un rendez-vous annulé s’efface, s’il est à nous ; un rendez-vous externe n’y va pas', async (t) => {
  let event = { extendedProperties: { private: { fluxmed_rdv: 'r1' } } };
  const calls = stubNetwork(t, ({ method }) => (method === 'POST' ? { id: 'e2' } : { id: 'e1', ...event }));
  const run = async (fields) => {
    calls.length = 0;
    const { tables } = setUp({ RendezVous: [{ ...appointment, ...fields }] });
    assert.equal((await sync()).status, 200);
    return [calls.map(({ method }) => method), tables.RendezVous[0].google_calendar_event_id];
  };
  assert.deepEqual(await run({ statut: 'Annulé', google_calendar_event_id: 'e1' }), [['GET', 'DELETE'], '']);
  assert.deepEqual(await run({ statut: 'Annulé' }), [[], undefined]);
  assert.deepEqual(await run({ agenda_lien_id: 'lien' }), [[], undefined]);
  event = { summary: 'Réunion privée' };
  assert.deepEqual(await run({ statut: 'Annulé', google_calendar_event_id: 'e1' }), [['GET'], '']);
});
