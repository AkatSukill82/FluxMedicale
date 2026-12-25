import assert from 'node:assert/strict';
import { test } from 'node:test';
import data from './data.js';
import { eventually, startApp } from '../support/browser.js';

const TODAY = data.RendezVous[0].date;
const addDays = (day, count) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
/** Chaque appui compte : le médecin ne doit pas en faire plus demain qu'aujourd'hui. */
const counter = () => {
  let count = 0;
  return { tap: async (target) => { count += 1; await target.click(); }, get count() { return count; } };
};

test('renouveler le traitement : l’allergie est en vue, et trois clics suffisent', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene');
  const hand = counter();
  await hand.tap(page.getByRole('button', { name: 'Renouveler', exact: true }));
  const form = page.getByRole('dialog', { name: 'Ordonnance' });
  await form.getByText(/Pénicilline/).first().waitFor();
  await form.getByRole('heading', { name: 'Metformine 850 mg' }).waitFor();
  assert.equal(await form.getByLabel(/Posologie imprimée/).inputValue(), '1 matin et soir', 'à relire avant d’enregistrer');
  assert.equal(await form.getByLabel(/Durée du traitement/).inputValue(), '90');
  assert.equal(await form.getByRole('alert').filter({ hasText: /doublon/i }).count(), 0, 'pas un doublon de lui-même');
  await hand.tap(form.getByRole('button', { name: /^Enregistrer l.ordonnance/ }));
  await form.getByText('Ordonnance enregistrée').waitFor();
  const saved = server.tables.Prescription.filter((p) => p.patient_id === 'helene' && p.id !== 'rx-1');
  assert.equal(saved.length, 1);
  assert.match(JSON.stringify(saved[0].medicaments), /Metformine 850 mg.*1 matin et soir.*90 jours/);
  await hand.tap(form.getByRole('button', { name: 'Fermer' }).first());
  assert.ok(hand.count <= 3, `${hand.count} clics`);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une ordonnance récurrente renouvelée avance d’une échéance', async (t) => {
  const recurring = { ...data.Prescription[0], is_recurring: true, recurring_frequency: 'quarterly', renewal_count: 1, next_renewal_date: TODAY };
  const { open, server } = await startApp(t, { changes: { Prescription: [recurring] } });
  const page = await open('claire', 'Patients?patient=helene');
  await page.getByRole('button', { name: 'Renouveler', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Ordonnance' });
  await form.getByRole('button', { name: /^Enregistrer l.ordonnance/ }).click();
  await form.getByText('Ordonnance enregistrée').waitFor();
  const first = server.tables.Prescription.find((p) => p.id === 'rx-1');
  assert.equal(first.renewal_count, 2);
  assert.ok(first.next_renewal_date > TODAY);
});

test('mes médicaments habituels : un clic, ma dernière posologie ; pour un enfant, la dose reste à écrire', async (t) => {
  const child = { ...data.Patient[1], id: 'lou', name: [{ use: 'official', family: 'Delvaux', given: ['Lou'] }], birthDate: addDays(TODAY, -365 * 6), allergies: '' };
  const { open } = await startApp(t, { changes: { Patient: [...data.Patient, child], Prescription: data.Prescription.map((p) => ({ ...p, patient_id: 'jeanne' })) } });
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Ordonnance', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Ordonnance' });
  await form.getByRole('region', { name: 'Mes médicaments habituels' }).getByRole('button', { name: /Bisoprolol 2,5 mg/ }).click();
  assert.equal(await form.getByLabel(/Posologie imprimée/).inputValue(), '1 le matin');

  const other = await open('tom', 'Patients?patient=lou');
  await other.getByRole('button', { name: 'Ordonnance', exact: true }).click();
  const childForm = other.getByRole('dialog', { name: 'Ordonnance' });
  await childForm.getByText(/La dose reste à écrire/).waitFor();
  await childForm.getByRole('region', { name: 'Mes médicaments habituels' }).getByRole('button', { name: /Bisoprolol 2,5 mg/ }).click();
  assert.equal(await childForm.getByLabel(/Posologie imprimée/).inputValue(), '', 'jamais la dose d’un adulte');
  await childForm.getByRole('button', { name: /^Enregistrer l.ordonnance/ }).click();
  await other.getByText(/Indiquez la posologie et la durée/).waitFor();
});

test('de la consultation au patient suivant : motif repris, certificat en jours, dossier suivant', async (t) => {
  const next = {
    ...data.RendezVous[1], id: 'rdv-next', patient_id: 'helene', heure_debut: '23:30', heure_fin: '23:50', motif: 'Suivi', statut: 'Confirmé',
    arrive_a: new Date().toISOString(),
  };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { RendezVous: [data.RendezVous[1], next], Consultation: [] } });
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  const reason = visit.getByRole('textbox', { name: /Motif/ });
  await eventually(async () => await reason.inputValue() === 'Tension', 'motif du rendez-vous');
  await visit.getByRole('textbox', { name: /Diagnostic/ }).first().fill('Hypertension');
  await visit.getByRole('button', { name: 'Certificat' }).click();
  await visit.getByRole('group', { name: 'Type de certificat' }).getByRole('button', { name: /incapacité/i }).click();
  await visit.getByRole('group', { name: 'Durée de l\'incapacité' }).getByRole('button', { name: '3 jours' }).click();
  assert.equal(await visit.getByLabel('Dernier jour inclus').inputValue(), addDays(TODAY, 2), 'premier et dernier jour compris');
  await visit.getByRole('textbox', { name: /Diagnostic/ }).first().press('Control+Enter');
  const finish = page.getByRole('button', { name: 'Enregistrer quand même' });
  await eventually(async () => {
    if (await finish.isVisible().catch(() => false)) await finish.click().catch(() => {});
    return server.tables.Consultation.some((c) => c.statut !== 'Brouillon');
  }, 'consultation terminée au clavier');
  await page.getByRole('link', { name: /1 mois/ }).waitFor();
  const link = page.getByRole('link', { name: /Suivant : Hélène Vandamme, 23:30/ });
  assert.match(await link.innerText(), /arrivée, née le \d{2}\/\d{2}\/\d{4}/, 'de quoi vérifier que c’est la bonne personne');
  await link.click();
  await page.waitForURL(/patient=helene/);
  await page.getByRole('heading', { name: /Hélène/ }).first().waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('le motif repris du rendez-vous ne laisse pas de brouillon à lui seul', async (t) => {
  const { open, server } = await startApp(t, { changes: { Consultation: [] } });
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Nouvelle consultation' }).first().click();
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  await eventually(async () => await visit.getByRole('textbox', { name: /Motif/ }).inputValue() === 'Tension', 'motif du rendez-vous');
  await page.keyboard.press('Escape');
  await visit.waitFor({ state: 'detached' });
  assert.equal(server.tables.Consultation.length, 0);
});

