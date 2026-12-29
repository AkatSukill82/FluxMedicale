import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { WITHOUT_ACCESS } from '../../base44/shared/auth.ts';
import { DOCTOR, call, refused, setUp, stopClock } from '../support/server.js';
import { code } from '../support/totp.js';

// L'accès aux dossiers ne s'ouvre qu'après le code, sur le serveur : un mot de passe volé ne lit rien.

const HOUR = 3_600_000;
const START = Date.parse('2026-12-23T10:00:00Z');
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const anne = { id: 'anne', email: 'anne@test.be', full_name: 'Anne', role: 'editor', ...OAK };
const boss = { id: 'boss', email: 'boss@test.be', full_name: 'Boss', role: 'admin', ...OAK };
const patient = { id: 'p', created_by: anne.email, created_by_id: 'anne', cabinet_id: 'oak', name: [{ family: 'Test', given: ['Patient'] }], birthDate: '1980-02-03', gender: 'female' };
const DEVICE = 'a'.repeat(64);
const TABLET = 'b'.repeat(64);

const mfa = (action, fields) => call('mfa', { action, ...fields });
const open = (fields) => mfa('open', fields).then(({ data }) => data);

/** Comme le jour de la mise en ligne : aucun compte n'a encore le champ. */
function world(data = {}) {
  const s = setUp({ User: [anne, boss], Patient: [patient], ...data }, anne, { access: undefined });
  const now = (id = 'anne') => s.tables.User.find((u) => u.id === id);
  return { ...s, now, seen: async (id = 'anne') => (await s.database.entity('Patient', now(id)).list()).map((p) => p.id) };
}

async function enroll(jeton) {
  const { data: { secret } } = await mfa('enroll_start');
  const { data } = await mfa('enroll_confirm', { code: code(secret), jeton });
  assert.equal(data.valid, true, JSON.stringify(data));
  return { secret, ...data };
}

test('jour de la mise en ligne : rien ne se lit avant l’ouverture, tout après', async () => {
  const { seen, now, database } = world();
  assert.deepEqual(await seen(), []);
  await refused(database.entity('Patient', now()).update('p', { allergies: '' }));
  const { open: isOpen, enrolled, seance } = await open();
  assert.deepEqual([isOpen, enrolled, seance.jeton.length], [true, false, 64]);
  assert.deepEqual(await seen(), ['p']);
  assert.deepEqual(await seen('boss'), [], 'l’accès de l’un n’ouvre pas celui d’un autre');
});

test('mot de passe volé : ni les données ni les fonctions sans le code', async (t) => {
  const clock = stopClock(t, START);
  const { seen, tables, now } = world();
  const first = await open();
  const { secret, seance } = await enroll(first.seance.jeton);
  assert.equal(seance.jeton, first.seance.jeton, 'ce navigateur continue');
  await mfa('close', { jeton: seance.jeton });
  assert.equal(now().acces_dossiers, '');

  assert.deepEqual(await open(), { open: false, enrolled: true });
  assert.deepEqual(await open({ jeton: seance.jeton }), { open: false, enrolled: true }, 'séance fermée');
  assert.equal((await mfa('open', { code: '000000' })).status, 400);
  for (const jeton of [{ $ne: null }, ['a'], 'x', '', null, 0]) assert.equal((await open({ jeton })).open, false);
  assert.deepEqual(await seen(), []);
  assert.equal((await call('patientLookup', { action: 'sharing_refusals', numbers: [] })).status, 403);

  clock.setTime(START + 60_000);
  assert.equal((await open({ code: code(secret) })).open, true);
  assert.deepEqual(await seen(), ['p']);
  assert.ok(!JSON.stringify(tables.AccessSession).includes(seance.jeton), 'le jeton n’est pas gardé');
});

