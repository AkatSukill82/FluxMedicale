import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backend } from '../support/functions.js';
import { call, DOCTOR, setUp, stopClock } from '../support/server.js';

const consent = { communication_consent: true };
const patient = (id, fields) => ({ id, created_by_id: 'u1', created_by: DOCTOR.email, name: [{ use: 'official', family: 'Inventé', given: [id] }], telecom: [{ system: 'email', value: `${id}@example.be` }], gdpr_consent: consent, ...fields });
const visit = (id, patientId, fields) => ({ id, patient_id: patientId, date: '2026-12-25', heure_debut: '09:00', statut: 'Planifié', type_consultation: 'Contrôle', motif: 'Dépression', medecin_assigne: DOCTOR.email, ...fields });
const ON = { id: 'cfg', appointment_reminder_enabled: true, cabinet_name: 'Cabinet du Chêne', contact: { phone: '081 00 00 10' } };
const EVE = '2026-12-24T09:26:00Z'; // 10 h 26 en Belgique

/** Veille des rendez-vous, service allumé. */
function eve(t, data = {}, at = EVE) {
  const clock = stopClock(t, at);
  t.mock.method(console, 'error', () => {});
  const world = setUp({ CabinetConfig: [ON], Patient: [patient('anne')], RendezVous: [visit('r1', 'anne')], ...data });
  return { ...world, clock, to: () => world.emails.map((mail) => mail.to) };
}
const pass = async () => {
  const { status, data } = await call('notificationScheduler', {});
  assert.equal(status, 200);
  return data.results.patientReminders;
};
const fails = (status, message) => async () => { throw Object.assign(new Error(message), { status }); };

test('la veille, le patient reçoit la date, l’heure et le cabinet, rien d’autre', async (t) => {
  const { emails, tables } = eve(t);
  assert.deepEqual(await pass(), { sent: 1, failed: 0, isBlocked: false });
  const [mail] = emails;
  assert.deepEqual([mail.to, mail.subject, mail.from_name], ['anne@example.be', 'Rappel de votre rendez-vous', 'Cabinet du Chêne']);
  assert.match(mail.text, /Date : vendredi 25 décembre 2026 à 09:00/);
  assert.match(mail.text, /Téléphone : 081 00 00 10\nCabinet du Chêne/);
  assert.doesNotMatch(JSON.stringify(mail), /Dépression|Contrôle|Test Admin|dr@test|Inventé/);
  const { rappel_pour: slot, rappel_envoye: isSent, rappel_envoye_le: sentAt } = tables.RendezVous[0];
  assert.deepEqual([slot, isSent, sentAt], ['2026-12-25 09:00', true, new Date(EVE).toISOString()]);
});

test('le journal garde la trace, sans nom ni contenu', async (t) => {
  const { tables } = eve(t);
  await pass();
  const [log] = tables.AuditLog;
  assert.deepEqual([log.action, log.target_id, log.user_email, JSON.parse(log.details)], ['EMAIL_PATIENT', 'anne', 'rappel automatique', { type: 'rappel_rendezvous', automatique: true }]);
  const [access] = tables.DataAccessLog;
  assert.deepEqual([access.action, access.patient_id, access.resource_type], ['EXPORT', 'anne', 'E-mail']);
  assert.doesNotMatch(JSON.stringify([log, access]), /Inventé|Dépression|example\.be|25/);
});

test('sans accord, sans adresse ou dossier limité : aucun e-mail', async (t) => {
  const refusals = {
    silent: { gdpr_consent: undefined }, no: { gdpr_consent: { communication_consent: false } }, revoked: { gdpr_consent: { ...consent, revoked: true } },
    nomail: { telecom: [{ system: 'phone', value: '0470 00 00 10' }] }, limited: { processing_restricted: true },
    objects: { objections: [{ subject: 'Contact par e-mail' }] }, dead: { statut: 'Décédé' },
  };
  const { emails, tables } = eve(t, {
    Patient: Object.entries(refusals).map(([id, fields]) => patient(id, fields)),
    RendezVous: [...Object.keys(refusals).map((id) => visit(`r-${id}`, id)), visit('r-gone', 'inconnu'), visit('r-online', undefined, { patient_email: 'visiteur@example.be' })],
  });
  assert.deepEqual(await pass(), { sent: 0, failed: 0, isBlocked: false });
  assert.equal(emails.length, 0);
  assert.ok(tables.RendezVous.every((rdv) => !rdv.rappel_pour), 'l’accord peut encore venir dans la journée');
});

