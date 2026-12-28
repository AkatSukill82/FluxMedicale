import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from '../support/browser.js';
import { unreadable } from '../support/contrast.js';
import { withFullRecord } from './fullRecord.js';

const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('dark'));
const shade = (page, selector = 'body') => page.locator(selector).first().evaluate((node) => getComputedStyle(node).backgroundColor);
const barColor = (page) => page.locator('meta[name="theme-color"]').getAttribute('content');
const DARK = JSON.stringify({ mode: 'sombre' });

test('clair, sombre ou comme l’appareil : le choix reste, sans éclair blanc à l’ouverture', async (t) => {
  const { open, problems } = await startApp(t);
  const page = await open('claire', 'Dashboard');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: /Claire Fontaine/ }).click();
  const choice = page.getByRole('group', { name: 'Clair ou sombre' });
  assert.equal(await isDark(page), false, 'clair tant que rien n’est choisi, même sur un appareil sombre');

  await choice.getByRole('button', { name: 'Sombre' }).click();
  assert.equal(await isDark(page), true);
  assert.equal(await barColor(page), '#14121C');
  await choice.getByRole('button', { name: 'Auto' }).click();
  assert.equal(await isDark(page), true);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
  assert.equal(await barColor(page), '#211D30');

  await choice.getByRole('button', { name: 'Sombre' }).click();
  await page.context().route('**/assets/*.js', (route) => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await isDark(page), true, 'sombre avant que l’app soit chargée');
  assert.deepEqual(problems.filter((problem) => !/Failed to|ERR_FAILED|Chargement/.test(problem)), []);
});

test('en mode sombre, tout reste lisible', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const check = async (path, size, steps = []) => {
    const page = await open('claire', path, { size });
    await page.evaluate((value) => localStorage.setItem('app-accessibility', value), DARK);
    await page.reload();
    await page.waitForLoadState('networkidle');
    assert.equal(await isDark(page), true);
    assert.deepEqual(await unreadable(page), [], `${path}, ${size}`);
    for (const name of steps) {
      await page.getByRole('button', { name }).first().click();
      await page.waitForTimeout(400);
      assert.deepEqual(await unreadable(page), [], `${path}, ${name}, ${size}`);
    }
    await page.context().close();
  };
  await Promise.all([
    check('Patients?patient=georges', 'computer', [/Contrôle tension et diabète/, /Labo Namur/, 'Médicaments', 'Facturation']),
    check('Patients?patient=georges', 'phone'),
    check('Agenda', 'tablet'),
  ]);
  await Promise.all([check('Facturation', 'computer'), check('Inbox', 'phone'), check('ProfilMedecin', 'tablet')]);
  await Promise.all([check('Garde', 'computer'), check('Statistiques', 'computer'), check('Dashboard', 'phone')]);
  assert.deepEqual(problems, []);
  assert.deepEqual(serverProblems(), []);
});

test('la feuille, le papier et les pages publiques restent clairs', async (t) => {
  const { open } = await startApp(t);
  const page = await open('claire', 'Lettres?modele=vierge');
  await page.evaluate((value) => localStorage.setItem('app-accessibility', value), DARK);
  await page.reload();
  await page.locator('.papier .bg-papier').first().waitFor();
  assert.equal(await isDark(page), true);
  assert.equal(await shade(page, '.papier .bg-papier'), 'rgb(255, 255, 255)');
  assert.deepEqual(await unreadable(page), [], 'encre foncée sur la feuille blanche');

  await page.emulateMedia({ media: 'print' });
  const card = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--card').trim());
  assert.equal(card, '0 0% 100%', 'imprimé sur fond blanc');
  await page.emulateMedia({ media: null });

  const { origin } = new URL(page.url());
  for (const path of ['/confidentialite', '/rendez-vous']) {
    await page.goto(origin + path);
    await page.waitForLoadState('networkidle');
    assert.equal(await isDark(page), false, `${path} reste clair`);
  }
});
