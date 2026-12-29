import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as server from '../../base44/shared/patientEmail.ts';
import { SPECIALTIES } from '../../src/data/specialites.js';
import { OBJECTIONS } from '../../src/lib/patientChoices.js';
import * as app from '../../src/lib/patientEmailText.js';

const patient = { id: 'p', telecom: [{ system: 'phone', value: '0470 00 00 10' }, { system: 'email', value: 'anne@example.be' }], gdpr_consent: { communication_consent: true } };
const KINDS = ['document', 'renouvellement', 'rappel', 'rendezvous', 'rappel_rendezvous', 'paiement', 'message'];

test('l’écran montre avant l’envoi les lignes que le serveur écrira', () => {
  const details = { slot: '2027-03-01 14:05', isRemote: true, video: 'https://video.example.be/salle', page: 'https://app.example.be/messages-patient', invoice: 'F-1', amount: '25,00 €', due: '31/03/2027' };
  for (const langue of ['fr', 'nl', 'en']) {
    for (const some of [details, { slot: details.slot, isRemote: true }, { invoice: 'F-1' }, {}]) assert.deepEqual(app.detailLines(some, langue), server.detailLines(some, langue));
    const { text } = server.composeEmail({ patient: { ...patient, langue }, kind: 'paiement', details });
    for (const line of app.detailLines(details, langue)) assert.ok(text.includes(line), line);
  }
  assert.equal(app.languageOf({ langue: 'de' }), 'fr');
  assert.match(server.composeEmail({ patient: { ...patient, langue: 'constructor' }, kind: 'rappel' }).text, /^Bonjour/);
});

test('le serveur et l’app répondent la même chose pour chaque patient', () => {
  const cases = [
    [true, {}], [true, { statut: 'Inactif' }], [true, { objections: [{ subject: OBJECTIONS.rappels }] }],
    [false, { gdpr_consent: undefined }], [false, { gdpr_consent: { has_consented: true } }], [false, { gdpr_consent: { communication_consent: false } }],
    [false, { gdpr_consent: { communication_consent: true, revoked: true } }], [false, { telecom: [] }], [false, { telecom: undefined }],
    [false, { telecom: [{ system: 'email', value: '' }] }], [false, { processing_restricted: true }], [false, { objections: [{ subject: OBJECTIONS.email }] }], [false, { statut: 'Décédé' }],
  ];
  for (const [expected, values] of cases) {
    const one = { ...patient, ...values };
    assert.equal(server.mayRemind(one), expected, JSON.stringify(values));
    assert.equal(app.reminderRefusal(one) === null, expected, JSON.stringify(values));
    assert.deepEqual([server.reminderRefusal(one), server.emailRefusal(one)], [app.reminderRefusal(one), app.emailRefusal(one)]);
    assert.equal(server.emailOf(one), app.emailOf(one));
  }
  assert.equal(server.mayRemind(undefined), false);
});

test('un nom de cabinet qui dit la spécialité ne sort pas', () => {
  for (const { name } of SPECIALTIES) {
    for (const { neutralName } of [app, server]) assert.equal(neutralName(`Cabinet - ${name}`), '', name);
  }
  for (const name of ['Praktijk Kindergeneeskunde', 'Huidarts Peeters', 'Longartsen Noord', 'Centre ORL']) assert.equal(app.neutralName(name), '', name);
  for (const name of ['Cabinet du Chêne', 'Maison médicale du Parc', 'Huisartsenpraktijk De Linde', 'Dr Claire Fontaine', 'Cabinet Longchamp', 'Groupe médical de l’Europe']) {
    assert.deepEqual([app.neutralName(name), server.neutralName(name)], [name, name]);
  }
  const source = (path) => /TELLING_NAME = (.*)/.exec(readFileSync(new URL(path, import.meta.url), 'utf8'))[1];
  assert.equal(source('../../src/lib/patientEmailText.js'), source('../../base44/shared/patientEmail.ts'));
});

