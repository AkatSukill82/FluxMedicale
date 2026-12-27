import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { CODE } from '../support/booking.js';
import { call, DOCTOR, SECRETARY, setUp, stopClock } from '../support/server.js';

const FUNCTIONS = fs.readdirSync(new URL('../../base44/functions/', import.meta.url));
const PUBLIC = ['publicBooking', 'agendaFeed'];

test('sans session : 401 partout, sauf la réservation en ligne et le lien d’agenda', async () => {
  for (const name of FUNCTIONS.filter((f) => !PUBLIC.includes(f))) {
    setUp({}, null);
    assert.equal((await call(name, { action: 'x' })).status, 401, name);
  }
});

test('un appel sans contenu ne casse aucune fonction', async () => {
  for (const name of FUNCTIONS) {
    setUp();
    const { status, data } = await call(name);
    assert.ok(status < 500, `${name} : ${JSON.stringify(data)}`);
  }
});

test('le secrétariat ne prescrit pas et ne transmet rien', async () => {
  for (const name of ['recipE', 'myCareNetChapter4', 'googleCalendarSync', 'thinDataCollector']) {
    const { tables } = setUp({}, SECRETARY);
    assert.equal((await call(name, { action: 'status' })).status, 403, name);
    assert.ok(Object.entries(tables).every(([entity, rows]) => !rows.length || ['CabinetConfig', 'User', 'AccessSession'].includes(entity)), name);
  }
});

test('les services facultatifs sont éteints tant que le cabinet ne les allume pas', async () => {
  const services = [
    ['googleCalendarSync', { action: 'status' }, 409],
    ['thinDataCollector', { action: 'collect_daily_data' }, 409],
    ['publicBooking', { action: 'get_available_slots', data: { date: '2030-01-01', code: CODE } }, 503],
  ];
  for (const [name, body, expected] of services) {
    for (const CabinetConfig of [[], [{ id: 'cfg' }]]) {
      setUp({ CabinetConfig });
      assert.equal((await call(name, body)).status, expected, name);
    }
  }
});

test('chaque entité a une règle pour chaque opération', () => {
  const { schemas } = setUp().database;
  for (const { name, rls } of Object.values(schemas).filter((s) => s.name !== 'User')) {
    for (const operation of ['create', 'read', 'update', 'delete']) {
      const rule = rls?.[operation];
      assert.ok(rule && rule !== true && Object.keys(rule).length, `${name}.${operation} est ouvert à tous`);
    }
  }
});

test('l’assistant IA ne lit aucun dossier de patient', () => {
  const agent = JSON.parse(fs.readFileSync(new URL('../../base44/agents/assistant_medical.jsonc', import.meta.url), 'utf8'));
  for (const { entity_name: entity, allowed_operations: operations } of agent.tool_configs) {
    assert.deepEqual(operations, ['read']);
    assert.doesNotMatch(entity, /Patient|Consult|Prescri|RendezVous|Audit|Lab|Screening/);
  }
});

test('le journal refuse les fausses traces', async () => {
  const { tables } = setUp();
  for (const action of ['MFA_VERIFY_SUCCESS', 'SERVER_X', 'CABINET_ENTRY_ACCEPTED', 'PATIENT_ERASED', 'texte libre', '<b>', '', null]) {
    assert.equal((await call('auditLog', { action })).data.written, 0, String(action));
  }
  assert.equal(tables.AuditLog.length, 0);
  await call('auditLog', { action: 'EXPORT', user_email: 'autre@test.be', timestamp: '1999-01-01' });
  assert.equal(tables.AuditLog[0].user_email, DOCTOR.email);
  assert.doesNotMatch(tables.AuditLog[0].timestamp, /^1999/);
});

test('une liste exportée laisse une trace dans chaque dossier', async () => {
  const { tables } = setUp();
  const send = (patient_ids) => call('auditLog', { action: 'ANALYSIS_EXPORT_CSV', access_action: 'EXPORT', resource_type: 'Liste de patients', patient_ids });
  assert.equal((await send(['a', 'b', 'a', null])).data.written, 1);
  assert.equal(tables.AuditLog.length, 1);
  assert.deepEqual(tables.DataAccessLog.map((l) => [l.patient_id, l.action, l.user_email, l.resource_type]).sort(), [['a', 'EXPORT', DOCTOR.email, 'Liste de patients'], ['b', 'EXPORT', DOCTOR.email, 'Liste de patients']]);
  assert.equal((await send(Array.from({ length: 501 }, (_, i) => `p${i}`))).status, 400);
  assert.equal(tables.DataAccessLog.length, 2);
});

test('recherche d’un patient par numéro national', async () => {
  setUp({ Patient: [{ id: 'p', created_by_id: DOCTOR.id, identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: '85.07.30-033.28' }], address: [{ city: 'Namur' }] }] });
  const { data } = await call('patientLookup', { action: 'by_niss', niss: '85073003328' });
  assert.equal(data.total, 1);
  assert.deepEqual(data.matches[0].address, [{ city: 'Namur' }], 'sans elle, une carte eID remplaçait l’adresse du dossier');
  assert.equal((await call('patientLookup', { action: 'by_niss', niss: '85073003329' })).status, 400);
});

test('une erreur imprévue ne divulgue rien', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { database } = setUp();
  database.entitiesFor = () => new Proxy({}, { get: () => ({ filter: () => { throw new Error('SECRET interne'); } }) });
  const { status, data } = await call('recipE', { action: 'extend_validity', prescription_id: 'p' });
  assert.equal(status, 500);
  assert.doesNotMatch(JSON.stringify(data), /SECRET/);
});

test('statistiques : accord exigé, opposition respectée, rien compté deux fois', async (t) => {
  const clock = stopClock(t, '2026-12-23T16:00:00Z');
  const consent = { gdpr_consent: { research_consent: true } };
  const consultation = { id: 'c', created_by_id: DOCTOR.id, patient_id: 'p', medecin_email: DOCTOR.email, date_consultation: '2026-12-23T08:00:00.000Z', motif: 'toux' };
  const cases = [
    [consent, 1],
    [{ ...consent, processing_restricted: true }, 0],
    [{ ...consent, objections: [{ subject: 'Statistiques et recherche' }] }, 0],
    [{ ...consent, objections: [{ subject: 'Contact par e-mail' }] }, 1],
    [{ gdpr_consent: { has_consented: true, data_sharing_consent: true } }, 0],
  ];
  for (const [fields, expected] of cases) {
    setUp({ Patient: [{ id: 'p', created_by_id: DOCTOR.id, gender: 'male', birthDate: '1980-01-01', ...fields }], Consultation: [consultation] });
    assert.equal((await call('thinDataCollector', { action: 'collect_daily_data' })).data.count, expected, JSON.stringify(fields));
  }
  const { tables } = setUp({ Patient: [{ id: 'p', created_by_id: DOCTOR.id, gender: 'male', birthDate: '1980-01-01', ...consent }], Consultation: [consultation] });
  await call('thinDataCollector', { action: 'collect_daily_data' });
  clock.setTime('2026-12-23T17:00:00Z');
  assert.equal((await call('thinDataCollector', { action: 'collect_daily_data' })).data.count, 0);
  tables.Consultation.push({ ...consultation, id: 'd', date_consultation: '2026-12-23T16:30:00.000Z' });
  assert.equal((await call('thinDataCollector', { action: 'collect_daily_data' })).data.count, 1);
});
