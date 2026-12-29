import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bookingPage, CODE } from '../support/booking.js';
import { loadFunction } from '../support/functions.js';
import { call, refused, setUp, stopClock } from '../support/server.js';

const { readCalendar } = await import('../../base44/shared/agendaReader.ts');

const sample = (name) => readFileSync(new URL(`../fixtures/agendas/${name}.ics`, import.meta.url), 'utf8');
const calendar = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');
const event = (uid, start, end, ...lines) => ['BEGIN:VEVENT', `UID:${uid}`, `DTSTART${start}`, `DTEND${end}`, ...lines, 'END:VEVENT'].join('\r\n');
const visit = (uid, day, hour, title = 'Marc Delvaux', ...lines) => event(uid, `;TZID=Europe/Brussels:${day}T${hour}00`, `;TZID=Europe/Brussels:${day}T${hour.slice(0, 2)}5900`, `SUMMARY:${title}`, ...lines);
const slots = ({ appointments }) => appointments.map(({ date, heure_debut, heure_fin, title }) => `${date} ${heure_debut}-${heure_fin} ${title}`);

const SPRING = '2027-03-22T09:00:00Z';

test('Google : heures UTC, série, exception, date retirée, absence, et rien de ce que FluxMed a envoyé', (t) => {
  stopClock(t, SPRING);
  const read = readCalendar(sample('google'));
  assert.equal(read.name, 'Google de Tom');
  assert.deepEqual(slots(read), [
    '2027-03-22 09:00-09:30 Pansement',
    '2027-03-23 09:00-09:20 Marc Delvaux, contrôle',
    // Après le changement d'heure du 28 mars, 9 h reste 9 h. Le 5 avril est retiré, le 12 déplacé au 13.
    '2027-03-29 09:00-09:30 Pansement',
    '2027-04-13 14:00-14:30 Pansement déplacé',
    '2027-04-19 09:00-09:30 Pansement',
  ]);
  assert.deepEqual(read.absences, [{ uid: 'conge@google.com', start_time: '2027-04-01T22:00:00.000Z', end_time: '2027-04-03T22:00:00.000Z' }]);
  assert.doesNotMatch(JSON.stringify(read), /genou|Chêne|example\.be/, 'ni description, ni lieu, ni participant');
  assert.equal(read.appointments.find(({ title }) => title === 'Pansement déplacé').uid, 'serie@google.com 2027-04-12', 'désignée par sa date d’origine');
});

test('une invitation sans réponse ou refusée n’est pas un rendez-vous ; le patient invité, lui, peut ne pas avoir répondu', (t) => {
  stopClock(t, SPRING);
  const guest = (address, answer) => `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=${answer};CN=x:mailto:${address}`;
  const from = (address) => `ORGANIZER;CN=x:mailto:${address}`;
  const [me, other] = ['Tom.Agenda@example.be', 'inconnu@example.be'];
  const file = (...head) => calendar(
    ...head,
    visit('sans-reponse', '20270324', '0900', 'Sans réponse', from(other), guest(me, 'NEEDS-ACTION')),
    visit('refusee', '20270324', '1000', 'Refusée', from(other), guest(me, 'DECLINED')),
    visit('acceptee', '20270324', '1100', 'Acceptée', from(other), guest(me, 'ACCEPTED')),
    visit('patient', '20270324', '1200', 'Patient invité', from(me), guest(me, 'NEEDS-ACTION'), guest(other, 'NEEDS-ACTION')),
    visit('simple', '20270324', '1300', 'Simple'),
  );
  const titles = (read) => read.appointments.map(({ title }) => title);
  const kept = ['Acceptée', 'Patient invité', 'Simple'];
  assert.deepEqual(titles(readCalendar(file(), undefined, ['', me.toLowerCase()])), kept);
  assert.deepEqual(titles(readCalendar(file(`X-WR-CALNAME:${me}`))), kept, 'Google nomme souvent l’agenda par son adresse');
  assert.equal(titles(readCalendar(file())).length, 5, 'adresse inconnue : rien ne se perd');
});

test('Outlook : fuseau au nom de Windows, série par-dessus le changement d’heure de mars, garde de nuit', (t) => {
  stopClock(t, SPRING);
  const read = readCalendar(sample('outlook'));
  assert.deepEqual(slots(read), [
    '2027-03-26 09:00-09:15 Anne Petit 02/03/1961',
    ...['03-26', '03-27', '03-28', '03-29', '03-30'].map((day) => `2027-${day} 10:00-10:30 Suivi`),
  ]);
  assert.deepEqual(read.absences.map(({ start_time, end_time }) => [start_time, end_time]), [['2027-03-24T19:00:00.000Z', '2027-03-25T07:00:00.000Z']]);
});

test('Apple : changement d’heure d’octobre, heure sans fuseau, fuseau d’ailleurs, durée', (t) => {
  stopClock(t, '2027-10-28T06:00:00Z');
  assert.deepEqual(slots(readCalendar(sample('apple'))), [
    '2027-10-28 11:00-11:30 Heure flottante',
    '2027-10-28 12:00-12:45 Visioconférence',
    ...['10-29', '10-30', '10-31', '11-01', '11-02'].map((day) => `2027-${day} 09:00-09:30 Prise de sang`),
  ], 'la dernière date de la série compte');
});

