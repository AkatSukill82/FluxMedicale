import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/i18n/${name}`, import.meta.url), 'utf8')).phrases;
const phrases = { ...read('nl.json'), ...read('nl.modeles.json') };
/** Le néerlandais d'une phrase, tel que le dictionnaire le donne. */
const nl = (french) => { assert.ok(phrases[french], `sans traduction : ${french}`); return phrases[french]; };

test('un médecin néerlandophone consulte avec un modèle, et la note s’enregistre en néerlandais', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Consultation: [] } });
  const page = await open('tom', 'Patients?patient=marc', { language: 'nl' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'nl');
  await page.getByRole('button', { name: nl('Nouvelle consultation') }).first().click();
  const visit = page.getByRole('dialog', { name: nl('Nouvelle consultation') });
  await visit.getByRole('button', { name: nl('Autres outils') }).click();
  await page.getByRole('menuitem', { name: nl('Utiliser un modèle') }).click();

  const templates = page.getByRole('dialog', { name: nl('Utiliser un modèle') });
  await templates.getByRole('searchbox').fill('griepaal');
  await templates.getByRole('button', { name: new RegExp(`^${nl('Syndrome grippal')}`) }).click();
  await templates.waitFor({ state: 'detached' });
  const reason = visit.getByRole('textbox', { name: new RegExp(nl('Motif')) });
  assert.equal(await reason.inputValue(), nl('Syndrome grippal'));
  // Ce que le médecin écrit reste tel quel, même un mot que le dictionnaire connaît.
  await reason.fill('Grippe et fatigue');
  await visit.getByRole('textbox', { name: new RegExp(nl('Diagnostic')) }).first().fill('Influenza');
  await visit.getByRole('button', { name: nl('Terminer') }).click();
  const note = await eventually(async () => {
    const finish = page.getByRole('button', { name: nl('Enregistrer quand même') });
    if (await finish.isVisible().catch(() => false)) await finish.click().catch(() => {});
    return server.tables.Consultation[0];
  }, 'consultation enregistrée');
  assert.equal(note.motif, 'Grippe et fatigue');
  assert.match(note.diagnostic, /^Influenza/);
  assert.match(note.prescriptions, new RegExp(`^${nl('Traitement et conseils')}:\n`));
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('la langue se choisit dans le menu, et se retient', async (t) => {
  const { open, problems, serverProblems } = await startApp(t);
  const page = await open('tom', 'Patients');
  await page.getByRole('link', { name: 'Ordonnances' }).first().waitFor();
  await page.getByRole('button', { name: /Tom Maes|Compte/ }).first().click();
  await page.getByRole('button', { name: 'Nederlands' }).click();
  await page.getByRole('link', { name: nl('Ordonnances') }).first().waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'nl');
  await page.reload();
  await page.getByRole('link', { name: nl('Ordonnances') }).first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});
