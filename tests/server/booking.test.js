import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashCancelCode } from '../../base44/shared/booking.ts';
import { bookingPage, CODE, newCancelCode } from '../support/booking.js';
import { backend } from '../support/functions.js';
import { call, refused, setUp, stopClock } from '../support/server.js';

const person = (id, role, home) => ({ id, email: `${id}@test.be`, full_name: `Dr ${id}`, role, ...(home && { cabinet_id: home, cabinet_membre: 'oui' }) });
const tom = person('tom', 'editor', 'oak');
const ben = person('ben', 'editor', 'oak');
const desk = person('desk', 'user', 'oak');
const eva = person('eva', 'editor', 'elm');
const solo = person('solo', 'editor');
const stranger = person('stranger', 'user');
const PEOPLE = [tom, ben, desk, eva, solo, stranger];
const Cabinet = [{ id: 'oak', nom: 'Cabinet du Chêne', email: 'cabinet@test.be', telephone: '081 00 00 10' }, { id: 'elm', nom: 'Cabinet de l’Orme' }];

/** Vendredi 8 janvier 2027, 9 h 10 à Bruxelles. */
const FRIDAY = '2027-01-08T08:10:00Z';
const MONDAY = '2027-01-11';
const APP = 'https://fluxmed.test';
const CLOSED = "La réservation en ligne n'est pas ouverte. Contactez le cabinet par téléphone.";

/** Base, horloge arrêtée, et Turnstile qui accepte tout sauf « robot ». */
function world(t, { page = {}, data = {}, now = FRIDAY } = {}) {
  const clock = stopClock(t, now);
  const base = setUp({ User: PEOPLE, Cabinet, BookingPage: page ? [bookingPage(tom, page)] : [], ...data }, null);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET' });
    if (String(url).includes('turnstile')) return Response.json({ success: options.body.get('response') !== 'robot' });
    return Response.json({ id: 'g1', extendedProperties: { private: { fluxmed_rdv: base.tables.RendezVous[0]?.id } } });
  });
  let ip = 0;
  const ask = (action, fields, headers = { 'cf-connecting-ip': '10.0.0.1' }) => call('publicBooking', { action, data: { code: CODE, ...fields } }, headers);
  return {
    ...base, clock, calls, ask,
    settings: (who, body) => { base.signIn(who); return call('bookingSettings', { medecin_id: 'tom', ...body }, { 'X-Base44-App-Url': `${APP}/` }); },
    // Chacun depuis une autre adresse et un autre téléphone, sauf avis contraire.
    book: (fields = {}, from) => {
      ip += 1;
      return ask('book_appointment', {
        date: MONDAY, heure_debut: '09:00', patient_nom: 'Peeters', patient_prenom: 'Lou', patient_telephone: `0470 00 00 ${10 + ip}`,
        annulation: newCancelCode(), captcha_token: 'humain', ...fields,
      }, { 'cf-connecting-ip': from || `10.0.1.${ip}` });
    },
    times: async (date) => (await ask('get_available_slots', { date })).data.slots.map(({ time }) => time),
    day: async (date) => (await ask('page')).data.jours.find((day) => day.date === date),
  };
}
const HOURS = [{ jour: 1, debut: '09:00', fin: '12:00' }, { jour: 1, debut: '14:00', fin: '16:00' }, { jour: 3, debut: '10:00', fin: '11:00' }];
const SETTINGS = { horaires: HOURS, duree: 20, delai_minutes: 240, accueil: 'Vaccins : appelez-nous.' };

test('la page donne le nom du médecin et du cabinet, jamais une adresse e-mail ni un identifiant', async (t) => {
  const { ask } = world(t, { page: { accueil: 'Bienvenue' } });
  const { status, data } = await ask('page');
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(data).sort(), ['accueil', 'cabinet', 'cle_captcha', 'jours', 'medecin']);
  assert.deepEqual([data.medecin, data.cabinet, data.accueil], ['Dr tom', 'Cabinet du Chêne', 'Bienvenue']);
  assert.doesNotMatch(JSON.stringify(data), /@|"tom"|oak|081/);
});

test('un compte sans nom ne montre pas son adresse e-mail à la place', async (t) => {
  const { ask } = world(t, { data: { User: [{ ...tom, full_name: tom.email }] } });
  assert.deepEqual((await ask('page')).data.medecin, '');
});