test('une règle sans fin ou impossible ne bloque pas le serveur, et le reste se lit', (t) => {
  stopClock(t, SPRING);
  for (const rule of ['FREQ=SECONDLY', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31', 'FREQ=HOURLY;BYMONTH=2;BYMONTHDAY=30', 'FREQ=JAMAIS']) {
    const started = performance.now();
    const read = readCalendar(calendar(visit('folle', '20200101', '0900', 'Folle', `RRULE:${rule}`), visit('saine', '20270324', '0900')));
    assert.deepEqual(slots(read), ['2027-03-24 09:00-09:59 Marc Delvaux'], rule);
    assert.ok(read.unreadable.has('folle'), rule);
    assert.ok(performance.now() - started < 3000, rule);
  }
  assert.equal(readCalendar(calendar(visit('infinie', '20200101', '0900', 'Tous les jours', 'RRULE:FREQ=DAILY'))).appointments.length, 122);
});

test('au plus 1500 événements : les plus proches, et la date où la lecture s’arrête', (t) => {
  stopClock(t, SPRING);
  const crowd = Array.from({ length: 15 }, (_, n) => visit(`v${n}`, '20270301', `0${Math.floor(n / 2)}00`.slice(0, 4), 'Visite', 'RRULE:FREQ=DAILY'));
  const read = readCalendar(calendar(...crowd));
  assert.equal(read.appointments.length, 1500);
  assert.equal(new Date(read.until).toISOString().slice(0, 10), read.appointments.at(-1).date);
});

test('un fichier coupé, vide ou d’une autre sorte n’est jamais pris pour un agenda sans rendez-vous', (t) => {
  stopClock(t, SPRING);
  const whole = sample('google');
  for (const text of ['', '<html>Connectez-vous</html>', 'BEGIN:VCALENDAR', whole.slice(0, 1500), whole.slice(0, whole.lastIndexOf('BEGIN:VEVENT'))]) {
    assert.throws(() => readCalendar(text), undefined, text.slice(0, 30));
  }
  assert.equal(readCalendar(calendar()).isEmpty, true);
  const past = readCalendar(calendar(visit('ancien', '20200101', '0900')));
  assert.deepEqual([past.isEmpty, past.appointments.length], [false, 0]);
  const damaged = readCalendar(calendar(event('abime', ':demain', ':apres'), visit('sain', '20270324', '0900')));
  assert.deepEqual([slots(damaged).length, [...damaged.unreadable]], [1, ['abime']]);
});

test('un titre reste une ligne courte de texte simple', (t) => {
  stopClock(t, SPRING);
  const [{ title }] = readCalendar(calendar(visit('t', '20270324', '0900', `<b>Marc</b>\\n\u202eDelvaux\u0007 ${'é'.repeat(300)}`))).appointments;
  assert.match(title, /^<b>Marc<\/b> Delvaux é+$/);
  assert.equal(title.length, 120);
});

/* Relier, lire, couper */

const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const tom = person('tom', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const boss = person('boss', 'admin', OAK);
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const solo = person('solo', 'editor');
const PEOPLE = [tom, desk, boss, eva, solo];
const GOOGLE = 'https://calendar.google.com/calendar/ical/tom/private-secret/basic.ics';
const MINUTES = 60_000;

/** Ce que répondent les autres agendas. Rien ne sort de l'ordinateur. */
function serve(t, pages) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    asked.push(String(url));
    assert.equal(options.redirect, 'manual');
    const answer = pages[String(url)];
    if (answer instanceof Error) throw answer;
    return answer instanceof Response ? answer.clone() : typeof answer === 'string' ? new Response(answer) : new Response('', { status: 404 });
  });
  return asked;
}
const links = (action, fields) => call('agendaLinks', { action, ...fields });
const add = (adresse = GOOGLE, medecin_id = 'tom') => links('add', { adresse, medecin_id });

/** Un cabinet dont la secrétaire a relié l'agenda de Tom. `later` fait passer le temps et relit. */
async function linked(t, events, data = {}, user = desk) {
  const clock = stopClock(t, SPRING);
  t.mock.method(console, 'error', () => {});
  const pages = { [GOOGLE]: calendar(...events) };
  const asked = serve(t, pages);
  const app = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], ...data }, user);
  assert.equal((await add()).status, 200);
  const rows = () => app.tables.RendezVous.filter((rdv) => rdv.agenda_uid).toSorted((a, b) => `${a.date}${a.heure_debut}`.localeCompare(`${b.date}${b.heure_debut}`));
  let now = Date.parse(SPRING);
  const later = async (answer, minutes = 6) => {
    if (answer !== undefined) pages[GOOGLE] = answer;
    clock.setTime(now += minutes * MINUTES);
    return links('read');
  };
  return { ...app, asked, pages, rows, later };
}
const brief = (rows) => rows.map(({ date, heure_debut, patient_nom, statut }) => `${date} ${heure_debut} ${patient_nom} ${statut}`);

test('la secrétaire relie l’agenda de Tom : de vraies fiches, au cabinet, sans rien d’autre que le titre', async (t) => {
  const { tables, rows, database } = await linked(t, [visit('a', '20270324', '0900', 'Marc Delvaux', 'DESCRIPTION:Douleur', 'LOCATION:Salle 2')]);
  const [rdv] = rows();
  assert.deepEqual([rdv.cabinet_id, rdv.medecin_assigne, rdv.source, rdv.type_consultation, rdv.statut, rdv.patient_nom, rdv.agenda_uid],
    ['oak', tom.email, 'agenda_externe', 'Consultation', 'Planifié', 'Marc Delvaux', 'a']);
  assert.doesNotMatch(JSON.stringify(rdv), /Douleur|Salle/);
  for (const reader of [tom, desk, boss]) assert.equal((await database.entity('RendezVous', reader).list()).length, 1, reader.id);
  assert.equal((await database.entity('RendezVous', eva).list()).length, 0);
  tables.BookingPage.push(bookingPage(tom));
  const { slots: free } = (await call('publicBooking', { action: 'get_available_slots', data: { date: '2027-03-24', code: CODE } })).data;
  assert.deepEqual(['08:30', '09:00', '09:30', '10:00'].map((time) => free.some((slot) => slot.time === time)), [true, false, false, true], 'la réservation en ligne en tient compte');
  await refused(database.entity('RendezVous', desk).update(rdv.id, { agenda_lien_id: '' }));
  await refused(database.entity('RendezVous', tom).update(rdv.id, { agenda_uid: 'x' }));

  const [{ nom, nombre }] = (await links('list')).data.links;
  assert.deepEqual([nom, nombre], ['Google Agenda', 1]);
  assert.ok(tables.Notification.some((n) => n.recipient_email === tom.email && n.message.includes('desk a relié')));
  assert.deepEqual(tables.AuditLog.map(({ action, user_email }) => [action, user_email]), [['AGENDA_LINKED', desk.email]]);
});

