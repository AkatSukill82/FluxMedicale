import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withFullRecord } from './fullRecord.js';
import { startApp } from '../support/browser.js';

test('un dossier se lit en entier même si le serveur refuse les demandes trop nombreuses', { timeout: 60_000 }, async (t) => {
  const { open, server, problems } = await startApp(t, { changes: withFullRecord, faults: { readsPerSecond: 12 } });
  const page = await open('tom', 'Patients?patient=georges');
  const list = page.getByRole('list', { name: 'Dossier du plus récent au plus ancien' });
  await list.waitFor({ timeout: 30_000 });
  await page.getByText('Encore en lecture', { exact: false }).waitFor({ state: 'hidden', timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  assert.ok(server.events.some(([what]) => what === 'DÉBORDÉ'), 'le serveur a bien refusé des lectures');
  assert.equal(await page.getByText('Pas lu', { exact: false }).count(), 0);
  await page.getByRole('button', { name: 'Labo', exact: true }).first().click();
  await page.getByRole('list', { name: 'Dossier du plus récent au plus ancien' }).getByRole('button').first().waitFor();
  assert.deepEqual(problems, []);
});
