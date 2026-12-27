import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from '../support/browser.js';
import data from './data.js';

const PAGES = {
  claire: ['Dashboard', 'Patients', 'Patients?patient=helene', 'Patients?vue=rappels', 'Agenda', 'Facturation', 'Inbox', 'Statistiques', 'Utilisateurs', 'Securite', 'Audit'],
  tom: ['Dashboard', 'Patients?patient=marc', 'Patients?vue=rappels', 'Agenda', 'Facturation', 'Inbox', 'Statistiques', 'Securite'],
  sofia: ['Dashboard', 'Patients', 'Patients?patient=helene', 'Agenda', 'Inbox', 'Stock', 'Securite'],
  noor: ['Dashboard', 'Soins', 'Patients', 'Patients?patient=helene', 'Patients?patient=helene&tab=soins', 'Patients?vue=rappels', 'Agenda', 'Lettres', 'Inbox', 'Stock', 'Securite'],
};
const NURSE = { id: 'noor', email: 'noor.aziz@example.be', full_name: 'Noor Aziz', role: 'user', fonction: 'infirmier', cabinet_id: 'oak', cabinet_membre: 'oui' };

test('chaque page s’ouvre sans erreur pour chaque rôle', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { User: [...data.User, NURSE] } });
  // Trois pages à la fois : le parcours reste court sans saturer l'ordinateur.
  const visits = Object.entries(PAGES).flatMap(([person, paths]) => paths.map((path) => [person, path]));
  await Promise.all([1, 2, 3].map(async () => {
    while (visits.length) {
      const [person, path] = visits.shift();
      const page = await open(person, path);
      await page.waitForFunction(() => (document.querySelector('main')?.innerText.trim().length || 0) > 15, null, { timeout: 15_000 })
        .catch(() => problems.push(`${person} ${path} : page vide`));
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      const text = await page.innerText('body');
      if (/n'a pas pu s'afficher|Une erreur est survenue/i.test(text)) problems.push(`${person} ${path} : écran d'erreur`);
      if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) problems.push(`${person} ${path} : déborde`);
      await page.context().close();
    }
  }));
  assert.deepEqual(problems, []);
  assert.deepEqual([...new Set(serverProblems())], []);
});

test('le secrétariat ne voit rien de médical', async (t) => {
  const { open } = await startApp(t);
  const page = await open('sofia', 'Patients?patient=helene');
  await page.getByText('Hélène', { exact: false }).first().waitFor();
  await page.waitForLoadState('networkidle');
  const text = await page.innerText('body');
  assert.doesNotMatch(text, /Pénicilline|Diabète|Metformine|Potassium/);
  assert.match(text, /Vandamme/);
});

test('ouvrir un dossier depuis la liste, puis revenir', async (t) => {
  const { open, problems } = await startApp(t);
  const page = await open('lena', 'Patients');
  await page.locator('main input:visible').first().fill('Mertens');
  await page.getByRole('row', { name: /Mertens/ }).click();
  await page.getByRole('heading', { name: 'Inès Mertens' }).waitFor();
  await page.getByRole('region', { name: 'Tout le dossier' }).getByRole('button', { name: /Créatinine à vérifier/i }).waitFor();
  await page.getByRole('link', { name: 'Retour à la liste des patients' }).click();
  await page.getByRole('heading', { name: 'Tous les patients' }).waitFor();
  assert.deepEqual(problems, []);
});
