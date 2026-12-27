import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refused, setUp } from '../support/server.js';

/** Un baromètre se crée et se lit par l'administrateur du cabinet, ou par le médecin qui travaille seul. Personne d'autre. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const boss = person('boss', 'admin', OAK);
const doctor = person('doctor', 'editor', OAK);
const desk = person('desk', 'user', OAK);
const other = person('other', 'admin', { cabinet_id: 'elm', cabinet_membre: 'oui' });
const alone = person('alone', 'editor', { cabinet_id: '', cabinet_membre: '' });
const applicant = person('applicant', 'admin', { cabinet_id: 'oak', cabinet_membre: '' });
const report = (cabinet_id) => ({ cabinet_id, barometer: 'diabete', collecte: '2026-11-28', cree_le: '2026-11-28T09:00:00Z' });

test('seul l’administrateur du cabinet crée, lit et note l’envoi d’un baromètre', async () => {
  const { database, tables } = setUp({ User: [boss, doctor, desk, other, alone, applicant] }, boss);
  const as = (who) => database.entity('BarometerReport', who);
  const { id } = await as(boss).create(report('oak'));
  await as(boss).update(id, { envoye_le: '2026-11-29T09:00:00Z', envoye_par: 'boss' });
  assert.equal((await as(boss).filter({ cabinet_id: 'oak' })).length, 1);

  for (const who of [doctor, desk, other, alone, applicant]) {
    await refused(as(who).create(report('oak')));
    await refused(as(who).update(id, { envoye_le: '' }));
    await refused(as(who).delete(id));
    assert.deepEqual(await as(who).filter({ cabinet_id: 'oak' }), [], who.id);
  }
  assert.deepEqual([tables.BarometerReport.length, tables.BarometerReport[0].envoye_par], [1, 'boss']);
});

test('le médecin qui travaille seul crée les siens ; le secrétariat jamais', async () => {
  const { database } = setUp({ User: [alone, desk, doctor] }, alone);
  await database.entity('BarometerReport', alone).create(report('alone'));
  await refused(database.entity('BarometerReport', desk).create(report('desk')));
  assert.deepEqual(await database.entity('BarometerReport', doctor).filter({ cabinet_id: 'alone' }), []);
});
