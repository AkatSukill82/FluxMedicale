import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byName, macroGroups, macrosIn, MACROS, missingValues, needsOf, needsPatient, SIGNATURE, valueOf } from '../../src/components/letters/macros.js';
import { MODELS, modelsFor, hasBlanks, reportOf } from '../../src/components/letters/models.js';
import { groupOf, writable } from '../../src/components/letters/recipients.js';

const today = new Date(2026, 11, 24);
const patient = (id, given, family, fields = {}) => ({
  id, name: [{ use: 'official', family, given: [given] }], gender: 'female', birthDate: '1960-02-01', statut: 'Actif', created_by_id: 'claire',
  address: [{ line: ['Rue des Tilleuls 14'], postalCode: '5000', city: 'Namur', country: 'BE' }], ...fields,
});
const helene = patient('helene', 'Hélène', 'Vandamme');
const noah = patient('noah', 'Noah', 'Vandamme', { gender: 'male', birthDate: '2018-06-10' });
const doctor = { id: 'claire', full_name: 'Claire Fontaine', numero_inami: '10000000001', adresse_cabinet: 'Rue du Chêne 2, 5000 Namur', iban: 'be68539007547034' };
const value = (key, context = {}) => valueOf(key, { patient: helene, doctor, today, ...context });

test('chaque macro est remplie pour le patient et le médecin de la lettre', () => {
  assert.equal(value('patient.destinataire'), 'Mme Hélène Vandamme');
  assert.equal(value('patient.adresse'), 'Rue des Tilleuls 14\n5000 Namur');
  assert.equal(value('patient.appel'), 'Madame');
  assert.equal(value('patient.age'), '66 ans');
  assert.equal(value('medecin.nom'), 'Dr Claire Fontaine');
  assert.equal(value('medecin.ville'), 'Namur');
  assert.equal(value('medecin.iban'), 'BE68 5390 0754 7034');
  assert.equal(value('medecin.inami'), '1-00000-00-001');
  assert.equal(value('date.jour'), '24 décembre 2026');
  assert.equal(value('date.echeance'), '23 janvier 2027');
});

test('avant 16 ans, la lettre est adressée aux parents', () => {
  assert.equal(value('patient.destinataire', { patient: noah }), 'Aux parents de Noah Vandamme');
  assert.equal(value('patient.appel', { patient: noah }), 'Chers parents');
  const grown = patient('a', 'Léa', 'Adam', { birthDate: '2010-12-24' });
  assert.equal(value('patient.destinataire', { patient: grown }), 'Mme Léa Adam');
});

test('une adresse à moitié écrite compte comme absente', () => {
  const lost = patient('b', 'Paul', 'Blanc', { address: [{ line: ['Rue Haute 1'], city: '' }] });
  assert.equal(value('patient.adresse', { patient: lost }), '');
  const missing = missingValues([{ key: 'patient.adresse', label: 'Adresse complète' }, { key: 'patient.nom', label: 'Nom' }], [helene, lost].map((p) => ({ id: p.id, context: { patient: p, doctor, today } })));
  assert.deepEqual(missing, [{ key: 'patient.adresse', label: 'Adresse complète', letters: ['b'] }]);
});

test('la signature a sa place dans les modèles et ne bloque jamais l’impression', () => {
  const letter = MODELS.find(({ key }) => key === 'simple');
  assert.match(letter.html, /data-macro="medecin\.signature"/);
  assert.deepEqual(missingValues([{ key: SIGNATURE, label: 'Signature' }], [{ id: 'helene', context: { patient: helene, doctor, today } }]), []);
});

test('une macro du médecin garde son texte, ou celui donné à l’impression', () => {
  const own = [{ id: '1', name: 'Site', text: 'www.exemple.be' }, { id: '2', name: 'Motif', text: '' }];
  assert.equal(value('perso.1', { own }), 'www.exemple.be');
  assert.equal(value('perso.2', { own }), '');
  assert.equal(value('perso.2', { own, answers: { 'perso.2': 'Congé' } }), 'Congé');
  assert.equal(value('inconnue'), '');
});

