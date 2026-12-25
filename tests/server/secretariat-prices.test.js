import assert from 'node:assert/strict';
import { test } from 'node:test';
import { call, setUp, stopClock } from '../support/server.js';

/** Le serveur vérifie le prix d'une attestation, à la création par le secrétariat et avant tout envoi à la mutuelle. */
const OAK = { cabinet_id: 'oak', cabinet_membre: 'oui' };
const person = (id, role, fields) => ({ id, email: `${id}@test.be`, full_name: id, role, ...(role !== 'user' && { numero_inami: '10000000001' }), ...fields });
const anne = person('anne', 'editor', { ...OAK, is_conventionne: true });
const ben = person('ben', 'editor', { ...OAK, is_conventionne: false });
const boss = person('boss', 'admin', OAK);
const desk = person('desk', 'user', OAK);
const desk2 = person('desk2', 'user', OAK);
const solo = person('solo', 'editor');
const visitor = person('visitor', 'user');
const by = (author, id, fields) => ({ id, created_by: author.email, created_by_id: author.id, created_date: '2026-01-01T00:00:00.000Z', cabinet_id: author.cabinet_id || author.id, ...fields });
const patient = (author, id, fields) => by(author, id, { name: [{ use: 'official', family: 'Test', given: ['Patient'] }], birthDate: '1986-05-01', mutuelle: 'Mutualité inventée', allergies: 'Secret', bim: false, bim_note_le: '2026-02-01', ...fields });
const mandate = (doctor) => by(doctor, `m-${doctor.id}`, { medecin_id: doctor.id, medecin_email: doctor.email, secretaire_id: 'desk', secretaire_email: desk.email, statut: 'active', debut: '2026-01-01T00:00:00.000Z' });
// 101032, fin 2026 : 23,50 €, dont 17,50 € de la mutuelle, 19,50 € avec DMG et 22,00 € pour un patient BIM.
const LINE = { code: '101032', label: 'Consultation', price: 2350 };
const bill = (fields, line) => ({ action: 'bill', doctor_id: 'anne', patient_id: 'p', ref: 'r', type: 'EFACT', payment_method: 'CARD', insurance_contribution: 0, lines: [{ ...LINE, ...line }], ...fields });
const plain = (text) => String(text).replace(/[\u00a0\u202f]/g, ' ');
const start = (t, data, now = '2026-12-28T09:00:00Z') => {
  stopClock(t, now);
  const app = setUp({
    User: [anne, ben, boss, desk, desk2, solo, visitor], Cabinet: [{ id: 'oak', nom: 'Chêne' }], BillingMandate: [mandate(anne), mandate(ben)],
    Patient: [patient(anne, 'p'), patient(anne, 'bim', { bim: true }), patient(solo, 'his'), patient(anne, 'closed', { cabinet_id: '', partage_medecin_id: 'anne' })], ...data,
  }, desk);
  const as = async (who, body) => { app.signIn(who); return call('secretariat', body); };
  return { ...app, as, ask: (fields, line) => as(desk, bill(fields, line)) };
};
const invoice = (doctor, id, fields, line) => by(doctor, id, {
  medecin_id: doctor.id, provider_id: doctor.email, patient_id: 'p', patient_name: 'Patient Test', type: 'EFACT', payment_method: 'CARD', status: 'PENDING', invoice_date: '2026-12-01', oa_name: 'Mutualité inventée',
  total_amount: 2350, amount_paid: 0, insurance_contribution: 1750, patient_contribution: 600,
  invoice_lines: [{ id: 'l', description: 'Consultation', nomenclature_code: '101032', quantity: 1, unit_price: 2350, amount: 2350, ...line }], ...fields,
});

