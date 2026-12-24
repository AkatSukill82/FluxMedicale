import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountingSheets, buildAccounting, CHANNELS, doctorFinder, PERIODS, periodDays, REMARKS } from '../../src/components/facturation/accountingFile.js';
import { selectExportable, inPeriod } from '../../src/components/facturation/exportUtils.js';
import { getBalance, getCollected } from '../../src/components/facturation/invoiceRules.js';
import { writeXlsx } from '../../src/lib/xlsx.js';
import { readXlsx } from '../support/xlsx.js';

const now = new Date(2026, 11, 24, 12);
const november = { start: '2026-11-01', end: '2026-11-30' };
const NISS = '64010112345';
const secret = { notes: 'Zorglub, diabète', oa_name: 'Mutualité secrète', invoice_lines: [{ nomenclature_code: '101032', description: 'Consultation cabinet' }], patient_niss: NISS };
const bill = (id, day, total, more) => ({
  id, invoice_number: `F-${id}`, invoice_date: day, total_amount: total, amount_paid: 0, patient_id: `p-${id}`, patient_name: `Zorglub ${id}`,
  provider_id: 'claire@example.be', type: 'EATTEST', payment_method: 'CARD', status: 'NOT_SENT', patient_contribution: total, insurance_contribution: 0, ...secret, ...more,
});
const paid = (invoiceId, day, amount, more) => ({
  id: `pay-${invoiceId}-${day}-${amount}`, invoice_id: invoiceId, payment_date: day, amount, payment_method: 'CASH', payment_type: 'FULL', reference: `Zorglub ${NISS}`, notes: 'Zorglub diabète', ...more,
});

/** Tous les cas de la vraie vie, dans le même mois. */
const invoices = [
  bill('full', '2026-11-03', 2710, { status: 'PAID', amount_paid: 2710, paid_at: '2026-11-03T09:00:00.000Z' }),
  bill('partial', '2026-11-04', 5000, { status: 'PARTIAL', amount_paid: 2001, patient_id: 'p-full', patient_name: 'Zorglub full' }),
  bill('third', '2026-11-05', 3001, { type: 'EFACT', status: 'PARTIAL', patient_contribution: 600, insurance_contribution: 2401, amount_paid: 600 }),
  bill('noted', '2026-11-06', 1999, { status: 'PAID', paid_at: '2026-12-02T10:00:00.000Z', payment_method: 'BANK' }),
  bill('undated', '2026-11-07', 1500, { status: 'PAID' }),
  bill('unpaid', '2026-11-08', 2710, { vat_amount: 21 }),
  bill('free', '2026-11-09', 0),
  bill('late-payer', '2026-10-20', 4400, { status: 'PAID', amount_paid: 4400 }),
  bill('cancelled', '2026-11-10', 2710, { status: 'CANCELLED', amount_paid: 1000 }),
  bill('note', '2026-11-10', -2710, { status: 'CREDIT_NOTE', credit_note_for: 'cancelled', patient_id: 'p-cancelled' }),
  bill('cancelled-alone', '2026-11-11', 900, { status: 'CANCELLED' }),
  bill('note-of-october', '2026-11-12', -700, { status: 'CREDIT_NOTE', credit_note_for: 'cancelled-in-october' }),
  bill('cancelled-in-october', '2026-10-12', 700, { status: 'CANCELLED' }),
  bill('draft', '2026-11-13', 9999, { status: 'DRAFT' }),
  bill('corrected', '2026-11-14', 3000, { amount_paid: 0 }),
  bill('december', '2026-12-01', 2710),
];
const payments = [
  paid('full', '2026-11-03', 2710, { payment_method: 'CARD' }),
  paid('partial', '2026-11-04', 1001), paid('partial', '2026-12-05', 1000, { payment_method: 'BANK_TRANSFER' }),
  paid('third', '2026-11-05', 600),
  paid('late-payer', '2026-11-20', 4400, { payment_method: 'BANK_TRANSFER' }),
  paid('cancelled', '2026-11-10', 1000),
  paid('corrected', '2026-11-14', 3000, { payment_method: 'CHECK' }),
  paid('deleted-invoice', '2026-11-21', 333, { created_by: 'claire@example.be', patient_id: 'p-full' }),
];
const build = (more) => buildAccounting({ invoices, payments, period: november, now, ...more });
const doctors = [{ email: 'claire@example.be', name: 'Claire Fontaine', inami: '10000000001', iban: 'BE68539007547034' }];
const names = new Map(invoices.map((invoice) => [invoice.patient_id, `Zorglub ${invoice.patient_id}`]));
const book = (accounting, options) => readXlsx(writeXlsx({ sheets: accountingSheets(accounting, { names: null, doctors, ...options }), createdAt: now }));
const sheetOf = (sheets, name) => sheets.find((sheet) => sheet.name === name);
const totalOf = (sheet, header) => sheet.values.at(-1)[sheet.values[0].indexOf(header)];
const valueOf = (summary, label) => summary.values.find(([first]) => first === label)?.[1];
const same = (a, b, message) => assert.equal(Math.round(a * 100), Math.round(b * 100), message);

