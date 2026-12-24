import assert from 'node:assert/strict';
import { test } from 'node:test';
import { people } from './data.js';
import { eventually, startApp } from '../support/browser.js';

const nora = {
  id: 'nora', email: 'nora.peeters@example.be', full_name: 'Nora Peeters', role: 'editor', cabinet_id: 'oak', cabinet_membre: 'oui',
  specialite: 'Ophtalmologie', numero_inami: '1-23456-25-370',
  // Enregistré par une ancienne version : sans identifiant.
  consultation_templates: [{ name: 'Lentilles, premier essai', category: 'Ophtalmologie', content: { motif: 'Essai de lentilles' } }],
};
const User = [...Object.values(people), nora];

test('une ophtalmologue voit d’abord ses modèles, en choisit un, et cherche dans les autres spécialités', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: { User, Consultation: [] } });
  const page = await open('nora', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  const openTemplates = async () => {
    await visit.getByRole('button', { name: 'Autres outils' }).click();
    await page.getByRole('menuitem', { name: 'Utiliser un modèle' }).click();
    return page.getByRole('dialog', { name: 'Utiliser un modèle' });
  };

  const templates = await openTemplates();
  await templates.getByRole('button', { name: 'Œil rouge', exact: true }).waitFor();
  assert.deepEqual(await templates.getByRole('heading', { level: 3 }).allInnerTexts(), ['Mes modèles', 'Ophtalmologie', 'Pour tout médecin']);
  assert.equal(await templates.getByRole('button', { name: 'Palpitations' }).count(), 0, 'rien des autres spécialités');
  await templates.getByRole('button', { name: 'Œil rouge', exact: true }).click();
  await templates.waitFor({ state: 'detached' });
  assert.match(await visit.getByRole('textbox', { name: /Motif/ }).inputValue(), /^Œil rouge/);
  assert.match(await visit.getByRole('textbox', { name: /Examen clinique/ }).inputValue(), /Tonus: OD \[valeur\] mmHg/);

  const again = await openTemplates();
  await again.getByRole('searchbox').fill('palpitations');
  await again.getByRole('button', { name: /^Palpitations Cardiologie/ }).click();
  assert.match(await visit.getByRole('textbox', { name: /Examen clinique/ }).inputValue(), /Tonus: OD[\s\S]*ECG: rythme/, 'ajouté à la suite');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un modèle fourni se copie, s’adapte et se retrouve en tête ; un ancien modèle se corrige et se supprime', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { User } });
  const page = await open('nora', 'Documentation');
  await page.getByRole('tab', { name: 'Modèles de consultation' }).click();
  await page.getByRole('button', { name: 'Autres spécialités' }).click();
  await page.getByRole('button', { name: 'Cardiologie', exact: true }).click();
  await page.getByRole('button', { name: 'Autres choix : Palpitations' }).click();
  await page.getByRole('menuitem', { name: 'Copier et adapter' }).click();
  const form = page.getByRole('dialog', { name: 'Nouveau modèle de consultation' });
  await form.getByLabel('Nom du modèle').fill('Palpitations, version courte');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'detached' });
  await page.getByRole('region', { name: 'Mes modèles' }).getByRole('button', { name: 'Palpitations, version courte', exact: true }).waitFor();

  await page.getByRole('button', { name: 'Autres choix : Lentilles, premier essai' }).click();
  await page.getByRole('menuitem', { name: 'Modifier' }).click();
  const edit = page.getByRole('dialog', { name: 'Modifier le modèle' });
  await edit.getByLabel('Diagnostic').fill('Adaptation [réussie/à revoir]');
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await edit.waitFor({ state: 'detached' });
  const saved = () => server.tables.User.find((u) => u.id === 'nora').consultation_templates;
  const [old, copy] = await eventually(() => saved().length === 2 && saved()[0].content.diagnostic && saved(), 'modèles enregistrés');
  assert.deepEqual([old.name, old.content], ['Lentilles, premier essai', { motif: 'Essai de lentilles', diagnostic: 'Adaptation [réussie/à revoir]' }]);
  assert.deepEqual(Object.keys(copy).sort(), ['category', 'content', 'id', 'name'], 'une copie n’est plus un modèle fourni');
  assert.match(copy.content.examen_clinique, /ECG: rythme/);

  await page.getByRole('button', { name: 'Autres choix : Lentilles, premier essai' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await eventually(() => saved().length === 1 && saved()[0].id === copy.id, 'modèle supprimé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
