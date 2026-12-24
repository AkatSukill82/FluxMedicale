import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { call, setUp, stopClock } from '../support/server.js';

const MINUTE = 60_000;
const START = Date.parse('2026-12-23T10:00:00Z');

/** Code à six chiffres d'une application d'authentification (RFC 6238). */
function code(secret, at = Date.now()) {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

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
