import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bookingAddress, isCancelCode, newCode, RE_NAME, RE_PHONE } from '../../base44/shared/booking.ts';
import { posterHtml } from '../../src/components/agenda/bookingPoster.js';
import { calendarFile, showDay } from '../../src/rendezvous/calendar.js';
import { FIELDS } from '../../src/rendezvous/fields.js';
import { bookingRoute, cancelAddress, isBookingPage, newCancelCode } from '../../src/rendezvous/path.js';
import { TEXTS } from '../../src/rendezvous/texts.js';

const APP = 'https://fluxmed.test';

test('l’adresse donnée au médecin est celle que la page reconnaît', () => {
  const code = newCode();
  const { pathname } = new URL(bookingAddress(APP, code));
  assert.equal(isBookingPage(pathname), true);
  assert.deepEqual(bookingRoute(pathname), { isCancel: false, code });
  assert.deepEqual(bookingRoute(pathname.toUpperCase()), { isCancel: false, code }, 'recopiée en majuscules');
  assert.deepEqual(bookingRoute('/rendez-vous'), { isCancel: false, code: '' });
  for (const other of ['/', '/rendez-vousx', '/Agenda', '/questionnaire']) assert.equal(isBookingPage(other), false, other);
});

test('le code d’annulation reste après « # », et le serveur accepte sa forme', () => {
  const codes = Array.from({ length: 50 }, newCancelCode);
  assert.ok(codes.every(isCancelCode));
  assert.equal(new Set(codes).size, 50);
  const link = new URL(cancelAddress(APP, codes[0]));
  assert.deepEqual([link.hash, link.search, bookingRoute(link.pathname).isCancel], [`#${codes[0]}`, '', true]);
});

test('l’écran refuse les mêmes coordonnées que le serveur', () => {
  const pattern = (id) => String(FIELDS.find((field) => field.id === id).pattern);
  assert.deepEqual([pattern('patient_nom'), pattern('patient_prenom'), pattern('patient_telephone')], [String(RE_NAME), String(RE_NAME), String(RE_PHONE)]);
});

test('chaque texte existe dans les trois langues', () => {
  const shape = (texts) => Object.entries(texts).map(([key, value]) => `${key}:${typeof value}`).toSorted();
  for (const language of ['nl', 'en']) assert.deepEqual(shape(TEXTS[language]), shape(TEXTS.fr), language);
  for (const { label, missing } of FIELDS) for (const texts of Object.values(TEXTS)) assert.ok(texts[label] && texts[missing]);
});

test('le jour s’écrit dans la langue du patient', () => {
  assert.deepEqual(['fr', 'nl', 'en'].map((language) => showDay('2027-01-11', language)), ['lundi 11 janvier', 'maandag 11 januari', 'Monday 11 January']);
});

test('fichier de calendrier : heure juste, signes protégés, lignes courtes', () => {
  const file = calendarFile({ debut: '2027-07-05T07:00:00.000Z', fin: '2027-07-05T07:30:00.000Z' }, {
    title: 'Rendez-vous, Dr É. Lambert', place: 'Cabinet; du Chêne\nBEGIN:VALARM', note: `Pour annuler : ${cancelAddress(APP, newCancelCode())}`,
  });
  assert.match(file, /\r\nDTSTART:20270705T070000Z\r\nDTEND:20270705T073000Z\r\n/);
  assert.ok(file.includes('SUMMARY:Rendez-vous\\, Dr É. Lambert'));
  assert.ok(!/\r\nBEGIN:VALARM/.test(file), 'un nom ne crée pas une ligne');
  assert.ok(file.split('\r\n').every((line) => Buffer.byteLength(line) <= 75), file);
  assert.ok(file.replaceAll('\r\n ', '').includes('/rendez-vous/annuler#'), 'le lien se recolle');
});

test('l’affiche protège les noms et reste dans ses trois langues', () => {
  const html = posterHtml({ address: `${APP}/rendez-vous/abcdefgh2345`, image: 'data:image/png;base64,AA==', medecin: '<img src=x>', cabinet: '' });
  assert.ok(html.includes('translate="no"') && html.includes('&lt;img src=x&gt;') && !html.includes('<img src=x>'));
  for (const { poster } of Object.values(TEXTS)) assert.ok(html.includes(poster), poster);
});

test('le script de Cloudflare n’est accepté que dans le cadre du captcha', () => {
  const read = (name) => readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');
  const rules = Object.fromEntries(read('captcha.html').match(/Content-Security-Policy" content="([^"]+)"/)[1].split('; ')
    .map((rule) => { const [name, ...sources] = rule.split(' '); return [name, sources]; }));
  const cloudflare = 'https://challenges.cloudflare.com';
  assert.deepEqual([rules['default-src'], rules['script-src'], rules['frame-src'], rules['base-uri'], rules['form-action']], [["'none'"], ["'self'", cloudflare], [cloudflare], ["'none'"], ["'none'"]]);
  assert.deepEqual([...new Set(read('captcha.js').match(/https?:\/\/[^/'"\s]+/g))], [cloudflare]);
  assert.match(read('captcha.js'), /postMessage\([^;]+window\.location\.origin\)/, 'jamais « * »');
});