test('périodes proposées', () => {
  const days = (id, date) => Object.values(periodDays(id, date)).join(' ');
  assert.equal(days('lastMonth', now), '2026-11-01 2026-11-30');
  assert.equal(days('lastMonth', new Date(2027, 0, 31)), '2026-12-01 2026-12-31');
  assert.equal(days('lastMonth', new Date(2028, 2, 31)), '2028-02-01 2028-02-29');
  assert.equal(days('thisMonth', now), '2026-12-01 2026-12-31');
  assert.equal(days('lastQuarter', new Date(2027, 1, 3)), '2026-10-01 2026-12-31');
  assert.equal(days('lastYear', now), '2025-01-01 2025-12-31');
  assert.equal(days('thisYear', now), '2026-01-01 2026-12-31');
  assert.equal(PERIODS[0].id, 'lastMonth');
});

test('les totaux concordent au centime entre eux et avec l’écran', () => {
  const { totals, bills, receipts, days, months, cancellations } = build();
  assert.equal(totals.count, 8);
  assert.equal(totals.billed, 2710 + 5000 + 3001 + 1999 + 1500 + 2710 + 0 + 3000);
  bills.forEach(({ invoice, received, due }) => assert.deepEqual([received, due], [getCollected(invoice), getBalance(invoice)], invoice.id));
  assert.equal(totals.received + totals.due, totals.billed);
  assert.equal(totals.patient + totals.insurer, totals.billed);
  assert.equal(totals.insurer, 2401);
  assert.equal(totals.billed + totals.cancelled, selectExportable(invoices).filter((i) => inPeriod(i, november.start, november.end)).reduce((sum, i) => sum + i.total_amount, 0));

  const add = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
  assert.equal(add(receipts, 'amount'), totals.cashedIn);
  assert.equal(add(days, 'total'), totals.cashedIn);
  assert.equal(CHANNELS.reduce((sum, { id }) => sum + totals.channels[id], 0), totals.cashedIn);
  assert.equal(add(months, 'received'), totals.cashedIn);
  assert.equal(totals.cashedIn - totals.fromOther - totals.fromCancelled - totals.fromUnlinked + totals.outside, totals.received);
  assert.deepEqual([totals.fromOther, totals.fromCancelled, totals.fromUnlinked, totals.outside], [4400, 1000, 333, 1000 + 1999]);
  assert.equal(cancellations.length, 4);
});

test('chaque cas est à sa place', () => {
  const { bills, receipts, cancellations, totals } = build();
  const at = (rows, id) => rows.filter(({ number }) => number === `F-${id}`);
  assert.deepEqual(at(receipts, 'partial').map(({ day, amount }) => [day, amount]), [['2026-11-04', 1001]], 'le solde payé en décembre n’est pas en novembre');
  assert.deepEqual([at(bills, 'third')[0].patientDue, at(bills, 'third')[0].insurerDue], [0, 2401], 'la mutuelle doit sa part');
  assert.equal(at(receipts, 'noted').length, 0, 'payée en décembre');
  assert.deepEqual(at(receipts, 'undated').map(({ day, remark }) => [day, remark]), [['2026-11-07', REMARKS.undated]]);
  assert.deepEqual(at(receipts, 'corrected').map(({ amount, remark }) => [amount, remark]), [[3000, ''], [-3000, REMARKS.mismatch]]);
  assert.deepEqual(at(receipts, 'cancelled').map(({ remark }) => remark), [REMARKS.cancelled]);
  assert.deepEqual(cancellations.map(({ number, effect }) => [number, effect]), [['F-cancelled', 2710], ['F-note', -2710], ['F-cancelled-alone', 0], ['F-note-of-october', -700]]);
  assert.equal(at(receipts, 'late-payer')[0].origin, 'other');
  assert.equal(at([...bills, ...receipts], 'draft').length, 0);
  assert.equal(totals.toCheck, 3);
});

