import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { format, startOfMonth, subMonths } from 'date-fns';
import { eventually, startApp } from '../support/browser.js';
import { readXlsx } from '../support/xlsx.js';

const today = format(new Date(), 'yyyy-MM-dd');
const refused = {
  id: 'invoice-refused', created_by: 'claire.fontaine@example.be', created_by_id: 'claire', created_date: `${today}T08:00:00.000Z`, updated_date: `${today}T08:00:00.000Z`,
  invoice_number: 'F-1', patient_id: 'helene', patient_name: 'Hélène Vandamme', medecin_email: 'claire.fontaine@example.be', invoice_date: today,
  type: 'EFACT', status: 'REJECTED', total_amount: 2350, patient_amount: 600, insurance_amount: 1750, oa_name: 'Mutualité chrétienne', oa_error_code: '101420', cabinet_id: 'claire',
};

test('une attestation refusée dit pourquoi et quoi faire', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { Invoice: [refused] } });
  const page = await open('claire', 'Facturation');
  await page.getByRole('button', { name: 'Corriger' }).click();
  await page.getByText('La mutuelle ne vous connaît pas').waitFor();
  await page.getByText(/demandez à la mutuelle de vous enregistrer/).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('chercher un code reçu sur papier', async (t) => {
  const { open } = await startApp(t);
  const page = await open('tom', 'Facturation');
  await page.getByRole('button', { name: /Autres outils/ }).click();
  await page.getByRole('menuitem', { name: 'Comprendre un refus' }).click();
  const box = page.getByLabel(/Code, message de la mutuelle/);
  await box.fill('Votre envoi : erreur 101420');
  await page.getByText('La mutuelle ne vous connaît pas').waitFor();
  await box.fill('700110');
  await page.getByText(/inconnu/i).first().waitFor();
});

