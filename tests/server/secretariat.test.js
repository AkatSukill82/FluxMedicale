import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, refused, setUp, stopClock } from '../support/server.js';

/** Le secrétariat facture au nom du médecin qui l'autorise, et seulement pour lui. */
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...(role !== 'user' && { numero_inami: '10000000001' }), ...fields });
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const ELM = { cabinet_id: 'elm', cabinet_membre: 'oui' };
const anne = person('anne', 'editor', { ...OAK, iban: 'BE68', mes_macros: ['privé'], is_conventionne: true });
const ben = person('ben', 'editor', OAK);
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const desk2 = person('desk2', 'user', OAK);
const elmDoctor = person('elmDoctor', 'editor', ELM);
const elmDesk = person('elmDesk', 'user', ELM);
const PEOPLE = [anne, ben, boss, desk, desk2, elmDoctor, elmDesk];
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', ...fields });
const patient = (id, fields) => by(anne, id, {
  name: [{ use: 'official', family: 'Test', given: ['Patient'] }], birthDate: '1980-02-03', gender: 'female', mutuelle: 'Mutualité inventée',
  allergies: 'Pénicilline', bim: true, bim_note_le: '2026-11-01', cabinet_id: 'oak', ...fields,
});
const NOW = '2026-12-28T09:00:00Z';
const bill = (fields) => ({
  action: 'bill', doctor_id: 'anne', patient_id: 'p', ref: 'essai-1', type: 'EATTEST', payment_method: 'CARD',
  lines: [{ code: '101032', label: 'Consultation', price: 3000 }], ...fields,
});
const start = (t, data) => {
  stopClock(t, NOW);
  const app = setUp({
    User: PEOPLE, Cabinet: [{ id: 'oak', nom: 'Chêne' }, { id: 'elm', nom: 'Orme' }],
    Patient: [patient('p'), patient('closed', { cabinet_id: '', partage_medecin_id: 'anne' }), patient('far', { cabinet_id: 'elm' })], ...data,
  }, anne);
  const as = async (who, body) => { app.signIn(who); return call('secretariat', body); };
  const allow = (doctor, who, on = true) => as(doctor, { action: 'set_mandate', secretary_id: who.id, on });
  return { ...app, as, allow };
};

test('sans autorisation du médecin, le secrétariat ne facture rien et ne lit rien', async (t) => {
  const { as, database, tables } = start(t, {
    Invoice: [by(anne, 'old', { cabinet_id: 'oak', patient_id: 'p', status: 'NOT_SENT', type: 'EATTEST', total_amount: 3000, invoice_date: '2026-12-01' })],
    // L'ancien écran notait des permissions sans effet : elles n'en prennent pas aujourd'hui.
    MedecinSecretaireLiaison: [by(boss, 'l', { medecin_email: anne.email, secretaire_email: desk.email, permissions: ['facturation'], statut: 'active', ehealth_delegation_active: true })],
  });
  const attempts = [
    bill(), { action: 'invoices' }, { action: 'patient_status', patient_id: 'p' }, { action: 'note_status', patient_id: 'p', bim: false },
    { action: 'pay', invoice_id: 'old', method: 'CASH', amount: 3000, ref: 'r' }, { action: 'send', invoice_ids: ['old'] }, { action: 'cancel', invoice_id: 'old' },
  ];
  for (const attempt of attempts) assert.equal((await as(desk, attempt)).status, 403, attempt.action);
  assert.deepEqual((await as(desk, { action: 'doctors' })).data, { doctors: [] });
  for (const who of [desk, desk2]) {
    const invoices = database.entity('Invoice', who);
    assert.deepEqual(await invoices.list(), []);
    await refused(invoices.create({ patient_id: 'p', provider_id: anne.email, medecin_id: 'anne', cabinet_id: 'oak', type: 'PAPER', payment_method: 'CASH', invoice_date: '2026-12-28', total_amount: 1 }));
    await refused(invoices.update('old', { total_amount: 1 }));
  }
  assert.equal(tables.Invoice.length, 1);
  assert.equal(tables.Patient[0].bim, true);
});