test('médecin conventionné : un prix au-dessus du tarif officiel est refusé, avec une phrase claire', async (t) => {
  const { ask, tables } = start(t);
  for (const type of ['EFACT', 'EATTEST', 'PAPER']) {
    const { status, data } = await ask({ type }, { price: 2351 });
    assert.deepEqual([status, plain(data.error)], [409, 'Code 101032 : 23,51 € demandés, le tarif officiel est de 23,50 €. Un médecin conventionné garde le tarif officiel.'], type);
  }
  // Ce que la demande prétend du médecin ou du tarif ne compte pas.
  const lies = [{ is_conventionne: false, isConventioned: false, conventioned: false }, { official: 9000, honorarium: 9000 }, { situation: { isConventioned: false } }, { invoice_date: '2028-01-01', date: '2028-01-01' }];
  for (const lie of lies) assert.equal((await ask(lie, { price: 9000, official: 9000, is_memo: true })).status, 409, JSON.stringify(lie));
  assert.equal((await ask({}, { price: 2350, quantity: 2 })).status, 200, 'deux fois le tarif, pour deux prestations');
  assert.equal(tables.Invoice.length, 1);
  tables.User.find(({ id }) => id === 'anne').is_conventionne = undefined;
  assert.equal((await ask({ ref: 'r2' }, { price: 2351 })).status, 409, 'pas renseigné vaut conventionné, comme à l’écran');
  assert.equal((await ask({ ref: 'r3' }, { price: 2000 })).status, 200, 'demander moins reste permis');
});

