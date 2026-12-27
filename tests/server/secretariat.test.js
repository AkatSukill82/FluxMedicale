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
/** Tarif officiel de 101032 ce jour-là : 23,50 €, dont 22,00 € pour un patient BIM. */
const FEE = 2350;
const SHARE = 2200;
const bill = (fields) => ({
  action: 'bill', doctor_id: 'anne', patient_id: 'p', ref: 'essai-1', type: 'EATTEST', payment_method: 'CARD',
  lines: [{ code: '101032', label: 'Consultation', price: FEE }], ...fields,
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
  assert.deepEqual((await as(desk, { action: 'doctors' })).data, { doctors: [], others: ['anne', 'ben', 'boss'].map((id) => ({ id, full_name: id })) }, 'le nom des médecins du cabinet, rien de plus');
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
  assert.deepEqual([data.invoice.status, data.invoice.amount_paid, data.invoice.medecin_nom], ['NOT_SENT', FEE, 'anne']);
  const [invoice] = tables.Invoice;
  assert.deepEqual(
    [invoice.provider_id, invoice.medecin_id, invoice.encode_par, invoice.cabinet_id, invoice.patient_name, invoice.oa_name, invoice.invoice_date, invoice.total_amount],
    [anne.email, 'anne', 'desk', 'oak', 'Patient Test', 'Mutualité inventée', '2026-12-28', FEE],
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
  const { as, allow, tables } = start(t, { MemoCode: [by(boss, 'memo', { code: 'DOSSIER', label: 'Frais de dossier', amount: 500, is_active: true }), by(boss, 'old', { code: 'ANCIEN', label: 'x', amount: 500, is_active: false })] });
  await allow(anne, desk);
  const line = (fields) => [{ code: '101032', label: 'Consultation', price: FEE, ...fields }];
  const wrong = [
    { lines: [] }, { lines: line({ price: -1 }) }, { lines: line({ price: 12.5 }) }, { lines: line({ price: '3000' }) }, { lines: line({ price: 1e12 }) }, { lines: line({ quantity: 0 }) },
    { lines: line({ code: { a: 1 } }) }, { lines: line({ label: '' }) }, { type: 'STANDARD' }, { payment_method: 'constructor' }, { ref: '' }, { ref: { $ne: null } },
    { type: 'EFACT', insurance_contribution: FEE + 1 }, { type: 'EFACT', insurance_contribution: -5 }, { type: 'EFACT' },
    // Un frais fixe existe dans la liste, et la mutuelle ne le paie pas.
    { lines: line({ code: 'INVENTE' }) }, { lines: line({ code: 'ANCIEN' }) }, { type: 'EFACT', insurance_contribution: 100, lines: line({ code: 'DOSSIER' }) },
  ];
  for (const fields of wrong) assert.equal((await as(desk, bill(fields))).status, 400, JSON.stringify(fields));
  for (const patient_id of ['closed', 'far', 'inconnu', { $ne: null }]) assert.equal((await as(desk, bill({ patient_id }))).status, 404, JSON.stringify(patient_id));
  for (const doctor_id of ['ben', 'elmDoctor', 'desk', undefined]) assert.equal((await as(desk, bill({ doctor_id }))).status, 403, String(doctor_id));
  assert.equal(tables.Invoice?.length || 0, 0);

  await as(desk, bill({ type: 'EFACT', insurance_contribution: 2 * SHARE, lines: line({ quantity: 2 }), total_amount: 1, status: 'PAID', medecin_id: 'ben', invoice_date: '2020-01-01' }));
  const [invoice] = tables.Invoice;
  assert.deepEqual([invoice.total_amount, invoice.patient_contribution, invoice.status, invoice.medecin_id, invoice.invoice_date], [2 * FEE, 2 * (FEE - SHARE), 'PENDING', 'anne', '2026-12-28']);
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

test('une référence déjà utilisée ne réécrit pas l’attestation d’un autre médecin, d’un autre patient ou d’un autre moment', async (t) => {
  const { as, allow, tables } = start(t, { Patient: [patient('p'), patient('q')] });
  await allow(anne, desk);
  await allow(ben, desk);
  await as(desk, bill());
  const before = JSON.stringify(tables.Invoice);
  for (const fields of [{ doctor_id: 'ben' }, { patient_id: 'q' }]) assert.equal((await as(desk, bill({ ...fields, paid: true }))).status, 409, JSON.stringify(fields));
  await allow(anne, desk, false);
  assert.equal((await as(desk, bill({ doctor_id: 'ben', patient_id: 'p' }))).status, 409, 'après le retrait');
  assert.equal(JSON.stringify(tables.Invoice), before);
  // Le médecin a corrigé entre-temps, ou dix minutes ont passé.
  await allow(anne, desk);
  tables.Invoice[0].created_date = '2026-12-28T08:00:00.000Z';
  assert.equal((await as(desk, bill({ lines: [{ code: '101032', label: 'Consultation', price: 2000 }] }))).status, 409);
  assert.equal(tables.Invoice[0].total_amount, FEE);
});

test('deux postes en même temps : un seul compte', async (t) => {
  const twice = (make) => Promise.all([make(0), make(1)]);
  const { allow, signIn, tables } = start(t);
  await allow(anne, desk);
  signIn(desk);
  const send = (body) => call('secretariat', body);
  await twice(() => send(bill({ paid: true })));
  assert.deepEqual([tables.Invoice.length, tables.Payment.length, tables.Invoice[0].amount_paid], [1, 1, FEE]);
  assert.equal(tables.InvoiceLine.length, 1);

  const { data } = await send(bill({ ref: 'essai-2' }));
  await twice((i) => send({ action: 'pay', invoice_id: data.invoice.id, method: 'CASH', amount: FEE, ref: `p${i}` }));
  const second = tables.Invoice.find(({ id }) => id === data.invoice.id);
  assert.deepEqual([second.amount_paid, tables.Payment.filter((p) => p.invoice_id === second.id).length], [FEE, 1]);

  const third = (await send(bill({ ref: 'essai-3', type: 'EFACT', insurance_contribution: SHARE }))).data.invoice;
  await twice(() => send({ action: 'send', invoice_ids: [third.id] }));
  assert.deepEqual(tables.InvoiceBatch.map((b) => b.invoice_ids), [[third.id]]);

  const fourth = (await send(bill({ ref: 'essai-4', type: 'EFACT', insurance_contribution: SHARE }))).data.invoice;
  await Promise.all([send({ action: 'send', invoice_ids: [fourth.id] }), send({ action: 'cancel', invoice_id: fourth.id })]);
  const isSent = tables.Invoice.find(({ id }) => id === fourth.id).status === 'SENT';
  assert.equal(tables.InvoiceBatch.some((b) => b.invoice_ids.includes(fourth.id)), isSent, 'ni annulée et envoyée, ni l’inverse');

  await twice(() => send({ action: 'ask_renewal', patient_id: 'p', doctor_id: 'ben', text: 'x', ref: 'r' }));
  assert.equal(tables.PrescriptionRenewalRequest.length, 1);
});

test('un paiement interrompu avant la facture est repris, pas doublé', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  const { id } = (await as(desk, bill())).data.invoice;
  tables.Payment = [by(anne, 'orphan', { invoice_id: id, patient_id: 'p', cabinet_id: 'oak', amount: FEE, payment_method: 'CASH', payment_date: '2026-12-28', reconciled_by: desk.email })];
  await as(desk, { action: 'pay', invoice_id: id, method: 'CASH', amount: FEE, ref: 'autre' });
  assert.deepEqual([tables.Payment.length, tables.Invoice[0].amount_paid], [1, FEE]);
  // Le médecin augmente le total, puis l'ancienne demande revient : elle ne paie pas la différence.
  Object.assign(tables.Payment[0], { creation_ref: 'autre' });
  tables.Invoice[0].total_amount = 9000;
  await as(desk, { action: 'pay', invoice_id: id, method: 'CASH', amount: FEE, ref: 'autre' });
  assert.equal(tables.Invoice[0].amount_paid, FEE);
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
  const efact = (ref, doctor_id) => as(desk, bill({ ref, doctor_id, type: 'EFACT', insurance_contribution: SHARE }));
  await efact('a', 'anne');
  await efact('b', 'ben');
  await as(desk, bill({ ref: 'c' }));
  const ids = tables.Invoice.filter(({ status }) => status === 'PENDING').map(({ id }) => id);
  assert.deepEqual((await as(desk2, { action: 'send', invoice_ids: ids })).data, { sent: 1, batches: 1, refused: [], unverified: [] }, 'desk2 n’envoie que pour Ben');
  assert.deepEqual((await as(desk, { action: 'send', invoice_ids: ids })).data, { sent: 1, batches: 1, refused: [], unverified: [] });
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
  const { created_date: createdOn } = tables.Invoice[0];
  tables.Invoice[0].created_date = '2026-12-27T09:00:00.000Z';
  assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).status, 409, 'pas celle d’hier');
  tables.Invoice[0].created_date = createdOn;
  for (const who of [anne, desk2]) {
    tables.Payment[0].reconciled_by = who.email;
    assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).status, 409, `pas un paiement noté par ${who.id}`);
  }
  tables.Payment[0].reconciled_by = desk.email;
  assert.equal((await as(desk, { action: 'cancel', invoice_id: id })).data.invoice.status, 'CANCELLED');
  assert.deepEqual([tables.Invoice.length, tables.Payment.length], [1, 0], 'l’attestation reste, annulée');
  // De l'argent disparaît des comptes : le montant est au journal, et le médecin est prévenu.
  const { details } = tables.AuditLog.find(({ action }) => action === 'SERVER_INVOICE_CANCELLED_BY_SECRETARIAT');
  assert.deepEqual(JSON.parse(details).paiements_retires, [{ montant: FEE, mode: 'CARD' }]);
  assert.ok(tables.AuditLog.some(({ action, details: d }) => action === 'SERVER_PAYMENT_BY_SECRETARIAT' && JSON.parse(d).montant === FEE));
  assert.match(tables.Notification.find((n) => n.recipient_email === anne.email).message, /^desk a annulé une attestation de 23,50 € déjà payée/);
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

