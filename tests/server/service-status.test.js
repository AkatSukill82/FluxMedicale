import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStatus } from '../../base44/shared/ehealthStatus.ts';
import { BUSY, CALM, dashboard, incident, works } from '../fixtures/ehealthPages.js';
import { call, DOCTOR, SECRETARY, setUp, stopClock } from '../support/server.js';

const NOW = new Date('2026-12-24T12:20:00Z'); // 13 h 20 en Belgique
const read = (pages = {}, now = NOW) => readStatus({ dashboard: dashboard(), home: CALM, incidents: '', works: works(), ...pages }, now);

test('quand tout va bien, chaque service est vert, à l’heure belge', () => {
  const status = read();
  assert.deepEqual(new Set(Object.values(status.services)), new Set(['ok']));
  assert.deepEqual(Object.keys(status.services).sort(), ['chapterIV', 'connexion', 'consultRN', 'ehealthBox', 'hub', 'myCareNet', 'recipE', 'sam', 'vaccinnet']);
  assert.equal(status.updatedAt, '2026-12-24T12:10:00.000Z');
  assert.deepEqual([status.incidents, status.works], [[], []]);
});

test('une ligne rouge parmi d’autres gêne, toutes les lignes rouges arrêtent', () => {
  assert.equal(read({ dashboard: dashboard({ 'WebService STS': 'danger' }) }).services.connexion, 'gene');
  assert.equal(read({ dashboard: dashboard({ 'Recip-e Prescriber': 'danger' }) }).services.recipE, 'panne');
  assert.equal(read({ dashboard: dashboard({ Civars: 'warning' }) }).services.chapterIV, 'gene');
  // La partie des pharmaciens ne concerne pas l'envoi d'une ordonnance.
  assert.equal(read({ dashboard: dashboard({ 'Recip-e Executor': 'danger' }) }).services.recipE, 'ok');
});

test('un incident général arrête MyCareNet, celui d’une seule mutuelle le gêne', () => {
  const general = read({ home: BUSY, incidents: incident({ title: 'MyCareNet services down', impact: 'GMF: major_outage<br />Tarification: major_outage' }) });
  assert.equal(general.services.myCareNet, 'panne');
  const single = read({ home: BUSY, incidents: incident({ title: 'OA300 Multiples services down', impact: 'Chapter IV: major_outage<br />GMF: major_outage' }) });
  assert.deepEqual([single.services.myCareNet, single.services.chapterIV, single.incidents[0].mutualities], ['gene', 'gene', ['300']]);
  assert.equal(single.incidents[0].url, 'https://status.ehealth.fgov.be/fr/incidents/2026/12/24/85778/x');
});

test('un incident réparé hier reste affiché, sans compter comme une panne', () => {
  const closed = { title: 'OA300 Multiples services down', impact: 'GMF: major_outage', badge: 'closed' };
  const status = read({ incidents: incident({ ...closed, start: '23/12/2026- 13:30', end: '23/12/2026- 17:00' }) + incident({ ...closed, start: '21/12/2026- 13:30', end: '21/12/2026- 17:00' }) });
  assert.equal(status.services.myCareNet, 'ok');
  assert.deepEqual(status.incidents.map(({ isOver, endedAt }) => [isOver, endedAt]), [[true, '2026-12-23T16:00:00.000Z']]);
});

test('le service pour psychologues n’est pas MyCareNet', () => {
  const status = read({ home: BUSY, incidents: incident({ title: 'CIN-NIC - MentalHealthCare unavailable', impact: 'MentalHealthCare: major_outage' }) });
  assert.equal(status.services.myCareNet, 'ok');
});

test('ce qui n’est pas lisible est « inconnu », jamais « ok »', () => {
  const nothing = read({ dashboard: null, home: null, incidents: null, works: null });
  assert.deepEqual(new Set(Object.values(nothing.services)), new Set(['inconnu']));
  const redesigned = read({ dashboard: '<main>Nouvelle page</main>', home: '<main>Bonjour</main>' });
  assert.deepEqual(new Set(Object.values(redesigned.services)), new Set(['inconnu']));
  // Un tableau figé ne dit plus rien de maintenant.
  assert.equal(read({ dashboard: dashboard({}, '24-12-2026 08:00:00') }).services.recipE, 'inconnu');
  assert.equal(read({ dashboard: dashboard({ Civars: 'purple' }) }).services.chapterIV, 'inconnu');
});