test('code inconnu, page coupée, médecin parti ou devenu secrétaire : la même réponse', async (t) => {
  const { ask, book, tables } = world(t);
  const answers = async () => [await ask('page'), await ask('get_available_slots', { date: MONDAY }), await book()];
  const expectClosed = async (why) => { for (const answer of await answers()) assert.deepEqual(answer, { status: 404, data: { error: CLOSED } }, why); };
  const [page] = tables.BookingPage;
  for (const code of ['zzzzzzzzzzzz', 'ABCDEFGH2345', '', tom.email, 12, null, ['abcdefgh2345'], { $ne: null }]) {
    assert.deepEqual(await ask('page', { code }), { status: 404, data: { error: CLOSED } }, JSON.stringify(code));
  }
  assert.equal((await call('publicBooking', { action: 'get_available_slots', data: { date: MONDAY, medecin_email: tom.email } })).status, 404, 'une adresse e-mail n’ouvre plus rien');
  page.actif = false;
  await expectClosed('coupée');
  page.actif = true;
  const account = tables.User.find(({ id }) => id === 'tom');
  account.cabinet_id = 'elm';
  await expectClosed('parti dans un autre cabinet');
  Object.assign(account, { cabinet_id: 'oak', role: 'user' });
  await expectClosed('plus médecin');
  assert.equal(tables.RendezVous.length, 0);
});

test('service éteint ou clé manquante : la page dit d’appeler, sans dire laquelle', async (t) => {
  const { ask, book, tables } = world(t);
  const { secrets } = backend;
  t.after(() => { backend.secrets = secrets; });
  for (const name of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'BOOKING_IP_SALT', 'PUBLIC_BOOKING_ALLOWED_ORIGINS']) {
    backend.secrets = { ...secrets, [name]: undefined };
    for (const answer of [await ask('page'), await book()]) assert.deepEqual(answer, { status: 503, data: { error: CLOSED } }, name);
  }
  backend.secrets = secrets;
  tables.CabinetConfig[0].online_booking_enabled = false;
  assert.deepEqual(await ask('page'), { status: 503, data: { error: CLOSED } });
  assert.equal(tables.RendezVous.length, 0);
});

test('sans réglage : du lundi au vendredi, 8 h à 18 h, 30 minutes, deux heures d’avance', async (t) => {
  const { ask, times, book } = world(t, { page: { horaires: undefined, duree: undefined, delai_minutes: undefined } });
  assert.deepEqual([(await times('2027-01-08'))[0], (await times('2027-01-08')).at(-1)], ['11:30', '17:30'], 'il est 9 h 10');
  const { jours } = (await ask('page')).data;
  assert.deepEqual(jours.slice(0, 3).map(({ date }) => date), ['2027-01-08', '2027-01-11', '2027-01-12'], 'ni samedi ni dimanche');
  assert.equal((await times('2027-01-09')).length, 0);
  assert.equal((await book({ date: '2027-01-09' })).status, 409);
  assert.equal((await book({ date: '2027-01-08', heure_debut: '11:00' })).status, 409, 'trop tôt');
  assert.equal((await book({ date: '2027-01-08', heure_debut: '11:30' })).status, 200);
});

test('le serveur applique les jours, les plages, la durée et le délai du médecin', async (t) => {
  const { times, book, tables } = world(t, { page: SETTINGS, now: '2027-01-11T07:00:00Z' });
  assert.deepEqual(await times(MONDAY), ['14:00', '14:20', '14:40', '15:00', '15:20', '15:40'], 'à 8 h, avec quatre heures d’avance');
  assert.deepEqual(await times('2027-01-13'), ['10:00', '10:20', '10:40']);
  for (const [date, heure_debut] of [['2027-01-12', '10:00'], ['2027-01-13', '09:40'], ['2027-01-13', '10:10'], ['2027-01-13', '11:00'], [MONDAY, '11:40'], [MONDAY, '12:20']]) {
    assert.equal((await book({ date, heure_debut })).status, 409, `${date} ${heure_debut}`);
  }
  assert.equal((await book({ date: '2027-01-13', heure_debut: '10:20' })).status, 200);
  assert.deepEqual([tables.RendezVous[0].heure_fin, tables.RendezVous[0].duree_estimee], ['10:40', 20]);
  assert.deepEqual(await times('2027-01-13'), ['10:00', '10:40']);
});

