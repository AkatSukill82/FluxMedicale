import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeReading } from '../../src/components/agenda/agendaLinkText.js';
import { enAttente, getRdvPatientName, peutArriver, proposerPatients } from '../../src/components/agenda/agendaUtils.js';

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

test('patients proposés pour un rendez-vous venu d’un autre agenda', () => {
  const patient = (id, prenom, nom, champs) => ({ id, cabinet_id: 'oak', name: [{ given: [prenom], family: nom }], ...champs });
  const patients = [
    patient('marc', 'Marc', 'Delvaux'), patient('paul', 'Paul', 'Delvaux'), patient('lea', 'Léa', "D'Hondt"), patient('prive', 'Rose', 'Lambert', { cabinet_id: '' }),
    patient('ailleurs', 'Luc', 'Martin', { cabinet_id: 'elm' }), ...['Ann', 'Bob', 'Cas', 'Dan'].map((prenom) => patient(prenom, prenom, 'Peeters')),
  ];
  const proposes = (titre, champs) => proposerPatients({ agenda_lien_id: 'l', cabinet_id: 'oak', patient_nom: titre, ...champs }, patients).map(({ id }) => id);
  assert.deepEqual(proposes('DELVAUX Marc, contrôle'), ['marc']);
  assert.deepEqual(proposes('lea d’hondt'), ['lea']);
  for (const titre of ['M. Delvaux', 'Delvaux']) assert.deepEqual(proposes(titre), ['marc', 'paul'], titre);
  assert.deepEqual(proposes('P. Delvaux'), ['paul']);
  for (const titre of ['Anne Delvaux', 'Marc', 'Rose Lambert', 'Luc Martin', 'Peeters', '']) assert.deepEqual(proposes(titre), [], titre);
  assert.deepEqual(proposes('Marc Delvaux', { patient_id: 'paul' }), [], 'déjà choisi');
  assert.deepEqual(proposes('Marc Delvaux', { agenda_lien_id: '' }), []);
  // Pris en ligne : le prénom et le nom sont écrits à part.
  const enLigne = { agenda_lien_id: '', source: 'en_ligne' };
  assert.deepEqual(proposes('Delvaux', { ...enLigne, patient_prenom: 'Marc' }), ['marc']);
  assert.deepEqual(proposes('Delvaux', { ...enLigne, patient_prenom: 'Anne' }), []);
});

test('où en est la lecture d’un agenda externe', () => {
  const now = new Date(2027, 2, 22, 14, 30);
  const at = (...parts) => new Date(...parts).toISOString();
  const text = (link) => describeReading({ nombre: 12, ...link }, now).text;
  assert.equal(text({ lu_le: at(2027, 2, 22, 14, 27) }), '12 rendez-vous, lu il y a 3 min');
  assert.equal(text({ lu_le: at(2027, 2, 22, 14, 30), lu_jusqu_au: '2027-05-04' }), "12 rendez-vous jusqu'au 4 mai, lu à l'instant");
  assert.equal(text({ lu_le: at(2027, 2, 22, 9, 0) }), '12 rendez-vous, lu il y a 5 h');
  assert.equal(text({ echec: 'panne', echec_depuis: at(2027, 2, 21, 18, 0) }), 'Le lien ne répond plus depuis hier. Collez-le à nouveau.');
  assert.equal(text({ echec: 'refus', echec_depuis: at(2027, 2, 22, 9, 5) }), 'Le lien ne répond plus depuis 09:05. Collez-le à nouveau.');
  assert.match(text({ echec: 'vide', echec_depuis: at(2027, 2, 3, 9, 5) }), /^Cet agenda est vide depuis le 3 mars\./);
});