test('le statut BIM change la part du patient et reste dans sa fiche', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Contrôle');
  await visit.getByRole('button', { name: /Sans attestation/ }).click();
  await visit.getByLabel('Ajouter une prestation').fill('101032');
  await visit.getByRole('button', { name: 'Ajouter le code 101032' }).click();
  await visit.getByText(/BIM et DMG non renseignés/).waitFor();
  await visit.getByText(/il lui reste 6,00/).waitFor();
  await visit.getByRole('checkbox', { name: 'Patient BIM' }).click();
  await visit.getByText(/il lui reste 1,50/).waitFor();
  const helene = await eventually(() => server.tables.Patient.find((p) => p.id === 'helene' && p.bim), 'BIM retenu');
  assert.equal(helene.bim_note_le, today);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

/** Le mois dernier : trois factures de Claire, une de Tom, et de l'argent reçu pour certaines. */
const lastMonth = subMonths(startOfMonth(new Date()), 1);
const on = (date) => format(new Date(lastMonth.getFullYear(), lastMonth.getMonth(), date), 'yyyy-MM-dd');
const bill = (author, id, date, total, more) => ({
  id, created_by: `${author}@example.be`, created_by_id: author.split('.')[0], created_date: `${on(date)}T08:00:00.000Z`, updated_date: `${on(date)}T08:00:00.000Z`,
  invoice_number: `F-${id}`, provider_id: `${author}@example.be`, invoice_date: on(date), cabinet_id: 'oak', type: 'EATTEST', payment_method: 'CARD', status: 'NOT_SENT', total_amount: total, amount_paid: 0,
  notes: 'Vandamme, diabète', invoice_lines: [{ nomenclature_code: '101032', description: 'Consultation au cabinet', quantity: 1, unit_price: total, amount: total }], ...more,
});
const accounts = {
  Invoice: [
    bill('claire.fontaine', 'paid', 3, 2710, { patient_id: 'helene', patient_name: 'Hélène Vandamme', status: 'PAID', amount_paid: 2710 }),
    bill('claire.fontaine', 'half', 4, 5001, { patient_id: 'marc', patient_name: 'Marc Delvaux', status: 'PARTIAL', amount_paid: 2000 }),
    bill('claire.fontaine', 'open', 5, 3000, { patient_id: 'helene', patient_name: 'Hélène Vandamme' }),
    bill('tom.maes', 'tom', 6, 4000, { patient_id: 'marc', patient_name: 'Marc Delvaux' }),
  ],
  Payment: [['paid', 3, 2710, 'CARD'], ['half', 4, 2000, 'CASH']].map(([invoice_id, date, amount, payment_method]) => ({
    id: `pay-${invoice_id}`, created_by: 'claire.fontaine@example.be', created_by_id: 'claire', invoice_id, amount, payment_method, payment_date: on(date), payment_type: 'FULL', reference: 'Vandamme', notes: 'Vandamme',
  })),
};

test('le fichier du comptable, sans les noms puis avec', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: accounts });
  const page = await open('claire', 'Facturation', { size: 'tablet' });
  const dialog = page.getByRole('dialog', { name: 'Pour le comptable' });
  const openWindow = () => page.getByRole('button', { name: 'Pour le comptable' }).click();
  const create = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Créer le fichier Excel' }).click()]);
    await dialog.waitFor({ state: 'hidden' });
    return { name: file.suggestedFilename(), sheets: readXlsx(readFileSync(await file.path())) };
  };

  await openWindow();
  const content = dialog.getByRole('region', { name: 'Ce que contient le fichier' });
  await content.getByText(/^107,11/).waitFor();
  assert.match(await content.innerText(), /Factures\s+3\s+Facturé\s+107,11.€\s+Reçu\s+47,10.€\s+Reste à recevoir\s+60,01.€/);
  assert.equal(await dialog.getByRole('combobox', { name: 'Médecin' }).innerText(), 'Claire Fontaine');
  assert.equal(await dialog.getByRole('button', { name: 'Sans les noms' }).getAttribute('aria-pressed'), 'true');

  const anonymous = await create();
  assert.match(anonymous.name, new RegExp(`^comptable_${on(1)}_.*_sans-noms\\.xlsx$`));
  assert.deepEqual(anonymous.sheets.map(({ name }) => name), ['Résumé', 'Factures', 'Recettes par jour', 'Paiements', 'À recevoir']);
  assert.doesNotMatch(JSON.stringify(anonymous.sheets), /Vandamme|Delvaux|101032|Consultation|diab/i);
  assert.deepEqual(anonymous.sheets[1].values.slice(1, -2).map((row) => row.slice(0, 5)), [
    [on(3), 'F-paid', 'Patient 1', 'Attestation', 27.1], [on(4), 'F-half', 'Patient 2', 'Attestation', 50.01], [on(5), 'F-open', 'Patient 1', 'Attestation', 30],
  ]);
  assert.deepEqual(anonymous.sheets[2].values.at(-1), ['Total', 20, 27.1, 0, 0, 47.1]);
  assert.ok(anonymous.sheets[0].values.some(([label, value]) => label === 'Numéro INAMI' && value === '10000000001'));

  await openWindow();
  await dialog.getByRole('button', { name: 'Avec les noms' }).click();
  await dialog.getByText(/montre aussi qui est soigné ici/).waitFor();
  await dialog.getByRole('combobox', { name: 'Médecin' }).click();
  await page.getByRole('option', { name: 'Tous les médecins' }).click();
  await content.getByText(/^147,11/).waitFor();
  const named = await create();
  assert.deepEqual(named.sheets[1].values.slice(1, -2).map((row) => row.slice(1, 4)), [
    ['F-paid', 'Hélène Vandamme', 'Claire Fontaine'], ['F-half', 'Marc Delvaux', 'Claire Fontaine'], ['F-open', 'Hélène Vandamme', 'Claire Fontaine'], ['F-tom', 'Marc Delvaux', 'Tom Maes'],
  ]);
  assert.doesNotMatch(JSON.stringify(named.sheets), /101032|Consultation|diab/i);

  const journal = server.tables.AuditLog.filter(({ action }) => action === 'EXPORT_COMPTABLE').map(({ details }) => JSON.parse(details)).sort((a, b) => a.factures - b.factures);
  assert.deepEqual(journal.map(({ factures, noms }) => [factures, noms]), [[3, false], [4, true]]);
  const traces = server.tables.DataAccessLog.filter(({ resource_type }) => resource_type === 'Liste de patients');
  assert.deepEqual(traces.map((l) => l.action), ['EXPORT', 'EXPORT'], 'avec les noms, une trace par dossier ; sans les noms, aucune');
  assert.equal(new Set(traces.map((l) => l.patient_id)).size, 2);
  assert.deepEqual(server.tables.AccountingExportLog.map((log) => [log.export_type, log.invoice_count, log.total_amount]).sort((a, b) => a[1] - b[1]), [['EXCEL', 3, 10711], ['EXCEL', 4, 14711]]);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('sans journal, aucun fichier ; sans facture, rien à créer', async (t) => {
  const { open, server } = await startApp(t, { changes: accounts });
  const page = await open('tom', 'Facturation', { size: 'phone' });
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.getByRole('button', { name: 'Pour le comptable' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pour le comptable' });
  const create = dialog.getByRole('button', { name: 'Créer le fichier Excel' });
  await dialog.getByText(/^40,00/).first().waitFor();
  assert.equal(await dialog.getByRole('combobox', { name: 'Médecin' }).count(), 0, 'Tom ne voit que ses factures');

  await page.route(/functions\/auditLog/, (route) => route.fulfill({ status: 500, json: { error: 'panne' } }));
  await create.click();
  await page.getByText(/Aucun fichier n'a été créé/).waitFor();
  assert.equal(downloads, 0);
  assert.equal(server.tables.AccountingExportLog?.length || 0, 0);

  await dialog.getByRole('combobox', { name: 'Période' }).click();
  await page.getByRole('option', { name: 'Autres dates' }).click();
  await dialog.getByLabel('Du').fill('2020-02-01');
  await dialog.getByLabel('Au').fill('2020-02-29');
  await dialog.getByText('Rien à envoyer pour cette période.').waitFor();
  assert.equal(await create.isDisabled(), true);
  await dialog.getByLabel('Au').fill('2020-01-01');
  await dialog.getByText('La première date doit venir avant la dernière.').waitFor();
  assert.equal(await create.isDisabled(), true);
});

test('vérifier la facture : le prix et l’assurance, jamais pour un eAttest', async (t) => {
  const tariff = { id: 't1', created_by: 'claire.fontaine@example.be', code: 'CONS', label: 'Consultation au cabinet', category: 'CONSULTATION', base_price: 3000, nomenclature_code: '101032', is_active: true };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Tarif: [tariff] } });
  const page = await open('claire', 'Facturation', { size: 'tablet' });
  await page.getByRole('button', { name: /Autres outils/ }).click();
  await page.getByRole('menuitem', { name: 'Nouvelle facture libre' }).click();
  const form = page.getByRole('dialog');
  const verify = form.getByRole('button', { name: 'Vérifier MyCareNet et le tarif' });
  const result = form.getByRole('region', { name: 'Vérification de la facture' });
  assert.equal(await verify.isDisabled(), true, 'rien à vérifier encore');
  await form.getByRole('button', { name: /Hélène Vandamme/ }).click();
  await form.getByRole('combobox', { name: 'Tarif du cabinet' }).click();
  await page.getByRole('option', { name: /Consultation au cabinet/ }).click();

  await verify.click();
  await result.getByText('Tarif : à vérifier').waitFor();
  assert.match(await result.innerText(), /30,00.€ demandés, le tarif officiel est de 23,50.€/);
  await result.getByText('Assurance : pas confirmée par la mutuelle').waitFor();
  await result.getByText(/\(simulé\) : la mutuelle n'a pas été interrogée/).waitFor();
  await result.getByText(/statut BIM n'est pas noté/).waitFor();
  assert.equal(await form.getByText(/votre liste dit/).count(), 0, 'pas deux fois la même remarque');
  await result.getByRole('button', { name: 'Mettre le tarif officiel' }).click();
  await result.getByText('Tarif : le prix est bon').waitFor();
  assert.match(await result.innerText(), /La mutuelle rembourse 17,50.€, il reste 6,00.€ au patient/);

  await form.getByRole('combobox').filter({ hasText: 'Standard' }).click();
  await page.getByRole('option', { name: 'eAttest' }).click();
  await result.waitFor({ state: 'detached' });
  assert.equal(await verify.count(), 0);
  await form.getByRole('button', { name: /Créer la facture/i }).click();
  const invoice = await eventually(() => server.tables.Invoice?.find((i) => i.type === 'EATTEST'), 'facture créée');
  assert.deepEqual([invoice.total_amount, invoice.cabinet_id], [2350, 'oak']);
  assert.ok(server.tables.InvoiceLine.every((line) => line.cabinet_id === 'oak'));
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('l’attestation d’une visite : la vérification apparaît avec le tiers payant ou le papier', async (t) => {
  const { open, problems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene', { size: 'phone' });
  await page.getByRole('navigation', { name: 'Dossier du patient' }).getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('menuitem', { name: 'Facturation' }).click();
  const form = page.getByRole('region', { name: 'Nouvelle attestation' });
  await form.getByLabel('Ajouter une prestation').fill('101032');
  await form.getByRole('button', { name: 'Ajouter le code 101032' }).click();
  await form.getByText(/il lui reste/).waitFor();
  const verify = form.getByRole('button', { name: 'Vérifier MyCareNet et le tarif' });
  assert.equal(await verify.count(), 0, 'eAttest');
  await form.getByText('Tarif libre, tiers payant, frais fixes').click();
  await form.getByRole('button', { name: /^eFact/ }).click();
  await verify.click();
  await form.getByText('Tarif : le prix est bon').waitFor();
  assert.deepEqual(problems, []);
});

test('avant l’envoi à la mutuelle, le serveur garde une attestation trop chère et dit pourquoi au médecin', async (t) => {
  const efact = (id, date, price) => bill('tom.maes', id, date, price, { patient_id: 'marc', patient_name: 'Marc Delvaux', type: 'EFACT', status: 'PENDING', oa_name: 'Mutualité inventée', insurance_contribution: 1750, patient_contribution: price - 1750 });
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Invoice: [efact('good', 3, 2350), efact('dear', 4, 4000)] } });
  const page = await open('tom', 'Facturation', { size: 'phone' });
  await page.getByRole('button', { name: 'Voir', exact: true }).click();
  await page.getByRole('button', { name: 'Marquer comme transmises' }).click();
  const summary = page.getByRole('dialog');
  await summary.getByRole('button', { name: 'Changer les numéros de lot' }).click();
  await summary.getByLabel('Numéro du lot Mutualité inventée').fill('LOT-MARC');
  await summary.getByRole('button', { name: /transmises/ }).click();
  await page.getByText(/40,00\s€ demandés, le tarif officiel est de .* Un médecin conventionné garde le tarif officiel\./).waitFor();
  await page.getByText('1 attestation(s) à corriger avant l\'envoi').waitFor();
  const status = (id) => server.tables.Invoice.find((invoice) => invoice.id === id).status;
  assert.deepEqual([status('good'), status('dear')], ['SENT', 'PENDING']);
  assert.deepEqual(server.tables.InvoiceBatch.map((lot) => [lot.batch_number, lot.invoice_ids, lot.medecin_id, lot.status]), [['LOT-MARC', ['good'], 'tom', 'SENT']]);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