test('un jour complet se voit comme tel, qu’il soit pris ou en congé', async (t) => {
  const visit = (heure_debut, fields) => ({ id: heure_debut, date: '2027-01-13', heure_debut, type_consultation: 'Consultation', statut: 'Planifié', medecin_assigne: tom.email, cabinet_id: 'oak', ...fields });
  const { day, tables } = world(t, { page: SETTINGS, data: {
    RendezVous: [visit('10:00', { heure_fin: '10:30' }), visit('10:30', { duree_estimee: 30 })],
    CalendarSlot: [{ id: 'conge', medecin_email: tom.email, cabinet_id: 'oak', type: 'Bloque', start_time: '2027-01-17T23:00:00.000Z', end_time: '2027-01-18T22:59:00.000Z' }],
  } });
  assert.deepEqual(await day('2027-01-13'), { date: '2027-01-13', complet: true });
  assert.deepEqual(await day('2027-01-18'), { date: '2027-01-18', complet: true });
  assert.equal(await day('2027-01-12'), undefined, 'un jour fermé n’est pas proposé');
  tables.RendezVous[0].statut = 'Report';
  assert.deepEqual(await day('2027-01-13'), { date: '2027-01-13', complet: false }, 'un rendez-vous reporté rend sa place');
});

test('plus de cinquante rendez-vous le même jour : aucun n’est oublié', async (t) => {
  const starts = Array.from({ length: 60 }, (_, i) => 8 * 60 + i * 10).map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const { times } = world(t, { page: { duree: 10 }, data: {
    RendezVous: starts.map((heure_debut) => ({ id: heure_debut, date: MONDAY, heure_debut, duree_estimee: 10, statut: 'Planifié', medecin_assigne: tom.email, cabinet_id: 'oak' })),
  } });
  assert.deepEqual(await times(MONDAY), []);
});

test('la réservation entre dans l’agenda du cabinet, reconnaissable, avec l’empreinte seule du code', async (t) => {
  const { book, tables, database } = world(t);
  const annulation = newCancelCode();
  const { status, data } = await book({ annulation, motif: ' Contrôle ', patient_telephone: '+32 470/00.00.99' });
  assert.equal(status, 200);
  assert.deepEqual(data.appointment, { date: MONDAY, heure_debut: '09:00', heure_fin: '09:30', debut: '2027-01-11T08:00:00.000Z', fin: '2027-01-11T08:30:00.000Z' });
  const [rdv] = tables.RendezVous;
  assert.deepEqual([rdv.source, rdv.cabinet_id, rdv.medecin_assigne, rdv.patient_nom, rdv.motif, rdv.patient_telephone, rdv.patient_id], ['en_ligne', 'oak', tom.email, 'Peeters', 'Contrôle', '0470000099', undefined]);
  assert.ok(!JSON.stringify(tables).includes(annulation), 'le code n’est gardé nulle part');
  const [seen] = await database.entity('RendezVous', desk).list();
  assert.equal(seen.id, rdv.id);
  assert.equal(seen.annulation_hash, undefined, 'même l’empreinte ne sort pas du serveur');
  await refused(database.entity('RendezVous', tom).update(rdv.id, { annulation_hash: 'x' }));
});

test('la même demande envoyée deux fois ne prend qu’un rendez-vous', async (t) => {
  const { book, tables } = world(t);
  const annulation = newCancelCode();
  const first = await book({ annulation });
  const again = await book({ annulation });
  assert.deepEqual([again.status, again.data], [200, first.data], 'la réponse s’était perdue : la même revient');
  assert.equal(tables.RendezVous.length, 1);
});

test('champs refusés : objets, dates impossibles, textes trop longs, code d’annulation absent', async (t) => {
  const { book, tables } = world(t);
  for (const fields of [
    { patient_nom: '' }, { patient_nom: ['Peeters'] }, { patient_prenom: '<b>' }, { patient_telephone: 'abc' }, { patient_telephone: '1' }, { patient_email: 'x' },
    { date: '2027-02-31' }, { date: '2027-01-07' }, { date: '2027-06-01' }, { heure_debut: '25:00' },
    { motif: 'x'.repeat(301) }, { annulation: undefined }, { annulation: 'court' }, { annulation: ['x'] },
  ]) assert.equal((await book(fields)).status, 400, JSON.stringify(fields).slice(0, 80));
  for (const fields of [{ date: { $gte: '2027' } }, { annulation: { $ne: null } }]) assert.equal((await book(fields)).status, 403, 'la demande entière est écartée');
  for (const captcha_token of ['robot', '', undefined, { a: 1 }, 'x'.repeat(5000)]) assert.equal((await book({ captcha_token })).status, 403);
  assert.equal(tables.RendezVous.length, 0);
});

