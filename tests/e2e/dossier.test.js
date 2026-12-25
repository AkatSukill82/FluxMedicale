import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { jsPDF } from 'jspdf';
import { parseImport } from '../../src/components/import/parse/index.js';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import { eventually, startApp } from '../support/browser.js';
import data from './data.js';
import { file, item, message, nissOf, patientFolder, text, transaction } from '../unit/importFixtures.js';

const claire = data.User.find((user) => user.id === 'claire');
const pdf = (...lines) => { const doc = new jsPDF(); lines.forEach((line, i) => doc.text(line, 14, 20 + i * 8)); return Buffer.from(doc.output('arraybuffer')); };
const marc = data.Patient.find((patient) => patient.id === 'marc');
const born = marc.birthDate.split('-').reverse().join('/');
const letter = { ...data.Vaccination[0], id: 'doc-letter', patient_id: 'marc', title: 'Lettre du cardiologue', document_type: 'courrier', document_date: '2026-10-14', file_name: 'lettre.pdf', file_type: 'application/pdf', file_uri: 'prive/lettre', vaccine_name: undefined, vaccine_type: undefined, vaccination_date: undefined, next_dose_date: undefined };

async function openMenu(page, action) {
  await page.getByRole('navigation', { name: 'Dossier du patient' }).waitFor();
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: action }).click();
}
const pick = async (page, files) => {
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choisir le fichier' }).click();
  await (await picker).setFiles(files);
};

test('exporter un dossier : le PDF et le SMF s’enregistrent, avec une trace', async (t) => {
  const secret = { ...letter, id: 'doc-secret', title: 'Compte rendu privé', is_confidential: true, file_uri: 'prive/secret' };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { PatientDocument: [letter, secret] }, files: { 'prive/lettre': pdf('Cher confrère') } });
  const page = await open('claire', 'Patients?patient=marc', { size: 'tablet' });
  await openMenu(page, 'Exporter le dossier');
  await page.getByText("Joindre aussi l'élément marqué confidentiel").waitFor();
  const downloads = [];
  page.on('download', (download) => downloads.push(download));
  await page.getByRole('button', { name: 'Enregistrer ici' }).click();
  await page.getByText('Dossier exporté').waitFor();
  await eventually(() => downloads.length === 2, 'deux fichiers');
  const names = downloads.map((download) => download.suggestedFilename()).sort();
  assert.match(names.join(' '), /^dossier-[\d-]+-smf\.xml dossier-[\d-]+\.pdf$/);
  const xml = fs.readFileSync(await downloads.find((download) => download.suggestedFilename().endsWith('.xml')).path());
  const { patients: [read], problems: errors } = await parseImport([new File([xml], 'a.xml')]);
  assert.deepEqual([errors, read.identity.family, read.identity.birthDate], [[], 'Delvaux', marc.birthDate]);
  assert.deepEqual(read.medications.map((m) => m.name), ['Bisoprolol 2,5 mg']);
  const printed = await readPdfLines(new Uint8Array(fs.readFileSync(await downloads.find((download) => download.suggestedFilename().endsWith('.pdf')).path())));
  assert.ok(printed.lines.some(({ text }) => text === 'Dossier de Marc Delvaux') && !printed.lines.some(({ text }) => /undefined|null|false|NaN/.test(text)), 'un PDF lisible, sans mot de programme');
  assert.ok(read.documents.some((d) => d.file.mime === 'application/pdf' && Buffer.from(d.file.base64, 'base64').subarray(0, 5).toString() === '%PDF-'), 'la lettre est jointe');
  assert.ok(!JSON.stringify(read).includes('Brouillon de Claire'));
  assert.ok(!JSON.stringify(read).includes('Compte rendu privé'), 'un document confidentiel reste ici sans choix du médecin');
  await page.getByText('1 consultation non terminée').waitFor();
  await page.getByText('1 élément marqué confidentiel').waitFor();
  assert.ok(server.tables.DataAccessLog.some((log) => log.patient_id === 'marc' && log.action === 'EXPORT'));
  assert.deepEqual([problems, serverProblems()], [[], []]);
});

test('envoyer un dossier par eHealthBox : l’accord du patient d’abord, et l’envoi reste dit simulé', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=marc', { size: 'phone' });
  await openMenu(page, 'Exporter le dossier');
  await page.getByRole('button', { name: 'Envoyer par eHealthBox' }).click();
  await page.getByLabel('Numéro INAMI du destinataire').fill('1-00000-01-004');
  await page.getByLabel('Son nom').fill('Dr Peeters');
  const send = page.getByRole('button', { name: 'Préparer (envoi simulé)' });
  assert.equal(await send.isDisabled(), true);
  await page.getByText("Le patient est d'accord avec cet envoi").click();
  await send.click();
  await page.getByRole('heading', { name: 'Envoi simulé' }).waitFor();
  const [sent] = server.tables.EHealthBoxMessage;
  assert.deepEqual([sent.recipient, sent.assigned_to_patient_id, sent.attachments.map((a) => [a.content_type, a.file_url])], ['10000001004', 'marc', [['application/pdf', undefined], ['application/xml', undefined]]], 'aucune copie du dossier ne reste sur le serveur');
  assert.ok(server.tables.AuditLog.some((log) => log.action === 'EXPORT_DOSSIER' && JSON.parse(log.details).accord_patient === true));
  assert.deepEqual([problems, serverProblems()], [[], []]);
});

