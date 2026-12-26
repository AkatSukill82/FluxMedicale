/**
 * Captures d'écran de l'app avec des patients inventés, pour relire l'affichage.
 *
 *   npm run capture -- tom:tablet:Agenda "claire:phone:Nouveautes#Modifier"
 *
 * Forme : personne (tom médecin, claire administratrice, `-` visiteur), taille (computer, tablet,
 * phone), page, puis `#` et les boutons à toucher, séparés par `|`. `OUTAGE=1` : services eHealth en panne.
 * `LANGUE=nl` ou `LANGUE=en` : l'app dans cette langue. `patient=georges` a un dossier bien rempli.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fullFiles, withFullRecord } from '../tests/e2e/fullRecord.js';
import { SIZES, startApp } from '../tests/support/browser.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const OUT = `${root}node_modules/.cache/captures`;

const views = process.argv.slice(2).map((view) => {
  const [, person, size, path, clicks = ''] = /^([\w-]+):(\w+):([^#]*)(?:#(.*))?$/.exec(view) || [];
  if (!SIZES[size]) throw new Error(`« ${view} » : écrivez personne:taille:page, avec computer, tablet ou phone.`);
  return { view, person: person === '-' ? null : person, size, path, clicks: clicks.split('|').filter(Boolean) };
});
const build = spawnSync(process.execPath, ['tests/e2e/run.js', '--build'], { cwd: root, stdio: 'inherit' });
if (build.status) process.exit(build.status);

fs.mkdirSync(OUT, { recursive: true });
const closing = [];
const app = await startApp({ after: (close) => closing.push(close) }, { changes: withFullRecord, files: fullFiles, hasOutage: !!process.env.OUTAGE });
for (const { view, person, size, path, clicks } of views) {
  const page = await app.open(person, path, { size, language: process.env.LANGUE || 'fr' });
  await page.waitForLoadState('networkidle').catch(() => {});
  for (const name of clicks) await page.getByRole('button', { name }).filter({ visible: true }).first().click();
  await page.waitForTimeout(600);
  const file = `${OUT}/${view.replace(/[^\p{L}\d]+/gu, '_')}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(file + (overflow > 0 ? ` : dépasse de ${overflow} pixels` : ''));
  await page.context().close();
}
for (const problem of new Set([...app.problems, ...app.serverProblems()])) console.log(`Erreur : ${problem}`);
for (const close of closing) await close();