test('seul le médecin donne son autorisation, à son propre secrétariat', async (t) => {
  const { as, allow, database, tables } = start(t);
  for (const who of [desk, elmDesk]) assert.equal((await allow(who, desk)).status, 403, 'le secrétariat ne se l’accorde pas');
  assert.equal((await allow(elmDoctor, desk)).status, 404, 'un autre cabinet');
  for (const target of [ben, elmDesk, boss]) assert.equal((await allow(anne, target)).status, 404, target.id);
  // L'administrateur autorise pour lui-même, jamais pour un autre médecin.
  assert.equal((await as(boss, { action: 'set_mandate', secretary_id: 'desk', on: true, doctor_id: 'anne', medecin_id: 'anne' })).status, 200);
  assert.deepEqual((await as(desk, { action: 'doctors' })).data.doctors.map(({ id }) => id), ['boss']);
  for (const who of PEOPLE) {
    assert.equal((await database.entity('BillingMandate', who).list().catch(() => [])).length, 0, `${who.id} lit`);
    await refused(database.entity('BillingMandate', who).create({ cabinet_id: 'oak', medecin_id: 'anne', secretaire_id: 'desk', statut: 'active', debut: NOW }));
  }
  await refused(database.updateSelf(desk, { facture_pour: ['anne'] }));
  await refused(database.entity('User', boss).update('desk', { facture_pour: ['anne'] }));

  const { data } = await as(anne, { action: 'mandates' });
  assert.deepEqual(data.people.map(({ id, since }) => [id, since]), [['desk', null], ['desk2', null]]);
  await allow(anne, desk);
  await allow(anne, desk);
  assert.equal(tables.BillingMandate.filter((m) => m.medecin_id === 'anne').length, 1, 'deux touches, une autorisation');
  assert.deepEqual(tables.User.find(({ id }) => id === 'desk').facture_pour.sort(), ['anne', 'boss']);
  const seen = (await as(desk, { action: 'doctors' })).data.doctors.find(({ id }) => id === 'anne');
  assert.equal(seen.iban, 'BE68');
  assert.equal(seen.mes_macros, undefined, 'rien d’autre du compte du médecin');
  assert.ok(tables.AuditLog.some(({ action, user_email }) => action === 'SERVER_BILLING_MANDATE_GIVEN' && user_email === anne.email));
  assert.ok(tables.Notification.some((n) => n.recipient_email === desk.email && /^Dr anne vous autorise/.test(n.message)));

  const noNumber = tables.User.find(({ id }) => id === 'ben');
  noNumber.numero_inami = '';
  assert.equal((await allow(ben, desk)).status, 409, 'sans numéro INAMI, rien à attester');
});

test('une attestation du secrétariat est celle du médecin : il la lit, son collègue non', async (t) => {
  const { as, allow, database, tables } = start(t);
  await allow(anne, desk);
  const { status, data } = await as(desk, bill({ paid: true }));
  assert.equal(status, 200);
  assert.deepEqual([data.invoice.status, data.invoice.amount_paid, data.invoice.medecin_nom], ['NOT_SENT', 3000, 'anne']);
  const [invoice] = tables.Invoice;
  assert.deepEqual(
    [invoice.provider_id, invoice.medecin_id, invoice.encode_par, invoice.cabinet_id, invoice.patient_name, invoice.oa_name, invoice.invoice_date, invoice.total_amount],
    [anne.email, 'anne', 'desk', 'oak', 'Patient Test', 'Mutualité inventée', '2026-12-28', 3000],
  );
  for (const name of ['Invoice', 'InvoiceLine', 'Payment']) {
    const readers = [];
    for (const who of PEOPLE) if ((await database.entity(name, who).list()).length) readers.push(who.id);
    assert.deepEqual(readers, ['anne', 'boss'], name);
  }
  await database.entity('Invoice', anne).update(invoice.id, { notes: 'corrigé' });
  await refused(database.entity('Invoice', ben).update(invoice.id, { notes: 'x' }));
  await refused(database.entity('Invoice', anne).update(invoice.id, { medecin_id: 'ben' }));
  assert.ok(tables.AuditLog.some(({ action, target_id }) => action === 'SERVER_INVOICE_BY_SECRETARIAT' && target_id === invoice.id));
  assert.ok(!JSON.stringify(tables.AuditLog).includes('Patient Test'), 'aucun nom dans le journal');
});