test('un code ou un code de secours juste ouvre l’accès', async (t) => {
  const clock = stopClock(t, START);
  const { now } = world();
  const { secret, seance, backup_codes: [backup] } = await enroll((await open()).seance.jeton);
  await mfa('close', { jeton: seance.jeton });
  clock.setTime(START + 60_000);
  assert.equal((await mfa('verify', { code: '000000' })).data.seance, undefined);
  assert.equal(now().acces_dossiers, '');
  const verified = (await mfa('verify', { code: code(secret) })).data;
  assert.equal(now().acces_dossiers, 'ouvert');
  await mfa('close', { jeton: verified.seance.jeton });
  assert.equal(now().acces_dossiers, '');
  assert.equal((await mfa('verify_backup_code', { code: backup })).data.seance.jeton.length, 64);
  assert.equal(now().acces_dossiers, 'ouvert');
});

test('deux appareils : fermer l’un laisse l’autre travailler', async () => {
  const { seen, now } = world();
  const desk = await open({ appareil: DEVICE });
  const tablet = await open({ appareil: TABLET });
  await mfa('close', { jeton: desk.seance.jeton });
  assert.deepEqual(await seen(), ['p']);
  await mfa('close', { jeton: desk.seance.jeton });
  assert.equal(now().acces_dossiers, 'ouvert', 'fermer deux fois ne ferme pas l’autre');
  await mfa('close', { jeton: tablet.seance.jeton });
  assert.deepEqual(await seen(), []);
});

test('trois onglets ouverts ensemble : se déconnecter ferme tout ce navigateur, pas la tablette', async () => {
  const { now } = world();
  const [, , last] = await Promise.all([open({ appareil: DEVICE }), open({ appareil: DEVICE }), open({ appareil: DEVICE })]);
  const tablet = await open({ appareil: TABLET });
  await mfa('close', { jeton: last.seance.jeton, appareil: DEVICE });
  assert.equal(now().acces_dossiers, 'ouvert');
  await mfa('close', { jeton: tablet.seance.jeton, appareil: TABLET });
  assert.equal(now().acces_dossiers, '');
});

test('deux appareils au même instant : celui qui s’ouvre ne reste pas dehors', async () => {
  const { database, now } = world();
  const desk = await open();
  const { entitiesFor } = database;
  let tablet;
  // La tablette s'ouvre juste après que le serveur a compté zéro séance.
  database.entitiesFor = (user, service) => new Proxy({}, { get: (_, name) => {
    const entity = entitiesFor(user, service)[name];
    if (name !== 'User' || !service) return entity;
    return { ...entity, update: async (id, values) => {
      if (values.acces_dossiers === '' && !tablet) { database.entitiesFor = entitiesFor; tablet = await open(); }
      return entity.update(id, values);
    } };
  } });
  await mfa('close', { jeton: desk.seance.jeton });
  assert.equal(tablet.open, true);
  assert.equal(now().acces_dossiers, 'ouvert');
});

test('activer la double authentification ferme les autres navigateurs', async () => {
  const { now } = world();
  const old = await open();
  const mine = await open();
  await enroll(mine.seance.jeton);
  assert.deepEqual(await open({ jeton: old.seance.jeton }), { open: false, enrolled: true });
  assert.equal((await open({ jeton: mine.seance.jeton })).open, true);
  assert.equal(now().acces_dossiers, 'ouvert');
});

test('une séance s’arrête après 12 heures, au passage horaire', async (t) => {
  const clock = stopClock(t, START);
  const { signIn, now, tables } = world();
  const { seance } = await open({ appareil: DEVICE });
  signIn(boss);
  await open();
  clock.setTime(START + 11 * HOUR);
  assert.equal((await call('notificationScheduler', {})).status, 200);
  assert.equal(now().acces_dossiers, 'ouvert');
  clock.setTime(START + 12 * HOUR + 1);
  assert.equal((await call('notificationScheduler', {})).status, 200, 'le passage tourne même si l’accès de l’administrateur est fermé');
  assert.deepEqual([now().acces_dossiers, now('boss').acces_dossiers], ['', '']);
  signIn(anne);
  const again = await open({ jeton: seance.jeton, appareil: DEVICE });
  assert.notEqual(again.seance.jeton, seance.jeton);
  clock.setTime(START + 100 * 24 * HOUR);
  signIn(boss);
  await call('notificationScheduler', {});
  assert.deepEqual(tables.AccessSession, [], 'les vieilles séances s’effacent');
});