test('au clavier : chercher, consulter, ajouter un médicament et passer d’un champ à l’autre', async (t) => {
  const { open } = await startApp(t, { changes: { Consultation: [] } });
  const page = await open('tom', 'Dashboard');
  const search = page.getByRole('combobox', { name: /patient/i }).first();
  await eventually(() => search.evaluate((field) => field === document.activeElement), 'recherche prête');
  assert.equal(await page.getByRole('listbox').count(), 0, 'la liste attend une lettre');
  await page.keyboard.type('delvaux');
  await page.getByRole('option', { name: /Delvaux/ }).first().waitFor();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: /Marc/ }).first().waitFor();
  await page.keyboard.press('Alt+n');
  const visit = page.getByRole('dialog', { name: 'Nouvelle consultation' });
  await visit.waitFor();

  await visit.getByRole('button', { name: 'Utiliser un modèle' }).click();
  const templates = page.getByRole('dialog', { name: 'Utiliser un modèle' });
  await templates.getByRole('searchbox').fill('œil rouge');
  await templates.getByRole('button', { name: /^Œil rouge/ }).first().click();
  await templates.waitFor({ state: 'detached' });
  const exam = visit.getByRole('textbox', { name: /Examen clinique/ });
  const selected = () => exam.evaluate((field) => field.value.slice(field.selectionStart, field.selectionEnd));
  await exam.focus();
  await exam.evaluate((field) => field.setSelectionRange(0, 0));
  await page.keyboard.press('Tab');
  const first = await selected();
  assert.match(first, /^\[.+\]$/);
  await page.keyboard.type('clair');
  await page.keyboard.press('Tab');
  assert.match(await selected(), /^\[.+\]$/);

  await visit.getByRole('button', { name: 'Ordonnance' }).click();
  await visit.getByLabel('Rechercher un médicament').fill('Asaflow');
  await visit.getByText('ou touche Entrée').waitFor();
  await page.keyboard.press('Enter');
  await visit.getByRole('heading', { name: /Médicaments prescrits \(1\)/ }).waitFor();
  await visit.getByRole('alert').filter({ hasText: '1 allergie' }).waitFor();
});

test('le certificat fait depuis « Document » est le même que celui de la consultation', async (t) => {
  const { open, problems } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const hand = counter();
  const entry = page.getByRole('menuitem', { name: /Certificat|Document/ }).first();
  if (await entry.isVisible().catch(() => false)) await hand.tap(entry);
  const form = page.getByRole('dialog').last();
  await hand.tap(form.getByText(/incapacité de travail/i).first());
  await hand.tap(form.getByRole('button', { name: '2 jours' }));
  assert.equal(await form.getByLabel('Premier jour').inputValue(), TODAY);
  assert.equal(await form.getByLabel('Dernier jour inclus').inputValue(), addDays(TODAY, 1));
  assert.equal(await form.getByText('Motif médical').count(), 0, 'l’employeur ne lit pas de motif');
  const [file] = await Promise.all([page.waitForEvent('download'), hand.tap(form.getByRole('button', { name: /Télécharger|Générer/ }).first())]);
  assert.match(file.suggestedFilename(), /\.pdf$/);
  assert.ok(hand.count <= 5, `${hand.count} clics`);
  assert.deepEqual(problems, []);
});

test('Entrée n’accepte jamais une alerte, même au clavier', async (t) => {
  const { open, server } = await startApp(t);
  const page = await open('tom', 'Patients?patient=marc');
  await page.getByRole('button', { name: 'Ordonnance', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Ordonnance' });
  await form.getByLabel('Rechercher un médicament').fill('Isoptine 80 mg');
  await form.getByRole('button', { name: 'Ajouter « Isoptine 80 mg » tel quel' }).waitFor();
  await page.keyboard.press('Enter');
  await form.getByRole('button', { name: '1x/jour (matin)' }).click();
  await form.getByRole('button', { name: '1 mois' }).click();
  const before = server.tables.Prescription.length;
  await page.keyboard.press('Control+Enter');
  const question = page.getByRole('alertdialog');
  await question.getByText(/Isoptine 80 mg \+ Bisoprolol 2,5 mg/).waitFor();
  await page.keyboard.press('Enter');
  await question.waitFor({ state: 'detached' });
  assert.equal(server.tables.Prescription.length, before);
});