test('le serveur recalcule les montants et refuse ce qui ne tient pas', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  const line = (fields) => [{ code: '101032', label: 'Consultation', price: 3000, ...fields }];
  const wrong = [
    { lines: [] }, { lines: line({ price: -1 }) }, { lines: line({ price: 12.5 }) }, { lines: line({ price: '3000' }) }, { lines: line({ price: 1e12 }) }, { lines: line({ quantity: 0 }) },
    { lines: line({ code: { a: 1 } }) }, { lines: line({ label: '' }) }, { type: 'STANDARD' }, { payment_method: 'constructor' }, { ref: '' }, { ref: { $ne: null } },
    { type: 'EFACT', insurance_contribution: 3001 }, { type: 'EFACT', insurance_contribution: -5 }, { type: 'EFACT' },
  ];
  for (const fields of wrong) assert.equal((await as(desk, bill(fields))).status, 400, JSON.stringify(fields));
  for (const patient_id of ['closed', 'far', 'inconnu', { $ne: null }]) assert.equal((await as(desk, bill({ patient_id }))).status, 404, JSON.stringify(patient_id));
  for (const doctor_id of ['ben', 'elmDoctor', 'desk', undefined]) assert.equal((await as(desk, bill({ doctor_id }))).status, 403, String(doctor_id));
  assert.equal(tables.Invoice?.length || 0, 0);

  await as(desk, bill({ type: 'EFACT', insurance_contribution: 2600, lines: line({ quantity: 2 }), total_amount: 1, status: 'PAID', medecin_id: 'ben', invoice_date: '2020-01-01' }));
  const [invoice] = tables.Invoice;
  assert.deepEqual([invoice.total_amount, invoice.patient_contribution, invoice.status, invoice.medecin_id, invoice.invoice_date], [6000, 3400, 'PENDING', 'anne', '2026-12-28']);
});

test('une coupure ne crée ni deux attestations ni deux paiements', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  await as(desk, bill({}));
  await as(desk, bill({ lines: [{ code: '101076', label: 'Autre', price: 2000 }] }));
  assert.deepEqual([tables.Invoice.length, tables.Invoice[0].total_amount, tables.InvoiceLine.map((l) => l.amount)], [1, 2000, [2000]], 'la correction remplace');
  for (let i = 0; i < 3; i += 1) assert.equal((await as(desk, bill({ paid: true, lines: [{ code: '101076', label: 'Autre', price: 2000 }] }))).status, 200);
  assert.deepEqual([tables.Invoice.length, tables.Payment.length, tables.Invoice[0].amount_paid], [1, 1, 2000]);
});

test('noter un paiement : aussi sur une ancienne facture du médecin, jamais sur celle d’un autre', async (t) => {
  const invoice = (author, id, fields) => by(author, id, { cabinet_id: 'oak', patient_id: 'p', status: 'NOT_SENT', type: 'EATTEST', total_amount: 3000, amount_paid: 1000, invoice_date: '2026-12-01', ...fields });
  const { as, allow, tables, database } = start(t, {
    Invoice: [invoice(anne, 'hers'), invoice(ben, 'his'), invoice(anne, 'private', { cabinet_id: 'anne', patient_id: 'closed' }), invoice(anne, 'older', { invoice_date: '2024-01-01' })],
  });
  await allow(anne, desk);
  assert.deepEqual((await as(desk, { action: 'invoices' })).data.invoices.map(({ id }) => id), ['hers'], 'ni celles d’un collègue, ni celles d’un patient qui refuse le partage');
  assert.deepEqual((await as(desk, { action: 'invoices', patient_id: 'closed' })).data.invoices, []);
  const pay = (fields) => as(desk, { action: 'pay', invoice_id: 'hers', method: 'CASH', amount: 2000, ref: 'r1', ...fields });
  for (const invoice_id of ['his', 'private', 'inconnue']) assert.equal((await pay({ invoice_id })).status, 404, invoice_id);
  assert.equal((await pay({ amount: 5 })).status, 409);
  assert.equal((await pay({ method: 'toString' })).status, 400);
  for (let i = 0; i < 2; i += 1) assert.equal((await pay()).data.invoice.amount_paid, 3000);
  assert.equal((await pay({ ref: 'r2', amount: 0 })).data.invoice.amount_paid, 3000, 'rien à payer, rien de noté');
  assert.deepEqual(tables.Payment.map((p) => [p.amount, p.medecin_id, p.encode_par]), [[2000, 'anne', 'desk']]);
  assert.equal((await database.entity('Payment', anne).list()).length, 1);
});