test('la séance d’un autre ne s’utilise ni ne se ferme', async () => {
  const { signIn, now } = world();
  const { seance } = await open();
  signIn(boss);
  await enroll((await open()).seance.jeton);
  for (const { id } of [boss]) assert.equal(now(id).acces_dossiers, 'ouvert');
  await mfa('close', { jeton: seance.jeton });
  assert.equal(now().acces_dossiers, 'ouvert', 'celle d’Anne reste ouverte');
  now('boss').acces_dossiers = '';
  assert.deepEqual(await open({ jeton: seance.jeton }), { open: false, enrolled: true });
});

test('personne n’écrit son accès, ni l’administrateur celui d’un autre', async () => {
  const { database, now, tables } = world();
  for (const who of [anne, boss]) {
    for (const target of ['anne', 'boss']) await refused(database.entity('User', who).update(target, { acces_dossiers: 'ouvert' }));
    await refused(database.updateSelf(who, { acces_dossiers: 'ouvert' }));
    assert.deepEqual(await database.entity('AccessSession', who).list(), []);
    await refused(database.entity('AccessSession', who).create({ user_id: who.id, empreinte: 'x', debut: '2026-01-01T00:00:00Z', fin: '2999-01-01T00:00:00Z' }));
  }
  assert.deepEqual([now().acces_dossiers, now('boss').acces_dossiers, tables.AccessSession.length], [undefined, undefined, 0]);
});

test('un nouvel appareil prévient le médecin, pas le sien', async () => {
  const { tables } = world();
  await open({ appareil: DEVICE });
  await open({ appareil: DEVICE });
  assert.equal(tables.Notification.length, 0);
  await call('mfa', { action: 'open', appareil: TABLET }, { 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_0) Safari/604.1' });
  await open();
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email), [anne.email, anne.email]);
  assert.match(tables.Notification[1].message, /\(Safari, iPad\)/);
});

test('trop de séances : les plus anciennes se ferment', async () => {
  const { tables } = world();
  const first = await open();
  for (let i = 0; i < 25; i += 1) await open();
  const now = new Date().toISOString();
  assert.equal(tables.AccessSession.filter((s) => s.fin > now).length, 20);
  assert.notEqual((await open({ jeton: first.seance.jeton })).seance.jeton, first.seance.jeton);
});

test('chaque fonction refuse un accès fermé, sauf celles qui ne lisent aucun dossier', async () => {
  const names = fs.readdirSync(new URL('../../base44/functions/', import.meta.url));
  assert.deepEqual(WITHOUT_ACCESS.filter((name) => !names.includes(name)), []);
  // Ouvertes sans compte : elles vérifient leur propre jeton.
  const free = [...WITHOUT_ACCESS, 'publicBooking', 'agendaFeed'];
  for (const name of names.filter((n) => !free.includes(n))) {
    for (const who of [{ ...DOCTOR, acces_dossiers: '' }, { ...DOCTOR, acces_dossiers: undefined }]) {
      setUp({ User: [who] }, who, { access: undefined });
      const { status, data } = await call(name, { action: 'list' });
      assert.deepEqual([status, data.code], [403, 'acces_ferme'], name);
    }
  }
});

/** Son propre compte, lu pour demander le code. Une nouvelle table ne s'y ajoute qu'après réflexion. */
const FREE = ['User'];
/** Tables d'anciens écrans, que plus rien ne lit : fermées à tous, sauf au serveur. */
const UNUSED = ['ActivityStats', 'AgendaACL', 'CabinetStock', 'ExternalCalendarSync', 'FormationCredit', 'LiaisonHistory', 'MedecinSecretaireLiaison', 'ReminderTemplate'];

