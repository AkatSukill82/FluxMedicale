import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backend } from '../support/functions.js';
import { call, DOCTOR, SECRETARY, setUp, stopClock } from '../support/server.js';
import { code } from '../support/totp.js';

const MINUTE = 60_000;
const START = Date.parse('2026-12-23T10:00:00Z');

const mfa = (action, fields) => call('mfa', { action, ...fields });

async function enroll(now) {
  const { data: { secret } } = await mfa('enroll_start');
  const { data } = await mfa('enroll_confirm', { code: code(secret, now) });
  assert.equal(data.valid, true);
  return { secret, backupCodes: data.backup_codes };
}

test('un code ne sert qu’une fois, et l’ancien téléphone cesse de marcher', async (t) => {
  const clock = stopClock(t, START);
  const { tables } = setUp();
  const { secret, backupCodes } = await enroll(START);
  assert.equal(backupCodes.length, 10);
  assert.equal((await mfa('verify', { code: code(secret, START) })).data.valid, false, 'rejeu');
  assert.equal((await mfa('enroll_start')).status, 400, 'remplacer sans preuve');

  clock.setTime(START + MINUTE);
  const { data: next } = await mfa('enroll_start', { current_code: code(secret, START + MINUTE) });
  assert.equal((await mfa('enroll_confirm', { code: code(next.secret, START + MINUTE) })).data.valid, true);
  assert.deepEqual(tables.MFADevice.map((d) => d.status).sort(), ['ACTIVE', 'REVOKED']);

  clock.setTime(START + 2 * MINUTE);
  assert.equal((await mfa('verify', { code: code(secret, START + 2 * MINUTE) })).data.valid, false, 'ancien téléphone');
  assert.equal((await mfa('verify', { code: code(next.secret, START + 2 * MINUTE) })).data.valid, true, 'nouveau téléphone');
});

test('cinq erreurs bloquent la désactivation un moment', async (t) => {
  const clock = stopClock(t, START);
  const { tables } = setUp();
  const { secret } = await enroll(START);
  clock.setTime(START + 2 * MINUTE);
  tables.MFADevice[0].failed_attempts = 4;
  assert.equal((await mfa('disable', { code: 'ABCD' })).status, 400);
  assert.equal((await mfa('disable', { code: code(secret, START + 2 * MINUTE) })).status, 429);
  clock.setTime(START + 20 * MINUTE);
  assert.deepEqual((await mfa('disable', { code: code(secret, START + 20 * MINUTE) })).data, { disabled: true });
  assert.equal((await mfa('status')).data.enrolled, false);
});

test('un code de secours ne sert qu’une fois', async () => {
  setUp();
  const { backupCodes: [first, second] } = await enroll(Date.now());
  assert.equal((await mfa('verify_backup_code', { code: first })).data.valid, true);
  assert.equal((await mfa('verify_backup_code', { code: first })).data.valid, false);
  assert.equal((await mfa('disable', { code: first })).status, 400);
  assert.deepEqual((await mfa('disable', { code: second.toLowerCase() })).data, { disabled: true });
});

test('le plafond d’essais tient même si le compteur est remis à zéro', async () => {
  const { tables } = setUp();
  await enroll(Date.now());
  const [device] = tables.MFADevice;
  device.last_used_at = new Date(Date.now() - 60 * MINUTE).toISOString();
  let refused = 0;
  for (let i = 0; i < 14; i += 1) {
    Object.assign(device, { failed_attempts: 0, locked_until: null });
    if ((await mfa('verify', { code: '000000' })).status === 429) refused += 1;
  }
  assert.equal(refused, 4);
});

test('une demande d’enrôlement oubliée ne remplace pas le code en place', async (t) => {
  const clock = stopClock(t, START);
  const { tables } = setUp();
  const { data: stolen } = await mfa('enroll_start');
  const [waiting] = tables.MFADevice.splice(0);
  await enroll(START);
  tables.MFADevice.push(waiting); // partie en même temps que celle du médecin
  assert.equal((await mfa('enroll_confirm', { code: code(stolen.secret, START) })).status, 410);
  assert.deepEqual(tables.MFADevice.map((d) => d.status), ['ACTIVE']);

  setUp();
  const { data: late } = await mfa('enroll_start');
  clock.setTime(START + 16 * MINUTE);
  assert.equal((await mfa('enroll_confirm', { code: code(late.secret, START + 16 * MINUTE) })).status, 410, 'expirée après un quart d’heure');
});

test('sans la clé du serveur, l’écran dit quoi ajouter au lieu d’une panne', async (t) => {
  const { secrets } = backend;
  t.after(() => { backend.secrets = secrets; });
  const { tables } = setUp();
  for (const MFA_ENCRYPTION_KEY of [undefined, 'trop-courte', 'z'.repeat(64)]) {
    backend.secrets = { ...secrets, MFA_ENCRYPTION_KEY };
    const { status, data } = await mfa('enroll_start');
    assert.deepEqual([status, data.code], [503, 'cle_absente']);
    assert.match(data.error, /MFA_ENCRYPTION_KEY/);
    assert.equal((await mfa('open')).data.open, true, 'sans code activé, le dossier s’ouvre quand même');
    assert.equal((await mfa('status')).data.ready, false);
  }
  assert.equal(tables.MFADevice?.length || 0, 0, 'aucune demande à moitié créée');
  backend.secrets = { ...secrets, MFA_ENCRYPTION_KEY: ` ${secrets.MFA_ENCRYPTION_KEY}\n` };
  assert.equal((await mfa('enroll_start')).status, 200, 'un espace recopié avec la clé ne gêne pas');
});

test('clé perdue alors que des codes sont activés : l’administrateur apprend qu’il faut remettre la même', async (t) => {
  const { secrets } = backend;
  t.after(() => { backend.secrets = secrets; });
  const { signIn } = setUp({}, SECRETARY);
  await enroll(Date.now());
  assert.deepEqual([(await mfa('status')).data.ready, 'key_lost' in (await mfa('status')).data], [true, false]);
  backend.secrets = { ...secrets, MFA_ENCRYPTION_KEY: '' };
  const { data: theirs } = await mfa('status');
  assert.deepEqual([theirs.ready, theirs.enrolled, theirs.key_lost], [false, true, undefined]);
  signIn(DOCTOR);
  assert.equal((await mfa('status')).data.key_lost, true);
});