test('un envoi par médecin : chaque attestation part au nom de son médecin', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  await allow(ben, desk);
  await allow(ben, desk2);
  const efact = (ref, doctor_id) => as(desk, bill({ ref, doctor_id, type: 'EFACT', insurance_contribution: 2600 }));
  await efact('a', 'anne');
  await efact('b', 'ben');
  await as(desk, bill({ ref: 'c' }));
  const ids = tables.Invoice.map(({ id }) => id);
  assert.deepEqual((await as(desk2, { action: 'send', invoice_ids: ids })).data, { sent: 1, batches: 1 }, 'desk2 n’envoie que pour Ben');
  assert.deepEqual((await as(desk, { action: 'send', invoice_ids: ids })).data, { sent: 1, batches: 1 });
  assert.deepEqual(tables.InvoiceBatch.map((b) => [b.medecin_id, b.encode_par, b.status, b.invoice_count].join()).sort(), ['anne,desk,SENT,1', 'ben,desk2,SENT,1']);
  assert.deepEqual(tables.Invoice.map(({ creation_ref: ref, status }) => `${ref} ${status}`).sort(), ['a SENT', 'b SENT', 'c NOT_SENT']);
});

test('annuler : ses propres attestations, le jour même, et le paiement avec', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  await allow(anne, desk2);
  await as(desk, bill({ paid: true }));
  const { id } = tables.Invoice[0];
  assert.equal((await as(desk2, { action: 'cancel', invoice_id: id })).status, 404, 'pas celle d’une autre personne');
  tables.Invoice[0].invoice_date = '2026-12-27';
  assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).status, 409, 'pas celle d’hier');
  tables.Invoice[0].invoice_date = '2026-12-28';
  tables.Payment.push(by(anne, 'hers', { invoice_id: id, amount: 1 }));
  assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).status, 409, 'pas un paiement noté par le médecin');
  tables.Payment.pop();
  assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).data.invoice.status, 'CANCELLED');
  assert.deepEqual([tables.Invoice.length, tables.Payment.length], [1, 0], 'l’attestation reste, annulée');
});

test('un retrait ou un départ coupe aussitôt, dans les deux sens', async (t) => {
  const { as, allow, signIn, tables } = start(t);
  const deskAccount = () => tables.User.find(({ id }) => id === 'desk');
  await allow(anne, desk);
  await allow(anne, desk, false);
  assert.equal((await as(desk, bill())).status, 403);
  assert.deepEqual(deskAccount().facture_pour, []);

  const team = async (...user_ids) => { signIn(boss); return call('cabinet', { action: 'set_members', cabinet_id: 'oak', user_ids, patients_informed: true }); };
  await allow(anne, desk);
  await allow(ben, desk);
  assert.equal((await team('ben', 'boss', 'desk', 'desk2')).status, 200, 'Anne part');
  assert.deepEqual(deskAccount().facture_pour, ['ben']);
  assert.equal((await as(desk, bill())).status, 403);
  assert.equal((await team('ben', 'boss', 'desk2')).status, 200, 'le secrétariat part');
  assert.deepEqual(deskAccount().facture_pour, []);
  assert.equal((await as(desk, bill({ doctor_id: 'ben' }))).status, 403);
  await team('anne', 'ben', 'boss', 'desk', 'desk2');
  assert.deepEqual((await as(desk, { action: 'doctors' })).data.doctors, [], 'un retour ne ressuscite pas l’autorisation');
  assert.ok(tables.BillingMandate.every((m) => m.statut === 'retiree' && m.fin && m.retire_par));
});

