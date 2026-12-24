import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import mammoth from 'mammoth';
import data, { people } from './data.js';
import { eventually, startApp } from '../support/browser.js';

const LETTERHEAD = { adresse_cabinet: 'Rue du Chêne 2, 5000 Namur', telephone_cabinet: '081 00 00 00', iban: 'BE68539007547034' };
const User = Object.values({ ...people, claire: { ...people.claire, ...LETTERHEAD } });
const [model] = data.Patient;
const TOWNS = ['Namur', 'Dinant', 'Ciney', 'Andenne'];
const crowd = Array.from({ length: 52 }, (_, i) => ({
  ...model, id: `p${i}`, allergies: '', antecedents_medicaux: '', medicaments_actuels: '',
  name: [{ use: 'official', family: `Famille${String(i).padStart(2, '0')}`, given: ['Alix'] }],
  address: [{ line: [`Rue du Test ${i + 1}`], postalCode: '5000', city: TOWNS[i % 4], country: 'BE' }],
}));

const text = (page) => page.getByRole('textbox', { name: 'Texte de la lettre' });
const audits = (server, action) => (server.tables.AuditLog || []).filter((l) => l.action === action);
/** Garde ce qui part à l'imprimante au lieu d'ouvrir la fenêtre d'impression. */
const catchPrint = (page) => page.context().addInitScript(() => {
  window.print = () => { window.top.imprime = document.documentElement.outerHTML; };
});
const printed = async (page) => {
  await page.waitForFunction(() => window.imprime);
  return page.evaluate(() => window.imprime);
};
/** Le même document, passé par la vraie mise en page de l'imprimante. */
async function toPaper(page, html) {
  const sheet = await page.context().newPage();
  await sheet.setContent(html);
  const pdf = (await sheet.pdf({ preferCSSPageSize: true })).toString('latin1');
  const pages = await sheet.evaluate(() => [...document.querySelectorAll('.page')].map((p) => p.innerText.replace(/\s+/g, ' ').trim()));
  await sheet.close();
  return { count: (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, pages };
}

test('une même lettre pour 52 patients : chacun a la sienne, avec son nom et le compte du médecin', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User, Patient: crowd } });
  const page = await open('claire', 'Lettres?modele=vierge');
  await catchPrint(page);
  await text(page).click();
  const macro = async (search, name) => {
    await page.getByRole('button', { name: 'Macros' }).click();
    await page.getByLabel('Chercher une macro').fill(search);
    await page.getByRole('button', { name, exact: false }).first().click();
  };
  await page.keyboard.type('Pour ');
  await macro('prénom et', 'Prénom et nom');
  await page.keyboard.type(', compte ');
  await macro('iban', 'Numéro de compte');
  await page.keyboard.type('.');
  await page.keyboard.press('Enter');

  await page.getByRole('button', { name: 'Tableau', exact: true }).click();
  await page.getByRole('button', { name: '3 colonnes, 2 lignes' }).click();
  await page.keyboard.type('Examen');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Date');
  assert.equal(await text(page).locator('tr').count(), 2);
  assert.equal(await text(page).locator('th, td').count(), 6);

  await page.getByRole('button', { name: 'Destinataires' }).click();
  await page.getByRole('button', { name: 'Ajouter un groupe' }).click();
  await page.getByRole('menuitem', { name: 'Tous les patients' }).click();
  await page.getByText('52 patients ajoutés.').waitFor();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await text(page).getByText('Alix Famille00').waitFor();
  await page.getByRole('button', { name: 'Lettre suivante' }).click();
  await text(page).getByText('Alix Famille01').waitFor();
  await text(page).getByText('BE68 5390 0754 7034').waitFor();

  // La lettre s'enregistre seule, sans le nom d'aucun patient.
  const letter = await eventually(() => (server.tables.Letter || []).find((l) => l.content_html.includes('Examen')), 'lettre enregistrée');
  assert.equal(letter.cabinet_id, 'oak');
  assert.ok(!/Famille\d\d/.test(JSON.stringify(letter)), 'aucun nom dans la lettre commune');

  await page.getByRole('button', { name: 'Imprimer', exact: true }).click();
  await page.getByRole('button', { name: 'Imprimer 52 lettres' }).click();
  const paper = await toPaper(page, await printed(page));
  // 52 lettres d'une page, un dos blanc entre deux patients.
  assert.equal(paper.count, 103);
  const written = paper.pages.filter(Boolean);
  assert.equal(written.length, 52);
  written.forEach((content, i) => {
    const name = `Alix Famille${String(i).padStart(2, '0')}`;
    assert.ok(content.includes(`Pour ${name}, compte BE68 5390 0754 7034.`), `lettre ${i + 1} : ${content.slice(0, 200)}`);
    assert.equal(content.match(/Famille\d\d/g).length, 1, 'un seul patient par lettre');
  });
  assert.equal(audits(server, 'LETTERS_PRINT').length > 0, true, 'impression notée');

  await page.getByRole('button', { name: 'Garder une copie' }).click();
  await page.getByText('Une copie est dans chaque dossier').waitFor();
  const copies = (server.tables.Document || []).filter((d) => d.tags?.includes('lettre'));
  assert.equal(copies.length, 52);
  assert.equal(new Set(copies.map((d) => d.patient_id)).size, 52);
  copies.forEach((d) => assert.ok(d.content_html.includes(`Famille${d.patient_id.slice(1).padStart(2, '0')}`), 'bonne lettre dans le bon dossier'));

  // Le fichier Word porte les mêmes lettres.
  await page.getByRole('button', { name: 'Autres actions' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Télécharger en Word' }).click()]);
  const { value: word } = await mammoth.convertToHtml({ buffer: readFileSync(await file.path()) });
  assert.equal(new Set(word.match(/Famille\d\d/g)).size, 52);
  assert.equal(word.match(/Examen/g).length, 52);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une longue lettre passe à la page suivante au même endroit à l’écran et sur papier', async (t) => {
  const { open, problems } = await startApp(t, { changes: { User } });
  const page = await open('claire', 'Lettres?modele=vierge');
  await catchPrint(page);
  await text(page).click();
  await page.evaluate(() => {
    const lines = Array.from({ length: 90 }, (_, i) => `<p>Phrase numéro ${i + 1}, assez longue pour tenir sur une ligne et demie de la feuille quand elle est imprimée en Arial 11.</p>`).join('');
    const clipboard = new DataTransfer();
    clipboard.setData('text/html', lines);
    document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }));
  });
  const shown = await eventually(async () => { const [, n] = /(\d+) pages/.exec(await page.locator('footer').innerText()) || []; return Number(n) > 2 && Number(n); }, 'plusieurs pages à l’écran');
  await page.getByRole('button', { name: 'Imprimer', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imprimer', exact: true }).click();
  const paper = await toPaper(page, await printed(page));
  assert.equal(paper.count, shown);
  assert.equal(paper.pages.length, shown);
  const numbers = paper.pages.flatMap((p) => [...p.matchAll(/numéro (\d+)/g)].map(([, n]) => Number(n)));
  assert.deepEqual(numbers, Array.from({ length: 90 }, (_, i) => i + 1), 'aucune phrase perdue ni répétée');
  assert.deepEqual(problems, []);
});

