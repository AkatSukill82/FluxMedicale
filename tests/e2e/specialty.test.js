import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import data, { people } from './data.js';

const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date(Date.now() + n * 864e5));

test('une salle partagée, une série de rendez-vous, puis la suite annulée', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('sofia', 'Agenda');
  await page.getByRole('button', { name: "Réglages de l'agenda" }).click();
  await page.getByRole('menuitem', { name: 'Salles et appareils' }).click();
  const rooms = page.getByRole('dialog', { name: 'Salles et appareils' });
  await rooms.getByLabel('Nom').fill('Salle 2');
  await rooms.getByRole('button', { name: 'Ajouter' }).click();
  await rooms.getByRole('textbox', { name: 'Salle : Salle 2' }).waitFor();
  const [room] = server.tables.PracticeRoom;
  assert.deepEqual([room.nom, room.genre, room.cabinet_id], ['Salle 2', 'salle', 'oak']);
  await page.keyboard.press('Escape');

  await page.getByRole('combobox', { name: 'Agenda de' }).click();
  await page.getByRole('option', { name: 'Salle 2' }).click();
  await page.getByRole('button', { name: 'Nouveau rendez-vous' }).click();
  const form = page.getByRole('dialog', { name: 'Nouveau rendez-vous' });
  await form.getByRole('combobox', { name: 'Patient' }).click();
  await page.getByRole('option', { name: /Delvaux/ }).click();
  await form.getByLabel('Date').fill(day(1));
  await form.getByLabel('Heure').fill('14:00');
  await form.getByRole('combobox', { name: 'Avec' }).click();
  await page.getByRole('option', { name: /Tom/ }).click();
  assert.match(await form.getByRole('combobox', { name: 'Salle' }).textContent(), /Salle 2/, 'la salle regardée est réservée d’office');
  await form.getByRole('combobox', { name: 'Répéter' }).click();
  await page.getByRole('option', { name: 'Chaque semaine' }).click();
  await form.getByLabel('Nombre de rendez-vous').fill('4');
  await form.getByRole('button', { name: 'Créer 4 rendez-vous' }).click();
  await form.waitFor({ state: 'hidden' });

  const series = () => server.tables.RendezVous.filter((rdv) => rdv.serie_id).sort((a, b) => a.date.localeCompare(b.date));
  await eventually(() => series().length === 4, 'quatre rendez-vous');
  assert.deepEqual(series().map(({ serie_rang, serie_total, salle, heure_debut, medecin_assigne }) => [serie_rang, serie_total, salle, heure_debut, medecin_assigne]), [1, 2, 3, 4].map((rank) => [rank, 4, room.id, '14:00', people.tom.email]));

  // La semaine suivante, le même créneau est pris par un collègue dans cette salle : l'agenda le dit.
  const second = series()[1];
  await page.getByRole('button', { name: 'Nouveau rendez-vous' }).click();
  await form.getByLabel('Date').fill(second.date);
  await form.getByLabel('Heure').fill('14:10');
  await form.getByRole('combobox', { name: 'Avec' }).click();
  await page.getByRole('option', { name: /Claire/ }).click();
  await form.getByRole('alert').filter({ hasText: 'Salle 2' }).waitFor();
  await form.getByRole('button', { name: 'Annuler' }).click();

  await page.getByRole('button', { name: 'Semaine suivante' }).click();
  await page.getByRole('button', { name: /Delvaux/ }).first().click();
  await page.getByText('Rendez-vous 2 sur 4').waitFor();
  await page.getByRole('button', { name: 'Autres actions' }).last().click();
  await page.getByRole('menuitem', { name: 'Annuler aussi les suivants' }).click();
  await page.getByRole('button', { name: 'Annuler les rendez-vous' }).click();
  await eventually(() => series().filter(({ statut }) => statut === 'Annulé').length === 3, 'trois annulés');
  assert.notEqual(series()[0].statut, 'Annulé');
  await page.getByRole('button', { name: 'Les remettre' }).click();
  await eventually(() => series().every(({ statut }) => statut !== 'Annulé'), 'série remise');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une grossesse se note dans le dossier, se voit partout et se termine', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, {
    changes: { Patient: data.Patient.map((one) => (one.id === 'helene' ? { ...one, birthDate: '1994-05-10' } : one)) },
  });
  const page = await open('claire', 'Patients?patient=helene');
  await page.getByRole('button', { name: 'Ajouter : Grossesse' }).click();
  const card = page.getByRole('region', { name: 'Grossesse' });
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await card.getByRole('alert').filter({ hasText: 'Écrivez la date des dernières règles' }).waitFor();
  await card.getByLabel('Début des dernières règles').fill(day(-171));
  assert.equal(await card.getByLabel('Terme prévu').inputValue(), day(109));
  await card.getByText("Aujourd'hui : 24 semaines + 3 jours").waitFor();
  await card.getByLabel('Grossesses, avec celle-ci').fill('2');
  await card.getByLabel('Accouchements avant').fill('1');
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Enceinte : 24 semaines + 3 jours').waitFor();
  await page.getByText('G2 P1').waitFor();
  const saved = () => server.tables.Pregnancy[0];
  assert.deepEqual([saved().statut, saved().terme, saved().terme_source, saved().gestite, saved().parite, saved().cabinet_id], ['EN_COURS', day(109), 'regles', 2, 1, 'oak']);

  await page.getByRole('button', { name: 'Modifier : Grossesse' }).click();
  await card.getByLabel('Terme prévu').fill(day(105));
  await card.getByText('Terme fixé par vous.').waitFor();
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Enceinte : 25 semaines').waitFor();
  assert.equal(saved().terme_source, 'medecin');

  await page.getByRole('button', { name: 'Modifier : Grossesse' }).click();
  await card.getByRole('combobox', { name: 'État' }).click();
  await page.getByRole('option', { name: 'Terminée' }).click();
  await card.getByLabel('Date de fin').fill(day(0));
  await card.getByRole('combobox', { name: 'Fin de la grossesse' }).click();
  await page.getByRole('option', { name: 'Naissance' }).click();
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/^Enceinte/).first().waitFor({ state: 'detached' });
  assert.deepEqual([saved().statut, saved().fin, saved().issue], ['TERMINEE', day(0), 'NAISSANCE']);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un dessin annoté se garde avec la consultation et se relit', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t);
  const page = await open('claire', 'Patients?patient=helene');
  await page.getByRole('button', { name: 'Consultation', exact: true }).click();
  const visit = page.getByRole('region', { name: 'Nouvelle consultation' });
  await visit.getByRole('textbox', { name: /Motif/ }).fill('Tache sur le bras');
  await visit.getByRole('button', { name: 'Dessin', exact: true }).click();
  await visit.getByRole('button', { name: 'Corps' }).click();
  const sheet = visit.getByRole('img', { name: 'Dessin à annoter : Corps' });
  const at = async (x, y) => { const box = await sheet.boundingBox(); return [box.x + box.width * x, box.y + box.height * y]; };
  await sheet.scrollIntoViewIfNeeded();
  await page.mouse.move(...await at(0.3, 0.3));
  await page.mouse.down();
  await page.mouse.move(...await at(0.35, 0.35), { steps: 5 });
  await page.mouse.move(...await at(0.3, 0.4), { steps: 5 });
  await page.mouse.up();
  await visit.getByRole('button', { name: 'Repère', exact: true }).click();
  await page.mouse.click(...await at(0.36, 0.3));
  await visit.getByRole('textbox', { name: 'Repère 1' }).fill('Tache brune de 6 mm');
  await visit.getByRole('button', { name: 'Dessin fini' }).click();
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  const saved = await eventually(() => server.tables.Consultation.find((c) => c.motif === 'Tache sur le bras' && c.statut === 'Completee'), 'consultation enregistrée');
  const [drawing] = saved.dessins;
  assert.deepEqual([drawing.modele, drawing.elements.length, drawing.elements[1].texte, saved.examen_clinique], ['corps', 2, 'Tache brune de 6 mm', 'Dessin : Corps. 1. Tache brune de 6 mm']);

  const again = await open('claire', 'Patients?patient=helene');
  await again.getByRole('img', { name: 'Dessin : Corps' }).waitFor();
  await again.getByRole('listitem').filter({ hasText: 'Tache brune de 6 mm' }).last().waitFor();
  assert.equal(await again.getByRole('heading', { name: 'Examen clinique' }).count(), 0, 'la légende n’est pas répétée');

  // Compléter le jour même : le dessin revient, la légende ne se double pas.
  await again.getByRole('button', { name: 'Compléter' }).click();
  const resumed = again.getByRole('region', { name: /^Consultation du/ });
  assert.equal(await resumed.getByRole('textbox', { name: 'Examen clinique' }).inputValue(), '');
  await resumed.getByRole('textbox', { name: 'Examen clinique' }).fill('Bords réguliers');
  await resumed.getByRole('button', { name: /^Terminer/ }).click();
  await eventually(() => server.tables.Consultation.find((c) => c.id === saved.id).examen_clinique === 'Bords réguliers\n\nDessin : Corps. 1. Tache brune de 6 mm', 'examen complété');
  assert.deepEqual([...problems, ...serverProblems()], []);
});