test('le prix demande le statut BIM et DMG, rien du dossier médical', async (t) => {
  const { as, allow, tables } = start(t, { DMG: [by(anne, 'd', { patient_id: 'p', cabinet_id: 'oak', statut: 'ACTIF', conditions_dmg: 'x', medecin_dmg_nihii: '1' })] });
  await allow(anne, desk);
  const { data } = await as(desk, { action: 'patient_status', patient_id: 'p' });
  assert.deepEqual(data, { noted: { bim: true, bim_note_le: '2026-11-01' }, dmgs: [{ statut: 'ACTIF', medecin_dmg_nihii: '1' }] });
  assert.equal((await as(desk, { action: 'patient_status', patient_id: 'closed' })).status, 404);
  await as(desk, { action: 'note_status', patient_id: 'p', bim: false, allergies: 'aucune', dmg_au_cabinet: 'oui' });
  assert.deepEqual([tables.Patient[0].bim, tables.Patient[0].bim_note_le, tables.Patient[0].allergies, tables.Patient[0].dmg_au_cabinet], [false, '2026-12-28', 'Pénicilline', undefined]);
});

test('le secrétariat transmet une demande d’ordonnance, sans pouvoir la lire ni l’accepter', async (t) => {
  const { as, database, tables } = start(t);
  const ask = (fields) => as(desk, { action: 'ask_renewal', patient_id: 'p', doctor_id: 'ben', text: 'Bisoprolol 2,5 mg', ref: 'r', ...fields });
  for (const doctor_id of ['desk2', 'elmDoctor', 'inconnu']) assert.equal((await ask({ doctor_id })).status, 400, doctor_id);
  for (const patient_id of ['closed', 'far']) assert.equal((await ask({ patient_id })).status, 404, patient_id);
  assert.equal((await ask({ text: ' ' })).status, 400);
  await ask({ status: 'APPROVED' });
  await ask({});
  const [request, ...others] = tables.PrescriptionRenewalRequest;
  assert.equal(others.length, 0, 'une seule demande');
  assert.deepEqual([request.status, request.medecin_email, request.cabinet_id, request.requested_by], ['PENDING', ben.email, 'oak', 'desk (secrétariat)']);
  assert.deepEqual(await database.entity('PrescriptionRenewalRequest', desk).list(), []);
  await refused(database.entity('PrescriptionRenewalRequest', desk).update(request.id, { status: 'APPROVED' }));
  for (const doctor of [ben, anne]) assert.equal((await database.entity('PrescriptionRenewalRequest', doctor).list()).length, 1, doctor.id);
  assert.deepEqual(tables.Notification.map((n) => n.recipient_email), [ben.email]);
  assert.equal((await as(anne, { action: 'ask_renewal', patient_id: 'p', doctor_id: 'ben', text: 'x', ref: 'z' })).status, 403, 'un médecin prescrit lui-même');
});

test('un médecin n’écrit pas une facture au nom d’un collègue', async (t) => {
  const { database } = start(t);
  const values = { patient_id: 'p', provider_id: anne.email, cabinet_id: 'oak', type: 'PAPER', payment_method: 'CASH', invoice_date: '2026-12-28', total_amount: 1 };
  await refused(database.entity('Invoice', ben).create({ ...values, medecin_id: 'anne' }));
  await refused(database.entity('Payment', ben).create({ cabinet_id: 'oak', medecin_id: 'anne', amount: 1, payment_method: 'CASH', payment_date: '2026-12-28' }));
  await database.entity('Invoice', ben).create({ ...values, medecin_id: 'ben' });
});