test('un remboursement est retiré une seule fois', () => {
  const refund = [paid('full', '2026-11-03', 2710), paid('full', '2026-11-25', 2710, { payment_type: 'REFUND' })];
  for (const amount_paid of [2710, 0]) {
    const invoice = bill('full', '2026-11-03', 2710, { amount_paid });
    const { totals, receipts, bills } = buildAccounting({ invoices: [invoice], payments: refund, period: november, now });
    assert.deepEqual([totals.cashedIn, totals.received, totals.due, bills[0].patientDue, receipts.length], [0, 0, 2710, 2710, 2], `amount_paid ${amount_paid}`);
  }
});

test('des données anciennes ou abîmées ne bloquent pas le fichier', () => {
  const odd = [
    bill('negative', '2026-11-02', -500, { status: 'PAID' }),
    { id: 'abcdefghijk', status: 'NOT_SENT', invoice_date: '2026-11-03T23:30:00.000Z', type: 'INCONNU' },
    bill('no-date', undefined, 100),
  ];
  const { totals, bills, receipts } = buildAccounting({ invoices: odd, payments: [{ id: 'x', amount: 100 }, { id: 'y' }], period: november, now });
  assert.deepEqual([totals.billed, totals.received, totals.due, bills.length], [-500, -500, 0, 2]);
  assert.equal(receipts.length, 1, 'un paiement sans date ni facture n’est dans aucune période');
  const sheets = book(buildAccounting({ invoices: odd, payments: [], period: november, now }));
  assert.ok(sheetOf(sheets, 'Factures').values[2].includes('abcdefgh'));
});

test('le classeur : feuilles, totaux et sommes', () => {
  const sheets = book(build());
  assert.deepEqual(sheets.map(({ name }) => name), ['Résumé', 'Factures', 'Recettes par jour', 'Paiements', 'À recevoir', 'Annulations']);
  const [summary, bills, daily, detailed, open, cancelled] = sheets;
  same(totalOf(bills, 'Total'), valueOf(summary, 'Total des factures'));
  same(totalOf(bills, 'Reçu'), valueOf(summary, 'Reçu à ce jour pour les factures de la période'));
  same(totalOf(bills, 'Reste'), valueOf(summary, 'Reste à recevoir'));
  same(totalOf(open, 'Reste'), valueOf(summary, 'Reste à recevoir'));
  same(totalOf(open, 'Dû par le patient') + totalOf(open, 'Dû par la mutuelle'), totalOf(open, 'Reste'));
  same(totalOf(daily, 'Total'), valueOf(summary, 'Total reçu'));
  same(totalOf(detailed, 'Montant'), valueOf(summary, 'Total reçu'));
  same(totalOf(cancelled, 'Compté dans le total'), valueOf(summary, 'Annulations et notes de crédit'));
  same(valueOf(summary, 'Total facturé'), 199.2 - 7);
  assert.deepEqual([valueOf(summary, 'Médecin'), valueOf(summary, 'Numéro INAMI'), valueOf(summary, 'IBAN')], ['Claire Fontaine', '10000000001', 'BE68539007547034']);
  same(valueOf(summary, 'Dont TVA'), 0.21);

  // La valeur affichée est celle que donne la formule.
  sheets.slice(1).forEach((sheet) => Object.entries(sheet.formulas).forEach(([ref, formula]) => {
    const [, column, last] = /^SUM\(([A-Z])2:[A-Z](\d+)\)$/.exec(formula);
    const index = column.charCodeAt(0) - 65;
    assert.equal(ref, `${column}${sheet.values.length}`);
    assert.equal(Number(last), sheet.values.length - 2);
    same(sheet.values.slice(1, -2).reduce((sum, row) => sum + (row[index] || 0), 0), sheet.values.at(-1)[index], `${sheet.name} ${ref}`);
  }));
  assert.equal(bills.values[1][0], '2026-11-03');
  assert.deepEqual(new Set(bills.values.slice(1, -2).map((row) => row.at(-1))), new Set(['Payée', 'Payée en partie', 'Pas encore payée', 'Gratuite']));
});

