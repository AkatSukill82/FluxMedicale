import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as server from '../../base44/shared/practice.ts';
import { canCorrect, isMember, OFFICE_ENTITIES, PATIENT_ENTITIES, practiceStamp, sharePracticeRecords, TEAM_ENTITIES } from '../../src/lib/practice.js';

const member = { id: 'tom', cabinet_id: 'oak', cabinet_membre: 'oui' };

test('le navigateur et le serveur partagent les mêmes fiches', () => {
  assert.deepEqual([...PATIENT_ENTITIES].sort(), [...server.PATIENT_ENTITIES].sort());
  assert.deepEqual([...TEAM_ENTITIES].sort(), [...server.TEAM_ENTITIES].sort());
  assert.deepEqual([...OFFICE_ENTITIES].sort(), [...server.OFFICE_ENTITIES].sort());
});

test('toute entité liée à un patient est partagée, ou écartée volontairement', () => {
  // Messages, notes personnelles et journaux restent à leur auteur.
  const directory = new URL('../../base44/entities/', import.meta.url);
  const unshared = readdirSync(directory).map((file) => JSON.parse(readFileSync(new URL(file, directory), 'utf8')))
    .filter((schema) => schema.properties?.patient_id && ![...PATIENT_ENTITIES, ...TEAM_ENTITIES, ...OFFICE_ENTITIES].includes(schema.name))
    .filter((schema) => /cabinet_id/.test(JSON.stringify(schema.rls || {})));
  assert.deepEqual(unshared.map((schema) => schema.name), ['DataAccessLog'], 'le registre des accès s’écrit sur le serveur');
});

test('tout ce qui est partagé se trouve aussi dans l’export du patient et dans la sauvegarde', () => {
  const source = (path) => readFileSync(new URL(`../../src/components/${path}`, import.meta.url), 'utf8');
  const patientExport = source('gdpr/patientExport.js');
  const backup = source('backup/AutoBackupService.jsx').split('BACKUP_ENTITIES = [')[1].split(']')[0];
  assert.deepEqual([...PATIENT_ENTITIES, 'RendezVous'].filter((name) => !patientExport.includes(`entity: '${name}'`)), [], 'export');
  assert.deepEqual([...PATIENT_ENTITIES, 'RendezVous'].filter((name) => !backup.includes(`'${name}'`)), [], 'sauvegarde');
});

test('cabinet d’une nouvelle fiche', () => {
  assert.equal(isMember({ id: 'x', cabinet_id: 'oak' }), false, 'un identifiant seul ne suffit pas');
  assert.deepEqual(practiceStamp(member, { cabinet_id: 'oak' }), { cabinet_id: 'oak' });
  assert.deepEqual(practiceStamp(member, null), { cabinet_id: 'oak' });
  assert.deepEqual(practiceStamp(member, { cabinet_id: '', created_by_id: 'ann' }), { cabinet_id: '' }, 'le refus du patient l’emporte');
  assert.deepEqual(practiceStamp(member, { cabinet_id: '', created_by_id: 'ann', partage_medecin_id: 'tom' }), { cabinet_id: 'tom' }, 'la fiche reste au médecin qui garde le dossier');
  assert.deepEqual(practiceStamp({ id: 'root', role: 'admin', cabinet_id: 'oak', cabinet_membre: 'oui' }, { cabinet_id: 'elm' }), { cabinet_id: '' }, 'l’administrateur non plus');
  assert.deepEqual(practiceStamp(member, { cabinet_id: 'elsewhere' }), { cabinet_id: '' }, 'jamais vers un autre cabinet');
  assert.deepEqual(practiceStamp({ id: 'solo' }, {}), { cabinet_id: 'solo' });
});

test('chaque création reçoit le cabinet, et un changement de partage compte aussitôt', async () => {
  const created = [];
  let sharing = 'oak';
  const entity = { create: async (r) => { created.push(r); return r; }, bulkCreate: async (rs) => { created.push(...rs); return rs; } };
  const client = sharePracticeRecords({
    auth: { me: async () => member },
    entities: { LabResult: entity, Invoice: entity, Patient: { ...entity, filter: async () => [{ id: 'p', cabinet_id: sharing }] } },
  });
  await client.entities.LabResult.create({ patient_id: 'p' });
  sharing = '';
  client.forgetPatientSharing('p');
  await client.entities.LabResult.bulkCreate([{ patient_id: 'p' }]);
  await client.entities.Patient.create({ gender: 'female' });
  await client.entities.Invoice.create({ patient_id: 'p' });
  assert.deepEqual(created.map((r) => r.cabinet_id), ['oak', '', 'oak', ''], 'la facture suit aussi le refus du patient');
});

test('cent fiches créées ensemble ne lisent le patient qu’une fois, et une lecture ratée se retente', async () => {
  let reads = 0;
  let broken = false;
  const client = sharePracticeRecords({
    auth: { me: async () => member },
    entities: {
      LabResult: { bulkCreate: async (records) => records },
      Patient: { filter: async () => { reads += 1; if (broken) throw new Error('hors ligne'); return [{ id: 'p', cabinet_id: 'oak' }]; } },
    },
  });
  const records = Array.from({ length: 100 }, () => ({ patient_id: 'p' }));
  broken = true;
  await assert.rejects(client.entities.LabResult.bulkCreate(records), /hors ligne/);
  broken = false;
  reads = 0;
  const created = await client.entities.LabResult.bulkCreate(records);
  assert.equal(reads, 1);
  assert.ok(created.every((r) => r.cabinet_id === 'oak'));
});

test('une consultation se corrige par son auteur, tant qu’il suit le dossier', () => {
  const mine = { created_by_id: 'ann', created_by: 'ann@test.be', cabinet_id: 'oak' };
  const ann = { id: 'ann', email: 'ann@test.be', cabinet_id: 'oak', cabinet_membre: 'oui' };
  assert.equal(canCorrect(ann, mine), true);
  assert.equal(canCorrect({ ...ann, id: 'tom', email: 'tom@test.be' }, mine), false, 'collègue');
  assert.equal(canCorrect({ ...ann, cabinet_id: '', cabinet_membre: '' }, mine), false, 'médecin parti');
  assert.equal(canCorrect({ id: 'ann', email: 'ann@test.be' }, { ...mine, cabinet_id: undefined }), true, 'ancienne fiche');
  assert.equal(canCorrect(null, mine), false);
});

test('une fiche médicale enregistrée ne change jamais de patient, un rendez-vous oui', async () => {
  const sent = [];
  const entity = { update: async (id, values) => sent.push(values) };
  const client = sharePracticeRecords({ auth: { me: async () => ({}) }, entities: { Sumehr: entity, RendezVous: entity } });
  await client.entities.Sumehr.update('s', { patient_id: 'autre', status: 'final' });
  await client.entities.RendezVous.update('r', { patient_id: 'autre' });
  assert.deepEqual(sent, [{ status: 'final' }, { patient_id: 'autre' }]);
});
