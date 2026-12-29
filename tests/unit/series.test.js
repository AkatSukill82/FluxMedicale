import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decrireConflits, nomsDesLieux, trouverConflits } from '../../src/components/agenda/agendaUtils.js';
import { datesDeSerie, empechement, estFerie, MAX_SERIE, rendezVousDeSerie, suivantsDeSerie } from '../../src/components/agenda/series.js';

const gardees = (serie) => datesDeSerie(serie).filter(({ gardee }) => gardee).map(({ date }) => date);

test('les dix jours fériés belges, Pâques compris', () => {
  const fetes = (annee) => Array.from({ length: 366 }, (_, i) => new Date(Date.UTC(annee, 0, 1 + i)).toISOString().slice(0, 10)).filter((d) => d.startsWith(`${annee}`) && estFerie(d));
  assert.deepEqual(fetes(2027), ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-07-21', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25']);
  assert.deepEqual(['2026-04-06', '2026-05-14', '2026-05-25', '2028-04-17', '2028-05-25', '2028-06-05'].map(estFerie), Array(6).fill(true));
  assert.equal(estFerie('2027-03-28'), false, 'le dimanche de Pâques n’est pas un jour férié légal en plus');
});

test('deux séances par semaine, à partir du jour choisi', () => {
  assert.deepEqual(gardees({ debut: '2027-01-07', jours: [4, 1], nombre: 4 }), ['2027-01-07', '2027-01-11', '2027-01-14', '2027-01-18']);
  assert.deepEqual(gardees({ debut: '2027-01-07', jours: [4], toutes: 2, nombre: 3 }), ['2027-01-07', '2027-01-21', '2027-02-04']);
  assert.deepEqual([gardees({ debut: '', jours: [1], nombre: 3 }), gardees({ debut: '2027-01-07', jours: [], nombre: 3 }), gardees({ debut: '2027-01-07', jours: [4], nombre: 0 })], [[], [], []]);
  assert.equal(gardees({ debut: '2027-01-07', jours: [4], nombre: 999 }).length, MAX_SERIE);
});

test('l’heure ne change rien au passage à l’heure d’été', () => {
  assert.deepEqual(gardees({ debut: '2027-03-22', jours: [1], nombre: 3 }), ['2027-03-22', '2027-03-29', '2027-04-05']);
});

const rdv = (id, fields) => ({ id, date: '2027-01-11', heure_debut: '10:00', heure_fin: '10:30', medecin_assigne: 'a@x.be', statut: 'Planifié', ...fields });

test('un jour férié ou pris est sauté, la série se prolonge, et la personne garde le dernier mot', () => {
  const agenda = [rdv('pris'), rdv('annulé', { date: '2027-01-18', statut: 'Annulé' }), rdv('salle', { date: '2027-01-25', medecin_assigne: 'b@x.be', salle: 's2' })];
  const seance = { heure_debut: '10:15', duree_estimee: 30, medecin_assigne: 'a@x.be', salle: 's2' };
  const absences = [{ type: 'Bloque', medecin_email: 'a@x.be', start_time: new Date(2027, 1, 1, 8).toISOString(), end_time: new Date(2027, 1, 1, 18).toISOString() }];
  const serie = { debut: '2027-01-04', jours: [1], nombre: 3, raison: (date) => empechement(seance, date, agenda, absences) };
  assert.deepEqual(datesDeSerie(serie).map(({ date, raison, gardee }) => [date, raison, gardee]), [
    ['2027-01-04', '', true], ['2027-01-11', 'déjà pris', false], ['2027-01-18', '', true], ['2027-01-25', 'salle prise', false], ['2027-02-01', 'absence', false], ['2027-02-08', '', true],
  ]);
  assert.deepEqual(gardees({ ...serie, choix: { '2027-01-11': true, '2027-01-04': false } }), ['2027-01-11', '2027-01-18', '2027-02-08']);
  assert.equal(empechement(seance, '2027-03-29', agenda, absences), 'férié');
});

test('chaque fiche porte sa place dans la série, et « les suivants » ne touche pas une séance faite', () => {
  const serie = rendezVousDeSerie({ patient_id: 'p', heure_debut: '10:00' }, ['2027-01-04', '2027-01-11', '2027-01-18'], 'ref');
  assert.deepEqual(serie.map(({ date, serie_rang, serie_total, serie_id }) => [date, serie_rang, serie_total, serie_id]), [['2027-01-04', 1, 3, 'ref'], ['2027-01-11', 2, 3, 'ref'], ['2027-01-18', 3, 3, 'ref']]);
  const notes = [{ ...serie[2], statut: 'Confirmé' }, { ...serie[0], statut: 'Terminé' }, { ...serie[1], statut: 'Planifié' }];
  assert.deepEqual(suivantsDeSerie(serie[1], notes).map(({ serie_rang }) => serie_rang), [2, 3]);
  assert.deepEqual(suivantsDeSerie(serie[0], notes).map(({ serie_rang }) => serie_rang), [2, 3]);
});

test('deux médecins en même temps : seulement un problème s’ils veulent la même salle ou le même appareil', () => {
  const lieux = [{ id: 's2', nom: 'Salle 2' }, { id: 'echo', nom: 'Échographe' }];
  const autre = rdv('autre', { medecin_assigne: 'b@x.be', salle: 's1', appareil: 'echo', patient_prenom: 'Ada', patient_nom: 'Test' });
  const mien = (fields) => decrireConflits(trouverConflits({ ...rdv('moi'), ...fields }, [autre]), [], lieux);
  assert.equal(mien({ salle: 's2' }), '');
  assert.equal(mien({}), '');
  assert.equal(mien({ salle: 's2', appareil: 'echo' }), '10:00 - Ada Test (Échographe)');
  assert.equal(mien({ appareil: 'echo', heure_debut: '10:30', heure_fin: '11:00' }), '');
  assert.equal(nomsDesLieux({ salle: 's2', appareil: 'echo' }, lieux), 'Salle 2, Échographe');
  assert.equal(nomsDesLieux({ salle: 'supprimée' }, lieux), '');
});
