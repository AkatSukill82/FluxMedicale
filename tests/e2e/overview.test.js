import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventually, startApp } from '../support/browser.js';
import { withFullRecord } from './fullRecord.js';

const notesOf = (server) => server.tables.Patient.find((p) => p.id === 'georges').notes_importantes;

const partOf = (page, name) => page.getByRole('region', { name });
const tabsOf = (page) => page.getByRole('navigation', { name: 'Dossier du patient' });
const phoneTab = async (page, name) => {
  await tabsOf(page).getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('menuitem', { name }).click();
};

test('le résumé à gauche, le dossier au milieu, la fiche touchée à droite, sans fenêtre', async (t) => {
  const { open, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  const [side, list, sheet] = ['Résumé du patient', 'Tout le dossier', 'Fiche ouverte'].map((name) => partOf(page, name));
  for (const text of ['Apixaban 5 mg, 1 matin et soir', 'Diabète de type 2', 'Prothèse de hanche droite', 'Infarctus à 58 ans', 'Pas de réanimation. Déclaration anticipée signée en 2024.', '158/92 mmHg', 'Vaxigrip Tetra']) {
    await side.getByText(text).first().waitFor();
  }
  await sheet.getByText('Oublie parfois le comprimé du soir.').waitFor();
  const [left, middle, right] = await Promise.all([side, list, sheet].map((part) => part.boundingBox()));
  assert.ok(left.x < middle.x && middle.x < right.x, 'de gauche à droite');

  await list.getByRole('button', { name: /HbA1c trop haut, eGFR trop bas/i }).click();
  await sheet.getByText('2 hors normes sur 3').waitFor();
  await sheet.getByRole('button', { name: /HbA1c.*Trop haut.*7,6.*6,8/ }).waitFor();
  await sheet.getByRole('row', { name: /LDL.*64.*moins de 70.*62/ }).waitFor();
  await list.getByRole('button', { name: /Toux depuis 10 jours/ }).click();
  await sheet.getByText('Toux grasse, pas de fièvre.').waitFor();
  await sheet.getByRole('button', { name: 'Plus ancien' }).click();
  await sheet.getByText('Même traitement pour 3 mois.', { exact: false }).waitFor();
  await side.getByRole('button', { name: /^Agrandir la courbe/ }).click();
  await sheet.getByRole('heading', { name: /^Poids 86,5/ }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);

  const rows = list.getByRole('list', { name: 'Dossier du plus récent au plus ancien' }).getByRole('button');
  await list.getByRole('searchbox', { name: 'Chercher dans le dossier' }).fill('genou kine');
  await eventually(async () => await rows.count() === 1, 'une seule fiche trouvée');
  await sheet.getByText('Kinésithérapie, 9 séances.', { exact: false }).waitFor();
  await list.getByRole('searchbox', { name: 'Chercher dans le dossier' }).fill('');
  await list.getByRole('button', { name: 'Labo', exact: true }).click();
  await eventually(async () => await rows.count() === 2, 'deux labos');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un dossier presque vide dit ce qui manque et mène où l’ajouter', async (t) => {
  const georges = withFullRecord.Patient.find((p) => p.id === 'georges');
  const visit = withFullRecord.Consultation.find((c) => c.id === 'georges-visit-21');
  const vaccine = withFullRecord.Vaccination.find((v) => v.id === 'georges-flu');
  const day = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10);
  const { open, problems, serverProblems } = await startApp(t, { changes: {
    ...withFullRecord,
    Patient: [...withFullRecord.Patient, { ...georges, id: 'paul', name: [{ use: 'official', family: 'Vermeulen', given: ['Paul'] }], allergies: undefined, care_wishes: undefined, groupe_sanguin: undefined, trusted_person: undefined, notes_importantes: undefined }],
    Consultation: [...withFullRecord.Consultation, { ...visit, id: 'paul-visit', patient_id: 'paul', motif: 'Syndrome grippal' }],
    Document: [...(withFullRecord.Document || []), { ...vaccine, id: 'paul-doc', patient_id: 'paul', created_date: visit.date_consultation, type: 'CERTIFICATE', title: 'Certificat de grippe', content_html: '<p>Repos de trois jours.</p>' }],
    RendezVous: [...(withFullRecord.RendezVous || []), { ...vaccine, id: 'paul-rdv', patient_id: 'paul', date: day, heure_debut: '09:40', heure_fin: '10:00', statut: 'Planifié', medecin_assigne: visit.medecin_email }],
  } });
  const page = await open('tom', 'Patients?patient=paul', { size: 'wide' });
  const [side, list, sheet] = ['Résumé du patient', 'Tout le dossier', 'Fiche ouverte'].map((name) => partOf(page, name));
  await page.getByText(`${day.split('-').reverse().join('/')} à 09:40`).waitFor();
  for (const title of ['Mesures', 'Antécédents', 'Traitement', 'Vaccins']) await side.getByRole('button', { name: `Ajouter : ${title}` }).waitFor();
  await list.getByRole('button', { name: 'Tout', exact: true }).getByText('2').waitFor();

  // De la visite à son certificat, sans repasser par la liste.
  await list.getByRole('button', { name: /Syndrome grippal/ }).click();
  await sheet.getByRole('button', { name: /Certificat de grippe/ }).click();
  await sheet.getByText('Repos de trois jours.').waitFor();
  await side.getByRole('button', { name: 'Ajouter : Mesures' }).click();
  await page.getByRole('button', { name: 'Nouvelle mesure' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('une fiche se lit mise en forme, sans changer ni traduire un mot du médecin', async (t) => {
  const visit = withFullRecord.Consultation.find((c) => c.id === 'georges-visit-21');
  const written = { patient_id: 'georges', cabinet_id: visit.cabinet_id, created_by: visit.medecin_email, created_date: visit.date_consultation };
  const { open, problems, serverProblems } = await startApp(t, { changes: {
    ...withFullRecord,
    Consultation: [...withFullRecord.Consultation.filter((c) => c !== visit), { ...visit,
      anamnese: 'Fièvre: oui. Toux: non. Douleur: aucune.', diagnostic: 'Grippe\nR80 Grippe (ICPC2)',
      prescriptions: 'Médicaments prescrits :\n- Paracétamol 1 g, 1 matin, 1 soir\n\nSuivi : 1 semaine',
    }],
    Document: [...(withFullRecord.Document || []), { ...written, id: 'zona', type: 'CERTIFICATE', status: 'DRAFT', title: 'Attestation Zona',
      content_html: '<h2>Attestation de vaccination</h2><p><strong>Patient :</strong> Georges Lemaire</p><p><strong>Vaccin :</strong> Zona</p><p><strong>Lot :</strong> non renseigné</p><p>Texte <em>libre</em>.</p><p><strong>Médecin :</strong> Dr Tom</p><img src=x onerror="document.title=1">' }],
  } });
  for (const [language, before, draft] of [['fr', 'Avant', 'Brouillon à relire et à signer'], ['nl', 'Vorige', 'Concept om na te lezen en te ondertekenen']]) {
    const page = await open('tom', 'Patients?patient=georges', { language });
    const sheet = page.getByRole('region', { name: language === 'fr' ? 'Fiche ouverte' : 'Geopende fiche' });
    const list = page.getByRole('list').filter({ has: page.getByRole('button', { name: /Attestation Zona/ }) }).last();
    await page.getByRole('button', { name: /Contrôle tension et diabète/ }).filter({ visible: true }).first().click();
    for (const text of [/^Fièvre ?: oui$/, /^Toux ?: non$/, 'aucune', 'Grippe', 'R80', 'Paracétamol 1 g', 'Médicaments prescrits', 'Suivi', '1 semaine']) await sheet.getByText(text, { exact: true }).first().waitFor();
    await list.getByRole('button', { name: /Attestation Zona/ }).click();
    for (const text of ['Attestation de vaccination', 'Georges Lemaire', 'Vaccin', 'Zona', 'non renseigné', 'libre', 'Dr Tom', draft]) await sheet.getByText(text, { exact: true }).first().waitFor();
    // Une mesure de la visite montre celle d'avant, et ouvre sa courbe.
    await page.getByRole('button', { name: /Contrôle tension et diabète/ }).filter({ visible: true }).first().click();
    await sheet.getByRole('button', { name: new RegExp(`86,5.*${before}`) }).click();
    await sheet.getByRole('heading', { name: /86,5/ }).waitFor();
    assert.notEqual(await page.title(), '1');
    await page.context().close();
  }
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('écrire à droite en relisant le dossier : rien ne se perd en changeant d’onglet', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  await tabsOf(page).getByRole('button', { name: 'Consultation' }).click();
  const visit = partOf(page, 'Nouvelle consultation');
  await visit.getByRole('textbox', { name: 'Motif' }).fill('Fatigue');
  const list = partOf(page, 'Tout le dossier');
  await list.getByRole('button', { name: /Toux depuis 10 jours/ }).click();
  await list.getByText('Toux grasse, pas de fièvre.').waitFor();
  assert.equal(await visit.getByRole('textbox', { name: 'Motif' }).inputValue(), 'Fatigue');
  await list.getByRole('button', { name: 'Retour à la liste' }).click();

  await tabsOf(page).getByRole('button', { name: 'Facturation' }).click();
  await page.getByText("L'attestation de la visite se prépare dans la consultation en cours.").waitFor();
  await tabsOf(page).getByRole('button', { name: 'Médicaments' }).click();
  await page.getByRole('button', { name: 'Revenir à la consultation' }).click();
  assert.equal(await visit.getByRole('textbox', { name: 'Motif' }).inputValue(), 'Fatigue');
  // Le traitement se renouvelle dans la consultation ouverte, pas à côté.
  await partOf(page, 'Résumé du patient').getByRole('button', { name: 'Renouveler' }).click();
  await visit.getByRole('heading', { name: /Médicaments prescrits \(5\)/ }).waitFor();
  await visit.getByRole('button', { name: /^Terminer/ }).click();
  await visit.getByText('Consultation enregistrée').waitFor();
  assert.equal(server.tables.Consultation.filter((c) => c.patient_id === 'georges' && c.motif === 'Fatigue' && c.statut === 'Completee').length, 1);
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('l’assistant retrouve une date et ouvre la fiche ; il ne conseille pas de traitement', async (t) => {
  const old = { ...withFullRecord.Consultation.find((c) => c.id === 'georges-visit-610'), id: 'georges-1998', date_consultation: '1998-12-16T09:30:00.000Z', motif: 'Vertiges', diagnostic: 'Otite', anamnese: 'Tourne depuis deux jours.' };
  const { open, server, problems, serverProblems } = await startApp(t, { changes: { ...withFullRecord, Consultation: [...withFullRecord.Consultation, old] } });
  const page = await open('tom', 'Patients?patient=georges');
  const sheet = partOf(page, 'Fiche ouverte');
  await sheet.getByRole('button', { name: 'Assistant' }).click();
  const ask = async (question) => {
    await sheet.getByRole('textbox', { name: 'Question sur ce dossier' }).fill(question);
    await page.keyboard.press('Enter');
  };
  await ask('Rafraîchis-moi la mémoire, qu’est-ce que je lui ai noté le 16 décembre 1998 ?');
  await sheet.getByText('Voici ce qui est noté le 16 décembre 1998.').waitFor();
  await sheet.getByText('Tourne depuis deux jours.').waitFor();
  await ask('Quel antibiotique devrais-je lui donner ?');
  await sheet.getByText(/Je ne conseille pas de traitement/).waitFor();
  assert.ok(!server.events.some(([kind, name]) => kind === 'FN' && /ai|assistant/i.test(name)), 'rien ne part vers une IA');
  await sheet.getByRole('button', { name: 'Ouvrir' }).first().click();
  await sheet.getByRole('heading', { name: 'Vertiges' }).waitFor();
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('sur téléphone, une partie à la fois, et la consultation attend', async (t) => {
  const { open, problems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges', { size: 'phone' });
  const show = (name) => page.getByRole('group', { name: 'Partie affichée' }).getByRole('button', { name }).click();
  await show('Consultations et labo');
  await page.getByRole('button', { name: /Toux depuis 10 jours/ }).click();
  await page.getByText('Toux grasse, pas de fièvre.').waitFor();
  await page.getByRole('button', { name: 'Retour à la liste' }).click();
  await tabsOf(page).getByRole('button', { name: 'Consultation' }).click();
  const reason = partOf(page, 'Nouvelle consultation').getByRole('textbox', { name: 'Motif' });
  await reason.fill('Fatigue');
  await show('Résumé');
  await page.getByText('Apixaban 5 mg, 1 matin et soir').first().waitFor();
  assert.equal(await reason.isVisible(), false);
  await show('Écrire');
  assert.equal(await reason.inputValue(), 'Fatigue');
  assert.deepEqual(problems, []);
});

test('toucher le menu pendant une saisie : l’ordonnance demande, la consultation se garde', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges');
  const agenda = page.getByRole('link', { name: 'Agenda' }).first();
  await tabsOf(page).getByRole('button', { name: 'Médicaments' }).click();
  const form = partOf(page, 'Nouvelle ordonnance');
  await form.getByRole('button', { name: 'Renouveler' }).click();
  await form.getByRole('heading', { name: 'Apixaban 5 mg' }).waitFor();
  await agenda.click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Continuer' }).click();
  await form.getByRole('heading', { name: 'Apixaban 5 mg' }).waitFor();
  await tabsOf(page).getByRole('button', { name: 'Consultation' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click();
  await partOf(page, 'Nouvelle consultation').getByRole('textbox', { name: 'Motif' }).fill('Fatigue');
  await agenda.click();
  await page.waitForURL(/Agenda/);
  await eventually(() => server.tables.Consultation.some((c) => c.patient_id === 'georges' && c.motif === 'Fatigue' && c.statut === 'Brouillon'), 'brouillon gardé');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('les notes s’enregistrent seules, et celles d’un collègue ne sont pas écrasées', async (t) => {
  const { open, server, problems, serverProblems } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges', { size: 'tablet' });
  const notes = page.getByRole('textbox', { name: 'Notes sur ce patient' });
  const before = await notes.inputValue();
  assert.match(before, /^Entend mal à gauche/);
  await notes.press('ControlOrMeta+End');
  await notes.pressSequentially('\nChien à la maison');
  await eventually(() => notesOf(server) === `${before}\nChien à la maison`, 'notes enregistrées sans bouton');
  await page.getByText('Enregistré', { exact: true }).waitFor();

  server.tables.Patient.find((p) => p.id === 'georges').notes_importantes += '\nSonner deux fois';
  await notes.pressSequentially('\nClé chez la voisine');
  await page.getByText('Un collègue a aussi écrit dans ces notes', { exact: false }).waitFor();
  assert.equal(notesOf(server), `${before}\nChien à la maison\nSonner deux fois\nClé chez la voisine`);
  assert.equal(await notes.inputValue(), notesOf(server));

  // Changer d'onglet juste après avoir tapé n'efface rien.
  await notes.press('ControlOrMeta+End');
  await notes.pressSequentially('\nFin');
  await tabsOf(page).getByRole('button', { name: 'Documents' }).click();
  await eventually(() => notesOf(server).endsWith('\nFin'), 'notes enregistrées en quittant');
  assert.deepEqual([...problems, ...serverProblems()], []);
});

test('un enregistrement refusé se voit, et le texte reste', async (t) => {
  const { open, server } = await startApp(t, { changes: withFullRecord });
  const page = await open('tom', 'Patients?patient=georges', { size: 'phone' });
  const notes = page.getByRole('textbox', { name: 'Notes sur ce patient' });
  await notes.waitFor();
  let isDown = true;
  await page.route('**/entities/Patient/georges', (route) => (isDown && route.request().method() !== 'GET' ? route.fulfill({ status: 500, body: '{}' }) : route.fallback()));
  await notes.fill('Texte important');
  await page.getByRole('alert').getByText(/Pas enregistré/).waitFor();
  await phoneTab(page, 'Documents');
  await tabsOf(page).getByRole('button', { name: 'Dossier' }).click();
  assert.equal(await notes.inputValue(), 'Texte important');
  isDown = false;
  await notes.press('ControlOrMeta+End');
  await notes.pressSequentially(' !');
  await eventually(() => notesOf(server) === 'Texte important !', 'enregistré dès que le serveur répond');
});