test('chaque e-mail existe dans les trois langues, sans mot français ailleurs', () => {
  const details = { slot: '2027-03-01 14:05', isRemote: true, video: 'https://video.example.be/salle', page: 'https://app.example.be/messages-patient', invoice: 'F-1', amount: '25,00 €', due: '31/03/2027' };
  for (const kind of KINDS) {
    const [fr, nl, en] = ['fr', 'nl', 'en'].map((langue) => server.composeEmail({ patient: { ...patient, langue }, kind, details, phone: '081 00 00 10' }));
    assert.equal(new Set([fr, nl, en].map((mail) => mail.subject)).size, 3, kind);
    for (const mail of [nl, en]) assert.doesNotMatch(mail.text, /Bonjour|cabinet|rendez-vous|payer|Téléphone|lundi|médecin/i, kind);
    for (const mail of [fr, nl, en]) assert.match(mail.text, /14:05/);
  }
  assert.match(server.composeEmail({ patient: { ...patient, langue: 'nl' }, kind: 'rappel_rendezvous', details }).text, /Datum: maandag 1 maart 2027 om 14:05/);
  assert.deepEqual(app.detailLines({ slot: '2026-12-25 09:00' }), ['Date : vendredi 25 décembre 2026 à 09:00']);
});

test('un lien vidéo qui dit la spécialité ne part pas dans un e-mail', () => {
  for (const link of ['https://video.example.be/dr-x-psychiatre', 'https://oncologie.example.be/salle', 'https://video.example.be/Gyn%C3%A9cologie']) assert.deepEqual([app.neutralLink(link), server.neutralLink(link)], ['', ''], link);
  for (const link of ['https://video.example.be/salle-1', 'https://meet.example.be/%E0%A4%A', '']) assert.deepEqual([app.neutralLink(link), server.neutralLink(link)], [link, link]);
  assert.match(app.detailLines({ isRemote: true }).join(' '), /Le cabinet vous donnera le lien/);
});

test('les lignes de l’e-mail ne se collent pas, et un nom de cabinet n’est jamais du HTML', () => {
  const { body, text } = server.composeEmail({ patient, kind: 'rendezvous', details: { slot: '2026-12-25 09:00' }, cabinet: 'A <b>B</b> & C' });
  assert.match(body, /enregistré\.<br>Date : /);
  assert.match(body, /A &lt;b&gt;B&lt;\/b&gt; &amp; C/);
  assert.match(text, /enregistré\.\nDate : /);
});

test('date et heure rappelées : même écriture partout, un déplacement les change', () => {
  for (const [rdv, slot] of [
    [{ date: '2026-12-25', heure_debut: '9:05' }, '2026-12-25 09:05'], [{ date: '2026-12-25T00:00:00Z', heure_debut: '09:05:00' }, '2026-12-25 09:05'],
    [{ date: '2026-12-25' }, ''], [{ heure_debut: '09:00' }, ''], [{ date: '25/12/2026', heure_debut: '09:00' }, ''],
  ]) assert.deepEqual([app.slotOf(rdv), server.slotOf(rdv)], [slot, slot]);
  const rdv = { date: '2026-12-25', heure_debut: '09:00', rappel_pour: '2026-12-25 09:00', rappel_envoye: true };
  assert.equal(app.isReminded(rdv), true);
  assert.equal(app.isReminded({ ...rdv, heure_debut: '10:00' }), false);
  assert.equal(app.isReminded({ ...rdv, rappel_envoye: false }), false, 'noté, mais pas confirmé');
  assert.equal(app.isReminded({ date: '2026-12-25', heure_debut: '09:00' }), false);
});

test('refus de tout le compte ou d’une seule adresse', () => {
  for (const error of [
    { status: 402, message: '' }, { status: 403, message: 'Forbidden' }, { status: 400, message: 'You can only email registered users of your app' },
    { status: 400, message: 'Connect a custom domain to email external recipients' }, { status: 429, message: 'Monthly integration credits used' }, { status: 500, message: 'Upgrade your plan' },
  ]) assert.equal(server.isAccountRefusal(error), true, error.message);
  for (const error of [{ status: 422, message: 'Invalid email domain' }, { status: 400, message: 'Bad recipient' }, { status: 429, message: 'Too many requests' }, { status: 502, message: 'Request failed with status code 502' }, { message: 'Network Error' }]) {
    assert.equal(server.isAccountRefusal(error), false, error.message);
  }
  assert.equal(server.answerRefusal({ success: true }), null);
  assert.equal(server.answerRefusal(undefined), null);
  assert.equal(server.answerRefusal({ success: false, message: 'non' }), 'non');
  assert.equal(server.answerRefusal({ status: 'failed' }), 'refus');
});
