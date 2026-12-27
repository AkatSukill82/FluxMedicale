import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { eventually, startApp } from '../support/browser.js';
import data, { people } from './data.js';

/** Marc : DMG noté chez Tom. Hélène : DMG au cabinet, sans médecin noté, mais vue par Claire. */
const changes = {
  Patient: data.Patient.map((p) => (p.id === 'marc' ? { ...p, dmg_au_cabinet: true, dmg_medecin_id: 'tom' } : p.id === 'helene' ? { ...p, dmg_au_cabinet: true } : p)),
};
const zipOf = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()]);
  const files = unzipSync(new Uint8Array(fs.readFileSync(await file.path())));
  return Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
};
const download = async (page) => {
  await page.getByRole('button', { name: /^Télécharger \d+ dossiers?$/ }).click();
  return zipOf(page, () => page.getByRole('alertdialog').getByRole('button', { name: 'Télécharger' }).click());
};

test('un médecin part avec ses patients DMG : il demande, l’administratrice accepte, le fichier contient les siens', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const doctor = await open('tom', 'Statistiques?onglet=dmg');
  await doctor.getByText('patient a son DMG chez vous').waitFor();
  await doctor.getByRole('heading', { name: 'Chez qui est le DMG de ce patient ?' }).waitFor();
  assert.equal(await doctor.getByRole('button', { name: /^Télécharger/ }).count(), 0, 'rien à télécharger sans accord');
  await doctor.getByRole('button', { name: 'Demander à partir avec mes patients' }).click();
  const send = doctor.getByRole('button', { name: 'Envoyer la demande' });
  assert.ok(await send.isDisabled(), 'les patients doivent être informés');
  await doctor.getByLabel(/Un mot pour l'administrateur/).fill('Départ fin janvier');
  await doctor.getByRole('checkbox', { name: /Mes patients savent/ }).click();
  await send.click();
  await doctor.getByText(/Elle attend la réponse d'un administrateur/).waitFor();

  const admin = await open('claire', 'Utilisateurs?onglet=cabinets');
  const request = admin.getByRole('listitem').filter({ hasText: 'Dr Tom Maes, avec 1 patient DMG' });
  await request.getByText('Départ fin janvier').waitFor();
  await request.getByRole('button', { name: 'Accepter' }).click();
  await admin.getByText('Accepté : le médecin peut télécharger ses dossiers').waitFor();
  await request.waitFor({ state: 'detached' });

  await doctor.reload();
  await doctor.getByText(/^Claire Fontaine a accepté le/).waitFor();
  const files = await download(doctor);
  const records = Object.entries(files).filter(([name]) => name.endsWith('.xml'));
  assert.equal(records.length, 1);
  assert.match(records[0][1], /Delvaux/);
  assert.match(records[0][1], /10000000002/, 'son numéro INAMI');
  assert.match(files['liste.csv'], /Marc Delvaux/);
  await doctor.getByText('1 dossier dans 1 fichier, dans vos téléchargements.').waitFor();
  assert.ok(server.tables.AuditLog.some((log) => log.action === 'DEPARTURE_EXPORT'), 'l’export laisse une trace');
  assert.equal(server.tables.Patient.find(({ id }) => id === 'marc').cabinet_id, 'oak', 'le cabinet garde les siens');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le médecin d’un DMG sans nom se note en un geste, puis se corrige dans la fiche', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const page = await open('claire', 'Statistiques?onglet=dmg', { size: 'phone' });
  await page.getByRole('button', { name: 'Noter chez moi celui que je vois le plus' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Oui, noter' }).click();
  await eventually(() => server.tables.Patient.find(({ id }) => id === 'helene').dmg_medecin_id === 'claire', 'DMG noté chez Claire');
  await page.getByText('patient a son DMG chez vous').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne dépasse');

  const record = await open('claire', 'Patients?patient=helene&tab=admin');
  await record.getByText('Dr Claire Fontaine').first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('changer de logiciel : l’administratrice emporte tous les dossiers en PMF, un médecin non', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const doctor = await open('tom', 'ProfilMedecin?onglet=securite');
  await doctor.waitForLoadState('networkidle');
  assert.equal(await doctor.getByText('Changer de logiciel').count(), 0);

  const page = await open('claire', 'ProfilMedecin?onglet=securite');
  await page.getByRole('button', { name: "Préparer l'export" }).click();
  const files = await download(page);
  const text = Object.entries(files).filter(([name]) => name.endsWith('.xml')).map(([, content]) => content).join('\n');
  for (const name of ['Vandamme', 'Delvaux', 'Lambert']) assert.match(text, new RegExp(name));
  assert.doesNotMatch(text, /Mertens/, 'patiente d’un autre cabinet');
  assert.match(text, /Metformine/);
  assert.match(files['LISEZ-MOI.txt'], /PMF/);
  assert.ok(server.tables.AuditLog.some((log) => /EXPORT/.test(log.action)));
  assert.deepEqual([...problems, ...serverProblems()], []);
  assert.ok(people.claire);
});
