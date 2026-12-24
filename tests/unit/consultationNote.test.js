import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { consultationPayload, treatmentText } from '../../src/components/consultation/consultationPayload.js';
import { setDictionary } from '../../src/i18n/translate.js';

after(() => setDictionary(null));
const base = { patientId: 'p', doctorEmail: 'medecin@test', at: '2026-12-24T10:00:00Z' };

test('la note garde les mots du médecin et ajoute les titres', () => {
  const note = consultationPayload({ ...base, data: { motif: 'Toux', diagnostic: 'Bronchite', diagnostic_differentiel: 'pneumonie', traitement: 'Repos' }, carePlan: { followup_delay: '1 semaine', followup_notes: 'si fièvre' } });
  assert.equal(note.diagnostic, 'Bronchite\nDiagnostic différentiel : pneumonie');
  assert.equal(note.prescriptions, 'Traitement et conseils :\nRepos\n\nSuivi : 1 semaine\nsi fièvre');
});

test('une consultation reprise ne reçoit pas un second titre, même écrite en néerlandais', () => {
  const first = treatmentText({ treatment: 'Repos' });
  assert.equal(treatmentText({ treatment: first }), first);
  setDictionary({ phrases: { 'Traitement et conseils': 'Behandeling en advies', Traitement: 'Behandeling', Suivi: 'Opvolging' } });
  const dutch = 'Behandeling en advies:\nRust';
  assert.equal(treatmentText({ treatment: dutch }), dutch);
  assert.equal(treatmentText({ treatment: first }), first, 'une note en français reste telle quelle');
  // Un mot de médecin qui commence comme un titre, sans en être un.
  assert.match(treatmentText({ treatment: 'Suivi du poids chaque mois' }), /^Behandeling en advies/);
});