test('anti-abus : cinq par heure pour un appareil, trois par jour pour un numéro écrit de plusieurs façons', async (t) => {
  const { book, clock, tables } = world(t);
  const hours = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00'];
  const statuses = [];
  for (const heure_debut of hours.slice(0, 6)) statuses.push((await book({ heure_debut }, '10.9.9.9')).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
  clock.setTime('2027-01-08T09:11:00Z');
  assert.equal((await book({ heure_debut: '11:30' }, '10.9.9.9')).status, 200, 'une heure plus tard');

  const phones = ['0471 11 11 11', '+32 471 11 11 11', '0032471/11.11.11', '0471111111'];
  const answers = [];
  for (const [i, patient_telephone] of phones.entries()) answers.push(await book({ date: '2027-01-12', heure_debut: hours[i], patient_telephone }));
  assert.deepEqual(answers.map(({ status }) => status), [200, 200, 200, 429]);
  const busy = await book({ date: '2027-01-12', heure_debut: '12:00' }, '10.9.9.9');
  assert.equal(busy.status, 200);
  assert.ok(tables.RendezVous.every((rdv) => !JSON.stringify(rdv).includes('10.9.9.9')), 'jamais l’adresse elle-même');
});

test('un refus pour abus ne dit pas si c’est l’appareil ou le numéro', async (t) => {
  const { book } = world(t);
  const refusals = [];
  for (const fixed of ['ip', 'phone']) {
    for (let i = 0; i < 6; i += 1) {
      const { status, data } = await book({ date: fixed === 'ip' ? MONDAY : '2027-01-12', heure_debut: `1${i}:00`, ...(fixed === 'phone' && { patient_telephone: '0472 22 22 22' }) }, fixed === 'ip' ? '10.8.8.8' : undefined);
      if (status === 429) { refusals.push(data); break; }
    }
  }
  assert.equal(refusals.length, 2);
  assert.deepEqual(refusals[0], refusals[1]);
});

test('l’empreinte de l’adresse IP s’efface après un jour', async (t) => {
  const { book, clock, tables } = world(t);
  await book();
  assert.ok(tables.RendezVous[0].booking_ip_hash);
  clock.setTime('2027-01-09T08:11:00Z');
  await book({ heure_debut: '10:00' });
  assert.deepEqual(tables.RendezVous.map(({ booking_ip_hash }) => !!booking_ip_hash), [true, false]);
});

test('le patient annule avec son lien : la place se libère et le médecin l’apprend, sans nom dans le message', async (t) => {
  const { book, ask, times, tables, calls } = world(t, { data: { CabinetConfig: [{ id: 'cfg', online_booking_enabled: true, google_calendar_enabled: true, google_calendar_cabinet_id: 'oak' }] } });
  const annulation = newCancelCode();
  await book({ annulation });
  assert.equal(tables.RendezVous[0].google_calendar_event_id, 'g1');
  const link = { code: undefined, annulation };
  const seen = await ask('get_appointment', link);
  assert.deepEqual([seen.status, seen.data.etat, seen.data.medecin, seen.data.cabinet, seen.data.appointment.heure_debut], [200, 'prevu', 'Dr tom', 'Cabinet du Chêne', '09:00']);
  assert.doesNotMatch(JSON.stringify(seen.data), /Peeters|Lou|0470|@/, 'le lien ne dit pas qui vient');
  assert.equal(tables.RendezVous[0].statut, 'Planifié', 'ouvrir le lien n’annule rien');

  // Le patient peut annuler même si le médecin a coupé sa page entre-temps.
  tables.BookingPage[0].actif = false;
  tables.CabinetConfig[0].online_booking_enabled = false;
  assert.deepEqual(await ask('cancel_appointment', link), { status: 200, data: { etat: 'annule' } });
  assert.equal(tables.RendezVous[0].statut, 'Annulé');
  assert.deepEqual(calls.filter(({ url }) => url.includes('googleapis')).map(({ method }) => method), ['POST', 'GET', 'DELETE']);
  assert.deepEqual(await ask('cancel_appointment', link), { status: 200, data: { etat: 'annule' } }, 'une seconde fois ne change rien');
  const notices = tables.Notification.filter(({ recipient_email }) => recipient_email === tom.email);
  assert.deepEqual(notices.map(({ link: to }) => to), [`Agenda?date=${MONDAY}`]);
  assert.match(notices[0].message, /11\/01 à 09:00/);
  assert.doesNotMatch(JSON.stringify(notices), /Peeters|Lou/);

  tables.BookingPage[0].actif = true;
  tables.CabinetConfig[0].online_booking_enabled = true;
  assert.ok((await times(MONDAY)).includes('09:00'));
});

test('annulation : lien inconnu refusé, trop tard à deux heures du rendez-vous ou une fois arrivé', async (t) => {
  const { book, ask, clock, tables } = world(t);
  const annulation = newCancelCode();
  await book({ annulation });
  for (const wrong of [newCancelCode(), 'court', '', null, { $ne: null }, undefined]) {
    for (const action of ['get_appointment', 'cancel_appointment']) assert.equal((await ask(action, { annulation: wrong })).status, 404, JSON.stringify(wrong));
  }
  clock.setTime('2027-01-11T06:01:00Z');
  assert.equal((await ask('get_appointment', { annulation })).data.etat, 'trop_tard');
  assert.deepEqual([(await ask('cancel_appointment', { annulation })).status, tables.RendezVous[0].statut], [409, 'Planifié']);
  clock.setTime('2027-01-11T05:59:00Z');
  tables.RendezVous[0].arrive_a = '06:58';
  assert.equal((await ask('cancel_appointment', { annulation })).status, 409);
  tables.RendezVous[0].arrive_a = '';
  // Déplacé par le médecin : le même lien montre la nouvelle heure.
  Object.assign(tables.RendezVous[0], { date: '2027-01-14', heure_debut: '15:00', heure_fin: '15:30' });
  assert.equal((await ask('get_appointment', { annulation })).data.appointment.heure_debut, '15:00');
  assert.equal((await ask('cancel_appointment', { annulation })).status, 200);
});

test('Google en panne n’empêche pas le patient d’annuler', async (t) => {
  const { book, ask, tables } = world(t);
  const annulation = newCancelCode();
  await book({ annulation });
  Object.assign(tables.CabinetConfig[0], { google_calendar_cabinet_id: 'oak' });
  tables.RendezVous[0].google_calendar_event_id = 'g1';
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('panne'); });
  assert.equal((await ask('cancel_appointment', { annulation })).status, 200);
  assert.equal(tables.RendezVous[0].statut, 'Annulé');
});

