import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import { fullFiles, withFullRecord } from './fullRecord.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/i18n/${name}`, import.meta.url), 'utf8')).phrases;
const phrases = { ...read('nl.json'), ...read('nl.modeles.json') };
/** Le néerlandais d'une phrase, tel que le dictionnaire le donne. */
const nl = (french) => { assert.ok(phrases[french], `sans traduction : ${french}`); return phrases[french]; };

test('un médecin néerlandophone consulte avec un modèle, et la note s’enregistre en néerlandais', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { Consultation: [] } });
  const page = await open('tom', 'Patients?patient=marc', { language: 'nl' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'nl');
  await page.getByRole('button', { name: 'Raadpleging', exact: true }).click();
  const visit = page.getByRole('region', { name: nl('Nouvelle consultation') });
  await visit.getByRole('button', { name: nl('Utiliser un modèle') }).click();

  const templates = page.getByRole('region', { name: nl('Utiliser un modèle') });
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
  await page.waitForLoadState('networkidle');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

/** Mots qui trahissent une phrase restée en français. Les noms propres et le texte du médecin n'en sont pas. */
const FRENCH = /(?<![\p{L}'’-])(le|la|les|des|du|une|est|sont|avec|pour|dans|aucune?|vous|votre|sur|et|ou|pas|cette?|enregistrer|ajouter|voir|chercher)(?![\p{L}'’-])/iu;

/** Ce que le médecin a écrit dans le dossier inventé reste dans sa langue. */
const WRITTEN = /Revoir la tension|Rue des Tilleuls|Pas de réanimation/;
const PAGES = [
  'Dashboard', 'Patients', 'Patients?patient=georges', 'Patients?patient=georges&tab=admin', 'Patients?patient=georges&tab=antecedents', 'Patients?patient=georges&tab=suivi',
  'Patients?patient=georges&tab=labo', 'Patients?patient=georges&tab=documents', 'Patients?patient=georges&tab=ordonnances', 'Patients?patient=georges&tab=billing', 'Patients?patient=georges&action=consultation', 'Agenda', 'Prescriptions', 'Facturation', 'Lettres', 'Inbox', 'ProfilMedecin', 'Services', 'Garde', 'Stock', 'Statistiques', 'Documentation',
];

/** Textes visibles que l'app a écrits elle-même. */
const ownTexts = () => {
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement } = walker.currentNode;
    if (data.trim() && parentElement.checkVisibility() && !parentElement.closest('[translate="no"], script, style, textarea')) found.push(data.trim());
  }
  return [...found, ...[...document.querySelectorAll('[placeholder], [aria-label]')].filter((el) => !el.closest('[translate="no"]')).flatMap((el) => [el.placeholder, el.ariaLabel].filter(Boolean))];
};

test('en anglais, aucun écran courant ne garde de phrase française', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: withFullRecord, files: fullFiles });
  const page = await open('tom', 'Patients');
  await page.getByRole('button', { name: /Tom Maes|Compte/ }).first().click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('link', { name: 'Prescriptions' }).first().waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  const left = [];
  const queue = [...PAGES];
  const origin = page.url();
  await Promise.all([1, 2, 3].map(async () => {
    const tab = await page.context().newPage();
    for (let path = queue.shift(); path; path = queue.shift()) {
      await tab.goto(new URL(path, origin).href);
      await tab.locator('main h1').first().waitFor({ state: 'attached' });
      await tab.waitForLoadState('networkidle');
      left.push(...(await tab.evaluate(ownTexts)).filter((text) => FRENCH.test(text) && !WRITTEN.test(text)).map((text) => `${path} : ${text.slice(0, 120)}`));
    }
  }));
  await page.waitForLoadState('networkidle');
  assert.deepEqual([...new Set(left)], []);
  assert.deepEqual([...problems, ...serverProblems()], []);
});
