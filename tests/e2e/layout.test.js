import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../support/browser.js';
import data from './data.js';

/** Pages dont le contenu va d'un bord à l'autre de leur cadre, avec les patients inventés. */
const PAGES = [
  'Dashboard', 'Patients', 'Patients?patient=marc', 'Patients?patient=marc&tab=admin', 'Agenda', 'Facturation', 'Facturation?vue=refused',
  'Lettres', 'Inbox', 'Services', 'Garde', 'Stock', 'Statistiques', 'Utilisateurs', 'Audit', 'Securite', 'Documentation', 'Nouveautes', 'ProfilMedecin',
];

/** Vide à gauche et à droite de ce qui se voit (textes, champs, cartes), et place de la recherche du haut. */
function readMargins() {
  const main = document.querySelector('main');
  const zone = main.getBoundingClientRect();
  let left = Infinity;
  let right = -Infinity;
  const add = (box) => {
    if (box.width < 2 || box.height < 2) return;
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  };
  for (const element of main.querySelectorAll('*')) {
    if (element.closest('.sr-only') || !element.checkVisibility()) continue;
    const style = getComputedStyle(element);
    const isPainted = style.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(style.borderTopWidth) > 0;
    if (isPainted || element.matches('h1, svg, img, input')) add(element.getBoundingClientRect());
  }
  const search = document.querySelector('header [role="search"]')?.getBoundingClientRect();
  return {
    empty: Math.round(Math.max(left - zone.left, zone.right - right)),
    shift: Math.round((left + right) / 2 - (zone.left + zone.right) / 2),
    searchShift: search ? Math.round((search.left + search.right) / 2 - (zone.left + zone.right) / 2) : 0,
  };
}

test('chaque page remplit un grand écran, au milieu, comme la recherche du haut', async (t) => {
  const nurse = { id: 'noor', email: 'noor.aziz@example.be', full_name: 'Noor Aziz', role: 'user', fonction: 'infirmier', cabinet_id: 'oak', cabinet_membre: 'oui' };
  const { open } = await startApp(t, { changes: { User: [...data.User, nurse] } });
  // « Soins » n'existe que pour l'équipe infirmière.
  const queue = [...PAGES, 'Soins', 'Patients?patient=helene&tab=soins'];
  const offCentre = [];
  await Promise.all([1, 2, 3].map(async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const page = await open(/soins/i.test(path) ? 'noor' : 'claire', path, { size: 'wide' });
      await page.locator('main h1').first().waitFor({ state: 'attached' });
      await page.waitForLoadState('networkidle');
      // La page glisse à sa place en arrivant.
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      for (const width of [1920, 2560]) {
        await page.setViewportSize({ width, height: 1000 });
        const { shift, searchShift, empty } = await page.evaluate(readMargins);
        if (Math.abs(shift) > 3 || Math.abs(searchShift) > 3) offCentre.push(`${path}, ${width} : page ${shift} px, recherche ${searchShift} px`);
        // L'accueil est une seule question, au milieu.
        if (path !== 'Dashboard' && empty > 48) offCentre.push(`${path}, ${width} : ${empty} px vides sur le côté`);
      }
      await page.context().close();
    }
  }));
  assert.deepEqual(offCentre, []);
});