test('personne n’ouvre la table des liens, même pour son propre agenda', async (t) => {
  const { database, tables } = await linked(t, [visit('a', '20270324', '0900')]);
  for (const who of PEOPLE) {
    const table = database.entity('AgendaLink', who);
    assert.deepEqual(await table.list(), [], who.id);
    const forged = { sens: 'sortant', medecin_id: who.id, cree_par_id: who.id, cabinet_id: who.cabinet_id || who.id, jeton_hash: 'x' };
    for (const attempt of [table.create(forged), table.update(tables.AgendaLink[0].id, { medecin_id: who.id }), table.delete(tables.AgendaLink[0].id)]) await refused(attempt);
  }
});

test('l’adresse reste un secret : ni à l’écran, ni dans le journal, ni dans une erreur', async (t) => {
  const { tables, later, pages, asked } = await linked(t, [visit('a', '20270324', '0900')]);
  const printed = [];
  console.error.mock.mockImplementation((...parts) => printed.push(parts.join(' ')));
  pages[GOOGLE] = new TypeError(`error sending request for url (${GOOGLE})`);
  await later();
  const answers = [await links('list'), await later(), await add('https://calendar.google.com/calendar/ical/x/private-secret/absent.ics')];
  assert.ok(asked.length > 2);
  assert.equal(printed.length > 0, true);
  const { AgendaLink: _, ...visible } = tables;
  assert.doesNotMatch(JSON.stringify([answers, visible, printed]), /private-secret|basic\.ics/);
});

test('une nouvelle lecture suit l’autre agenda et garde ce qui appartient à FluxMed', async (t) => {
  const { tables, rows, later } = await linked(t, [visit('a', '20270324', '0900'), visit('b', '20270324', '1000', 'Anne Petit')], {
    Patient: [{ id: 'p1', cabinet_id: 'oak', name: [{ family: 'Delvaux', given: ['Marc'] }] }],
  });
  Object.assign(tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'a'), { patient_id: 'p1', notes_rdv: 'Clés à l’accueil', statut: 'Confirmé' });
  const { data } = await later(calendar(visit('a', '20270325', '1100', 'Delvaux Marc'), visit('b', '20270324', '1000', 'Anne Petit')));
  assert.equal(data.changed, true);
  const moved = rows().find(({ agenda_uid }) => agenda_uid === 'a');
  assert.deepEqual([moved.date, moved.heure_debut, moved.heure_fin, moved.patient_nom, moved.patient_id, moved.notes_rdv, moved.statut],
    ['2027-03-25', '11:00', '11:59', 'Delvaux Marc', 'p1', 'Clés à l’accueil', 'Confirmé']);
  assert.equal((await later()).data.changed, false, 'rien de neuf, rien d’écrit');
  assert.equal(rows().length, 2);
});

test('un événement disparu est annulé, et rétabli s’il revient ; un patient arrivé reste', async (t) => {
  const [a, b, c] = [visit('a', '20270324', '0900', 'A'), visit('b', '20270324', '1000', 'B'), visit('c', '20270322', '1200', 'C')];
  const { tables, rows, later } = await linked(t, [a, b, c]);
  tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'c').arrive_a = '11:50';
  await later(calendar(b));
  assert.deepEqual(brief(rows()), ['2027-03-22 12:00 C Planifié', '2027-03-24 09:00 A Annulé', '2027-03-24 10:00 B Planifié']);
  await later(calendar(a, b));
  assert.deepEqual(brief(rows()), ['2027-03-22 12:00 C Planifié', '2027-03-24 09:00 A Planifié', '2027-03-24 10:00 B Planifié']);
  await later(calendar(a, b, visit('d', '20200101', '0900')), 5 * 24 * 60);
  await later(calendar(visit('d', '20200101', '0900')));
  assert.deepEqual(rows().map(({ statut }) => statut), ['Planifié', 'Planifié', 'Planifié'], 'le passé ne s’annule plus');
});

test('une panne, une page de connexion ou un agenda vidé n’annulent rien', async (t) => {
  const { tables, rows, later } = await linked(t, [visit('a', '20270405', '0900'), event('conge', ';VALUE=DATE:20270406', ';VALUE=DATE:20270407')]);
  const state = () => JSON.stringify([tables.RendezVous, tables.CalendarSlot]);
  const before = state();
  const failures = {
    panne: [new TypeError('connection reset'), new Response('', { status: 503 }), new Response('', { status: 429 })],
    refus: [new Response('', { status: 404 }), new Response('', { status: 302, headers: { Location: 'https://192.168.1.1/' } })],
    illisible: ['', '<html>Connexion</html>', calendar(visit('a', '20270405', '0900')).slice(0, 60)],
    trop_grand: [`BEGIN:VCALENDAR\r\n${'x'.repeat(5_100_000)}`],
    vide: [calendar()],
  };
  for (const [reason, answers] of Object.entries(failures)) for (const answer of answers) {
    assert.equal((await later(answer)).status, 200);
    assert.equal(tables.AgendaLink[0].echec, reason);
    assert.equal(state(), before, reason);
  }
  await later(calendar(event('a', ':abime', ':abime'), visit('z', '20200101', '0900')));
  assert.equal(rows()[0].statut, 'Planifié', 'présent mais illisible : on ne sait pas');
  await later(calendar(visit('z', '20200101', '0900')));
  assert.equal(rows()[0].statut, 'Annulé', 'lu correctement et absent');
  assert.equal(tables.CalendarSlot.length, 0);
  assert.equal(tables.AgendaLink[0].echec_depuis, '');
});