test('les données du dossier ne sont lues et proposées qu’aux personnes qui y ont droit', () => {
  const keys = ['patient.nom', 'dossier.allergies', 'facture.du', 'rdv.date'];
  assert.deepEqual(needsOf(keys, {}), ['appointments']);
  assert.deepEqual(needsOf(keys, { medical: true, billing: true }), ['appointments', 'invoices', 'medical']);
  const offered = macroGroups({}).map(({ group }) => group);
  assert.ok(!offered.includes('Dossier médical') && !offered.includes('Paiement'));
  assert.deepEqual(modelsFor({}).map(({ key }) => key), ['vierge', 'simple', 'grippe', 'rendezvous', 'absence']);
});

test('une lettre sans donnée de patient s’imprime sans destinataire', () => {
  assert.equal(needsPatient(['medecin.nom', 'date.jour', 'perso.1']), false);
  assert.equal(needsPatient(['medecin.nom', 'rdv.date']), true);
  const chip = (key) => ({ type: 'macro', attrs: { key, label: key } });
  assert.deepEqual(macrosIn({ content: [{ content: [chip('a'), chip('b')] }, { content: [chip('a')] }] }).map(({ key }) => key), ['a', 'b']);
});

test('les modèles n’utilisent que des macros connues, sous leur nom actuel', () => {
  MODELS.forEach(({ html, key }) => {
    [...html.matchAll(/data-macro="([^"]+)" data-nom="([^"]+)"/g)].forEach(([, macro, name]) => assert.equal(MACROS[macro]?.label, name, `${key} : ${macro}`));
  });
});

test('un groupe laisse de côté les décès, les inactifs et ceux qui refusent les rappels', () => {
  const user = { id: 'claire', email: 'claire@example.be' };
  const everyone = [
    helene, noah, patient('dead', 'Luc', 'Mort', { statut: 'Décédé' }), patient('gone', 'Eva', 'Partie', { statut: 'Inactif' }),
    patient('no', 'Jan', 'Refus', { processing_restricted: true }), patient('other', 'Ines', 'Ailleurs', { created_by_id: 'lena', cabinet_id: 'lena' }),
  ];
  const all = groupOf('all', everyone, user, today);
  assert.deepEqual(all.patients.map(({ id }) => id), ['helene', 'noah']);
  assert.equal(all.left.length, 3);
  assert.deepEqual(groupOf('child', everyone, user, today).patients.map(({ id }) => id), ['noah']);
  assert.deepEqual(groupOf('senior', everyone, user, today).patients.map(({ id }) => id), ['helene']);
  assert.deepEqual(writable([], user), { patients: [], left: [] });
});

test('une place oubliée dans un modèle est vue, des points de suspension dans une phrase non', () => {
  assert.equal(hasBlanks('<p>Dr …<br>Service …</p>'), true);
  assert.equal(hasBlanks('<p>Je vous adresse <strong>Hélène</strong> pour : …</p>'), true);
  assert.equal(hasBlanks('<p>Il hésite… puis accepte.</p>'), false);
});

test('les lettres sortent dans l’ordre des noms de famille', () => {
  const list = [patient('1', 'Zoé', 'Adam'), patient('2', 'Alice', 'Zorn'), patient('3', 'Anne', 'Écluse')].sort(byName);
  assert.deepEqual(list.map(({ id }) => id), ['1', '3', '2']);
});

test('le rapport au médecin traitant ne reprend que ce qui est écrit, sans balise venue du dossier', () => {
  const html = reportOf({ date_consultation: '2026-12-24T09:00:00.000Z', motif: 'Palpitations <script>', examen_clinique: 'Souffle\nabsent', diagnostic: '', prescriptions: null }, 'Tension : 130/80 mmHg');
  assert.match(html, /Palpitations &lt;script&gt;/);
  assert.match(html, /Souffle<br>absent/);
  assert.match(html, /Mesures<\/strong><br>Tension : 130\/80 mmHg/);
  assert.match(html, /le 24 décembre 2026\./);
  assert.match(html, /data-macro="patient.medecin_traitant"/);
  assert.doesNotMatch(html, /Diagnostic|Traitement et suivi|Anamnèse|data-macro="consultation/);
  assert.equal(value('patient.medecin_traitant', { patient: { ...helene, attending_physician: 'Paul Petit' } }), 'Dr Paul Petit');
  assert.equal(value('consultation.examen', { data: { consultation: { examen_clinique: 'Souffle absent' }, measures: 'Tension : 130/80 mmHg' } }), 'Souffle absent\nTension : 130/80 mmHg');
  assert.equal(value('consultation.motif', { data: { consultation: { motif: 'Toux' } } }), 'Toux');
  assert.equal(value('consultation.motif', { data: {} }), '');
});
