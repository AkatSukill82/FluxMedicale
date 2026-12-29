import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../support/browser.js';
import { withFullRecord } from './fullRecord.js';

/** Vrais écrans, en points : petit téléphone, pliants fermés et ouverts, tablettes, téléphones couchés. */
const SCREENS = [
  [320, 568], [365, 403], [393, 852], [466, 678], [626, 890], [690, 829], [744, 1133], [816, 610], [820, 1180], [890, 626], [667, 375], [852, 393],
];
const PAGES = [
  'Dashboard', 'Patients', 'Patients?vue=rappels', 'Patients?patient=georges', 'Patients?patient=georges&tab=ordonnances', 'Agenda', 'Facturation',
  'Inbox', 'Garde', 'Stock', 'Utilisateurs', 'ProfilMedecin',
];

/** Ce qui ne va pas à cette taille : page trop large, onglets sur deux lignes, menu qui se chevauche. */
function findFaults() {
  const faults = [];
  const main = document.querySelector('main');
  if (document.documentElement.scrollWidth > window.innerWidth + 1 || main.scrollWidth > main.clientWidth + 1) faults.push('trop large');
  const tabs = [...document.querySelectorAll('nav[aria-label="Dossier du patient"] button')].filter((tab) => tab.checkVisibility() && !tab.closest('[aria-hidden="true"]'));
  if (new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))).size > 1) faults.push('onglets sur deux lignes');
  const rail = document.querySelector('aside nav');
  if (rail?.checkVisibility() && rail.scrollHeight > rail.clientHeight + 1) faults.push('menu trop haut');
  return faults;
}

/** Imite un appareil réel : taille, pli, encoche et barre du bas. */
async function become(page, { width, height, fold, insets }) {
  page.device ||= await page.context().newCDPSession(page);
  await page.device.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: true, ...(fold && { displayFeature: { orientation: 'vertical', offset: fold, maskLength: 0 } }),
  });
  if (insets) await page.device.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.waitForFunction((expected) => window.innerWidth === expected, width);
}

test('les pages tiennent sur les téléphones, les pliants et les tablettes', async (t) => {
  const { open, problems } = await startApp(t, { changes: withFullRecord });
  const found = [];
  const queue = [...PAGES];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const page = await open('claire', path, { size: 'phone' });
      await page.locator('main h1').first().waitFor({ state: 'attached' });
      await page.waitForLoadState('networkidle');
      for (const [width, height] of SCREENS) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(120);
        for (const fault of await page.evaluate(findFaults)) found.push(`${path} en ${width} × ${height} : ${fault}`);
      }
      await page.close();
    }
  }));
  assert.deepEqual(found, []);
  assert.deepEqual(problems, []);
});

test("rien ne passe sous l'heure, l'encoche ou la barre du bas", async (t) => {
  const { open } = await startApp(t, { changes: withFullRecord });
  const page = await open('claire', 'Patients?patient=georges', { size: 'phone' });
  await become(page, { width: 393, height: 852, insets: { top: 59, bottom: 34, left: 0, right: 0 } });
  const search = page.locator('header [role="search"]');
  const bar = page.locator('nav[aria-label="FluxMed"]:visible');
  assert.ok((await search.boundingBox()).y >= 59, "la recherche est sous l'heure");
  const upright = await bar.boundingBox();
  assert.ok(852 - (upright.y + upright.height) <= 1, 'un vide reste sous la barre du bas');

  await become(page, { width: 852, height: 393, insets: { top: 0, bottom: 21, left: 59, right: 59 } });
  assert.ok((await bar.boundingBox()).x >= 59, "le menu est sous l'encoche");
  const place = await search.boundingBox();
  assert.ok(place.x + place.width <= 852 - 59);
});

test('un appareil qui se plie garde le texte commencé, et le pli passe entre les colonnes', async (t) => {
  const { open } = await startApp(t, { changes: withFullRecord });
  const page = await open('claire', 'Patients?patient=georges&tab=visite', { size: 'phone' });
  await become(page, { width: 382, height: 820 });
  const note = page.locator('textarea:visible').first();
  await note.fill('Toux depuis trois jours');
  for (const [width, height, fold] of [[884, 1104, 442], [382, 820], [820, 390]]) {
    await become(page, { width, height, fold });
    const kept = await page.locator('textarea').evaluateAll((all) => all.map((area) => area.value));
    assert.ok(kept.includes('Toux depuis trois jours'), `texte perdu en ${width} × ${height}`);
    assert.match(page.url(), /tab=visite/);
  }

  const reading = await open('claire', 'Patients?patient=georges', { size: 'tablet' });
  for (const [width, height] of [[884, 1104], [816, 610]]) {
    await become(reading, { width, height, fold: width / 2 });
    const [end, start] = await reading.locator('.au-pli').evaluate((grid) => {
      const { gridTemplateColumns, columnGap } = getComputedStyle(grid);
      const edge = grid.getBoundingClientRect().left + parseFloat(gridTemplateColumns);
      return [edge, edge + parseFloat(columnGap)];
    });
    assert.ok(end <= width / 2 && width / 2 <= start, `le pli de ${width} coupe une colonne (${end} à ${start})`);
  }
});
