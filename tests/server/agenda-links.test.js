import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { stopClock } from '../support/server.js';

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
  for (const text of ['', '<html>Connectez-vous</html>', 'BEGIN:VCALENDAR', whole.slice(0, 1500), whole.slice(0, -20)]) {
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