test('toute entité exige l’accès ouvert, une nouvelle aussi', () => {
  const { schemas } = setUp().database;
  const gate = JSON.stringify({ user_condition: { 'data.acces_dossiers': 'ouvert' } });
  const isServerOnly = (rule) => JSON.stringify(rule) === '{"user_condition":{"role":"systeme"}}';
  const ungated = Object.values(schemas).filter(({ name }) => !FREE.includes(name)).flatMap(({ name, rls }) => ['create', 'read', 'update', 'delete']
    .filter((operation) => !isServerOnly(rls?.[operation]) && !(rls?.[operation]?.$and || []).some((part) => JSON.stringify(part) === gate))
    .map((operation) => `${name}.${operation}`));
  assert.deepEqual(ungated, [], 'ajoutez la condition d’accès en tête de ces règles');
  const named = /^(patient_(id|name|nom|prenom|niss|email)|nom_patient|birthDate|niss)$/;
  assert.deepEqual(FREE.filter((name) => Object.keys(schemas[name].properties).some((field) => named.test(field))), []);
});

test('une table que l’app n’utilise plus reste fermée', () => {
  const { schemas } = setUp().database;
  const sources = ['src', 'base44/functions', 'base44/shared'].flatMap((folder) => fs.readdirSync(new URL(`../../${folder}/`, import.meta.url), { recursive: true })
    .filter((file) => /\.(jsx?|ts)$/.test(file) && !/i18n/.test(file)).map((file) => fs.readFileSync(new URL(`../../${folder}/${file.replaceAll('\\', '/')}`, import.meta.url), 'utf8'))).join('\n');
  for (const name of UNUSED) {
    assert.deepEqual(new Set(Object.values(schemas[name].rls).map((rule) => JSON.stringify(rule))), new Set(['{"user_condition":{"role":"systeme"}}']), name);
    assert.doesNotMatch(sources, new RegExp(`\\b${name}\\b`), `${name} sert à nouveau : écrivez-lui de vraies règles`);
  }
});

test('mot de passe volé, sans le code : ni l’IBAN, ni les réglages, ni les listes ne changent', async () => {
  const { database, now, tables } = world({ CabinetConfig: [{ id: 'cfg' }], Tarif: [{ id: 't', code: 'X' }], ExternalDoctor: [{ id: 'e', created_by_id: 'anne', name: 'Dr Peeters' }] });
  for (const [entity, id] of [['CabinetConfig', 'cfg'], ['Tarif', 't'], ['ExternalDoctor', 'e'], ['Cabinet', null]]) {
    const closed = database.entity(entity, now('boss'));
    await refused(id ? closed.update(id, { name: 'x' }) : closed.create({ nom: 'x', adresse: 'x', ville: 'x' }));
  }
  await open();
  // Le numéro de compte part sur les factures : le serveur seul l'écrit, sur le compte de la personne connectée.
  await refused(database.updateSelf(now(), { iban: 'BE68 5390 0754 7034' }));
  await refused(database.entity('User', now('boss')).update('anne', { iban: 'BE68 5390 0754 7034' }));
  const save = (iban, bic = '') => call('cabinet', { action: 'set_account', user_id: 'boss', iban, bic });
  for (const [iban, bic] of [['BE00 5390 0754 7034'], ['BE68'], ['BE68 5390 0754 7034', 'X']]) assert.equal((await save(iban, bic)).status, 400, iban);
  assert.equal((await save('BE68 5390 0754 7034', 'GKCCBEBB')).status, 200);
  assert.deepEqual(tables.User.filter(({ iban }) => iban).map(({ id, bic }) => [id, bic]), [['anne', 'GKCCBEBB']]);
});

test('sans passage horaire, un accès périmé se ferme à la demande de code', async (t) => {
  const clock = stopClock(t, START);
  const { now, seen } = world();
  const { seance } = await open();
  await enroll(seance.jeton);
  clock.setTime(START + 30 * 24 * HOUR);
  assert.equal((await open({ jeton: seance.jeton })).open, false);
  assert.deepEqual([now().acces_dossiers, await seen()], ['', []]);
});

test('dans une règle, « et » et « ou » alternent : Base44 refuse sinon l’écriture', () => {
  const nested = (rule, parent) => Object.entries(rule || {}).some(([key, parts]) => (key === '$and' || key === '$or') && (key === parent || parts.some((part) => nested(part, key))));
  const { schemas } = setUp().database;
  assert.deepEqual(Object.values(schemas).flatMap(({ name, rls = {} }) => Object.entries(rls).filter(([, rule]) => nested(rule)).map(([operation]) => `${name}.${operation}`)), []);
});
