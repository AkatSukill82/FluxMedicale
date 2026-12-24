import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from '../support/browser.js';

test('se connecter, avec un mauvais puis un bon mot de passe', async (t) => {
  const { open } = await startApp(t);
  const page = await open(null, 'Dashboard');
  await page.getByLabel('Adresse e-mail').fill('tom.maes@example.be');
  await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais');
  const submit = page.getByRole('button', { name: 'Se connecter', exact: true });
  await submit.click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByText('Tom Maes').count(), 0);
  await page.getByLabel('Mot de passe', { exact: true }).fill('le-bon-mot-de-passe');
  await submit.click();
  await page.getByText(/Tom Maes/).first().waitFor();
});
