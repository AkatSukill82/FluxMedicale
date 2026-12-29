import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PATIENT_ENTITIES } from '../../src/lib/practice.js';
import { allows } from '../support/rules.js';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** L'infirmière lit le dossier partagé et note ses soins ; un acte prescrit s'appuie toujours sur un médecin. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, acces_dossiers: 'ouvert', ...fields });
const NURSE = { fonction: 'infirmier' };
const anne = person('anne', 'editor', OAK);
const ben = person('ben', 'editor', OAK);
const nora = person('nora', 'user', { ...OAK, ...NURSE });
const nils = person('nils', 'user', { ...OAK, ...NURSE });
const desk = person('desk', 'user', OAK);
const elmNurse = person('elmNurse', 'user', { ...ELM, ...NURSE });
const loneNurse = person('loneNurse', 'user', NURSE);
const elmDoctor = person('elmDoctor', 'editor', ELM);
const PEOPLE = [anne, ben, nora, nils, desk, elmNurse, loneNurse, elmDoctor];
const patient = (id, fields) => ({ id, created_by_id: 'anne', created_by: anne.email, cabinet_id: 'oak', name: [{ family: 'Test', given: ['Patient'] }], allergies: 'Latex', antecedents_medicaux: 'Diabète', ...fields });
const NOW = '2026-12-28T09:00:00Z';
const TODAY = '2026-12-28';
const start = (t, tables = {}) => {
  stopClock(t, NOW);
  const app = setUp({ User: PEOPLE, Patient: [patient('p'), patient('closed', { cabinet_id: '', partage_medecin_id: 'anne' }), patient('far', { cabinet_id: 'elm' })], ...tables }, nora);
  const as = async (who, body) => { app.signIn(who); return call('nursing', body); };
  return { ...app, as };
};
const order = (fields) => ({ action: 'order', patient_id: 'p', ref: 'demande-1', acte: 'injection', precisions: 'Vitamine B12, 1 mg IM', le: TODAY, tous_les: 0, ...fields });
const care = (fields) => ({ action: 'save_care', patient_id: 'p', ref: 'soin-1', at: '2026-12-28T08:45:00.000Z', lieu: 'cabinet', actes: ['parametres'], observations: '', ...fields });

test('le médecin demande un soin, l’équipe infirmière est prévenue, le soin fait avance la demande', async (t) => {
  const { as, tables, database } = start(t);
  const { status, data } = await as(anne, order({ tous_les: 7, jusqu_au: '2027-01-05' }));
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal((await as(anne, order({ tous_les: 7, jusqu_au: '2027-01-05' }))).data.id, data.id, 'une seule demande');
  assert.deepEqual(tables.Notification.map(({ recipient_email }) => recipient_email).sort(), [nils.email, nora.email]);
  assert.ok(!/B12/.test(JSON.stringify([tables.Notification, tables.AuditLog])), 'le soin demandé ne sort pas du dossier');

  const readers = [];
  for (const who of PEOPLE) if ((await database.entity('NursingOrder', who).list()).length) readers.push(who.id);
  assert.deepEqual(readers.sort(), ['anne', 'ben', 'nils', 'nora']);

  const done = await as(nora, care({ actes: ['injection'], order_ids: [data.id] }));
  assert.equal(done.status, 200, JSON.stringify(done.data));
  await as(nora, care({ actes: ['injection'], order_ids: [data.id] }));
  assert.equal(tables.NursingCare.length, 1);
  assert.deepEqual([tables.NursingOrder[0].statut, tables.NursingOrder[0].prochain_le], ['active', '2027-01-04'], 'une semaine plus tard, une seule fois');
  const [row] = tables.NursingCare;
  assert.deepEqual([row.infirmier_nom, row.medecin_nom, row.base, row.fait_le, row.cabinet_id], ['nora', 'anne', 'demande', '2026-12-28T08:45:00.000Z', 'oak']);
  assert.ok(tables.DataAccessLog.some((log) => log.user_email === nora.email && log.patient_id === 'p' && log.action === 'CREATE'));

  await as(nils, care({ ref: 'soin-2', actes: ['injection'], order_ids: [data.id] }));
  assert.equal(tables.NursingOrder[0].statut, 'active');
  assert.equal((await as(anne, { action: 'stop_order', order_id: data.id })).status, 200);
  assert.equal(tables.NursingOrder[0].statut, 'arretee');
  assert.equal((await as(nora, care({ ref: 'soin-3', actes: ['injection'], order_ids: [data.id] }))).status, 409, 'arrêtée entre-temps');
});