test('changer de rôle puis y revenir ne rend pas l’autorisation, et le médecin peut toujours l’arrêter', async (t) => {
  const { as, allow, signIn, tables } = start(t);
  const setRole = (id, role) => { signIn(boss); return call('cabinet', { action: 'set_role', user_id: id, role }); };
  await allow(anne, desk);
  signIn(anne);
  assert.equal((await call('cabinet', { action: 'set_role', user_id: 'desk', role: 'editor' })).status, 403);
  assert.equal((await setRole('desk', 'chef')).status, 400);
  assert.equal((await setRole('desk', 'editor')).status, 200);
  await setRole('desk', 'user');
  assert.equal((await as(desk, bill())).status, 403);
  assert.ok(tables.AuditLog.some(({ action }) => action === 'SERVER_ROLE_CHANGED'));
  // Rôle changé hors de l'app : l'autorisation reste visible et s'arrête.
  await allow(anne, desk);
  tables.User.find(({ id }) => id === 'desk').role = 'editor';
  assert.ok((await as(anne, { action: 'mandates' })).data.people.find(({ id }) => id === 'desk').since);
  assert.equal((await allow(anne, desk)).status, 404, 'plus d’autorisation pour un autre rôle');
  assert.equal((await allow(anne, desk, false)).status, 200);
  assert.ok(tables.BillingMandate.every(({ statut }) => statut === 'retiree'));
});