test('seulement les rendez-vous de demain, planifiés ou confirmés', async (t) => {
  const others = ['Annulé', 'Report', 'Terminé', 'En cours'].map((statut) => visit(statut, 'anne', { statut }));
  const { emails, tables } = eve(t, { RendezVous: [
    ...others, visit('today', 'anne', { date: '2026-12-24' }), visit('later', 'anne', { date: '2026-12-26' }), visit('odd', 'anne', { heure_debut: 'matin' }),
    visit('ok', 'anne', { statut: 'Confirmé' }),
  ] });
  await pass();
  assert.equal(emails.length, 1);
  assert.deepEqual(tables.RendezVous.filter((rdv) => rdv.rappel_envoye).map((rdv) => rdv.id), ['ok']);
});

test('jamais deux fois, même si deux passages se croisent', async (t) => {
  const { emails, clock } = eve(t);
  await Promise.all([pass(), pass()]);
  clock.setTime('2026-12-24T10:26:00Z');
  await pass();
  assert.equal(emails.length, 1);
});

test('un passage interrompu pendant l’envoi ne renvoie rien', async (t) => {
  const { emails, tables } = eve(t, { RendezVous: [visit('r1', 'anne', { rappel_pour: '2026-12-25 09:00', rappel_envoye: false })] });
  assert.equal((await pass()).sent, 0);
  assert.deepEqual([emails.length, tables.RendezVous[0].rappel_envoye], [0, false]);
});

test('un rappel déjà envoyé à la main évite l’automatique', async (t) => {
  const { emails } = eve(t, { RendezVous: [
    visit('r1', 'anne', { rappel_pour: '2026-12-25 09:00', rappel_envoye: true }),
    visit('r2', 'anne', { heure_debut: '11:00', rappel_envoye: true }),
  ] });
  await pass();
  assert.equal(emails.length, 0);
});

test('un rappel préparé à la main ne reste pas en attente, un rappel annulé le reste', async (t) => {
  const prepared = (id, statut, rdvId = 'r1') => ({ id, patient_id: 'anne', type: 'rdv', date_rappel: EVE, statut, related_entity_type: 'RendezVous', related_entity_id: rdvId });
  const { tables } = eve(t, { PatientReminder: [prepared('a', 'planifie'), prepared('b', 'annule'), prepared('c', 'planifie', 'autre')] });
  await pass();
  assert.deepEqual(tables.PatientReminder.map(({ id, statut }) => [id, statut]), [['a', 'envoye'], ['b', 'annule'], ['c', 'planifie']]);
});

test('un rendez-vous déplacé reçoit un nouveau rappel, à la veille de sa nouvelle date', async (t) => {
  const { emails, tables, clock } = eve(t);
  await pass();
  Object.assign(tables.RendezVous[0], { heure_debut: '15:30' });
  await pass();
  assert.match(emails[1].text, /à 15:30/);
  Object.assign(tables.RendezVous[0], { date: '2026-12-28' });
  await pass();
  assert.equal(emails.length, 2);
  clock.setTime('2026-12-27T09:26:00Z');
  await pass();
  assert.match(emails[2].text, /lundi 28 décembre 2026 à 15:30/);
});