test('un acte prescrit sans demande écrite : le médecin nommé confirme, ou dit non', async (t) => {
  const { as, tables } = start(t);
  assert.equal((await as(nora, care({ actes: ['sang'] }))).status, 400, 'sans médecin');
  assert.equal((await as(nora, care({ actes: ['sang'], base: 'procedure' }))).status, 400, 'une procédure ne suffit que pour vacciner');
  assert.equal((await as(nora, care({ actes: ['sang'], base: 'orale', doctor_id: 'elmDoctor' }))).status, 400);
  assert.equal(tables.NursingCare?.length || 0, 0);
  assert.equal((await as(nora, care({ actes: ['sang', 'parametres'], base: 'orale', doctor_id: 'ben', observations: 'Tube EDTA' }))).status, 200);
  const [asked] = tables.NursingOrder;
  assert.deepEqual([asked.forme, asked.acte, asked.statut, asked.medecin_id, asked.confirme_le || ''], ['orale', 'sang', 'faite', 'ben', '']);
  assert.deepEqual(tables.Notification.map(({ recipient_email, title }) => [recipient_email, title]), [[ben.email, 'Soin à confirmer']]);
  assert.equal((await as(anne, { action: 'confirm_order', order_id: asked.id, accept: true })).status, 404, 'pas à sa place');
  assert.equal((await as(ben, { action: 'confirm_order', order_id: asked.id, accept: true })).status, 200);
  assert.ok(tables.NursingOrder[0].confirme_le);

  await as(nora, care({ ref: 'soin-2', actes: ['ecg'], base: 'orale', doctor_id: 'ben' }));
  const denied = tables.NursingOrder.find(({ acte }) => acte === 'ecg');
  await as(ben, { action: 'confirm_order', order_id: denied.id, accept: false });
  assert.equal(tables.NursingOrder.find(({ id }) => id === denied.id).statut, 'arretee');
  assert.equal(tables.Notification[0].recipient_email, nora.email, 'elle apprend que ce n’est pas confirmé');

  assert.equal((await as(nora, care({ ref: 'soin-3', actes: ['vaccin'], base: 'procedure', observations: 'Vaccin : Grippe' }))).status, 200);
  assert.equal(tables.NursingCare[0].base, 'procedure');
});

test('corriger le jour même, signaler au médecin, retirer avec une raison', async (t) => {
  const { as, tables } = start(t);
  const { data } = await as(anne, order({ acte: 'fils', precisions: '' }));
  await as(nora, care({ actes: ['plaie', 'fils'], order_ids: [data.id], a_voir: true, plaie: { endroit: 'Tibia', longueur_mm: 30, largeur_mm: -4, autre: 'x' } }));
  const [row] = tables.NursingCare;
  assert.deepEqual(row.plaie, { endroit: 'Tibia', longueur_mm: 30 });
  assert.deepEqual([row.a_voir, row.medecin_id, tables.NursingOrder[0].statut], [true, 'anne', 'faite']);
  assert.equal((await as(anne, { action: 'seen', care_id: row.id })).status, 200);
  assert.equal(tables.NursingCare[0].vu_par, 'anne');

  const fix = care({ care_id: row.id, observations: 'Berges propres' });
  assert.equal((await as(nils, fix)).status, 404, 'seulement les siens');
  assert.equal((await as(nora, fix)).status, 200);
  assert.equal(tables.NursingCare[0].observations, 'Berges propres');
  assert.equal(tables.NursingCare[0].vu_par, '', 'le médecin n’a pas lu ce texte-là');
  tables.NursingCare[0].created_date = '2026-12-27T08:00:00.000Z';
  assert.equal((await as(nora, fix)).status, 409, 'le lendemain, elle ne se corrige plus');

  assert.equal((await as(nora, { action: 'remove_care', care_id: row.id, reason: ' ' })).status, 400);
  assert.equal((await as(nils, { action: 'remove_care', care_id: row.id, reason: 'x' })).status, 404);
  assert.equal((await as(nora, { action: 'remove_care', care_id: row.id, reason: 'Mauvais patient' })).status, 200);
  assert.equal(tables.NursingCare.length, 1, 'conservé');
  assert.match(tables.NursingCare[0].retire_motif, /Mauvais patient/);
  assert.equal(tables.NursingOrder[0].statut, 'active', 'la demande attend à nouveau');
});

