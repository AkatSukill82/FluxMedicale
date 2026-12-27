import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from '../support/browser.js';

// Fichier à part : le serveur garde l'état lu pendant cinq minutes, il vaut donc pour tout le fichier.
test('une panne se voit là où elle gêne, et la page dit quoi faire', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { hasOutage: true });
  const page = await open('tom', 'Patients?patient=marc&tab=ordonnances');
  await page.getByText(/Recip-e est en panne en ce moment/).waitFor();
  await page.getByRole('link', { name: 'Voir quoi faire' }).click();
  await page.getByRole('heading', { name: 'État des services', level: 1 }).waitFor();
  const banner = page.getByRole('status').filter({ hasText: 'Cela ne vient pas de vous' });
  await banner.getByText(/^Recip-e et MyCareNet sont perturbés/).waitFor();
  await page.getByText(/exceptionnellement prescrire sur papier/).waitFor();
  await page.getByText(/Seuls les patients de Solidaris sont touchés/).waitFor();
  await page.getByText('eHealthBox : coupure possible').waitFor();
  // Un service qui marche reste replié.
  assert.equal(await page.getByText('Lisez la carte eID du patient').isVisible(), false);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
