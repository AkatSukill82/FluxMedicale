import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toKmehr } from '../../src/components/dossier/smf.js';
import { parseImport } from '../../src/components/import/parse/index.js';
import { createXmlReader, elements } from '../../src/components/import/parse/xml.js';
import { nissOf } from './importFixtures.js';

const doctor = { id: 'claire', email: 'claire@test.be', full_name: 'Claire Van den Berg', numero_inami: '1-00000-01-004' };
const niss = nissOf('491115', 123);
const patient = {
  id: 'marc', name: [{ use: 'official', family: 'D\'Hondt & fils', given: ['Marc', 'André'] }], gender: 'male', birthDate: '1949-11-15', langue: 'nl',
  identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: niss }],
  telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 00' }, { system: 'email', value: 'marc@test.be' }],
  address: [{ line: ['Rue de l\'Été 7'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }],
  mutuelle: '319', numero_mutuelle: '123', attending_physician: 'Tom Janssens', allergies: 'Aspirine, latex', groupe_sanguin: 'O+', care_wishes: 'Pas d\'hospitalisation',
};
const records = {
  Allergy: [{ id: 'a1', allergen: 'Pénicilline', allergen_type: 'MEDICATION', severity: 'SEVERE', reaction: 'Œdème', onset_date: '1995-06-01', status: 'ACTIVE' }, { id: 'a2', allergen: 'Effacée', deleted_at: '2024-01-01' }],
  MedicalHistory: [
    { id: 'h1', type: 'maladie_chronique', title: 'Hypertension', icd10_code: 'I10', date_onset: '2011-03-01', is_active: true },
    { id: 'h2', type: 'chirurgie', title: 'Appendicectomie', date_onset: '1965-05-04', hospital: 'Saint-Luc' },
    { id: 'h3', type: 'antecedent_familial', title: 'Diabète', family_member: 'mere' },
  ],
  Vaccination: [{ id: 'v1', vaccine_name: 'Prevenar 20', vaccine_type: 'PNEUMOCOQUE', vaccination_date: '2025-11-20', lot_number: 'L-1' }],
  Consultation: [
    { id: 'c1', medecin_email: 'tom@test.be', date_consultation: '2026-12-12T09:00:00.000Z', statut: 'Completee', motif: 'Tension', anamnese: 'Se sent bien.\nPas de vertige.', examen_clinique: 'Cœur régulier', diagnostic: 'HTA < contrôlée >', prescriptions: 'Bisoprolol inchangé' },
    { id: 'c2', medecin_email: doctor.email, date_consultation: '2026-12-13T09:00:00.000Z', statut: 'Brouillon', motif: 'À ne pas envoyer' },
  ],
  VitalSigns: [{ id: 's1', consultation_id: 'c1', measured_at: '2026-12-12T09:00:00.000Z', systolic_bp: 142, diastolic_bp: 84, weight: 84.5, temperature: 36.6 }, { id: 's2', measured_at: '2026-10-01T08:00:00.000Z', weight: 86 }],
  LabResult: [{
    id: 'l1', laboratory_name: 'Laboratoire du Parc', laboratory_code: '81234567', order_number: 'D-42', sample_date: '2026-12-02T07:00:00.000Z', result_date: '2026-12-03T10:00:00.000Z', status: 'validated',
    results: [{ code: 'HBA1C', name: 'HbA1c', value: '7,1', unit: '%', reference_high: 6, flag: 'high' }, { name: 'CRP', value: '< 0,5', unit: 'mg/L', reference_range: '< 5' }, { name: 'Créatinine', value: '1.12', unit: 'mg/dL', reference_low: 0.7, reference_high: 1.2, flag: 'normal' }],
  }],
  Prescription: [{ id: 'p1', medecin_email: doctor.email, date_prescription: '2026-12-12T09:10:00.000Z', medicaments: [{ nom_produit: 'Bisoprolol 2,5 mg', cnk: '1234567', posologie: '1 le matin', duree_traitement: '90 jours' }] }],
  PatientDocument: [
    { id: 'd1', title: 'Lettre du cardiologue', document_type: 'courrier', document_date: '2026-10-14', file_name: 'lettre.pdf' },
    { id: 'd2', title: 'Vidéo', document_type: 'autre', document_date: '2026-10-15', file_name: 'video.mov' },
  ],
  FamilyLink: [{ id: 'f1', relation: 'ENFANT', related_name: 'Lucie D\'Hondt', related_gender: 'female', related_phone: '02 000 00 00' }, { id: 'f2', relation: 'EPOUX', related_patient_id: 'autre', related_name: 'Secret' }],
};
const data = (more) => ({
  patient, records, doctor, people: [{ email: 'tom@test.be', full_name: 'Tom Janssens' }], now: new Date('2026-12-25T10:00:00.000Z'),
  medications: [{ id: 'm1', name: 'Bisoprolol 2,5 mg', frequency: '1 le matin', startDate: '2011-03-01' }, { id: 'm2', name: 'Ancien', archived: true }],
  notes: [{ id: 'n1', date: '2026-01-02', title: 'Certificat d\'incapacité', text: 'Motif : grippe' }],
  files: new Map([['d1', { mime: 'application/pdf', base64: Buffer.from('%PDF-1.4 essai').toString('base64') }], ['d2', { mime: 'video/quicktime', base64: 'AAAA' }]]),
  ...more,
});
const reread = async (xml) => {
  const { patients, problems, formats, software } = await parseImport([new File([xml], 'dossier.xml')], { today: '2026-12-25' });
  assert.deepEqual([problems, software, patients.length], [[], ['FluxMed'], 1]);
  return { patient: patients[0], formats };
};

