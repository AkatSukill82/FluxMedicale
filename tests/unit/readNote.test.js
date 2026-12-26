import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consultationPayload } from '../../src/components/consultation/consultationPayload.js';
import { DEFAULT_CONSULTATION_TEMPLATES } from '../../src/components/consultation-templates/defaultTemplates.js';
import { answerOf, momentsOf, readDiagnosis, readNote } from '../../src/components/patients/record/readNote.js';

/** Tout ce qui s'affiche, dans l'ordre, sans espaces ni ponctuation de mise en page. */
const bare = (text) => text.replace(/^[-•*–]\s+/gm, '').replace(/[\s:.,]/g, '');
const shown = (text) => bare(readNote(text).flatMap(({ title, items }) => [title, ...items.flatMap((item) => (item.type === 'fact' ? [item.label, item.value] : [item.text]))]).join(' '));
const items = (text) => readNote(text).flatMap((section) => section.items);

test('aucun mot ne se perd ni ne change de place', () => {
  const texts = DEFAULT_CONSULTATION_TEMPLATES.flatMap(({ content = {}, ...own }) => ['anamnese', 'examen_clinique', 'diagnostic', 'prescriptions'].map((field) => content[field] || own[field])).filter(Boolean);
  assert.ok(texts.length > 100, 'les modèles sont lus');
  for (const text of [...texts, 'Vu par le Dr. Dupont à 14:30. Va mieux.\r\n\r\n- repos\n• eau', 'Suivi : 1 mois\nsi fièvre\nKiné : oui', ':', 'a:', '...']) assert.equal(shown(text), bare(text), text);
});

test('une réponse reste à côté de sa question', () => {
  assert.deepEqual(items('Fièvre: oui. Toux: non.'), [{ type: 'fact', label: 'Fièvre', value: 'oui' }, { type: 'fact', label: 'Toux', value: 'non' }]);
  assert.deepEqual(items('T°: 37,2°C, FC: 80/min').map((fact) => [fact.label, fact.value]), [['T°', '37,2°C'], ['FC', '80/min']]);
  // « nausées » n'a pas de réponse à elle : la ligne ne se coupe pas.
  assert.deepEqual(items('Fièvre: oui, nausées, vomissements: non'), [{ type: 'fact', label: 'Fièvre', value: 'oui, nausées, vomissements: non' }]);
  assert.deepEqual([answerOf('oui'), answerOf('Nee'), answerOf('non, sauf la nuit')], ['yes', 'no', undefined]);
});

test('les phrases courtes font une liste, un paragraphe reste entier', () => {
  assert.deepEqual(items('Se sent bien. Oublie le comprimé du soir.').map((item) => item.type), ['point', 'point']);
  assert.deepEqual(items('Vu avec le Dr. Dupont hier.').map((item) => item.type), ['text']);
  assert.equal(items(`${'Une longue histoire racontée en détail '.repeat(5)}. Puis la suite.`).length, 1);
  assert.deepEqual(items('Douleur au genou depuis la chute de\nvélo de samedi').map((item) => item.type), ['text', 'text'], 'une phrase coupée à la ligne');
});

test('les parties écrites par la consultation gardent leur titre', () => {
  const note = consultationPayload({
    data: { diagnostic: 'Bronchite', traitement: 'Repos' }, diagnosisCodes: [{ code: 'R78', label: 'Bronchite aiguë', system: 'icpc2' }],
    medications: [{ product_name: 'Paracétamol 1 g', frequency: '1 matin, 1 soir', duration: '5 jours' }], carePlan: { followup_delay: '1 semaine', followup_notes: 'si fièvre' },
  });
  assert.deepEqual(readNote(note.prescriptions), [
    { title: 'Médicaments prescrits', items: [{ type: 'point', text: 'Paracétamol 1 g, 1 matin, 1 soir, 5 jours' }] },
    { title: 'Traitement et conseils', items: [{ type: 'text', text: 'Repos' }] },
    { title: 'Suivi', items: [{ type: 'text', text: '1 semaine' }, { type: 'text', text: 'si fièvre' }] },
  ]);
  assert.deepEqual(readDiagnosis(note.diagnostic), { text: 'Bronchite', codes: [{ code: 'R78', label: 'Bronchite aiguë', system: 'ICPC2' }] });
});

test('la journée ne se dessine que si la posologie est sans doute', () => {
  assert.deepEqual(momentsOf('1 matin et soir'), { matin: '1', soir: '1' });
  assert.deepEqual(momentsOf('1 le matin'), { matin: '1' });
  assert.deepEqual(momentsOf('2 matin, 1 midi, 1 coucher, après repas'), { matin: '2', midi: '1', coucher: '1' });
  assert.deepEqual(momentsOf('1x/jour (1 matin)'), { matin: '1' });
  for (const text of ['', '1 comprimé 3x/jour', '1 matin, pas le soir', '1 à 2 le soir', '1 matin si douleur', '1/2 matin', '0,5 soir', '1 matin, 1 matin']) assert.equal(momentsOf(text), null, text);
});