test('un événement privé ou confidentiel devient une absence, sans son titre', async (t) => {
  const { tables, rows } = await linked(t, [
    visit('p', '20270324', '0900', 'Psychiatre', 'CLASS:PRIVATE'), visit('c', '20270324', '1000', 'Avocat', 'CLASS:Confidential'), visit('n', '20270324', '1100', 'Marc', 'CLASS:PUBLIC'),
  ]);
  assert.deepEqual(brief(rows()), ['2027-03-24 11:00 Marc Planifié']);
  assert.deepEqual(tables.CalendarSlot.map(({ start_time, type }) => [start_time, type]).toSorted(), [['2027-03-24T08:00:00.000Z', 'Bloque'], ['2027-03-24T09:00:00.000Z', 'Bloque']]);
  assert.doesNotMatch(JSON.stringify(tables), /Psychiatre|Avocat/);
});

test('la notification au médecin ne reprend pas le titre d’un agenda externe', async (t) => {
  const { tables, signIn } = await linked(t, [visit('a', '20270322', '1500', 'Marc Delvaux, dépression'), visit('b', '20270323', '1000', 'Marc Delvaux 15/11/1949')], { Patient: FILES });
  signIn(boss);
  assert.equal((await call('notificationScheduler', {})).status, 200);
  const notices = tables.Notification.filter(({ type }) => type === 'rdv_reminder');
  assert.deepEqual(notices.map(({ title, patient_name }) => [title, patient_name]).toSorted(), [['RDV aujourd\'hui à 15:00', ''], ['RDV demain : Marc Delvaux', 'Marc Delvaux']]);
  assert.doesNotMatch(JSON.stringify(notices), /dépression/);
});

test('un rendez-vous externe sans dossier s’efface 30 jours après, sauf si le patient est venu', async (t) => {
  const old = (id, date, fields) => ({ id, cabinet_id: 'oak', medecin_assigne: tom.email, date, heure_debut: '09:00', type_consultation: 'Consultation', statut: 'Planifié', source: 'agenda_externe', patient_nom: id, ...fields });
  const { tables, signIn } = await linked(t, [], { RendezVous: [
    old('efface', '2027-02-18'), old('annule', '2027-02-18', { statut: 'Annulé', patient_id: '', arrive_a: '' }), old('recent', '2027-02-20'),
    old('relie', '2027-02-01', { patient_id: 'marc' }), old('venu', '2027-02-01', { arrive_a: '08:55' }), old('termine', '2027-02-01', { statut: 'Terminé' }), old('interne', '2027-02-01', { source: 'interne' }),
  ] });
  signIn(boss);
  assert.equal((await call('notificationScheduler', {})).status, 200);
  assert.deepEqual(tables.RendezVous.map(({ id }) => id), ['recent', 'relie', 'venu', 'termine', 'interne']);
});

test('après un jour d’échec, le médecin est prévenu une seule fois', async (t) => {
  const { tables, later } = await linked(t, [visit('a', '20270405', '0900')]);
  const alerts = () => tables.Notification.filter(({ title }) => title === 'Un agenda relié n\'est plus lu').length;
  await later(new Response('', { status: 500 }));
  for (let hour = 0; hour < 23; hour += 1) await later(undefined, 60);
  assert.equal(alerts(), 0);
  for (let hour = 0; hour < 5; hour += 1) await later(undefined, 60);
  assert.equal(alerts(), 1);
  await later(calendar(visit('a', '20270405', '0900')));
  for (let hour = 0; hour < 26; hour += 1) await later(new Response('', { status: 500 }), 60);
  assert.equal(alerts(), 2, 'une nouvelle panne compte à nouveau');
});

test('dix postes ouverts ne font qu’une lecture, et deux lectures croisées ne font pas de doublon', async (t) => {
  const { asked, rows, later } = await linked(t, [visit('a', '20270324', '0900')]);
  assert.equal(asked.length, 1);
  await links('read');
  assert.equal(asked.length, 1, 'lu il y a moins de cinq minutes');
  await later(calendar(visit('a', '20270324', '0900'), visit('b', '20270324', '1000')));
  assert.equal(asked.length, 2);
  const grown = calendar(visit('a', '20270324', '0900'), visit('b', '20270324', '1000'), visit('c', '20270324', '1100'));
  await Promise.all([later(grown), ...Array.from({ length: 9 }, () => links('read'))]);
  assert.equal(asked.length, 3);
  assert.deepEqual(rows().map(({ agenda_uid }) => agenda_uid), ['a', 'b', 'c']);
});

test('ce que FluxMed a envoyé à Google ne revient pas', async (t) => {
  const mine = { id: 'r1', cabinet_id: 'oak', medecin_assigne: boss.email, date: '2027-03-24', heure_debut: '09:00', type_consultation: 'Consultation', google_calendar_event_id: 'abc123' };
  const { rows } = await linked(t, [
    visit('abc123@google.com', '20270324', '0900', 'Occupé'), visit('rdv-2@fluxmed', '20270324', '1000', 'Rendez-vous'),
    visit('x', '20270324', '1100', 'Rendez-vous', 'DESCRIPTION:Détails dans FluxMed.'), visit('vrai', '20270324', '1200', 'Marc'),
  ], { RendezVous: [mine] });
  assert.deepEqual(rows().map(({ agenda_uid }) => agenda_uid), ['vrai']);
});

const NISS = '85073003328';
const file = (id, given, family, fields) => ({
  id, cabinet_id: 'oak', created_by_id: 'tom', name: [{ use: 'official', family, given: [given] }], birthDate: '1949-11-15',
  identifier: [], ...fields,
});
const FILES = [
  file('marc', 'Marc', 'Delvaux'), file('paul', 'Paul', 'Delvaux'), file('nadia', 'Nadia', 'El Amrani', { birthDate: '1985-07-30', identifier: [{ system: 'https://x/ssin', value: '85.07.30-033.28' }] }),
  file('prive', 'Rose', 'Lambert', { cabinet_id: '', birthDate: '1950-01-02' }), file('ailleurs', 'Luc', 'Martin', { cabinet_id: 'elm', birthDate: '1950-01-03' }),
  file('jumeau1', 'Léo', 'Simon', { birthDate: '1950-01-04' }), file('jumeau2', 'Léo', 'Simon', { birthDate: '1950-01-04' }),
];