test('qui peut demander et noter, et chez quel patient', async (t) => {
  const { as, tables } = start(t);
  for (const who of [desk, loneNurse]) assert.equal((await as(who, care())).status, 403, who.id);
  assert.equal((await as(anne, care())).status, 403, 'un médecin note dans sa consultation');
  assert.equal((await as(nora, order())).status, 403);
  assert.equal((await as(elmNurse, care())).status, 404);
  for (const id of ['closed', 'far']) {
    assert.equal((await as(nora, care({ patient_id: id }))).status, 404, id);
    assert.equal((await as(anne, order({ patient_id: id }))).status, 404, id);
  }
  assert.equal((await as(elmDoctor, order({ patient_id: 'far', ref: 'x' }))).status, 200);
  const elsewhere = tables.NursingOrder[0].id;
  assert.equal((await as(anne, { action: 'stop_order', order_id: elsewhere })).status, 404);
  for (const wrong of [{ acte: 'chirurgie' }, { precisions: '' }, { le: '2026-12-27' }, { tous_les: 7 }, { tous_les: 7, jusqu_au: '2029-01-01' }, { tous_les: 1.5 }]) {
    assert.equal((await as(anne, order(wrong))).status, 400, JSON.stringify(wrong));
  }
  for (const wrong of [{ at: '2026-12-28T12:00:00Z' }, { at: '2026-12-10T12:00:00Z' }, { actes: [] }, { actes: ['autre'] }, { actes: ['inconnu'] }]) {
    assert.equal((await as(nora, care(wrong))).status, 400, JSON.stringify(wrong));
  }
  const alone = setUp({ User: [anne, desk], Patient: [patient('p')] }, anne);
  assert.equal((await call('nursing', order())).status, 409, 'aucune infirmière dans ce cabinet');
  assert.equal(alone.tables.NursingOrder?.length || 0, 0);
});

test('l’infirmière lit le dossier partagé de son cabinet, sans écrire ce qui revient au médecin', async (t) => {
  const { database } = start(t);
  const { schemas } = database;
  const record = { id: 'r', patient_id: 'p', created_by: anne.email, created_by_id: 'anne', cabinet_id: 'oak', statut: 'Completee', medecin_email: anne.email };
  const HIDDEN = ['PatientChat', 'PatientChatMessage', 'Chapter4Request', 'ConsultationNote', 'ClinicalNote', 'PatientMessage'];
  for (const name of ['Allergy', 'MedicalHistory', 'Vaccination', 'VitalSigns', 'LabResult', 'Prescription', 'Consultation', 'PatientDocument', 'NursingCare', 'NursingOrder', 'DMG']) {
    const { read } = schemas[name].rls;
    assert.ok(allows(read, record, nora), `${name} se lit`);
    for (const who of [elmNurse, loneNurse, desk]) assert.ok(!allows(read, record, who), `${name} : pas ${who.id}`);
    assert.ok(!allows(read, { ...record, cabinet_id: '' }, nora), `${name} : pas sans partage`);
  }
  assert.ok(!allows(schemas.Consultation.rls.read, { ...record, statut: 'Brouillon' }, nora), 'un brouillon n’est qu’à son médecin');
  for (const name of HIDDEN.filter((each) => schemas[each])) assert.ok(!allows(schemas[name].rls.read, record, nora), `${name} reste au médecin`);
  const mine = { ...record, created_by: nora.email, created_by_id: 'nora' };
  const writable = PATIENT_ENTITIES.filter((name) => schemas[name]?.rls?.create !== undefined && allows(schemas[name].rls.create, mine, nora)).sort();
  assert.deepEqual(writable, ['Allergy', 'FollowUpTask', 'GrowthMeasurement', 'Screening', 'Vaccination', 'VitalSigns']);
  for (const name of ['Consultation', 'Prescription', 'NursingCare', 'NursingOrder', 'Allergy']) assert.ok(!allows(schemas[name].rls.update, record, nora), `${name} ne se change pas`);

  const [seen] = await database.entity('Patient', nora).filter({ id: 'p' });
  assert.deepEqual([seen.allergies, seen.antecedents_medicaux], ['Latex', 'Diabète']);
  const [office] = await database.entity('Patient', desk).filter({ id: 'p' });
  assert.deepEqual([office.allergies, office.antecedents_medicaux], [undefined, undefined]);
  assert.deepEqual((await database.entity('Patient', nora).list()).map(({ id }) => id), ['p']);
  await refused(database.entity('User', nora).update('nora', { fonction: '' }));
});