test('seuls les travaux qui touchent un service, dans les 14 jours, sont annoncés', () => {
  const status = read({ works: works(
    ['Business impact', '05/01/27 08:00 - 12:00', 'CIN-NIC - Maintenance IO300'],
    ['Business impact', '26/12/26 20:00 - 27/12/26 00:00', 'Recip-e - Maintenance'],
    ['No business impact', '30/12/26 19:00 - 20:00', 'Smals - Network update'],
    ['Business impact', '17/01/27 08:00 - 12:00', 'eHealthBox - Maintenance'],
    ['Business impact', '19/12/26 20:00 - 20/12/26 00:00', 'CIN-NIC - Maintenance IO300'],
  ) });
  assert.deepEqual(status.works.map(({ title, services, startsAt, endsAt }) => [title, services, startsAt, endsAt]), [
    ['Recip-e - Maintenance', ['recipE'], '2026-12-26T19:00:00.000Z', '2026-12-26T23:00:00.000Z'],
    ['CIN-NIC - Maintenance IO300', ['myCareNet'], '2027-01-05T07:00:00.000Z', '2027-01-05T11:00:00.000Z'],
  ]);
});

/** Faux site officiel : `pages[chemin]` est un texte, ou un statut d'erreur. */
function officialSite(t, pages) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), method: options?.method || 'GET', headers: options?.headers });
    const page = pages[new URL(url).pathname];
    return typeof page === 'number' ? new Response('', { status: page }) : new Response(page);
  });
  return calls;
}

test('le site officiel est lu une fois pour tout le monde, sans rien dire du cabinet', async (t) => {
  const clock = stopClock(t, NOW);
  const pages = { '/fr/dashboard': dashboard({ 'SAM v2': 'warning' }), '/fr': CALM, '/fr/incidents': '', '/fr/interventions': 500 };
  const calls = officialSite(t, pages);
  const { signIn } = setUp({}, SECRETARY);
  const answers = await Promise.all([call('serviceStatus', {}), call('serviceStatus', {})]);
  assert.deepEqual(answers.map(({ status, data }) => [status, data.services.sam]), [[200, 'gene'], [200, 'gene']]);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ url, method, headers }) => url.startsWith('https://status.ehealth.fgov.be/fr') && method === 'GET' && Object.keys(headers).join() === 'Accept'));

  // Une page illisible : nouvel essai après une minute. Tout lu : gardé cinq minutes.
  pages['/fr/interventions'] = works();
  clock.setTime(NOW.getTime() + 61_000);
  await call('serviceStatus', {});
  assert.equal(calls.length, 8);
  signIn(DOCTOR);
  clock.setTime(NOW.getTime() + 61_000 + 4 * 60_000);
  await call('serviceStatus', {});
  assert.equal(calls.length, 8);
});

test('des rappels arrêtés préviennent l’administrateur une seule fois par arrêt', async (t) => {
  const HOUR = 3_600_000;
  const start = Date.parse('2027-03-01T08:00:00Z');
  const clock = stopClock(t, start);
  officialSite(t, { '/fr/dashboard': 500, '/fr': 500, '/fr/incidents': 500, '/fr/interventions': 500 });
  const { tables } = setUp();
  const isLate = async () => (await call('serviceStatus', {})).data.reminders.isLate;
  const alerts = () => (tables.Notification || []).filter(({ link }) => link === 'Services').length;

  assert.equal(await isLate(), false);
  clock.setTime(start + 2 * HOUR);
  assert.equal((await call('notificationScheduler', {})).status, 200);
  assert.equal(tables.AutomationRun.filter(({ name }) => name === 'notificationScheduler').length, 1);
  clock.setTime(start + 4.9 * HOUR);
  assert.deepEqual([await isLate(), alerts()], [false, 0]);
  clock.setTime(start + 5.1 * HOUR);
  assert.deepEqual([await isLate(), await isLate(), alerts()], [true, true, 1]);

  // Relancés, puis arrêtés de nouveau : un nouvel arrêt se signale.
  await call('notificationScheduler', {});
  assert.equal(await isLate(), false);
  clock.setTime(start + 9 * HOUR);
  assert.deepEqual([await isLate(), alerts()], [true, 2]);
});

test('des rappels jamais passés finissent aussi par se voir', async (t) => {
  const clock = stopClock(t, '2027-04-01T08:00:00Z');
  officialSite(t, { '/fr/dashboard': 500, '/fr': 500, '/fr/incidents': 500, '/fr/interventions': 500 });
  setUp();
  assert.equal((await call('serviceStatus', {})).data.reminders.isLate, false);
  clock.setTime('2027-04-01T11:30:00Z');
  assert.deepEqual((await call('serviceStatus', {})).data.reminders, { lastSuccessAt: null, isLate: true });
});
