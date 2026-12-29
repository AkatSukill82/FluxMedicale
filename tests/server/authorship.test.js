import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Qui a écrit une fiche ne change plus : ni pour la mettre au nom d'un autre, ni pour la faire disparaître. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const person = (id, role, number, fields) => ({ id, email: `${id}@test.be`, full_name: `Dr ${id}`, role, acces_dossiers: 'ouvert', ...(number && { numero_inami: `1-00000-0${number}-001` }), ...fields });
const anne = person('anne', 'editor', 1, OAK);
const ben = person('ben', 'editor', 2, OAK);
const boss = person('boss', 'admin', 3, OAK);
const desk = person('desk', 'user', 0, { ...OAK, fonction: 'secretaire' });
const far = person('far', 'admin', 4, ELM);
const solo = person('solo', 'editor', 5);
const PEOPLE = [anne, ben, boss, desk, far, solo];
const patient = { id: 'p', created_by_id: 'anne', created_by: anne.email, cabinet_id: 'oak', birthDate: '1980-02-03', name: [{ family: 'Test' }] };

function world(t, data) {
  stopClock(t, '2026-12-28T09:00:00Z');
  const app = setUp({ User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }], Patient: [patient], ...data }, anne);
  return {
    ...app, on: (who, entity) => app.database.entity(entity, app.tables.User.find(({ id }) => id === who.id)),
    as: (who, name, body) => { app.signIn(who); return call(name, body); },
  };
}
const invoice = (fields) => ({
  invoice_number: 'F1', patient_id: 'p', patient_name: 'Test', provider_id: 'x', cabinet_id: 'oak', medecin_id: 'anne', type: 'EATTEST', payment_method: 'CASH', status: 'NOT_SENT',
  invoice_date: '2026-12-28', total_amount: 3000, insurance_contribution: 2600, patient_contribution: 400, amount_paid: 3000, amount_due: 0, oa_name: 'Mutualité chrétienne', ...fields,
});

/** Champs qu'une règle de création compare à la personne connectée. */
function ownFields(rule, found = new Set()) {
  if (Array.isArray(rule)) rule.forEach((part) => ownFields(part, found));
  else if (rule && typeof rule === 'object') {
    for (const [key, value] of Object.entries(rule)) {
      if (key === '$or' || key === '$and') ownFields(value, found);
      else if (key.startsWith('data.') && /\{\{user\./.test(JSON.stringify(value))) found.add(key.slice(5));
    }
  }
  return found;
}

test('ce qu’une règle de création contrôle ne se change plus après coup, dans toutes les tables', () => {
  const { schemas } = setUp().database;
  const open = Object.values(schemas).filter(({ name }) => name !== 'User')
    .flatMap(({ name, rls, properties }) => [...ownFields(rls?.create)].filter((field) => !properties[field]?.rls?.update).map((field) => `${name}.${field}`));
  assert.deepEqual(open, [], 'verrouillez ces champs : "rls": { "update": { "user_condition": { "role": "systeme" } } }');
});

test('une consultation terminée ne s’efface pas, et garde son médecin', async (t) => {
  const { on, tables } = world(t);
  const made = await on(ben, 'Consultation').create({ patient_id: 'p', cabinet_id: 'oak', date_consultation: '2026-12-20T09:00:00Z', motif: 'Toux', diagnostic: 'Rhume', medecin_email: ben.email, statut: 'Completee' });
  await refused(on(ben, 'Consultation').update(made.id, { medecin_email: anne.email, statut: 'Verrouillee' }));
  await on(ben, 'Consultation').update(made.id, { medecin_email: ben.email, statut: 'Brouillon', motif: 'Toux sèche' });
  await refused(on(ben, 'Consultation').delete(made.id));
  assert.deepEqual(tables.Consultation.map(({ medecin_email, motif }) => [medecin_email, motif]), [[ben.email, 'Toux sèche']]);
});

test('un message interne reste au nom de son auteur, un baromètre dans son cabinet', async (t) => {
  const { on } = world(t);
  const message = await on(desk, 'ChatMessage').create({ cabinet_id: 'oak', channel: 'general', content: 'x', sender_email: desk.email, sender_name: 'Dr desk' });
  await refused(on(desk, 'ChatMessage').update(message.id, { sender_email: anne.email }));
  await refused(on(desk, 'ChatMessage').update(message.id, { sender_name: 'Dr anne' }));
  for (const [who, home] of [[solo, 'solo'], [far, 'elm']]) {
    const report = await on(who, 'BarometerReport').create({ cabinet_id: home, barometer: 'diabete', collecte: '2026-11-28', cree_le: '2026-11-28T09:00:00Z' });
    await refused(on(who, 'BarometerReport').update(report.id, { cabinet_id: 'oak' }));
    await on(who, 'BarometerReport').update(report.id, { envoye_par: 'x' });
  }
});

test('l’administrateur n’envoie rien au nom d’un médecin d’un autre cabinet', async (t) => {
  const { on, as, tables } = world(t);
  const forged = await on(far, 'Invoice').create(invoice({ cabinet_id: 'elm' }));
  const { data } = await as(far, 'secretariat', { action: 'send', invoice_ids: [forged.id] });
  assert.deepEqual([data.sent, data.refused.map(({ id }) => id)], [0, [forged.id]]);
  assert.match(data.refused[0].reason, /ne travaille pas dans votre cabinet/);
  assert.equal(tables.Invoice[0].medecin_inami, undefined);
  // Son propre médecin, lui, passe.
  const own = await on(boss, 'Invoice').create(invoice({ invoice_number: 'F2' }));
  assert.equal((await as(boss, 'secretariat', { action: 'send', invoice_ids: [own.id] })).data.sent, 1);
});

test('après le départ d’un médecin, ses vraies attestations partent encore', async (t) => {
  const left = { ...anne, cabinet_id: 'elm' };
  const { as } = world(t, {
    User: [left, ben, boss, desk, far, solo],
    Invoice: [invoice({ id: 'own', created_by_id: 'anne', created_by: anne.email }), invoice({ id: 'desk', invoice_number: 'F2' }), invoice({ id: 'other', invoice_number: 'F3', created_by_id: 'boss' })],
    AuditLog: [{ id: 'l', cabinet_id: 'oak', user_email: desk.email, action: 'SERVER_INVOICE_BY_SECRETARIAT', target_entity: 'Invoice', target_id: 'desk', timestamp: '2026-12-28T08:00:00Z' }],
  });
  const { data } = await as(boss, 'secretariat', { action: 'send', invoice_ids: ['own', 'desk', 'other'] });
  assert.deepEqual([data.sent, data.refused.map(({ id }) => id)], [2, ['other']]);
});

test('l’assistant est toujours cité, et n’efface plus une attestation envoyée', async (t) => {
  const { on, as, tables } = world(t);
  await as(anne, 'cabinet', { action: 'set_trainee', user_id: 'ben', on: true });
  const made = await on(ben, 'Invoice').create(invoice({ stagiaire_id: 'x' }));
  const draft = await on(ben, 'Invoice').create(invoice({ invoice_number: 'F2' }));
  await on(ben, 'Invoice').delete(draft.id);
  assert.equal((await as(anne, 'secretariat', { action: 'send', invoice_ids: [made.id] })).data.sent, 1);
  assert.equal(tables.Invoice[0].stagiaire_id, 'ben');
  await on(ben, 'Invoice').update(made.id, { status: 'NOT_SENT' });
  await refused(on(ben, 'Invoice').delete(made.id));
});