test('le médecin ouvre sa page : un code au hasard, un lien sans e-mail, et le même code après une coupure', async (t) => {
  const { settings, ask, tables } = world(t, { page: null });
  const before = (await settings(tom, { action: 'get' })).data;
  assert.deepEqual([before.actif, before.adresse, before.duree, before.delai_minutes, before.horaires.map(({ jour }) => jour)], [false, '', 30, 120, [1, 2, 3, 4, 5]]);
  assert.equal(tables.BookingPage.length, 0, 'regarder ne crée rien');

  const { status, data } = await settings(tom, { action: 'save', actif: true, ...SETTINGS });
  assert.equal(status, 200, JSON.stringify(data));
  const code = data.adresse.match(/^https:\/\/fluxmed\.test\/rendez-vous\/([2-9a-km-np-z]{12})$/)?.[1];
  assert.ok(code, data.adresse);
  assert.deepEqual([data.actif, data.duree, data.horaires.length, data.accueil], [true, 20, 3, 'Vaccins : appelez-nous.']);
  assert.equal((await ask('page', { code })).data.accueil, 'Vaccins : appelez-nous.');

  assert.equal((await settings(tom, { action: 'save', actif: false, ...SETTINGS })).data.adresse, data.adresse);
  assert.equal((await ask('page', { code })).status, 404);
  await settings(tom, { action: 'save', actif: true, ...SETTINGS });
  assert.equal((await ask('page', { code })).status, 200, 'l’affiche imprimée sert encore');
  assert.equal(tables.BookingPage.length, 1);
  assert.deepEqual(tables.AuditLog.map(({ action }) => action).toSorted(), ['SERVER_BOOKING_CLOSED', 'SERVER_BOOKING_OPENED', 'SERVER_BOOKING_OPENED']);
  assert.equal(tables.Notification.length, 0, 'il le sait déjà');
});