test('le patient est relié d’office seulement s’il ne peut y en avoir qu’un, partagé dans ce cabinet', async (t) => {
  const titles = {
    'Delvaux Marc 15/11/1949': 'marc', [`Contrôle ${NISS}`]: 'nadia', 'EL AMRANI nadia 30.07.1985': 'nadia', 'Marc Delvaux': undefined,
    'Delvaux 15/11/1949': undefined, 'Rose Lambert 02/01/1950': undefined, 'Luc Martin 03/01/1950': undefined, 'Léo Simon 04/01/1950': undefined, '85073003329': undefined,
  };
  const { rows } = await linked(t, Object.keys(titles).map((title, n) => visit(`v${n}`, '20270324', `${10 + n}00`, title)), { Patient: FILES });
  assert.deepEqual(Object.fromEntries(rows().map(({ patient_nom, patient_id }) => [patient_nom, patient_id])), titles);
});

test('une plage donnée à quelqu’un d’autre ne garde pas l’ancien patient', async (t) => {
  const { tables, rows, later } = await linked(t, [visit('a', '20270324', '0900', 'Marc Delvaux 15/11/1949'), visit('b', '20270324', '1000', 'Suivi')], { Patient: FILES });
  tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'b').patient_id = 'marc';
  const patients = () => rows().map(({ patient_id }) => patient_id);
  await later(calendar(visit('a', '20270324', '0900', 'M. Delvaux, prise de sang'), visit('b', '20270324', '1000', 'Suivi genou')));
  assert.deepEqual(patients(), ['marc', 'marc']);
  await later(calendar(visit('a', '20270324', '0900', 'Anne Petit'), visit('b', '20270324', '1000', 'Nadia El Amrani 30/07/1985')));
  assert.deepEqual(patients(), ['', 'nadia']);
});

test('une adresse interne, déguisée ou sans https n’est jamais ouverte, même par redirection', async (t) => {
  stopClock(t, SPRING);
  const forbidden = [
    'http://calendar.google.com/a.ics', 'https://localhost/a.ics', 'https://127.0.0.1/a.ics', 'https://2130706433/a.ics', 'https://0x7f.1/a.ics', 'https://[::1]/a.ics',
    'https://10.0.0.8/a.ics', 'https://169.254.169.254/latest', 'https://metadata.google.internal/a', 'https://serveur.local/a', 'https://serveur.lan/a', 'https://localhost./a',
    'https://intranet/a', 'https://moi:motdepasse@calendar.google.com/a', 'https://calendar.google.com:8443/a', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/calendar,BEGIN:VCALENDAR',
    '', 'agenda', `https://calendar.google.com/${'a'.repeat(3000)}`, { $ne: null }, ['https://calendar.google.com/a.ics'], null,
  ];
  const pages = {};
  const asked = serve(t, pages);
  const { tables } = setUp({ User: PEOPLE }, desk);
  for (const adresse of forbidden) assert.equal((await add(adresse)).status, 400, JSON.stringify(adresse));
  assert.equal(asked.length, 0);

  for (const target of forbidden.filter((address) => typeof address === 'string' && /^[a-z]+:/.test(address))) {
    pages[GOOGLE] = new Response('', { status: 302, headers: { Location: target } });
    assert.equal((await add()).status, 422, target);
  }
  assert.ok(asked.every((url) => url === GOOGLE), 'aucune redirection interdite suivie');
  pages[GOOGLE] = new Response('', { status: 302, headers: { Location: GOOGLE } });
  asked.length = 0;
  assert.equal((await add()).status, 422);
  assert.equal(asked.length, 4, 'trois redirections au plus');
  assert.equal((tables.AgendaLink || []).length, 0);

  pages[GOOGLE] = new Response('', { status: 301, headers: { Location: '/ailleurs.ics' } });
  pages['https://calendar.google.com/ailleurs.ics'] = calendar(visit('a', '20270324', '0900'));
  assert.equal((await add(`  ${GOOGLE.replace('https', 'webcal')} `)).status, 200, 'webcal et une redirection normale passent');
  assert.equal((await add()).status, 409, 'déjà relié');
});

test('un agenda d’un autre cabinet n’existe pas, et personne ne relie celui d’un médecin d’ailleurs', async (t) => {
  const { tables, signIn, asked } = await linked(t, [visit('a', '20270324', '0900')]);
  await links('create_feed', { medecin_id: 'tom' });
  const feed = await call('agendaLinks', { action: 'create_feed', medecin_id: 'tom' }, { 'X-Base44-App-Url': 'https://flux.base44.app' });
  assert.equal(feed.status, 200);
  const [incoming] = tables.AgendaLink.filter(({ sens }) => sens === 'entrant');
  const before = JSON.stringify([tables.AgendaLink, tables.RendezVous]);
  const reads = asked.length;
  for (const who of [eva, solo]) {
    signIn(who);
    assert.deepEqual((await links('list')).data.links, [], who.id);
    assert.equal((await add()).status, 400, who.id);
    assert.equal((await links('create_feed', { medecin_id: 'tom' })).status, 400);
    assert.equal((await links('remove', { id: incoming.id })).status, 404);
    assert.equal((await links('cut_feed', { id: feed.data.id })).status, 404);
    assert.equal((await links('read')).data.changed, false);
  }
  signIn(desk);
  assert.equal((await add(GOOGLE, 'eva')).status, 400);
  assert.equal((await add(GOOGLE, 'desk')).status, 400, 'une secrétaire n’a pas d’agenda de médecin');
  assert.equal((await links('remove', { id: feed.data.id })).status, 404, 'un lien sortant ne se retire pas comme un entrant');
  assert.equal(JSON.stringify([tables.AgendaLink, tables.RendezVous]), before);
  assert.equal(asked.length, reads);
});