test('sans les noms : aucun nom, numéro national, note ou prestation', () => {
  const thirdParty = [{ id: 'tp', numero_facture: 'TP-1', patient_id: 'p-full', patient_name: 'Zorglub', patient_niss: NISS, statut: 'partielle', date_facturation: '2026-11-15', date_soins: '2026-11-03', date_paiement: '2026-11-28', montant_total_honoraires: 30.01, montant_a_recevoir_mutuelle: 24.01, montant_patient: 6, montant_paye: 10, notes: 'Zorglub', motif_refus: 'Zorglub', medecin_email: 'claire@example.be' }];
  const accounting = build({ thirdParty });
  const written = (options) => JSON.stringify(book(accounting, options));
  const anonymous = written();
  for (const word of [/zorglub/i, new RegExp(NISS), /101032/, /consultation/i, /diab/i, /Mutualité/, /p-full/]) assert.doesNotMatch(anonymous, word);
  const named = written({ names });
  assert.match(named, /Zorglub p-full/);
  for (const word of [new RegExp(NISS), /101032/, /consultation/i, /diab/i, /Mutualité/]) assert.doesNotMatch(named, word);

  const sheets = book(accounting);
  const patientOf = (name, number) => { const { values } = sheetOf(sheets, name); return values.find((row) => row.includes(number))[values[0].indexOf('Patient')]; };
  assert.equal(patientOf('Factures', 'F-full'), 'Patient 1');
  assert.deepEqual([patientOf('Factures', 'F-partial'), patientOf('Paiements', 'F-full'), patientOf('Tiers payant', 'TP-1')], Array(3).fill('Patient 1'), 'la même personne garde son numéro');
  assert.notEqual(patientOf('Paiements', 'F-late-payer'), 'Patient 1');
  const third = sheetOf(sheets, 'Tiers payant');
  same(totalOf(third, 'Reste mutuelle'), 14.01);
  assert.ok(third.values[1].includes('F-full'), 'double emploi possible signalé');
});

test('les numéros suivent les dates, jamais l’alphabet', () => {
  const list = ['Zoé', 'Marc', 'Anna'].map((name, i) => bill(name, `2026-11-0${i + 1}`, 1000));
  const sheets = book(buildAccounting({ invoices: [...list].reverse(), payments: [], period: november, now }));
  assert.deepEqual(sheetOf(sheets, 'Factures').values.slice(1, -2).map((row) => [row[1], row[2]]), [['F-Zoé', 'Patient 1'], ['F-Marc', 'Patient 2'], ['F-Anna', 'Patient 3']]);
});

test('un médecin à la fois, ou tous avec une colonne', () => {
  const doctorOf = doctorFinder([{ email: 'tom@example.be', numero_inami: '1-00000-00-002' }]);
  const mixed = [bill('a', '2026-11-02', 1000, { amount_paid: 1000 }), bill('b', '2026-11-02', 2000, { provider_id: '10000000002' }), bill('c', '2026-11-03', 4000, { provider_id: 'Tom@Example.be' })];
  const money = [paid('a', '2026-11-02', 1000), paid('gone', '2026-11-05', 50, { created_by: 'tom@example.be' })];
  const of = (doctor) => buildAccounting({ invoices: mixed, payments: money, period: november, now, doctor, doctorOf });
  assert.deepEqual([of('claire@example.be').totals.billed, of('tom@example.be').totals.billed, of(null).totals.billed], [1000, 6000, 7000]);
  assert.deepEqual([of('claire@example.be').totals.cashedIn, of('tom@example.be').totals.cashedIn], [1000, 50]);
  assert.deepEqual(of(null).doctors.sort(), ['claire@example.be', 'tom@example.be']);
  const [summary, bills] = book(of(null), { doctors: [...doctors, { email: 'tom@example.be', name: 'Tom Maes' }] });
  assert.equal(valueOf(summary, 'Médecins'), 'Claire Fontaine, Tom Maes');
  assert.equal(valueOf(summary, 'IBAN'), undefined);
  assert.deepEqual(bills.values.slice(1, -2).map((row) => row[3]), ['Claire Fontaine', 'Tom Maes', 'Tom Maes']);
});

test('rien sur la période', () => {
  const accounting = build({ period: { start: '2020-01-01', end: '2020-01-31' } });
  assert.equal(accounting.isEmpty, true);
  assert.equal(sheetOf(book(accounting), 'Factures').values[1][0], 'Aucune facture sur cette période.');
});

test('dix mille factures restent rapides', () => {
  const many = Array.from({ length: 10000 }, (_, i) => bill(`m${i}`, `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, 2710 + i, { status: 'PAID', amount_paid: 2710 + i }));
  // Temps de calcul, et non d'horloge : un ordinateur occupé ne fait pas échouer l'essai.
  const started = process.cpuUsage();
  const accounting = buildAccounting({ invoices: many, payments: many.map((invoice) => paid(invoice.id, invoice.invoice_date, invoice.total_amount)), period: periodDays('thisYear', now), now });
  const bytes = writeXlsx({ sheets: accountingSheets(accounting, { names: null, doctors }), createdAt: now });
  assert.equal(accounting.totals.cashedIn, accounting.totals.billed);
  const spent = process.cpuUsage(started).user / 1000;
  assert.ok(spent < 8000 && bytes.length < 3_000_000, `${spent} ms, ${bytes.length} octets`);
});