test('médecin non conventionné : le prix est libre, pas la part de la mutuelle', async (t) => {
  const { ask, tables } = start(t);
  const free = (fields, price = 5000) => ask({ doctor_id: 'ben', ...fields }, { price });
  const { status, data } = await free({ insurance_contribution: 1751 });
  assert.deepEqual([status, plain(data.error)], [409, 'La mutuelle rembourse au plus 17,50 €, pas 17,51 €. Vérifiez le statut BIM et le DMG du patient.']);
  assert.equal(tables.Invoice.length, 0);
  assert.equal((await free({ insurance_contribution: 1750 })).status, 200);
  assert.deepEqual([tables.Invoice[0].total_amount, tables.Invoice[0].insurance_contribution, tables.Invoice[0].patient_contribution], [5000, 1750, 3250]);
  // Un prix plus bas que le remboursement : la mutuelle ne paie pas plus que le prix.
  assert.equal((await free({ ref: 'r2', insurance_contribution: 1001 }, 1000)).status, 400);
  // Aucun supplément pour un patient BIM, même sans convention.
  const bim = await free({ ref: 'r3', patient_id: 'bim', insurance_contribution: 2200 });
  assert.equal(bim.status, 409);
  assert.match(plain(bim.data.error), /Patient BIM : aucun supplément n'est permis\.$/);
  assert.equal((await free({ ref: 'r3', patient_id: 'bim', insurance_contribution: 2200 }, 2350)).status, 200);
});

test('le statut du patient vient de sa fiche, pas de la demande', async (t) => {
  const { ask, as, tables } = start(t);
  const all = { preferential: true, hasDmg: true, hasGpDmg: true };
  for (const situation of [all, { preferential: { $ne: null } }, 'x', [true], null, undefined]) assert.equal((await ask({ situation, insurance_contribution: 2200 })).status, 409, JSON.stringify(situation));
  assert.equal((await ask({ doctor_id: 'ben', patient_id: 'bim', situation: { preferential: false } }, { price: 3000 })).status, 409, 'BIM caché');
  // Coché à l'écran, le statut est d'abord noté dans la fiche, avec sa trace.
  await as(desk, { action: 'note_status', patient_id: 'p', bim: true });
  assert.equal((await ask({ situation: all, insurance_contribution: 2200 })).status, 200);
  // Ce que la fiche ne dit pas vient de la saisie, au tarif officiel de ce cas.
  tables.Patient.find(({ id }) => id === 'p').bim = false;
  const path = (careTrajectory, insurance) => ask({ ref: `t${careTrajectory}${insurance}`, situation: { careTrajectory }, insurance_contribution: insurance });
  assert.deepEqual([(await path(true, 2350)).status, (await path(false, 2350)).status], [200, 409]);
});

test('un code ajouté par le cabinet, ou une année pas encore publiée, ne bloque pas ; un code inventé est refusé', async (t) => {
  const NomenCode = [by(boss, 'nouveau', { code: '999999', title_fr: 'Nouveau', category: 'TECHNIQUE', honorarium: 9000, reimbursed: 9000, patient_share: 0 })];
  const MemoCode = [by(boss, 'memo', { code: 'DOSSIER', label: 'Frais de dossier', amount: 500, is_active: true })];
  const { ask } = start(t, { MemoCode, NomenCode });
  const invented = await ask({ ref: 'r0', lines: [LINE, { code: '999998', label: 'Inventé', price: 9000 }] });
  assert.deepEqual([invented.status, /999998/.test(invented.data.error)], [409, true]);
  const { status, data } = await ask({ insurance_contribution: 1750, lines: [LINE, { code: '999999', label: 'Nouveau', price: 9000 }, { code: 'DOSSIER', label: 'Frais de dossier', price: 500 }] });
  assert.deepEqual([status, data.unverified], [200, ['999999']], 'un frais fixe n’a pas de tarif officiel');
  assert.deepEqual((await ask({ ref: 'r2' })).data.unverified, []);
  assert.deepEqual((await ask({ ref: 'r3', lines: [LINE, { code: '999999', label: 'Nouveau', price: 9000 }], insurance_contribution: 9000 + 1751 })).status, 409, 'le reste est toujours vérifié');
  t.mock.timers.reset();
  const later = start(t, {}, '2028-01-04T09:00:00Z');
  assert.deepEqual((await later.ask({}, { price: 2600 })).data.unverified, ['101032']);
});

test('un tarif plus récent, entré par l’administrateur, l’emporte sur la liste', async (t) => {
  const row = (id, fields) => by(boss, id, { code: '400374', title_fr: 'x', category: 'TECHNIQUE', honorarium: 2720, reimbursed: 2720, patient_share: 0, ...fields });
  const at = async (day, NomenCode, line) => {
    t.mock.timers.reset();
    const { data, status } = await start(t, { NomenCode }, `${day}T09:00:00Z`).ask({ insurance_contribution: 0 }, line);
    return [status, data.unverified];
  };
  const recent = [row('n', { code: '101032', valid_from: '2026-12-26' })];
  assert.deepEqual(await at('2026-12-28', recent, { price: 2720 }), [200, ['101032']]);
  assert.deepEqual(await at('2026-12-28', [row('n', { code: '101032', valid_from: '2026-12-30' })], { price: 2720 }), [409, undefined], 'pas encore en vigueur');
  assert.deepEqual(await at('2026-12-28', [row('n', { code: '101032', valid_from: '2025-01-01' })], { price: 2720 }), [409, undefined], 'plus ancien que la liste');
  assert.deepEqual(await at('2027-01-04', [row('n', { code: '101032', valid_from: '2027-01-01' })], { price: 2720 }), [409, undefined], 'l’INAMI a déjà publié celui de 2027');
});

test('envoi : une attestation fautive reste en attente, avec la raison, et les autres partent', async (t) => {
  const { as, tables } = start(t, { Invoice: [
    invoice(anne, 'good'), invoice(anne, 'dear', {}, { unit_price: 3000 }), invoice(ben, 'share', { insurance_contribution: 9000, total_amount: 9000 }, { unit_price: 9000 }), invoice(ben, 'free', { total_amount: 5000 }, { unit_price: 5000 }),
    invoice(anne, 'unknown', {}, { nomenclature_code: '999999' }), invoice(anne, 'old', { invoice_date: '2024-06-01' }, { unit_price: 9000 }),
    // Écrite avant que la facture porte ses lignes : rien à comparer.
    invoice(anne, 'bare', { invoice_lines: undefined }),
    // Payé par le patient, qui attend son remboursement.
    invoice(anne, 'paid', { type: 'EATTEST', amount_paid: 3000, total_amount: 3000, insurance_contribution: 0 }, { unit_price: 3000 }), invoice(anne, 'unpaid', { type: 'EATTEST', insurance_contribution: 0 }, { unit_price: 3000 }),
    // BIM ce jour-là : la fiche a changé depuis.
    invoice(anne, 'before', { invoice_date: '2026-01-15', insurance_contribution: 2200 }),
  ] });
  const before = Object.fromEntries(tables.Invoice.map((row) => [row.id, JSON.stringify(row)]));
  const { status, data } = await as(desk, { action: 'send', invoice_ids: tables.Invoice.map(({ id }) => id) });
  assert.equal(status, 200);
  assert.deepEqual(data.refused.map(({ id }) => id).sort(), ['dear', 'share', 'unpaid']);
  assert.match(plain(data.refused.find(({ id }) => id === 'dear').reason), /30,00 € demandés, le tarif officiel est de 23,50 €/);
  assert.match(plain(data.refused.find(({ id }) => id === 'share').reason), /^La mutuelle rembourse au plus 23,50 €, pas 90,00 €/);
  assert.deepEqual([data.sent, data.batches, data.unverified.sort()], [7, 2, ['101032', '999999']]);
  for (const id of ['dear', 'share', 'unpaid']) assert.equal(JSON.stringify(tables.Invoice.find((row) => row.id === id)), before[id], `${id} n’a pas bougé`);
  assert.deepEqual([tables.Invoice.find(({ id }) => id === 'paid').status, tables.Invoice.find(({ id }) => id === 'paid').amount_paid], ['SENT', 3000]);
  assert.ok(tables.InvoiceBatch.every((batch) => !batch.invoice_ids.some((id) => ['dear', 'share', 'unpaid'].includes(id))));
  assert.ok(!/Secret|Patient Test/.test(JSON.stringify([data, tables.AuditLog])));
  assert.deepEqual((await as(desk, { action: 'send', invoice_ids: ['dear'] })).data, { sent: 0, batches: 0, refused: [data.refused.find(({ id }) => id === 'dear')], unverified: [] });
});

test('le médecin envoie ses propres attestations par le même contrôle, seul ou en cabinet', async (t) => {
  const { as, tables } = start(t, { Invoice: [
    invoice(anne, 'hers'), invoice(anne, 'dear', {}, { unit_price: 3000 }), invoice(ben, 'his', { total_amount: 5000, oa_name: '' }, { unit_price: 5000 }), invoice(anne, 'private', { cabinet_id: 'anne', patient_id: 'closed', oa_name: 'Autre', oa_code: '132' }),
    invoice(solo, 'alone', { patient_id: 'his' }), invoice(anne, 'done', { status: 'SENT' }), invoice(anne, 'code', { oa_code: '80050200105' }),
  ] });
  const ids = tables.Invoice.map(({ id }) => id);
  const sent = () => tables.Invoice.filter(({ batch_id: batch }) => batch).map(({ id }) => id).sort();
  for (const [who, status] of [[null, 401], [visitor, 403], [desk2, 403]]) assert.equal((await as(who, { action: 'send', invoice_ids: ids })).status, status);
  const { data } = await as(anne, { action: 'send', invoice_ids: ids, batch_number: 'LOT-1' });
  assert.deepEqual([data.sent, data.batches, data.refused.map(({ id }) => id)], [3, 2, ['dear']]);
  assert.deepEqual(sent(), ['code', 'hers', 'private'], 'ni celles d’un collègue, ni celles d’un autre cabinet');
  assert.deepEqual(tables.InvoiceBatch.map((b) => [b.batch_number, b.oa_name, b.oa_code, b.medecin_id, b.cabinet_id, b.created_by_id, b.encode_par, b.status]).sort(), [
    ['LOT-1', 'Mutualité inventée', 'Mutualité inventée', 'anne', 'oak', 'anne', undefined, 'SENT'], ['LOT-1-2', 'Autre', '132', 'anne', 'oak', 'anne', undefined, 'SENT'],
  ]);
  assert.ok(tables.AuditLog.some((entry) => entry.action === 'SERVER_INVOICES_SENT' && entry.user_email === anne.email && entry.cabinet_id === 'oak'));

  assert.equal((await as(solo, { action: 'send', invoice_ids: ids })).data.sent, 1, 'un médecin sans cabinet aussi');
  assert.deepEqual([tables.InvoiceBatch[0].medecin_id, tables.InvoiceBatch[0].cabinet_id], ['solo', 'solo']);
  // L'administrateur lit et envoie les attestations de son cabinet, au nom de leur médecin et à ses conditions.
  const asBoss = await as(boss, { action: 'send', invoice_ids: ids });
  assert.deepEqual([asBoss.data.sent, asBoss.data.refused.map(({ id }) => id)], [1, ['dear']]);
  assert.deepEqual([tables.InvoiceBatch[0].medecin_id, tables.InvoiceBatch[0].oa_name], ['ben', 'Mutualité inventée']);
  for (const invoice_ids of [[], 'x', [{ $ne: null }], Array.from({ length: 201 }, (_, i) => `f${i}`)]) assert.equal((await as(anne, { action: 'send', invoice_ids })).status, 400);
});

test('l’autorisation retirée arrête aussi l’envoi du secrétariat', async (t) => {
  const { as, tables } = start(t, { Invoice: [invoice(anne, 'hers')] });
  tables.BillingMandate = tables.BillingMandate.filter(({ medecin_id: id }) => id === 'ben');
  assert.deepEqual((await as(desk, { action: 'send', invoice_ids: ['hers'] })).data, { sent: 0, batches: 0, refused: [], unverified: [] });
  assert.equal(tables.Invoice[0].status, 'PENDING');
});