test('le prix demande le statut BIM et DMG, rien du dossier médical', async (t) => {
  const { as, allow, tables } = start(t, {
    DMG: [['d', 'ACTIF'], ['old', 'EXPIRE']].map(([id, statut]) => by(anne, id, { patient_id: 'p', cabinet_id: 'oak', statut, conditions_dmg: 'x', medecin_dmg_nihii: '1' })),
    Assurabilite: [by(anne, 'a', { patient_id: 'p', cabinet_id: 'oak', oa_name: 'x', raw_response: 'x', last_checked_at: '2026-10-01', special_rights: ['Affection chronique', 'BIM'] })],
  });
  await allow(anne, desk);
  const { data } = await as(desk, { action: 'patient_status', patient_id: 'p' });
  assert.deepEqual(data, { noted: { bim: true, bim_note_le: '2026-11-01' }, insured: { last_checked_at: '2026-10-01', special_rights: ['BIM'] }, dmgs: [{ statut: 'ACTIF', medecin_dmg_nihii: '1' }] });
  assert.equal((await as(desk, { action: 'patient_status', patient_id: 'closed' })).status, 404);
  await as(desk, { action: 'note_status', patient_id: 'p', bim: false, allergies: 'aucune', dmg_au_cabinet: 'oui' });
  assert.deepEqual([tables.Patient[0].bim, tables.Patient[0].bim_note_le, tables.Patient[0].allergies, tables.Patient[0].dmg_au_cabinet], [false, '2026-12-28', 'Pénicilline', undefined]);
});