test('SMF : un dossier exporté se relit sans rien perdre', async () => {
  const { patient: read, formats } = await reread(toKmehr(data()));
  assert.deepEqual(formats, ['SMF']);
  const { identity } = read;
  assert.deepEqual([identity.family, identity.given, identity.niss, identity.birthDate, identity.gender], ['D\'Hondt & fils', ['Marc', 'André'], niss, '1949-11-15', 'male']);
  assert.deepEqual([identity.mutuelle, identity.numero_mutuelle, identity.attending_physician, identity.care_wishes], ['319', '123', 'Tom Janssens', 'Pas d\'hospitalisation']);
  assert.deepEqual(identity.telecom.map(({ value }) => value), ['0470 00 00 00', 'marc@test.be']);
  assert.deepEqual(identity.address, [{ line: ['Rue de l\'Été 7'], city: 'Bruxelles', postalCode: '1000', country: 'BE' }]);

  assert.deepEqual(read.allergies.map(({ title, is_active: on, allergen_type: type }) => [title, on, type]), [['Pénicilline', true, 'medicament'], ['Aspirine', true, undefined], ['latex', true, undefined]]);
  assert.match(read.allergies[0].notes, /Réaction : Œdème\n?.*Gravité : sévère/s);
  assert.deepEqual(read.history.map(({ title, type, is_active: on, date_onset: at, icd10_code: code }) => [title, type, on, at, code]), [
    ['Hypertension', 'maladie_chronique', true, '2011-03-01', 'I10'], ['Traitement : Appendicectomie', 'maladie_passee', false, '1965-05-04', undefined], ['Diabète (mère)', 'antecedent_familial', true, undefined, undefined],
  ]);
  assert.deepEqual(read.medications.map(({ name, frequency, startDate, archived }) => [name, frequency, startDate, archived]), [['Bisoprolol 2,5 mg', '1 le matin', '2011-03-01', false], ['Ancien', '', '', true]]);
  assert.deepEqual(read.vaccinations.map((v) => [v.vaccine_name, v.vaccine_type, v.vaccination_date, v.lot_number]), [['Prevenar 20', 'PNEUMOCOQUE', '2025-11-20', 'L-1']]);

  const [visit] = read.consultations;
  assert.equal(read.consultations.length, 1, 'un brouillon ne sort pas');
  assert.equal(visit.date_consultation, '2026-12-12T09:00:00.000Z');
  assert.equal(visit.motif, 'Tension');
  assert.match(visit.anamnese, /^Se sent bien\.\nPas de vertige\.\n.*par Tom Janssens/s);
  assert.match(visit.examen_clinique, /Cœur régulier.*Température : 36\.6 °C/s);
  assert.equal(visit.diagnostic, 'HTA < contrôlée >');
  assert.deepEqual(read.vitals.map((v) => [v.systolic_bp, v.diastolic_bp, v.weight]), [[undefined, undefined, 86], [142, 84, 84.5]]);

  const [lab] = read.labs;
  assert.deepEqual([lab.laboratory_name, lab.laboratory_code, lab.order_number, lab.sample_date, lab.result_date, lab.status], ['Laboratoire du Parc', '81234567', 'D-42', '2026-12-02T07:00:00.000Z', '2026-12-03T10:00:00.000Z', 'validated']);
  assert.deepEqual(lab.results.map((r) => [r.name, r.value, r.numeric_value, r.unit, r.reference_low, r.reference_high, r.reference_range, r.flag]), [
    ['HbA1c', '7.1', 7.1, '%', undefined, 6, '< 6', 'high'], ['CRP', '< 0,5 mg/L', undefined, undefined, undefined, undefined, '< 5', undefined], ['Créatinine', '1.12', 1.12, 'mg/dL', 0.7, 1.2, '0.7 - 1.2', 'normal'],
  ]);

  const texts = JSON.stringify(read.documents);
  for (const kept of ['Lettre du cardiologue', 'Bisoprolol 2,5 mg', 'Motif : grippe', 'Fichier non joint : video.mov', 'Groupe sanguin : O+', 'Lucie']) assert.ok(texts.includes(kept), kept);
  assert.ok(read.documents.some(({ file }) => file.mime === 'application/pdf' && Buffer.from(file.base64, 'base64').toString() === '%PDF-1.4 essai'));
  for (const hidden of ['À ne pas envoyer', 'Effacée', 'Secret']) assert.ok(!JSON.stringify(read).includes(hidden), hidden);
});