test('deux ouvertures au même instant ne laissent qu’une page', async (t) => {
  const { settings, tables } = world(t, { page: null });
  const answers = await Promise.all([1, 2].map(() => settings(tom, { action: 'save', actif: true, ...SETTINGS })));
  assert.equal(tables.BookingPage.length, 1);
  for (const { data } of answers) assert.ok(data.adresse.endsWith(tables.BookingPage[0].code));
});

test('le secrétariat règle la page d’un médecin du cabinet, qui l’apprend ; personne d’autre', async (t) => {
  const { settings, tables, database } = world(t, { page: { actif: false } });
  assert.equal((await settings(desk, { action: 'save', actif: true, ...SETTINGS })).status, 200);
  assert.deepEqual(tables.Notification.map(({ recipient_email, link }) => [recipient_email, link]), [[tom.email, 'Agenda?vue=enligne']]);
  for (const [who, expected] of [[eva, 400], [solo, 400], [stranger, 403], [null, 401]]) {
    for (const action of ['get', 'save']) assert.equal((await settings(who, { action, actif: false, ...SETTINGS })).status, expected, `${who?.id} ${action}`);
  }
  for (const medecin_id of ['desk', 'inconnu', '', { $ne: null }]) assert.equal((await settings(desk, { action: 'save', medecin_id, actif: true, ...SETTINGS })).status, 400);
  assert.equal(tables.BookingPage[0].actif, true);
  for (const who of [tom, desk, eva]) {
    const table = database.entity('BookingPage', who);
    assert.deepEqual(await table.list(), [], who.id);
    for (const attempt of [table.create(bookingPage(who)), table.update('page-tom', { code: 'x' }), table.delete('page-tom')]) await refused(attempt);
  }
});

test('réglages refusés : heures à l’envers, plages qui se chevauchent, valeurs hors liste', async (t) => {
  const { settings, tables } = world(t, { page: null });
  const range = (jour, debut, fin) => ({ jour, debut, fin });
  for (const wrong of [
    { horaires: [] }, { horaires: 'lundi' }, { horaires: [null] }, { horaires: [range(1, '12:00', '09:00')] }, { horaires: [range(1, '09:00', '09:10')] },
    { horaires: [range(0, '09:00', '12:00')] }, { horaires: [range(8, '09:00', '12:00')] }, { horaires: [range('1', '09:00', '12:00')] }, { horaires: [range(1, '9h', '12:00')] },
    { horaires: [range(1, '09:00', '12:00'), range(1, '11:00', '14:00')] }, { horaires: Array.from({ length: 30 }, () => range(1, '09:00', '12:00')) },
    { horaires: ['08:00', '10:00', '12:00', '14:00'].map((debut) => range(1, debut, debut.replace(':00', ':30'))) },
    { duree: 7 }, { duree: '20' }, { delai_minutes: -5 }, { delai_minutes: 100_000 }, { delai_minutes: null },
  ]) {
    const { status, data } = await settings(tom, { action: 'save', actif: true, ...SETTINGS, ...wrong });
    assert.equal(status, 400, JSON.stringify(wrong));
    assert.match(data.error, /\.$/);
  }
  assert.equal(tables.BookingPage.length, 0);
  const { data } = await settings(tom, { action: 'save', actif: true, ...SETTINGS, accueil: `a\n${'b'.repeat(500)}`, code: 'choisi', medecin_email: eva.email });
  assert.deepEqual([data.accueil.length, data.accueil.slice(0, 3)], [200, 'a b']);
  assert.notEqual(tables.BookingPage[0].code, 'choisi', 'le code vient du serveur seul');
});

test('les réglages disent ce qui manque encore, par son nom, jamais sa valeur', async (t) => {
  const { settings, tables } = world(t);
  const { secrets } = backend;
  t.after(() => { backend.secrets = secrets; });
  const missing = async () => (await settings(tom, { action: 'get' })).data;
  assert.deepEqual((await missing()).manque, ['PUBLIC_BOOKING_ALLOWED_ORIGINS'], 'l’adresse de l’app n’est pas dans la liste');
  backend.secrets = { ...secrets, PUBLIC_BOOKING_ALLOWED_ORIGINS: `https://autre.test, ${APP}` };
  assert.deepEqual([(await missing()).manque, (await missing()).service_allume], [[], true]);
  backend.secrets = { ...secrets, PUBLIC_BOOKING_ALLOWED_ORIGINS: APP, TURNSTILE_SITE_KEY: '', BOOKING_IP_SALT: undefined };
  tables.CabinetConfig[0].online_booking_enabled = false;
  const data = await missing();
  assert.deepEqual([data.manque, data.service_allume], [['TURNSTILE_SITE_KEY', 'BOOKING_IP_SALT'], false]);
  assert.ok(!JSON.stringify(data).includes(secrets.TURNSTILE_SECRET_KEY));
});

