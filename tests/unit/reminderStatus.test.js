import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reminderStatus } from '../../src/components/agenda/reminderStatus.js';

const patient = { id: 'p', telecom: [{ system: 'email', value: 'anne@example.be' }], gdpr_consent: { communication_consent: true } };
const rdv = { patient_id: 'p', date: '2026-12-25', heure_debut: '09:00', statut: 'Planifié' };
const says = (visit = {}, one = patient, service = {}) => reminderStatus({ ...rdv, ...visit }, one, { isEnabled: true, now: new Date(2026, 11, 24, 10, 26), ...service }).join(' ');

test('un rappel parti donne sa date, même si le service est éteint depuis', () => {
  const sent = { rappel_pour: '2026-12-25 09:00', rappel_envoye: true, rappel_envoye_le: new Date(2026, 11, 24, 10, 26).toISOString() };
  assert.equal(says(sent, patient, { isEnabled: false }), 'Rappel envoyé le 24 décembre à 10:26.');
  assert.equal(says({ rappel_envoye: true }), 'Rappel envoyé.', 'ancien rappel, sans date');
  assert.equal(says({ ...sent, heure_debut: '11:00' }), 'Rappel par e-mail prévu aujourd\'hui.', 'déplacé');
  assert.match(says({ ...sent, rappel_envoye: false }), /Rappel pas confirmé/);
});

test('sinon, la ligne dit pourquoi rien ne partira', () => {
  assert.equal(says({}, patient, { isEnabled: false }), 'Pas de rappel par e-mail. Ce service est éteint.');
  assert.match(says({}, { ...patient, gdpr_consent: undefined }), /Pas de rappel par e-mail\. .*accept/);
  assert.match(says({}, { ...patient, telecom: [] }), /Pas de rappel par e-mail\. .*adresse/);
  assert.match(says({}, patient, { now: new Date(2026, 11, 24, 19, 0) }), /avant 19 h/);
  assert.match(says({}, patient, { isBlocked: true }), /Base44 refuse/);
});

test('un rappel à venir est annoncé, et la ligne se tait quand il n’y en a pas à attendre', () => {
  assert.equal(says(), 'Rappel par e-mail prévu aujourd\'hui.');
  assert.equal(says({ date: '2026-12-31' }), 'Rappel par e-mail prévu la veille.');
  for (const visit of [{ statut: 'Annulé' }, { statut: 'Terminé' }, { date: '2026-12-24' }, { patient_id: '' }]) assert.equal(says(visit), '', JSON.stringify(visit));
  assert.equal(says({}, null), '', 'dossier illisible : rien à affirmer');
});
