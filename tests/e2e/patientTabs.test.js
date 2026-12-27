import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { jsPDF } from 'jspdf';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import { eventually, startApp } from '../support/browser.js';
import { withFullRecord } from './fullRecord.js';

const partOf = (page, name) => page.getByRole('region', { name, exact: true });
const tabsOf = (page) => page.getByRole('navigation', { name: 'Dossier du patient' });
const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString();
const own = { created_by: 'tom.maes@example.be', created_by_id: 'tom', cabinet_id: 'oak' };
const bill = (id, ago, more) => ({
  ...own, id, created_date: day(ago), updated_date: day(ago), patient_id: 'georges', patient_name: 'Georges Lemaire', provider_id: own.created_by, medecin_nom: 'Tom Maes',
  invoice_number: `F-${id}`, invoice_date: day(ago).slice(0, 10), type: 'PAPER', payment_method: 'CARD', oa_name: 'Mutualité chrétienne', total_amount: 3200, insurance_contribution: 2600, patient_contribution: 600, amount_paid: 0,
  invoice_lines: [{ description: `Consultation ${id}`, nomenclature_code: '101076', quantity: 1, unit_price: 3200, amount: 3200 }], ...more,
});
const billed = {
  ...withFullRecord,
  Invoice: [bill('recente', 3, { status: 'SENT' }), bill('ancienne', 500, { status: 'PAID', amount_paid: 3200 })],
  InvoiceLine: [{ ...own, id: 'l1', created_date: day(3), invoice_id: 'recente', nomenclature_code: '101076', nomenclature_label: 'Consultation au cabinet', quantity: 1, unit_price: 3200, amount: 3200 }],
};

test('Facturation : ce que le patient doit, l’attestation s’ouvre à côté, et son PDF se lit', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: billed });
  const page = await open('tom', 'Patients?patient=georges');
  await tabsOf(page).getByRole('button', { name: 'Facturation' }).click();
  const list = partOf(page, 'Attestations du patient');
  await list.getByRole('heading', { name: /Le patient doit encore 32,00/ }).waitFor();
  const writing = partOf(page, 'Nouvelle attestation');
  await writing.getByRole('combobox', { name: /Ajouter une prestation/ }).or(writing.getByPlaceholder(/Ajouter une prestation/)).first().fill('consult');

  await list.getByRole('button', { name: /^Consultation recente/ }).click();
  const paper = page.getByRole('article');
  await paper.getByRole('heading', { name: 'Facture F-recente' }).waitFor();
  for (const label of ['Au nom de', 'Créée par']) await paper.locator('div').filter({ has: page.getByText(label, { exact: true }) }).getByText('Dr Tom Maes').last().waitFor();
  await paper.getByText('Consultation au cabinet').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  const [file] = await Promise.all([page.waitForEvent('download'), paper.getByRole('button', { name: 'Télécharger PDF' }).click()]);
  const text = (await readPdfLines(new Uint8Array(fs.readFileSync(await file.path())))).lines.map((line) => line.text).join('\n');
  for (const wanted of [/Facture F-recente/, /Tom Maes/, /Georges Lemaire/, /101076/, /32,00/, /Reste dû/]) assert.match(text, wanted);
  assert.doesNotMatch(text, /undefined|null|NaN/);

  await paper.getByRole('button', { name: "Fermer l'attestation" }).click();
  assert.equal(await writing.getByPlaceholder(/Ajouter une prestation/).inputValue(), 'consult', 'la nouvelle attestation attendait');
  await list.getByRole('button', { name: 'Noter le paiement de Georges Lemaire' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Virement' }).click();
  await list.getByRole('heading', { name: 'Tout est payé' }).waitFor();
  assert.equal(server.tables.Invoice.find((i) => i.id === 'recente').amount_paid, 3200);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('Facturation sur téléphone : l’attestation remplace la liste, puis on y revient', async (t) => {
  const { open, problems } = await startApp(t, { changes: billed });
  const page = await open('tom', 'Patients?patient=georges', { size: 'phone' });
  await tabsOf(page).getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('menuitem', { name: 'Facturation' }).click();
  const row = page.getByRole('button', { name: /^Consultation ancienne/ });
  await row.click();
  await page.getByRole('heading', { name: 'Facture F-ancienne' }).waitFor();
  assert.equal(await row.isVisible(), false);
  await page.getByRole('button', { name: 'Retour à la liste' }).click();
  await row.waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne dépasse');
  assert.deepEqual(problems, []);
});

test('Médicaments : la journée du patient, et un médicament noté dans la page', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  await tabsOf(page).getByRole('button', { name: 'Médicaments' }).click();
  const tab = partOf(page, 'Médicaments du patient');
  const drug = tab.getByRole('listitem').filter({ hasText: 'Apixaban 5 mg' }).first();
  await drug.getByText('1 matin et soir').waitFor();
  await drug.getByText('Soir', { exact: true }).waitFor();

  await tab.getByRole('button', { name: 'Ajouter' }).click();
  const form = tab.getByRole('form', { name: 'Ajouter un médicament' });
  await form.getByRole('checkbox', { name: 'Médicament absent de la liste proposée' }).click();
  await form.getByPlaceholder(/nom|médicament/i).first().fill('Magnésium');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await tabsOf(page).getByRole('button', { name: 'Dossier' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /Continuer|Rester/ }).click();
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await partOf(page, 'Autres médicaments').getByText('Magnésium').waitFor();
  await form.waitFor({ state: 'detached' });
  assert.match(JSON.stringify(server.tables.Patient.find((p) => p.id === 'georges')), /Magnésium/);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('Documents : un fichier s’ajoute, se lie à une consultation et s’archive, sans fenêtre', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  await tabsOf(page).getByRole('button', { name: 'Documents' }).click();
  const [list, sheet] = ['Tout le dossier', 'Fiche ouverte'].map((name) => partOf(page, name));
  await list.getByRole('button', { name: 'Ajouter un fichier' }).click();
  const doc = new jsPDF();
  doc.text('Radio du genou', 20, 20);
  await sheet.locator('input[type=file]').setInputFiles({ name: 'radio-genou.pdf', mimeType: 'application/pdf', buffer: Buffer.from(doc.output('arraybuffer')) });
  await eventually(async () => await sheet.getByRole('textbox', { name: 'Titre' }).inputValue() === 'radio-genou', 'titre repris du fichier');
  await list.getByRole('searchbox').fill('zzz');
  await list.getByRole('searchbox').fill('');
  await sheet.getByText('radio-genou.pdf').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await sheet.getByRole('heading', { name: 'radio-genou' }).waitFor();
  const saved = () => server.tables.PatientDocument.find((d) => d.title === 'radio-genou');
  assert.deepEqual([saved().patient_id, saved().file_type], ['georges', 'application/pdf']);

  const more = async (name) => { await sheet.getByRole('button', { name: 'Autres actions du document' }).click(); await page.getByRole('menuitem', { name }).click(); };
  await more('Lier à une consultation');
  await sheet.getByRole('button', { name: /Toux depuis 10 jours/ }).click();
  await sheet.getByRole('button', { name: /^Consultation du/ }).waitFor();
  assert.equal(server.tables.Consultation.find((c) => c.id === saved().consultation_id).patient_id, 'georges');
  await more('Archiver');
  await page.getByRole('dialog').waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
  await eventually(() => server.tables.DataAccessLog.some((log) => log.resource_id === saved().id && log.action === 'VIEW'), 'la lecture est tracée');
});
