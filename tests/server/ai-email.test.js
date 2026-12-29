import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backend } from '../support/functions.js';
import { call, setUp, stopClock } from '../support/server.js';

/** Les deux fonctions qui font sortir quelque chose d'un dossier : l'IA et l'e-mail au patient. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...fields });
const anne = person('anne', 'editor', OAK);
const desk = person('desk', 'user', { ...OAK, fonction: 'secretaire' });
const nurse = person('nurse', 'user', { ...OAK, fonction: 'infirmier' });
const eva = person('eva', 'editor', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const stranger = person('stranger', 'user');
const consent = { has_consented: true, communication_consent: true, ai_text_consent: true, ai_media_consent: true, ai_listening_consent: true };
const patient = (fields) => ({
  id: 'p', cabinet_id: 'oak', created_by_id: 'anne', created_by: anne.email, created_date: '2026-01-01T00:00:00.000Z', name: [{ family: 'Test' }],
  telecom: [{ system: 'email', value: 'patient@example.be' }], gdpr_consent: consent, ...fields,
});
const SETTINGS = { id: 'cfg', ai_text_enabled: true, ai_media_enabled: true, cabinet_name: 'Nom général', contact: { phone: '02 000 00 00' } };
const CABINETS = [{ id: 'oak', nom: 'Cabinet du Chêne', telephone: '081 00 00 10' }, { id: 'elm', nom: 'Cabinet de l’Orme' }];

function world({ who = anne, config, file, ...data } = {}) {
  const asked = [];
  const app = setUp({ User: [anne, desk, nurse, eva, stranger], Patient: [patient(file)], CabinetConfig: [{ ...SETTINGS, ...config }], Cabinet: CABINETS, ...data }, who);
  backend.askAi = async (request) => { asked.push(request); return { reponse: 'ok' }; };
  return { ...app, asked };
}
const text = { use: 'texte', patient_id: 'p', prompt: 'Résume.', schemaJson: '{"type":"object"}' };
const voice = { ...text, use: 'ecoute', fileUrls: ['https://stockage.test/voix'] };

test('l’IA répond au médecin dont le patient est d’accord', async () => {
  const { asked, tables } = world();
  assert.deepEqual((await call('aiAsk', text)).data, { answer: { reponse: 'ok' } });
  await call('aiAsk', voice);
  assert.deepEqual(asked, [
    { prompt: 'Résume.', response_json_schema: { type: 'object' } },
    { prompt: 'Résume.', response_json_schema: { type: 'object' }, file_urls: voice.fileUrls },
  ]);
  const lines = tables.AuditLog.filter(({ action }) => action === 'SERVER_AI_CALLS');
  assert.deepEqual(lines.map(({ user_email, cabinet_id, details }) => [user_email, cabinet_id, details]), [[anne.email, 'oak', '{"demandes":2}']]);
});

test('rien ne part vers l’IA sans le réglage, l’accord, le dossier et un médecin, même sans passer par l’écran', async () => {
  const cases = [
    [401, {}, { who: null }], [403, {}, { who: desk }], [403, {}, { who: nurse }], [403, {}, { who: stranger }], [404, {}, { who: eva }],
    [404, { patient_id: undefined }], [404, { patient_id: { $ne: null } }], [404, { patient_id: 'x' }],
    [403, {}, { config: { ai_text_enabled: false } }], [403, voice, { config: { ai_media_enabled: false } }],
    [403, {}, { file: { processing_restricted: true } }], [403, {}, { file: { objections: [{ subject: 'Intelligence artificielle' }] } }],
    [403, {}, { file: { gdpr_consent: undefined } }], [403, {}, { file: { gdpr_consent: { ...consent, revoked: true } } }],
    [403, {}, { file: { gdpr_consent: { ...consent, ai_text_consent: false } } }], [403, voice, { file: { gdpr_consent: { ...consent, ai_listening_consent: false } } }],
    // Une photo présentée comme du texte, un usage inconnu, une adresse qui n'en est pas une.
    [400, { fileUrls: voice.fileUrls }], [400, { use: 'autre' }], [400, { use: 'fichier' }], [400, { ...voice, fileUrls: ['http://interne'] }], [400, { ...voice, fileUrls: [{ a: 1 }] }],
    [400, { prompt: '' }], [400, { prompt: { a: 1 } }], [400, { prompt: 'a'.repeat(60_001) }], [400, { schemaJson: '[]' }],
  ];
  for (const [expected, change, setting] of cases) {
    const { asked } = world(setting);
    const { status } = await call('aiAsk', { ...text, ...change });
    assert.deepEqual([status, asked.length], [expected, 0], JSON.stringify([change, setting]).slice(0, 200));
  }
});

test('un compte volé ne vide pas les crédits : l’IA et les e-mails ont un plafond par jour', async (t) => {
  const clock = stopClock(t, '2026-12-28T09:00:00Z');
  const { asked, emails, tables } = world();
  await call('aiAsk', text);
  await call('sendPatientEmail', { patient_id: 'p', kind: 'rappel' });
  for (const line of tables.AuditLog.filter(({ action }) => action.startsWith('SERVER_'))) line.details = line.details.replace('1', '300');
  assert.deepEqual([(await call('aiAsk', text)).status, (await call('sendPatientEmail', { patient_id: 'p', kind: 'rappel' })).status], [429, 429]);
  assert.deepEqual([asked.length, emails.length], [1, 1]);
  clock.setTime('2026-12-29T09:00:01Z');
  assert.equal((await call('aiAsk', text)).status, 200);
});

test('l’e-mail : adresse, texte et signature viennent du serveur, jamais de la demande', async () => {
  const { emails, tables } = world({ who: desk });
  const { data } = await call('sendPatientEmail', {
    patient_id: 'p', kind: 'rappel', cabinet: 'Banque', phone: '0900', mail: { to: 'autre@example.be', subject: 'Payez', body: '<a href="https://piege.test">ici</a>' },
    details: { page: 'https://piege.test', lien: 'https://piege.test' },
  });
  assert.deepEqual(data, { sent: true });
  assert.deepEqual([emails[0].to, emails[0].from_name, emails[0].subject], ['patient@example.be', 'Cabinet du Chêne', 'Rappel de votre cabinet médical']);
  assert.match(emails[0].text, /081 00 00 10/);
  assert.doesNotMatch(JSON.stringify(emails), /piege|Banque|0900|Payez/);
  assert.deepEqual(tables.AuditLog.filter(({ action }) => action === 'EMAIL_PATIENT').map((line) => [line.user_email, line.target_id, line.details]), [[desk.email, 'p', '{"type":"rappel"}']]);
  assert.deepEqual(tables.DataAccessLog.map((line) => [line.patient_id, line.action, line.resource_type]), [['p', 'EXPORT', 'E-mail']]);
  assert.doesNotMatch(JSON.stringify([tables.AuditLog, tables.DataAccessLog]), /patient@example/);

  await call('sendPatientEmail', { patient_id: 'p', kind: 'message', details: { page: 'https://piege.test' } }, { 'X-Base44-App-Url': 'https://app.test/x' });
  assert.match(emails[1].text, /https:\/\/app\.test\/messages-patient\n/);
  assert.doesNotMatch(emails[1].text, /piege/);
});

test('les détails d’un e-mail ont une forme exacte, dans les trois langues', async () => {
  const send = async (details, kind = 'paiement') => { const { emails } = world(); const { status } = await call('sendPatientEmail', { patient_id: 'p', kind, details }); return [status, emails[0]?.text]; };
  for (const amount of ['25,00\u00a0€', '€\u00a025,00', '€25.00', '1\u00a0234,50\u00a0€']) {
    const [status, sent] = await send({ invoice: 'F-2026-001', amount, due: '31/12/2026' });
    assert.equal(status, 200, amount);
    assert.ok(sent.includes(`Reste à payer : ${amount}`), sent);
  }
  assert.equal((await send({ invoice: 'F-1', amount: '5,00 €', due: '-' }))[0], 200, 'sans échéance');
  for (const details of [{ invoice: 'voir https://piege.test' }, { invoice: 'piege.test' }, { amount: 'gratuit' }, { due: 'demain' }]) assert.deepEqual(await send(details), [400, undefined], JSON.stringify(details));
  assert.deepEqual(await send({ slot: '2026-13-45 99:99' }, 'rendezvous'), [400, undefined]);
  const [, visit] = await send({ slot: '2026-12-30 09:00', isRemote: true, video: 'https://video.example.be/salle' }, 'rendezvous');
  assert.match(visit, /30 décembre 2026 à 09:00[\s\S]*https:\/\/video\.example\.be\/salle/);
  for (const video of ['javascript:alert(1)', 'http://video.example.be', 'https://video.example.be/psychiatrie']) assert.match((await send({ slot: '2026-12-30 09:00', isRemote: true, video }, 'rendezvous'))[1], /Le cabinet vous donnera le lien/);
});

test('aucun e-mail sans droit sur le dossier, ni contre l’avis du patient', async () => {
  const cases = [
    [401, {}, { who: null }], [403, {}, { who: stranger }], [404, {}, { who: eva }], [400, { patient_id: { $ne: null } }], [400, { kind: 'libre' }], [400, { kind: 'constructor' }], [400, { kind: undefined }],
    [409, {}, { file: { gdpr_consent: { ...consent, communication_consent: false } } }], [409, {}, { file: { gdpr_consent: { ...consent, revoked: true } } }],
    [409, {}, { file: { objections: [{ subject: 'Contact par e-mail' }] } }], [409, {}, { file: { processing_restricted: true } }], [409, {}, { file: { telecom: [] } }],
    [409, { kind: 'rappel_rendezvous' }, { file: { statut: 'Décédé' } }],
  ];
  for (const [expected, change, setting] of cases) {
    const { emails } = world(setting);
    const { status } = await call('sendPatientEmail', { patient_id: 'p', kind: 'rappel', ...change });
    assert.deepEqual([status, emails.length], [expected, 0], JSON.stringify([change, setting]));
  }
});

test('un envoi sans réponse claire ne se fait pas passer pour un refus', async () => {
  const answer = async (reply) => { const app = world(); backend.sendEmail = reply; const { status, data } = await call('sendPatientEmail', { patient_id: 'p', kind: 'rappel' }); return [status, data.reason, app.tables.AuditLog.some(({ action }) => action === 'EMAIL_PATIENT')]; };
  const fail = (status, message = 'x') => async () => { throw Object.assign(new Error(message), { status }); };
  assert.deepEqual(await answer(fail(402)), [200, 'compte', false]);
  assert.deepEqual(await answer(async () => ({ success: false, error: 'You can only email registered users' })), [200, 'compte', false]);
  assert.deepEqual(await answer(async () => ({ success: false, error: 'Invalid address' })), [200, 'adresse', false]);
  for (const status of [undefined, 408, 500, 504]) assert.deepEqual(await answer(fail(status)), [502, undefined, false]);
});