test('annulé ou déplacé pendant le passage : l’e-mail ne part pas', async (t) => {
  const { emails, tables } = eve(t, { RendezVous: [visit('r1', 'anne'), visit('r2', 'anne', { heure_debut: '10:00' }), visit('r3', 'anne', { heure_debut: '11:00' })] });
  backend.sendEmail = async (mail) => {
    emails.push(mail);
    tables.RendezVous.find((rdv) => rdv.id === 'r2').statut = 'Annulé';
    tables.RendezVous.find((rdv) => rdv.id === 'r3').date = '2026-12-30';
    return {};
  };
  await pass();
  assert.equal(emails.length, 1);
});

test('entre 9 h et 19 h à l’heure belge, en hiver, en été et au changement d’heure', async (t) => {
  const { emails, tables, clock } = eve(t);
  const sentAt = async (at, date) => {
    clock.setTime(at);
    tables.RendezVous = [visit('r', 'anne', { date })];
    emails.length = 0;
    await pass();
    return emails.length === 1;
  };
  for (const [at, date, expected] of [
    ['2026-12-24T07:00:00Z', '2026-12-25', false], ['2026-12-24T07:59:00Z', '2026-12-25', false], ['2026-12-24T08:00:00Z', '2026-12-25', true],
    ['2026-12-24T17:59:00Z', '2026-12-25', true], ['2026-12-24T18:00:00Z', '2026-12-25', false], ['2026-12-24T19:00:00Z', '2026-12-25', false],
    // Été : deux heures d'avance sur le serveur.
    ['2026-07-01T06:59:00Z', '2026-07-02', false], ['2026-07-01T07:00:00Z', '2026-07-02', true], ['2026-07-01T17:00:00Z', '2026-07-02', false],
    // La veille et le jour du passage à l'heure d'été, puis d'hiver.
    ['2026-03-28T08:00:00Z', '2026-03-29', true], ['2026-03-29T07:00:00Z', '2026-03-30', true], ['2026-03-29T06:59:00Z', '2026-03-30', false],
    ['2026-10-24T07:00:00Z', '2026-10-25', true], ['2026-10-25T07:30:00Z', '2026-10-26', false], ['2026-10-25T08:00:00Z', '2026-10-26', true],
  ]) assert.equal(await sentAt(at, date), expected, at);
});

test('un rendez-vous pris l’après-midi pour le lendemain part au passage suivant', async (t) => {
  const { emails, tables, clock } = eve(t);
  await pass();
  tables.RendezVous.push(visit('r2', 'anne', { heure_debut: '16:00' }));
  clock.setTime('2026-12-24T16:26:00Z');
  await pass();
  assert.deepEqual(emails.map(({ text }) => /à (\d\d:\d\d)/.exec(text)[1]), ['09:00', '16:00']);
});

test('l’e-mail est écrit dans la langue du patient', async (t) => {
  const { emails } = eve(t, {
    Patient: [patient('a', { langue: 'nl' }), patient('b', { langue: 'en' }), patient('c')],
    RendezVous: [visit('r1', 'a'), visit('r2', 'b', { heure_debut: '10:00' }), visit('r3', 'c', { heure_debut: '11:00' })],
  });
  await pass();
  assert.deepEqual(emails.map(({ subject }) => subject), ['Herinnering aan uw afspraak', 'Reminder of your appointment', 'Rappel de votre rendez-vous']);
  assert.match(emails[0].text, /vrijdag 25 december 2026 om 09:00/);
});