test('un médecin seul relie son propre agenda', async (t) => {
  stopClock(t, SPRING);
  serve(t, { [GOOGLE]: calendar(visit('a', '20270324', '0900', 'Marc Delvaux 15/11/1949'), visit('b', '20270324', '1000', 'Rose Lambert 02/01/1950')) });
  const { tables, database } = setUp({ User: PEOPLE, Patient: [file('marc', 'Marc', 'Delvaux', { cabinet_id: 'solo' }), file('prive', 'Rose', 'Lambert', { cabinet_id: '', birthDate: '1950-01-02' })] }, solo);
  assert.equal((await add(GOOGLE, 'solo')).status, 200);
  assert.deepEqual(tables.RendezVous.map(({ cabinet_id, medecin_assigne, patient_id }) => [cabinet_id, medecin_assigne, patient_id]).toSorted(), [['solo', solo.email, 'marc'], ['solo', solo.email, undefined]].toSorted());
  assert.equal((await database.entity('RendezVous', solo).list()).length, 2);
  assert.equal(tables.Notification.length, 0, 'il n’a pas besoin d’être prévenu de ce qu’il fait');
});

test('retirer un agenda : ses rendez-vous à venir disparaissent, sauf patient venu ou dossier relié', async (t) => {
  const { tables, rows } = await linked(t, [
    visit('passe', '20270322', '0800', 'Passé'), visit('venu', '20270322', '1200', 'Venu'), visit('relie', '20270324', '0900', 'Relié'), visit('seul', '20270324', '1000', 'Seul'),
    event('conge', ';VALUE=DATE:20270406', ';VALUE=DATE:20270407'),
  ]);
  Object.assign(tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'venu'), { arrive_a: '11:55' });
  Object.assign(tables.RendezVous.find(({ agenda_uid }) => agenda_uid === 'relie'), { patient_id: 'p1' });
  assert.equal((await links('remove', { id: tables.AgendaLink[0].id })).status, 200);
  assert.deepEqual(brief(rows()), ['2027-03-22 08:00 Passé Planifié', '2027-03-22 12:00 Venu Planifié', '2027-03-24 09:00 Relié Planifié', '2027-03-24 10:00 Seul Annulé']);
  assert.ok(rows().every(({ agenda_lien_id }) => agenda_lien_id === ''), 'ils se changent désormais dans FluxMed');
  assert.deepEqual([tables.AgendaLink.length, tables.CalendarSlot.length], [0, 0]);

  assert.equal((await add()).status, 200);
  assert.deepEqual([rows().length, rows().every(({ statut }) => statut === 'Planifié')], [4, true], 'relié à nouveau : aucun doublon');
});

test('collé à nouveau, un lien qui ne répondait plus reprend sa place', async (t) => {
  const events = [visit('a', '20270324', '0900'), visit('b', '20270324', '1000')];
  const { tables, rows, later, pages } = await linked(t, events);
  await later(new Response('', { status: 404 }));
  const renewed = GOOGLE.replace('secret', 'nouveau');
  pages[renewed] = calendar(...events);
  assert.equal((await add(renewed)).status, 200);
  assert.deepEqual([tables.AgendaLink.length, tables.AgendaLink[0].echec, rows().length], [1, '', 2]);
  assert.ok(rows().every(({ statut }) => statut === 'Planifié'));
});

test('le même rendez-vous dans deux agendas reliés n’apparaît qu’une fois', async (t) => {
  const { rows, pages } = await linked(t, [visit('a', '20270324', '0900')]);
  pages['https://outlook.live.com/a.ics'] = calendar(visit('a', '20270324', '0900'), visit('b', '20270324', '1000'));
  assert.equal((await add('https://outlook.live.com/a.ics')).status, 200);
  assert.deepEqual(rows().map(({ agenda_uid }) => agenda_uid), ['a', 'b']);
});

test('dans deux agendas : retiré de l’un, il reste ; déplacé dans les deux, il suit ; un faux identifiant ne cache rien', async (t) => {
  const OTHER = 'https://outlook.live.com/a.ics';
  const { rows, pages, tables, later } = await linked(t, [visit('a', '20270324', '0900')]);
  const seen = () => rows().filter(({ statut }) => statut !== 'Annulé').map(({ agenda_uid, date, heure_debut }) => `${agenda_uid} ${date} ${heure_debut}`);
  pages[OTHER] = calendar(visit('a', '20270324', '0900'), visit('reste', '20270324', '1500'));
  await add(OTHER);
  // Retiré du premier seulement : la plage est toujours prise dans l'autre.
  await later(calendar(visit('z', '20270326', '0900')));
  assert.deepEqual(seen(), ['a 2027-03-24 09:00', 'reste 2027-03-24 15:00', 'z 2027-03-26 09:00']);
  // Déplacé dans les deux : une seule fiche après deux lectures, à la nouvelle heure.
  pages[OTHER] = calendar(visit('a', '20270325', '1100'), visit('reste', '20270324', '1500'));
  for (let i = 0; i < 3; i += 1) await later(calendar(visit('a', '20270325', '1100')));
  assert.deepEqual(seen(), ['reste 2027-03-24 15:00', 'a 2027-03-25 11:00']);

  // Deux lectures croisées ont créé deux fiches : la plus ancienne reste, et suit l'agenda.
  const [first] = rows().filter(({ agenda_uid: uid }) => uid === 'a');
  const [mine, other] = tables.AgendaLink.map(({ id }) => id);
  for (const agenda_lien_id of [mine, other]) tables.RendezVous.push({ ...first, id: `double-${agenda_lien_id}`, agenda_lien_id, created_date: '2027-03-22T10:00:00.000Z' });
  pages[OTHER] = calendar(visit('a', '20270325', '1400'), visit('reste', '20270324', '1500'));
  for (let i = 0; i < 3; i += 1) await later(calendar(visit('a', '20270325', '1400')));
  assert.deepEqual(seen(), ['reste 2027-03-24 15:00', 'a 2027-03-25 14:00']);

  // Un agenda qui annonce le même identifiant à une autre heure n'empêche pas le vrai rendez-vous d'entrer.
  pages[OTHER] = calendar(visit('vrai', '20270330', '0600', 'Faux'), visit('reste', '20270324', '1500'));
  await later(calendar(visit('a', '20270325', '1400')));
  await later(calendar(visit('a', '20270325', '1400'), visit('vrai', '20270326', '0900')));
  assert.ok(seen().includes('vrai 2027-03-26 09:00'));
});