test('PMF : même contenu, autre en-tête ; un dossier presque vide reste valable', async () => {
  assert.deepEqual((await reread(toKmehr(data({ format: 'PMF' })))).formats, ['PMF']);
  const bare = { id: 'x', name: [{ family: 'Seul' }], birthDate: '2000-01-02' };
  const { patient: read } = await reread(toKmehr({ patient: bare, records: {}, doctor: { email: 'x@test.be', full_name: 'Solo' } }));
  assert.deepEqual([read.identity.family, read.allergies, read.medications], ['Seul', [], []]);
  assert.ok(read.missing.includes('allergies'), 'jamais « aucune allergie » sans que le médecin l\'ait écrit');
});

test('un labo déjà lu le reste, et ni lui ni une lettre ne font un document en plus', async () => {
  const [report] = records.LabResult;
  const LabResult = [{ ...report, read_at: '2026-12-04T08:30:00.000Z' }, { ...report, id: 'l2', order_number: 'D-43', sample_date: '2026-12-10T07:00:00.000Z', result_date: '2026-12-11T10:00:00.000Z' }];
  const PatientDocument = [{ ...records.PatientDocument[0], description: 'Échographie normale.' }];
  for (const format of ['SMF', 'PMF']) {
    const { patient: read } = await reread(toKmehr(data({ records: { LabResult, PatientDocument }, format })));
    assert.deepEqual(read.labs.map((lab) => lab.read_at), ['2026-12-04T08:30:00.000Z', undefined]);
    assert.equal(read.documents.filter((d) => d.document_type === 'resultat_labo').length, 0);
    const letters = read.documents.filter((d) => /Lettre/.test(d.title));
    assert.deepEqual([letters.length, letters[0].file.mime], [1, 'application/pdf']);
    assert.match(letters[0].description, /^Échographie normale\./);
  }
});

test('ce qui est marqué confidentiel le reste chez le destinataire', async () => {
  const secret = { MedicalHistory: [{ ...records.MedicalHistory[0], isSecret: true }], PatientDocument: [{ ...records.PatientDocument[0], isSecret: true }, records.PatientDocument[1]] };
  const { patient: read } = await reread(toKmehr(data({ records: secret })));
  assert.match(read.history[0].notes, /Marqué confidentiel/);
  assert.deepEqual(read.documents.filter((d) => /Lettre|Vidéo/.test(d.title)).map((d) => d.is_confidential), [true, false]);
  const pmf = toKmehr(data({ records: secret, format: 'PMF' }));
  assert.ok(!pmf.includes('<confidentiality>'), 'le PMF ne connaît pas cette marque');
  assert.match(JSON.stringify((await reread(pmf)).patient.documents), /Document confidentiel/);
});

test('un texte piégé ou abîmé ne casse pas le fichier', async () => {
  const nasty = 'a\u0000b\u001f </text><item> ]]> & "c" \ud800 é😀';
  const { patient: read } = await reread(toKmehr(data({ records: { Consultation: [{ id: 'c', statut: 'Completee', date_consultation: '2026-01-01T10:00:00.000Z', motif: nasty }] } })));
  assert.equal(read.consultations[0].motif, 'ab </text><item> ]]> & "c"  é😀');
});

/** Ordre imposé par le schéma officiel KMEHR 1.43 (kmehr_elements-1_43.xsd), pour les éléments écrits ici. */
const ORDER = {
  item: ['confidentiality', 'id', 'cd', 'content', 'text', 'beginmoment', 'endmoment', 'lifecycle', 'severity', 'temporality', 'posology', 'batch'],
  content: ['id', 'cd', 'decimal', 'text', 'date', 'time', 'hcparty', 'person', 'insurance', 'medicinalproduct', 'unit', 'minref', 'maxref'],
  patient: ['id', 'firstname', 'familyname', 'birthdate', 'sex', 'address', 'telecom', 'usuallanguage', 'recorddatetime'],
  transaction: ['confidentiality', 'id', 'cd', 'date', 'time', 'author', 'iscomplete', 'isvalidated', 'heading', 'item', 'text', 'lnk'],
  hcparty: ['id', 'cd', 'name', 'firstname', 'familyname'], minref: ['decimal'], maxref: ['decimal'],
};
test('les éléments suivent l’ordre du schéma officiel', () => {
  const wrong = [];
  const check = (node) => {
    const children = elements(node);
    const order = ORDER[node.name];
    if (order) children.map(({ name }) => order.indexOf(name)).forEach((at, i, all) => { if (at < 0 || (i && at < all[i - 1] && !['heading', 'item', 'text', 'lnk'].includes(children[i].name))) wrong.push(`${node.name} > ${children[i].name}`); });
    children.forEach(check);
  };
  const reader = createXmlReader({ records: ['header', 'folder'], onRecord: check });
  reader.feed(toKmehr(data()));
  reader.end();
  assert.deepEqual(wrong, []);
});