test('chaque rappel porte le nom et le téléphone du bon cabinet', async (t) => {
  const person = (id, fields) => ({ id, email: `${id}@test.be`, role: 'editor', ...fields });
  const { emails } = eve(t, {
    User: [DOCTOR, person('oak', { cabinet_id: 'c1', cabinet_membre: 'oui' }), person('psy', { cabinet_id: 'c2', cabinet_membre: 'oui' }), person('solo', { telephone_cabinet: '02 000 00 10' })],
    Cabinet: [{ id: 'c1', nom: 'Maison médicale du Parc', telephone: '010 00 00 10' }, { id: 'c2', nom: 'Centre de psychiatrie', telephone: '04 000 00 10' }],
    Patient: [patient('anne', { cabinet_id: 'c1' }), patient('bob', { cabinet_id: 'c2' }), patient('cleo', { cabinet_id: 'solo' })],
    RendezVous: [
      visit('r1', 'anne', { medecin_assigne: 'oak@test.be', cabinet_id: 'c1' }), visit('r2', 'bob', { medecin_assigne: 'psy@test.be', cabinet_id: 'c2', heure_debut: '10:00' }),
      visit('r3', 'cleo', { medecin_assigne: 'solo@test.be', cabinet_id: 'solo', heure_debut: '11:00' }),
      visit('forged', 'anne', { medecin_assigne: 'psy@test.be', cabinet_id: 'c2', heure_debut: '12:00' }),
    ],
  });
  await pass();
  assert.deepEqual(emails.map(({ text }) => text.split('\n\n')[2]), [
    'Téléphone : 010 00 00 10\nMaison médicale du Parc', 'Téléphone : 04 000 00 10\nVotre cabinet médical', 'Téléphone : 02 000 00 10\nVotre cabinet médical',
  ]);
  assert.doesNotMatch(JSON.stringify(emails), /psychiatrie/);
  assert.equal(emails.length, 3, 'rien pour un rendez-vous pris ailleurs que chez son médecin');
});

test('service éteint : rien ne part et rien n’est noté', async (t) => {
  stopClock(t, EVE);
  for (const CabinetConfig of [[], [{ id: 'cfg' }], [{ ...ON, appointment_reminder_enabled: false }]]) {
    const { emails, tables } = setUp({ CabinetConfig, Patient: [patient('anne')], RendezVous: [visit('r1', 'anne')] });
    await call('notificationScheduler', {});
    assert.deepEqual([emails.length, tables.RendezVous[0].rappel_pour], [0, undefined]);
  }
});

const many = (count) => ({
  Patient: Array.from({ length: count }, (_, i) => patient(`p${i}`)),
  RendezVous: Array.from({ length: count }, (_, i) => visit(`r${i}`, `p${i}`, { heure_debut: `${String(9 + i).padStart(2, '0')}:00` })),
});