test('changer les titres ne permet pas de deviner un patient que le cabinet ne lit pas', async (t) => {
  const lambert = { id: 'closed', cabinet_id: '', partage_medecin_id: 'tom', name: [{ family: 'Lambert', given: ['Jeanne'] }] };
  const guess = (title) => ['a', 'b'].map((uid, i) => visit(uid, '20270324', `${10 + i}00`, title || ['Lambert Jeanne', 'Dupont Jeanne'][i]));
  const { tables, rows, later } = await linked(t, guess(), { Patient: [lambert, { ...lambert, id: 'far', cabinet_id: 'elm' }] });
  for (const patient_id of ['closed', 'far']) {
    await later(calendar(...guess()));
    tables.RendezVous.forEach((rdv) => { rdv.patient_id = patient_id; });
    await later(calendar(...guess('zzz')));
    assert.deepEqual(rows().map((rdv) => rdv.patient_id), ['', ''], 'le bon titre et le mauvais ont la même réponse');
  }
});

test('une fiche abîmée ne ferme ni le lien sortant, ni la lecture des autres', async (t) => {
  const { tables, signIn, later, pages } = await linked(t, [visit('a', '20270324', '0900')]);
  const { data: { adresse } } = await call('agendaLinks', { action: 'create_feed', medecin_id: 'tom' }, { 'X-Base44-App-Url': 'https://app.test' });
  tables.RendezVous.push(...['', 'midi', null].map((heure_debut, i) => ({ id: `x${i}`, cabinet_id: 'oak', medecin_assigne: tom.email, date: '2027-03-24', heure_debut, statut: 'Planifié', agenda_uid: `x${i}`, agenda_lien_id: tables.AgendaLink[0].id })));
  tables.RendezVous.push({ id: 'bon', cabinet_id: 'oak', medecin_assigne: tom.email, date: '2027-03-24', heure_debut: '16:00', heure_fin: '16:20', statut: 'Planifié' });
  const feed = await (await loadFunction('agendaFeed'))(new Request(adresse));
  assert.equal(feed.status, 200);
  assert.match(await feed.text(), /UID:bon@fluxmed/);
  assert.equal((await later()).status, 200);
  // Une erreur imprévue chez l'un n'empêche pas de lire l'agenda suivant.
  signIn(eva);
  pages['https://calendar.google.com/eva.ics'] = calendar(visit('e', '20270324', '0900'));
  assert.equal((await add('https://calendar.google.com/eva.ics', 'eva')).status, 200);
  signIn(desk);
  const [link] = tables.AgendaLink.filter(({ medecin_id, sens }) => medecin_id === 'tom' && sens === 'entrant');
  assert.equal((await links('remove', { id: link.id })).status, 200);
});

test('un fichier conçu pour occuper le serveur est refusé vite, et des années d’archives se lisent', (t) => {
  stopClock(t, SPRING);
  const heavy = {
    'fuseau géant': calendar(event('f', `;TZID=${'A/'.repeat(80_000)}:20270324T090000`, ':20270324T093000', 'SUMMARY:x')),
    'même identifiant': calendar(...Array.from({ length: 4900 }, () => visit('x', '20270324', '0900'))),
    'dates répétées': calendar(visit('r', '20270324', '0900', 'x', `RDATE:${Array.from({ length: 9000 }, (_, i) => `20270324T${String(9 + (i % 10)).padStart(2, '0')}0000`).join(',')}`)),
    archives: calendar(...Array.from({ length: 40_000 }, (_, i) => visit(`v${i}`, '20150324', '0900')), visit('sain', '20270324', '0900')),
  };
  for (const [name, text] of Object.entries(heavy)) {
    const started = performance.now();
    const read = readCalendar(text);
    assert.ok(performance.now() - started < 6000, `${name} : ${Math.round(performance.now() - started)} ms`);
    if (name === 'archives') assert.deepEqual(slots(read), ['2027-03-24 09:00-09:59 Marc Delvaux']);
  }
  assert.throws(() => readCalendar(calendar(...Array.from({ length: 5001 }, (_, i) => visit(`v${i}`, '20270324', '0900')))), /trop_grand/);
});

test('qui quitte le cabinet laisse ses liens coupés, sans annuler les rendez-vous des patients', async (t) => {
  for (const [leaver, forget] of [[desk, true], [tom, true], [desk, false], [tom, false]]) {
    await t.test(`${leaver.id}, ${forget ? 'au départ' : 'à la lecture suivante'}`, async (t) => {
      const { tables, database, signIn, rows, later, asked } = await linked(t, [visit('a', '20270324', '0900')]);
      const { data } = await call('agendaLinks', { action: 'create_feed', medecin_id: 'tom' }, { 'X-Base44-App-Url': 'https://flux.base44.app' });
      Object.assign(tables.User.find(({ id }) => id === leaver.id), { cabinet_id: '', cabinet_membre: '' });
      signIn(boss);
      const reads = asked.length;
      assert.equal((await readFeed(data.adresse)).status, 410);
      if (forget) {
        const { forgetAgendaLinks } = await import('../../base44/shared/agendaLinks.ts');
        await forgetAgendaLinks(database.entitiesFor(null, true), leaver);
        assert.equal(tables.AgendaLink.length, 0);
        assert.equal((await readFeed(data.adresse)).status, 404);
      } else {
        await later();
        assert.equal(tables.AgendaLink.filter(({ sens }) => sens === 'entrant').length, 0);
      }
      assert.equal(asked.length, reads, 'son agenda n’est plus lu');
      assert.deepEqual(rows().map(({ statut, agenda_lien_id }) => [statut, agenda_lien_id]), [['Planifié', '']]);
      assert.ok(tables.Notification.some(({ title }) => title === 'Un agenda n\'est plus relié'));
    });
  }
});