test('l’administrateur allume le service, un médecin ne le peut pas', async () => {
  const boss = person('boss', 'admin', 'oak');
  const { database, tables } = setUp({ User: [...PEOPLE, boss], CabinetConfig: [{ id: 'cfg' }] });
  await refused(database.entity('CabinetConfig', tom).update('cfg', { online_booking_enabled: true }));
  await database.entity('CabinetConfig', boss).update('cfg', { online_booking_enabled: true });
  assert.equal(tables.CabinetConfig[0].online_booking_enabled, true);
});

test('trois patients cliquent ensemble sur la même heure : un seul rendez-vous reste', async (t) => {
  const { book, tables } = world(t);
  const answers = await Promise.all([1, 2, 3].map(() => book()));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409]);
  assert.equal(tables.RendezVous.filter(({ statut }) => statut === 'Planifié').length, 1);
});

test('des adresses et des numéros inventés ne remplissent pas l’agenda d’un médecin', async (t) => {
  const { book, tables } = world(t, { page: { duree: 15 } });
  const hours = Array.from({ length: 21 }, (_, i) => `${String(8 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
  const statuses = [];
  for (const heure_debut of hours) statuses.push((await book({ heure_debut })).status);
  assert.deepEqual([statuses.filter((s) => s === 200).length, statuses.at(-1)], [20, 429]);
  assert.equal(tables.RendezVous.length, 20);
});

test('des demandes envoyées toutes ensemble ne passent pas les limites', async (t) => {
  const times = Array.from({ length: 30 }, (_, i) => `${String(8 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
  const burst = (name, expected, fields, from) => t.test(name, async (one) => {
    const { book, tables } = world(one, { page: { duree: 15 } });
    const answers = await Promise.all(times.map((heure_debut) => book({ heure_debut, ...fields }, from)));
    const accepted = answers.filter(({ status }) => status === 200).length;
    assert.ok(answers.every(({ status }) => [200, 429].includes(status)));
    // Ce qui est refusé ne laisse rien dans l'agenda du médecin.
    assert.deepEqual([accepted, tables.RendezVous.length], [expected, expected]);
  });
  await burst('un seul appareil', 5, {}, '10.9.9.9');
  await burst('un seul numéro', 3, { patient_telephone: '0470 11 22 33' });
  await burst('un seul médecin', 20, {});
});

test('une adresse qui lit la page sans arrêt est freinée une minute, les autres non', async (t) => {
  const { ask, clock } = world(t);
  const from = { 'cf-connecting-ip': '10.7.7.7' };
  clock.setTime('2027-01-08T08:20:00Z');
  const statuses = [];
  for (let i = 0; i < 61; i += 1) statuses.push((await ask('page', {}, from)).status);
  assert.deepEqual([statuses[59], statuses[60]], [200, 429]);
  assert.equal((await ask('page', {}, { 'cf-connecting-ip': '10.7.7.8' })).status, 200);
  clock.setTime('2027-01-08T08:21:01Z');
  assert.equal((await ask('page', {}, from)).status, 200);
});

test('un rendez-vous écrit dans un autre cabinet au nom d’un médecin ne dit rien de lui', async (t) => {
  const annulation = newCancelCode();
  const { ask, tables, database } = world(t);
  await database.entity('RendezVous', eva).create({
    date: MONDAY, heure_debut: '09:00', heure_fin: '09:30', type_consultation: 'Consultation', statut: 'Planifié', medecin_assigne: tom.email, cabinet_id: 'elm', annulation_hash: await hashCancelCode(annulation),
  });
  const seen = await ask('get_appointment', { annulation });
  assert.deepEqual([seen.data.medecin, seen.data.cabinet], ['', '']);
  assert.equal((await ask('cancel_appointment', { annulation })).status, 200);
  assert.equal(tables.Notification.length, 0);
});
