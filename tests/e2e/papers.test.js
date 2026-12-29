import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { readPdfLines } from '../../src/components/import/parse/pdfText.js';
import data, { people } from './data.js';
import { withFullRecord } from './fullRecord.js';
import { eventually, startApp } from '../support/browser.js';

const picture = (base64) => Buffer.from(base64, 'base64');
const LOGO = picture('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGPQyIvSyIsCAAYzAeFLPhAbAAAAAElFTkSuQmCC');
const SIGNATURE = picture('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGOQ08iT08gDAARTAWnUPdYGAAAAAElFTkSuQmCC');
/** Un compte dont le nom vient de la connexion, avec les images de l'ancienne version. */
const changes = {
  ...withFullRecord,
  User: data.User.map((user) => (user.id === 'tom' ? { ...user, full_name: 'tmaes44', adresse_cabinet: 'Rue du Chêne 2, 5000 Namur', telephone_cabinet: '081 00 00 00', logo_url: 'https://example.com/ancien-logo.png' } : user)),
  PrescriptionTemplate: [{
    id: 'modele', created_by: people.tom.email, created_by_id: 'tom', medecin_email: people.tom.email,
    cabinet_name: 'Dr. tmaes44', logo_url: 'https://example.com/ancien-logo.png', signature_url: 'https://example.com/ancienne-signature.png',
  }],
};

test('le médecin choisit son nom, son logo et sa signature, et les retire quand il veut', { timeout: 120_000 }, async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes });
  const asked = [];
  const openApp = async (path) => {
    const page = await open('tom', path);
    await page.context().route('https://example.com/**', (route) => {
      asked.push(route.request().url());
      return route.fulfill({ body: route.request().url().includes('signature') ? SIGNATURE : LOGO, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.context().route('**/CreateFileSignedUrl', (route) => route.fulfill({ json: { signed_url: 'https://example.com/signature.png' }, headers: { 'Access-Control-Allow-Origin': '*' } }));
    return page;
  };
  const prescription = async () => {
    const page = await openApp('Patients?patient=georges');
    await page.getByRole('button', { name: 'Médicaments', exact: true }).first().click();
    await page.getByRole('button', { name: 'Imprimer, télécharger ou prévenir le patient' }).first().click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger', exact: true }).click()]);
    const bytes = fs.readFileSync(await file.path());
    const text = (await readPdfLines(new Uint8Array(bytes))).lines.map((line) => line.text).join('\n');
    await page.close();
    return { text, images: new Set(bytes.toString('latin1').match(/\/I\d+ \d+ 0 R/g)).size };
  };
  const tom = () => server.tables.User.find(({ id }) => id === 'tom');
  const template = () => server.tables.PrescriptionTemplate.find(({ id }) => id === 'modele');

  const before = await prescription();
  assert.equal(before.images, 0, 'aucune image que le médecin n’a pas choisie');
  assert.match(before.text, /Signature et cachet/);

  const page = await openApp('ProfilMedecin?onglet=profil');
  await page.getByText('C\'est votre nom de connexion', { exact: false }).waitFor();
  await page.getByLabel('Prénom et nom').fill('Dr Tom Maes');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await eventually(() => tom().nom_affiche === 'Tom Maes', 'nom enregistré, sans titre');

  const [logo, signature] = ['Logo', 'Signature'].map((name) => page.getByRole('group', { name, exact: true }));
  await page.getByLabel('Logo : image').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: LOGO });
  await logo.getByRole('button', { name: 'Retirer' }).waitFor();
  assert.match(tom().logo_papiers, /^https:/);

  await signature.getByRole('button', { name: "Signer à l'écran" }).click();
  const dialog = page.getByRole('dialog', { name: 'Votre signature' });
  const save = dialog.getByRole('button', { name: 'Enregistrer' });
  assert.equal(await save.isDisabled(), true, 'une feuille vide ne s’enregistre pas');
  const sheet = await dialog.getByRole('img', { name: 'Cadre pour signer' }).boundingBox();
  await page.mouse.move(sheet.x + 60, sheet.y + 60);
  await page.mouse.down();
  for (let i = 1; i < 12; i += 1) await page.mouse.move(sheet.x + 60 + i * 20, sheet.y + 60 + (i % 3) * 15);
  await page.mouse.up();
  await save.click();
  await dialog.waitFor({ state: 'hidden' });
  await signature.getByRole('button', { name: 'Retirer' }).waitFor();
  assert.match(template().signature_papiers, /^prive\//, 'la signature reste un fichier privé');

  const signed = await prescription();
  assert.equal(signed.images, 2);
  assert.match(signed.text, /Dr Tom Maes/);
  assert.doesNotMatch(signed.text, /tmaes44|Dr\. |undefined|null/);

  await signature.getByRole('button', { name: 'Retirer' }).click();
  await eventually(() => !template().signature_papiers, 'signature retirée');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await eventually(() => template().signature_papiers, 'signature remise');
  await logo.getByRole('button', { name: 'Retirer' }).click();
  await signature.getByRole('button', { name: 'Retirer' }).click();
  await eventually(() => !tom().logo_papiers && !template().signature_papiers, 'images retirées');
  assert.equal((await prescription()).images, 0);

  assert.deepEqual(asked.filter((url) => url.includes('ancien')), [], 'les images de l’ancienne version ne sont plus lues');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