test('la lettre d’un patient est gardée dans son dossier, puis fermée une fois partie', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User } });
  const page = await open('claire', 'Lettres?patient=helene&modele=simple');
  await catchPrint(page);
  await text(page).getByText('Mme Hélène Vandamme').waitFor();
  await text(page).getByText('Votre texte ici.').click({ clickCount: 3 });
  await page.keyboard.type('Vos résultats sont bons.');
  const saved = await eventually(() => (server.tables.Document || []).find((d) => d.content_html?.includes('Vos résultats sont bons.')), 'lettre dans le dossier');
  assert.equal(saved.patient_id, 'helene');
  assert.equal(saved.status, 'DRAFT');

  await page.reload();
  await text(page).getByText('Vos résultats sont bons.').waitFor();
  await page.getByRole('button', { name: 'Imprimer', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imprimer', exact: true }).click();
  assert.match(await printed(page), /Rue des Tilleuls 14/);
  await page.getByRole('button', { name: 'Oui, elle est partie' }).click();
  await eventually(() => server.tables.Document.find((d) => d.id === saved.id).status === 'SENT', 'lettre notée comme envoyée');

  const again = await open('claire', `Lettres?document=${saved.id}&patient=helene`);
  await again.getByText('Lecture seule').waitFor();
  assert.equal(await text(again).getAttribute('contenteditable'), 'false');
  await again.getByRole('button', { name: 'Autres actions' }).click();
  await again.getByRole('menuitem', { name: 'Reprendre dans une nouvelle lettre' }).click();
  await again.waitForFunction((id) => new URLSearchParams(window.location.search).get('document') !== id, saved.id);
  await eventually(async () => (await text(again).getAttribute('contenteditable')) === 'true', 'nouvelle lettre modifiable');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le secrétariat écrit et ouvre une lettre partagée, sans données médicales ni factures', async (t) => {
  const chip = (key, name) => `<span data-macro="${key}" data-nom="${name}">${name}</span>`;
  const shared = {
    id: 'shared', title: 'Lettre du cabinet', created_by: people.tom.email, created_by_id: 'tom', cabinet_id: 'oak', is_shared: true, settings: {},
    created_date: new Date().toISOString(), updated_date: new Date().toISOString(),
    content_html: `<p>Pour ${chip('patient.nom_complet', 'Prénom et nom')} : ${chip('dossier.allergies', 'Allergies')}</p>`,
  };
  const secret = { ...shared, id: 'secret', title: 'Brouillon de Tom', is_shared: false };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User, Letter: [shared, secret] } });
  const page = await open('sofia', 'Lettres');
  await page.getByRole('button', { name: /Lettre du cabinet/ }).waitFor();
  assert.equal(await page.getByText('Brouillon de Tom').count(), 0);
  assert.equal(await page.getByRole('button', { name: /Lettre à un confrère|Rappel de paiement/ }).count(), 0);
  await page.getByRole('button', { name: /Lettre du cabinet/ }).click();
  await page.getByRole('button', { name: 'Destinataires' }).click();
  await page.getByLabel('Ajouter un patient').fill('Vandamme');
  await page.getByRole('list', { name: 'Patients trouvés' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await text(page).getByText('Hélène Vandamme').waitFor();
  assert.equal(await text(page).getByText('Pénicilline').count(), 0);
  await page.getByRole('button', { name: 'Macros' }).click();
  await page.getByRole('region', { name: 'Patient' }).waitFor();
  assert.equal(await page.getByRole('region', { name: /Dossier médical|Paiement/ }).count(), 0);
  await page.keyboard.press('Escape');

  // Écrire dans une lettre partagée en fait une copie : celle du collègue ne change pas.
  await text(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' Ajout de l’accueil');
  await eventually(() => server.tables.Letter.some((l) => l.id !== 'shared' && l.content_html.includes('Ajout de l’accueil')), 'copie enregistrée');
  assert.equal(server.tables.Letter.find((l) => l.id === 'shared').content_html, shared.content_html);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une photo en hauteur tient dans la feuille, à l’écran, sur papier et dans Word', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User } });
  const page = await open('claire', 'Lettres?modele=vierge');
  await catchPrint(page);
  await text(page).click();
  await page.keyboard.type('Avant.');
  await page.keyboard.press('Enter');
  await page.locator('input[type="file"][accept^="image"]').setInputFiles('src/site/images/agenda-tel.webp');
  const picture = text(page).locator('.image-lettre img');
  await picture.click();
  await page.getByRole('toolbar', { name: 'Image' }).getByRole('button', { name: '100 %' }).click();
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Mise en page' }).click();
  await page.getByLabel('Feuille').click();
  await page.getByRole('option', { name: 'Couchée' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  // Feuille couchée, marges normales : 210 - 20 - 22 mm de haut.
  const room = ((210 - 42) * 96) / 25.4;
  const measure = () => picture.evaluate((img) => ({ height: img.offsetHeight, shape: img.offsetWidth / img.offsetHeight, natural: img.naturalWidth / img.naturalHeight }));
  await eventually(async () => (await measure()).height <= room, 'l’image tient dans la feuille couchée');
  const { height, shape, natural } = await measure();
  assert.ok(height > room * 0.9, `presque toute la hauteur : ${height} sur ${room}`);
  assert.ok(Math.abs(shape - natural) < 0.01, 'proportions gardées');

  await page.getByRole('button', { name: 'Imprimer', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imprimer', exact: true }).click();
  // Mesurée dans la même page : les images de l'impression n'existent que là.
  const pictures = await page.evaluate(async (html) => {
    const frame = Object.assign(document.createElement('iframe'), { srcdoc: html, width: 1200, height: 900 });
    const loaded = new Promise((done) => { frame.onload = done; });
    document.body.append(frame);
    await loaded;
    const found = [...frame.contentDocument.querySelectorAll('.page')].flatMap((sheet) => [...sheet.querySelectorAll('.lettre img')].map((img) => {
      const [box, paper] = [img, sheet].map((el) => el.getBoundingClientRect());
      return { isLoaded: img.naturalWidth > 0, height: box.height, left: paper.bottom - box.bottom };
    }));
    frame.remove();
    return found;
  }, await printed(page));
  assert.equal(pictures.length, 1);
  assert.ok(pictures[0].isLoaded && Math.abs(pictures[0].height - height) <= 2, `même taille que sur l’écran : ${JSON.stringify(pictures)}`);
  assert.ok(pictures[0].left > 0, 'l’image n’est pas coupée en bas de la feuille');
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).first().click();

  await page.getByRole('button', { name: 'Autres actions' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Télécharger en Word' }).click()]);
  const word = await download.path();
  const again = await open('claire', 'Lettres');
  await again.locator('input[type="file"][accept=".docx"]').setInputFiles({ name: 'photo.docx', mimeType: 'application/octet-stream', buffer: readFileSync(word) });
  const back = text(again).locator('.image-lettre img');
  await back.waitFor();
  const [sent, received] = await Promise.all([picture, back].map((img) => img.evaluate((el) => el.offsetWidth)));
  assert.ok(Math.abs(sent - received) <= 2, `taille gardée par Word : ${sent}, ${received}`);
  assert.ok(server.tables.Letter.some(({ title }) => title === 'photo'));
  assert.deepEqual([...problems, ...serverProblems()], []);
});