test('le patient voit qui a facturé, encaissé ou annulé ; une facture réglée depuis longtemps ne s’ouvre plus à la liste', async (t) => {
  const invoice = (id, fields) => by(anne, id, { cabinet_id: 'oak', patient_id: 'p', type: 'EATTEST', total_amount: 3000, amount_paid: 0, status: 'NOT_SENT', invoice_date: '2026-06-01', ...fields });
  const { as, allow, tables } = start(t, {
    Invoice: [invoice('settled', { amount_paid: 3000 }), invoice('unpaid'), invoice('refused', { amount_paid: 3000, status: 'REJECTED' }), invoice('recent', { amount_paid: 3000, invoice_date: '2026-12-01' })],
  });
  await allow(anne, desk);
  const ids = async (fields) => (await as(desk, { action: 'invoices', ...fields })).data.invoices.map(({ id }) => id).sort();
  assert.deepEqual(await ids(), ['recent', 'refused', 'unpaid']);
  assert.deepEqual(await ids({ patient_id: 'p' }), ['recent', 'refused', 'settled', 'unpaid']);
  assert.deepEqual((await as(desk, { action: 'refused_count' })).data, { count: 1 });

  await as(desk, bill({ paid: true }));
  await as(desk, { action: 'pay', invoice_id: 'unpaid', method: 'CASH', amount: 3000, ref: 'r' });
  await as(desk, { action: 'cancel', invoice_id: tables.Invoice.find(({ creation_ref: ref }) => ref === 'essai-1').id });
  assert.deepEqual(tables.DataAccessLog.map((l) => `${l.action} ${l.resource_type}`).sort(), ['CREATE Attestation', 'UPDATE Attestation annulée', 'UPDATE Paiement', 'UPDATE Paiement']);
  assert.ok(tables.DataAccessLog.every((l) => l.user_email === desk.email && l.patient_id === 'p' && l.cabinet_id === 'oak'));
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

test('la réponse à une demande ne sert pas à lire le nom d’un patient d’ailleurs, et dit ce qui est vrai', async (t) => {
  const { as, tables } = start(t, {
    PrescriptionRenewalRequest: ['far', 'closed', 'p'].map((patient_id) => by(ben, `r-${patient_id}`, { patient_id, cabinet_id: 'oak', transmise_par_id: 'desk', status: 'PENDING', requested_at: NOW, medications: [] })),
    Prescription: [by(ben, 'o', { patient_id: 'p', cabinet_id: 'oak' })],
  });
  for (const id of ['far', 'closed']) await as(ben, { action: 'answer_renewal', request_id: `r-${id}`, accepted: false });
  assert.equal((tables.Notification || []).length, 0);
  await as(ben, { action: 'answer_renewal', request_id: 'r-p', accepted: false, prescription_id: 'o' });
  assert.equal(tables.Notification[0].title, 'Ordonnance refusée');
});

test('un médecin n’écrit pas une facture au nom d’un collègue', async (t) => {
  const { database } = start(t);
  const values = { patient_id: 'p', provider_id: anne.email, cabinet_id: 'oak', type: 'PAPER', payment_method: 'CASH', invoice_date: '2026-12-28', total_amount: 1 };
  await refused(database.entity('Invoice', ben).create({ ...values, medecin_id: 'anne' }));
  await refused(database.entity('Payment', ben).create({ cabinet_id: 'oak', medecin_id: 'anne', amount: 1, payment_method: 'CASH', payment_date: '2026-12-28' }));
  await database.entity('Invoice', ben).create({ ...values, medecin_id: 'ben' });
});

test('le secrétariat demande à un médecin de pouvoir envoyer ; lui seul décide', async (t) => {
  const { as, allow, tables } = start(t);
  await allow(anne, desk);
  const asked = (who, doctor_id) => as(who, { action: 'ask_mandate', doctor_id });
  assert.deepEqual((await as(desk, { action: 'doctors' })).data.others.map(({ id }) => id), ['ben', 'boss']);
  assert.deepEqual((await asked(desk, 'ben')).data, { asked: true });
  const notes = () => tables.Notification.filter(({ title }) => title === 'Demande pour facturer en votre nom');
  assert.deepEqual(notes().map((n) => [n.recipient_email, n.link]), [['ben@test.be', 'ProfilMedecin?onglet=cabinet']]);
  assert.deepEqual((await asked(desk, 'ben')).data, { asked: true, already: true }, 'pas deux fois la même semaine');
  assert.equal((await asked(desk2, 'ben')).data.already, undefined, 'une autre personne demande pour elle');
  assert.equal(notes().length, 2);
  for (const id of ['anne', 'elmDoctor', 'desk2', '', undefined]) assert.equal((await asked(desk, id)).status, 404, String(id));
  assert.equal((await asked(ben, 'anne')).status, 403, 'un médecin n’envoie pas pour un collègue');
  assert.deepEqual((await as(desk, { action: 'doctors' })).data.doctors.map(({ id }) => id), ['anne'], 'demander ne donne rien');
});

test('chaque attestation garde qui l’a envoyée ; une attestation sur papier ne part que si elle est choisie', async (t) => {
  const invoice = (id, author, fields) => by(author, id, { cabinet_id: 'oak', patient_id: 'p', medecin_id: author.id, provider_id: author.email, type: 'EATTEST', status: 'PENDING', total_amount: FEE, amount_paid: FEE, invoice_date: '2026-12-20', ...fields });
  const { as, allow, tables } = start(t, {
    Invoice: [invoice('queue', anne), invoice('paper', anne, { status: 'NOT_SENT' }), invoice('fixed', anne, { status: 'ERROR_CORRECTED' }), invoice('print', anne, { type: 'PAPER' }), invoice('gone', anne, { status: 'CANCELLED' }), invoice('own', ben, { status: 'NOT_SENT' }), invoice('other', ben)],
  });
  await allow(anne, desk);
  const ids = tables.Invoice.map(({ id }) => id);
  assert.equal((await as(desk, { action: 'send', invoice_ids: ['queue'] })).data.sent, 1);
  assert.equal(tables.Invoice.find(({ id }) => id === 'paper').status, 'NOT_SENT', 'pas choisie : elle reste');
  assert.equal((await as(desk, { action: 'send', invoice_ids: ids })).data.sent, 2);
  assert.equal((await as(ben, { action: 'send', invoice_ids: ['own'] })).data.sent, 1);
  assert.equal((await as(boss, { action: 'send', invoice_ids: ids })).data.sent, 1, 'l’administrateur envoie pour tout le cabinet');
  assert.deepEqual(tables.Invoice.map(({ id, status, envoye_par }) => [id, status, envoye_par]), [
    ['queue', 'SENT', 'desk'], ['paper', 'SENT', 'desk'], ['fixed', 'SENT', 'desk'], ['print', 'PENDING', undefined], ['gone', 'CANCELLED', undefined], ['own', 'SENT', 'ben'], ['other', 'SENT', 'boss'],
  ]);
  const seen = (await as(desk, { action: 'invoices' })).data.invoices.find(({ id }) => id === 'queue');
  assert.deepEqual([seen.envoye_par, seen.medecin_nom], ['desk', 'anne']);
});