/* FluxMed visible ailleurs */

async function readFeed(address, method = 'GET') {
  const handler = await loadFunction('agendaFeed');
  const response = await handler(new Request(address, { method }));
  return { status: response.status, headers: response.headers, text: await response.text() };
}

const inside = (id, fields) => ({
  id, cabinet_id: 'oak', medecin_assigne: tom.email, date: '2027-03-24', heure_debut: '09:00', heure_fin: '09:20', type_consultation: 'Vaccination', statut: 'Confirmé',
  motif: 'VIH', patient_nom: 'Delvaux', patient_prenom: 'Marc', patient_id: 'marc', notes_rdv: 'Discret', ...fields,
});

test('le lien sortant ne montre que des heures', async (t) => {
  const { tables } = await linked(t, [visit('dehors', '20270324', '1500', 'Dehors')], {
    RendezVous: [
      inside('r1'), inside('r2', { statut: 'Annulé' }), inside('r3', { date: '2027-03-01' }), inside('r4', { medecin_assigne: boss.email }),
      inside('r5', { cabinet_id: 'elm' }), inside('r6', { date: '2027-03-29', heure_fin: '', duree_estimee: 45 }),
    ],
    CalendarSlot: [{ id: 's1', cabinet_id: 'oak', medecin_email: tom.email, type: 'Bloque', statut: 'Indisponible', start_time: '2027-04-01T22:00:00.000Z', end_time: '2027-04-02T22:00:00.000Z' }],
  });
  const { data } = await call('agendaLinks', { action: 'create_feed', medecin_id: 'tom' }, { 'X-Base44-App-Url': 'https://flux.base44.app' });
  assert.match(data.adresse, /^https:\/\/flux\.base44\.app\/functions\/agendaFeed\?k=[\w-]{43}$/);
  const token = data.adresse.split('k=')[1];
  assert.doesNotMatch(JSON.stringify([tables, (await links('list')).data]), new RegExp(token), 'seule son empreinte est gardée');

  const { status, headers, text } = await readFeed(data.adresse);
  assert.equal(status, 200);
  assert.deepEqual(['Content-Type', 'Cache-Control', 'X-Robots-Tag', 'Referrer-Policy'].map((name) => headers.get(name)),
    ['text/calendar; charset=utf-8', 'private, max-age=300', 'noindex', 'no-referrer']);
  assert.doesNotMatch(text, /Delvaux|Marc|VIH|Vaccination|Confirmé|Discret|Dehors|tom|patient/i);
  assert.deepEqual(text.match(/^UID:.*$/gm).map((line) => line.trim()), ['UID:r1@fluxmed', 'UID:r6@fluxmed', 'UID:s1@fluxmed']);
  assert.deepEqual([...new Set(text.match(/^(SUMMARY|DESCRIPTION):.*$/gm).map((line) => line.trim()))], ['SUMMARY:Rendez-vous', 'DESCRIPTION:Détails dans FluxMed.', 'SUMMARY:Absent']);
  assert.match(text, /DTSTART:20270324T080000Z\r\nDTEND:20270324T082000Z/);
  assert.match(text, /DTSTART:20270329T070000Z\r\nDTEND:20270329T074500Z/, 'heure d’été');
  assert.deepEqual(readCalendar(text).appointments, [], 'relu par FluxMed, il ne fait rien');
  const head = await readFeed(data.adresse, 'HEAD');
  assert.deepEqual([head.status, head.text], [200, '']);
});

test('un lien coupé, faux ou mal formé répond de la même façon', async (t) => {
  const { tables } = await linked(t, []);
  const { data } = await call('agendaLinks', { action: 'create_feed', medecin_id: 'tom' }, { 'X-Base44-App-Url': 'https://flux.base44.app' });
  assert.equal((await readFeed(data.adresse)).status, 200);
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await readFeed(data.adresse, method)).status, 405);
  assert.equal((await links('cut_feed', { id: data.id })).status, 200);
  const answers = [];
  const page = data.adresse.split('?')[0];
  for (const address of [data.adresse, `${page}?k=${'a'.repeat(43)}`, `${page}?k[$ne]=1`, `${page}?k=`, page, `${page}?k=${tables.AgendaLink[0].id}`]) {
    const { status, text } = await readFeed(address);
    answers.push(`${status} ${text}`);
  }
  assert.deepEqual([...new Set(answers)], ['404 {"error":"Lien inconnu"}']);
  assert.deepEqual(tables.AuditLog.map(({ action }) => action).toSorted(), ['AGENDA_FEED_CREATED', 'AGENDA_FEED_CUT', 'AGENDA_LINKED']);
});

test('le passage de chaque heure relit les agendas, sans jamais gêner les rappels', async (t) => {
  const { signIn, rows, pages, later, tables } = await linked(t, [visit('a', '20270324', '0900')]);
  signIn(boss);
  await later(calendar(visit('a', '20270324', '0900'), visit('b', '20270324', '1000')), 1);
  assert.equal(rows().length, 1, 'trop tôt');
  tables.AgendaLink[0].lecture_debut = '2027-03-22T08:00:00.000Z';
  const { status, data } = await call('notificationScheduler', {});
  assert.deepEqual([status, data.results.agendas, rows().length], [200, 1, 2]);
  tables.AgendaLink[0].lecture_debut = '2027-03-22T08:00:00.000Z';
  pages[GOOGLE] = new TypeError('panne');
  assert.equal((await call('notificationScheduler', {})).status, 200);
});
