import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import { people } from './data.js';
import { withFullRecord } from './fullRecord.js';
import { eventually, startApp } from '../support/browser.js';

/** Un mot de programme, un code ou une place oubliée : rien de tout cela n'a sa place sur un papier. */
const CODES = /undefined|null|NaN|\bfalse\b|\[object|\{\{|\b[A-Z]{3,}_[A-Z]+\b|\b(DRAFT|ACTIVE|SEVERE)\b|maladie_|antecedent_|incapacite_/;
const textOf = async (bytes) => (await readPdfLines(new Uint8Array(bytes))).lines.map((line) => line.text).join('\n');

/** Garde le PDF ouvert par « Relire » au lieu de l'afficher dans un autre onglet. */
async function readAttachment(page) {
  await page.evaluate(() => {
    window.open = () => ({ location: {}, close() {} });
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { blob.arrayBuffer().then((bytes) => { window.joint = Array.from(new Uint8Array(bytes)); }); return make(blob); };
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Relire' }).click();
  await page.waitForFunction(() => window.joint);
  return textOf(await page.evaluate(() => window.joint));
}
async function sendTo(page) {
  await page.getByLabel('Numéro INAMI du destinataire').fill('1-00000-01-004');
  await page.getByLabel('Son nom').fill('Dr Peeters');
  const send = page.getByRole('button', { name: 'Préparer (envoi simulé)' });
  assert.equal(await send.isDisabled(), true, 'pas d’envoi sans l’accord du patient');
  await page.getByText("Le patient est d'accord avec cet envoi").click();
  await send.click();
  await page.getByRole('heading', { name: 'Envoi simulé' }).waitFor();
  await page.getByRole('button', { name: 'Terminer' }).click();
}
const attached = (message) => [message.recipient, message.assigned_to_patient_id, message.attachments.map((file) => [file.filename, file.content_type, file.file_url])];

test('une lettre à un confrère part avec son PDF, complet et relu', { timeout: 90_000 }, async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Lettres?modele=confrere&patient=georges');
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Envoyer par eHealthBox' }).click();
  await page.getByText(/^Il reste des vides dans la lettre : .*« … » à compléter dans le texte\.$/).waitFor();
  const text = await readAttachment(page);
  for (const part of ['Dr Tom Maes', 'Concerne : Georges Lemaire', 'Je vous adresse Georges Lemaire pour', 'Fibrillation auriculaire (2021)', 'Pneumonie (2018)', 'Prothèse de hanche droite (2019)', 'Famille : Infarctus à 58 ans (père)', 'Apixaban 5 mg, 1 matin et soir', 'Pénicilline']) {
    assert.ok(text.includes(part), `« ${part} » dans la lettre :\n${text}`);
  }
  assert.doesNotMatch(text, CODES);
  await sendTo(page);
  assert.deepEqual(attached(server.tables.EHealthBoxMessage[0]), ['10000001004', 'georges', [['Lettre à un confrère.pdf', 'application/pdf', undefined]]], 'un envoi simulé ne laisse aucune copie sur le serveur');
  assert.ok(server.tables.AuditLog.some((log) => log.action === 'EXPORT_DOCUMENT' && JSON.parse(log.details).accord_patient === true));
  assert.ok(!(server.tables.Document || []).some((document) => document.status === 'SENT'), 'simulé : la lettre n’est pas notée comme envoyée');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un document du dossier part avec son PDF', { timeout: 90_000 }, async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  await page.getByRole('button', { name: 'Documents', exact: true }).first().click();
  await page.getByRole('button', { name: "Autres façons d'ajouter un document" }).click();
  await page.getByRole('menuitem', { name: 'Nouveau document' }).click();
  await page.getByRole('button', { name: 'Document vierge' }).click();
  await page.locator('#doc-title').fill('Avis avant opération');
  await page.locator('#doc-content').fill('{{patient.name}} peut être opéré.\nÀ revoir : {{date_controle}}\n{{doctor.name}}, INAMI {{medecin.inami}}');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  const made = () => (server.tables.Document || []).find(({ title }) => title === 'Avis avant opération');
  await eventually(made, 'document enregistré');
  await page.getByRole('button', { name: 'eHealthBox', exact: true }).click();
  await page.getByText('Resté vide : date controle.').waitFor();
  const text = await readAttachment(page);
  assert.match(text, /Georges Lemaire peut être opéré\./);
  assert.match(text, /INAMI 1-00000-00-002/);
  assert.doesNotMatch(text, CODES);
  await sendTo(page);
  const [message] = server.tables.EHealthBoxMessage;
  assert.deepEqual(attached(message), ['10000001004', 'georges', [['Avis avant opération.pdf', 'application/pdf', undefined]]]);
  assert.equal(made().status, 'DRAFT', 'simulé : le document n’est pas noté comme envoyé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le dossier exporté et la copie du patient s’écrivent en mots, pas en codes', { timeout: 90_000 }, async (t) => {
  const mine = { patient_id: 'georges', created_by: people.tom.email, created_by_id: 'tom', cabinet_id: 'oak', created_date: '2026-12-01T09:00:00.000Z' };
  const { open, problems, serverProblems } = await startApp(t, { changes: {
    ...withFullRecord,
    Allergy: [{ ...mine, id: 'a1', allergen: 'Latex', severity: 'LIFE_THREATENING', status: 'ACTIVE' }],
    MedexCertificate: [{ ...mine, id: 'm1', type: 'incapacite_travail', date_debut: '2026-11-02', date_fin: '2026-11-06' }],
    ChapterIVRequest: [{ ...mine, id: 'c1', medication_name: 'Brouillon de demande', status: 'DRAFT' }, { ...mine, id: 'c2', medication_name: 'Rivaroxaban 20 mg', status: 'SUBMITTED' }],
  } });
  const page = await open('claire', 'Patients?patient=georges&tab=admin');
  await page.context().addInitScript(() => { window.print = () => { window.top.imprime = document.body.innerText; }; });
  await page.reload();
  await page.getByRole('button', { name: 'Imprimer', exact: true }).first().click();
  await page.waitForFunction(() => window.imprime);
  const copy = await page.evaluate(() => window.imprime);
  assert.match(copy, /Gravité : Vitale/);
  assert.match(copy, /Type : Incapacité de travail/);
  assert.match(copy, /Médecin : Dr Tom Maes/);
  assert.doesNotMatch(copy, CODES);

  await page.getByRole('button', { name: 'Autres actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Exporter le dossier' }).click();
  const files = [];
  page.on('download', (file) => files.push(file));
  await page.getByRole('button', { name: 'Enregistrer ici' }).click();
  await eventually(() => files.length === 2, 'deux fichiers');
  const record = await textOf(fs.readFileSync(await files.find((file) => file.suggestedFilename().endsWith('.pdf')).path()));
  assert.match(record, /Médecin : Dr Tom Maes/);
  assert.match(record, /Mesures : Tension 158\/92 mmHg, pouls 78, poids 86,5 kg/);
  assert.match(record, /Rivaroxaban 20 mg/);
  assert.doesNotMatch(record, /Brouillon de demande/, 'une demande pas encore faite reste ici');
  assert.doesNotMatch(record, CODES);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