test('un envoi raté n’arrête ni les autres, ni les notifications du médecin, et apparaît dans « À régler »', async (t) => {
  const { emails, tables } = eve(t, many(3));
  const works = backend.sendEmail;
  backend.sendEmail = (mail) => (mail.to === 'p1@example.be' ? fails(422, 'Invalid recipient')() : works(mail));
  assert.deepEqual(await pass(), { sent: 2, failed: 1, isBlocked: false });
  assert.deepEqual(emails.map((mail) => mail.to), ['p0@example.be', 'p2@example.be']);
  assert.equal(tables.Notification.filter((n) => n.type === 'rdv_reminder').length, 3);
  assert.deepEqual(tables.PatientReminder.map((r) => [r.statut, r.patient_id, r.related_entity_id, r.cabinet_id]), [['echec', 'p1', 'r1', 'u1']]);
  assert.match(tables.PatientReminder[0].erreur_envoi, /Vérifiez l'adresse/);
  assert.ok(!tables.RendezVous.find((rdv) => rdv.id === 'r1').rappel_envoye);
  assert.equal(tables.Notification.filter((n) => n.link === 'Services').length, 0);
  assert.equal(tables.AuditLog.length, 2, 'seuls les envois réussis sont dans le journal');
  await pass();
  assert.equal(tables.PatientReminder.length, 1, 'ni nouvel essai, ni doublon');
});

test('une coupure pendant l’envoi : peut-être parti, donc pas renvoyé et dit comme tel', async (t) => {
  const { tables } = eve(t);
  backend.sendEmail = fails(undefined, 'Network Error');
  assert.deepEqual(await pass(), { sent: 0, failed: 1, isBlocked: false });
  assert.match(tables.PatientReminder[0].erreur_envoi, /peut-être reçu/);
  let calls = 0;
  backend.sendEmail = async () => { calls += 1; return {}; };
  await pass();
  assert.equal(calls, 0);
});

test('Base44 refuse d’écrire aux patients : un seul essai par passage, l’administrateur prévenu une fois', async (t) => {
  const { tables, clock, emails } = eve(t, many(5));
  const alerts = () => tables.Notification.filter((n) => n.link === 'Services');
  for (const refusal of [fails(403, 'Forbidden'), fails(400, 'Connect a custom domain to email people outside your app'), async () => ({ success: false, error: 'No integration credits left' })]) {
    let calls = 0;
    backend.sendEmail = (mail) => { calls += 1; return refusal(mail); };
    assert.deepEqual(await pass(), { sent: 0, failed: 0, isBlocked: true });
    assert.equal(calls, 1);
    clock.setTime(Date.now() + 3_600_000);
  }
  assert.deepEqual(alerts().map((n) => n.recipient_email), [DOCTOR.email]);
  assert.match(alerts()[0].message, /formule payante, un nom de domaine relié à l'app et des crédits/);
  assert.ok(tables.CabinetConfig[0].appointment_reminder_blocked_at);
  assert.ok(tables.RendezVous.every((rdv) => !rdv.rappel_pour && !rdv.rappel_envoye), 'rien n’est noté comme parti');
  assert.equal((tables.PatientReminder || []).length, 0);

  // Réparé dans Base44 : tout repart, et un nouveau refus se signale de nouveau.
  backend.sendEmail = async (mail) => { emails.push(mail); return { success: true }; };
  assert.equal((await pass()).sent, 5);
  assert.equal(tables.CabinetConfig[0].appointment_reminder_blocked_at, '');
  tables.RendezVous.push(visit('new', 'p0', { heure_debut: '18:00' }));
  backend.sendEmail = fails(402, 'Payment required');
  await pass();
  assert.equal(alerts().length, 2);
});

test('trop de demandes à la fois : la suite attend le prochain passage, sans alerte', async (t) => {
  const { tables, emails } = eve(t, many(3));
  const works = backend.sendEmail;
  backend.sendEmail = (mail) => (emails.length ? fails(429, 'Too many requests')() : works(mail));
  assert.deepEqual(await pass(), { sent: 1, failed: 0, isBlocked: false });
  backend.sendEmail = works;
  assert.equal((await pass()).sent, 2);
  assert.equal(tables.Notification.filter((n) => n.link === 'Services').length, 0);
});

test('panne générale : après trois échecs, les autres patients gardent leur chance', async (t) => {
  const { tables, emails } = eve(t, many(5));
  const works = backend.sendEmail;
  backend.sendEmail = fails(503, 'Service unavailable');
  assert.deepEqual(await pass(), { sent: 0, failed: 3, isBlocked: true });
  assert.equal(tables.Notification.filter((n) => n.link === 'Services').length, 1);
  backend.sendEmail = works;
  assert.equal((await pass()).sent, 2);
  assert.deepEqual(emails.map((mail) => mail.to), ['p3@example.be', 'p4@example.be']);
});

test('un refus après un premier rappel ne fait pas oublier celui-ci', async (t) => {
  const { tables } = eve(t, { RendezVous: [visit('r1', 'anne', { rappel_pour: '2026-12-24 09:00', rappel_envoye: true })] });
  backend.sendEmail = fails(403, 'Forbidden');
  await pass();
  assert.deepEqual([tables.RendezVous[0].rappel_pour, tables.RendezVous[0].rappel_envoye], ['2026-12-24 09:00', true]);
});

test('les rappels illisibles n’empêchent pas les notifications', async (t) => {
  const { database, tables } = eve(t);
  const { entitiesFor } = database;
  t.mock.method(database, 'entitiesFor', (user, isService) => {
    const real = entitiesFor(user, isService);
    return new Proxy({}, { get: (_, name) => (name === 'Cabinet' ? { list: fails(500, 'panne') } : real[name]) });
  });
  backend.database = database;
  assert.equal(await pass(), null);
  assert.equal(tables.Notification.length, 1);
});
