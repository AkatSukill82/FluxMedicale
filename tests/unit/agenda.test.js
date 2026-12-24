import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enAttente, getRdvPatientName, peutArriver } from '../../src/components/agenda/agendaUtils.js';

const today = '2026-12-24';
const visit = (more) => ({ date: today, statut: 'Confirmé', ...more });

test('l’arrivée se note le jour même, avant la consultation', () => {
  assert.equal(peutArriver(visit(), today), true);
  assert.equal(peutArriver(visit({ date: '2026-12-25' }), today), false);
  for (const statut of ['En cours', 'Terminé', 'Annulé']) assert.equal(peutArriver(visit({ statut }), today), false, statut);
});

test('en attente : arrivé, et pas encore vu', () => {
  assert.equal(enAttente(visit(), today), false);
  assert.equal(enAttente(visit({ arrive_a: '2026-12-24T09:02:00Z' }), today), true);
  assert.equal(enAttente(visit({ arrive_a: '2026-12-24T09:02:00Z', statut: 'En cours' }), today), false);
  assert.equal(enAttente(visit({ arrive_a: '2026-12-23T09:02:00Z', date: '2026-12-23' }), today), false);
});

test('nom d’un rendez-vous pris en ligne, sans dossier', () => {
  assert.equal(getRdvPatientName({ patient_prenom: 'Ana', patient_nom: 'Rossi' }), 'Ana Rossi');
  assert.equal(getRdvPatientName({}), 'Patient inconnu');
});