test('un PDF reçu se relit ligne par ligne, puis rejoint le dossier', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=marc', { size: 'tablet' });
  await openMenu(page, 'Ajouter un dossier reçu');
  await pick(page, { name: 'ancien-dossier.pdf', mimeType: 'application/pdf', buffer: pdf('Dossier de Marc Delvaux', `Date de naissance : ${born}`, 'Allergies', 'Latex (urticaire)', 'Antécédents', '04/05/1965 Appendicectomie', 'Traitement en cours', 'Ramipril 5 mg 1 le matin', 'Vaccins', '14/10/2025 Vaxigrip lot AB12') });
  await page.getByText('Sera ajouté au dossier de').waitFor();
  await page.getByRole('combobox', { name: /Appendicectomie/ }).click();
  await page.getByRole('option', { name: 'Opération' }).click();
  await page.getByRole('heading', { name: /Opérations 1/ }).waitFor();
  await page.getByRole('button', { name: 'Ajouter au dossier' }).click();
  await page.getByRole('heading', { name: 'Ajouté au dossier' }).waitFor();
  const of = (entity) => server.tables[entity].filter((record) => record.patient_id === 'marc' && record.import_ref);
  assert.deepEqual(of('MedicalHistory').map((r) => [r.type, r.title, r.date_onset]).sort(), [['allergie', 'Latex', undefined], ['chirurgie', 'Appendicectomie', '1965-05-04']]);
  assert.deepEqual(of('Vaccination').map((r) => [r.vaccine_name, r.vaccination_date, r.lot_number, r.cabinet_id]), [['Vaxigrip', '2025-10-14', 'AB12', 'oak']]);
  assert.match(server.tables.Patient.find((p) => p.id === 'marc').medicaments_actuels, /Ramipril 5 mg/);
  assert.deepEqual(of('PatientDocument').map((r) => r.file_type), ['application/pdf']);
  assert.equal(server.tables.Patient.length, data.Patient.length, 'aucun dossier en double');
  assert.deepEqual([problems, serverProblems()], [[], []]);
});

test('le dossier d’une autre personne n’entre pas dans celui-ci', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('claire', 'Patients?patient=marc', { size: 'phone' });
  await openMenu(page, 'Ajouter un dossier reçu');
  await pick(page, { name: 'autre.xml', mimeType: 'text/xml', buffer: Buffer.from(await file(message(patientFolder({ niss: nissOf('010203', 12) }))).arrayBuffer()) });
  await page.getByText(/Ce fichier concerne une autre personne/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Ajouter au dossier' }).isDisabled(), true);
  assert.equal(server.tables.MedicalHistory?.some((r) => r.import_ref) || false, false);
});

test('eHealthBox : un résultat de laboratoire en XML rejoint le bon patient, avec son laboratoire', async (t) => {
  const lab = transaction('labresult', item('requestnumber', text('D-42')) + item('lab', '<content><cd S="LOCAL" SV="1.0" SL="L" DN="Glucose">GLU</cd></content><content><decimal>92</decimal><unit><cd S="CD-UNIT" SV="1.0">mg/dl</cd></unit></content>'))
    .replace('<author><hcparty>', '<author><hcparty><id S="ID-HCPARTY" SV="1.0">81234567</id><cd S="CD-HCPARTY" SV="1.0">orglaboratory</cd><name>Labo du Parc</name></hcparty><hcparty>');
  const xml = message(patientFolder({ family: 'Delvaux', given: 'Marc', birth: `<date>${marc.birthDate}</date>` }, lab));
  const box = { id: 'msg-lab', created_by: claire.email, created_by_id: claire.id, created_date: letter.created_date, message_id: 'EHB-1', sender: '81234567', sender_name: 'Labo du Parc', subject: 'Résultats', content: 'Voir le fichier', message_type: 'LAB_RESULT', received_date: letter.created_date, status: 'UNREAD', attachments: [{ filename: 'resultat.xml', content_type: 'application/xml', file_url: 'prive/labo' }] };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { EHealthBoxMessage: [box] }, files: { 'prive/labo': Buffer.from(xml) } });
  const page = await open('claire', 'Inbox', { size: 'computer' });
  await page.getByRole('button', { name: /Résultats/ }).click();
  await page.getByRole('button', { name: 'Ajouter au dossier' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Marc Delvaux', { exact: false }).first().waitFor();
  await dialog.getByText('Labo du Parc, INAMI 81234567').waitFor();
  await dialog.getByRole('button', { name: 'Ajouter au dossier' }).click();
  await dialog.getByRole('button', { name: 'Terminer' }).click();
  const [saved] = server.tables.LabResult.filter((r) => r.patient_id === 'marc');
  assert.deepEqual([saved.laboratory_name, saved.laboratory_code, saved.order_number, saved.source, saved.source_message_id, saved.results[0].value], ['Labo du Parc', '81234567', 'D-42', 'ehealthbox', 'EHB-1', '92']);
  await eventually(() => server.tables.EHealthBoxMessage[0].status === 'ASSIGNED', 'message rangé');
  assert.equal(server.tables.EHealthBoxMessage[0].assigned_to_patient_id, 'marc');
  const record = await open('claire', 'Patients?patient=marc', { size: 'tablet' });
  // Le menu du dossier, pas celui de l'application, qui porte le même nom et s'affiche avant lui.
  await record.getByRole('navigation', { name: 'Dossier du patient' }).getByRole('button', { name: /^Plus/ }).click();
  await record.getByRole('menuitem', { name: 'Laboratoire' }).click();
  await record.getByText('INAMI 81234567, demande D-42, reçu par eHealthBox').waitFor();
  assert.deepEqual([problems, serverProblems()], [[], []]);
});
