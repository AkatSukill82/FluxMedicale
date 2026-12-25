import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImport } from '../../src/components/import/parse/index.js';
import { createXmlReader, elements, textOf } from '../../src/components/import/parse/xml.js';
import { TODAY, file, fixture, fixtureText, item, life, message, nissOf, patientFolder, text, transaction } from './importFixtures.js';

const parse = (...files) => parseImport(files, { today: TODAY });
const one = async (transactions, person) => {
  const { patients, problems } = await parse(file(message(patientFolder(person, transactions))));
  assert.deepEqual(problems, []);
  return patients[0];
};
const summary = (...items) => transaction('clinicalsummary', items.join(''));
const titles = (list) => list.map((record) => record.title || record.name || record.vaccine_name);
const allText = (patient) => JSON.stringify(patient);

test('SMF officiel : antécédents, allergies, traitement, vaccin, contacts, labo et courrier', async () => {
  const { patients, formats, software, problems } = await parse(fixture('officiel-smf.xml'));
  assert.deepEqual([patients.length, formats, software, problems], [1, ['SMF'], ['MyUsualSoftware'], []]);
  const [patient] = patients;
  assert.equal(patient.identity.family, 'ForTestingPurpose');
  assert.deepEqual(patient.identity.address, [{ line: ['Rue de La Gare 12'], city: 'Namur', postalCode: '5000', country: 'BE' }]);
  assert.equal(patient.identity.telecom[0].use, 'mobile');
  assert.equal(patient.identity.attending_physician, 'GP ForTestingPurpose');

  const [sinusitis, ards, carePath] = patient.history;
  assert.deepEqual([sinusitis.title, sinusitis.is_active, sinusitis.type, sinusitis.date_onset], ['sinusite', false, 'maladie_passee', undefined]);
  assert.match(sinusitis.notes, /Début : 05\/2006/);
  assert.deepEqual([ards.title, ards.is_active, ards.type, ards.date_onset, ards.icd10_code], ['ards', true, 'maladie_chronique', '2001-08-17', 'J80']);
  assert.equal(carePath.title, 'Trajet de soins : IC Insuffisance Cardiaque');

  assert.deepEqual(patient.medications.map((m) => [m.name, m.archived, m.startDate]), [['Medrol 32', false, '2010-08-06']]);
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccine_name, v.vaccination_date]), [['HAVRIX 1440 SER INJ IM 1ML', '2010-09-15']]);
  assert.equal(patient.consultations.length, 3);
  assert.deepEqual(patient.documents.map((d) => [d.document_type, d.file.mime, d.is_confidential]), [
    ['resultat_labo', 'application/pdf', false], ['courrier', 'text/plain', true], ['autre', 'text/plain', false],
  ]);
  assert.ok(Buffer.from(patient.documents[0].file.base64, 'base64').subarray(0, 5).equals(Buffer.from('%PDF-')));
});

test("une allergie vide dans l'ancien logiciel est créée et signalée, pas ignorée", async () => {
  const [patient] = (await parse(fixture('officiel-smf.xml'))).patients;
  assert.deepEqual(titles(patient.allergies), ['allergie ou réaction allergique NCA', 'Allergie à préciser']);
  assert.ok(patient.warnings.some((w) => w.startsWith('Allergie sans nom')));
});

test('PMF officiel : le même élément répété dans plusieurs contacts n\'est repris qu\'une fois', async () => {
  const { patients, formats } = await parse(fixture('officiel-pmf.xml'));
  assert.deepEqual(formats, ['PMF']);
  const [patient] = patients;
  assert.deepEqual(titles(patient.allergies), ['pollenallergie', 'allergie alimentaire']);
  assert.equal(patient.consultations.length, 4);
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccination_date, v.lot_number]), [['2011-07-15', '15272AE3']]);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.dosage, m.frequency, m.archived]), [['Medrol 32', '0.5 compr.', '2 prise(s) par jour', false]]);
  // Le résumé ne donne aucun traitement : ceux des contacts restent en texte et le médecin est prévenu
  assert.ok(patient.missing.includes('medications'));
  assert.ok(patient.warnings.some((w) => w.includes('Traitement à encoder avec le patient')));
  assert.match(patient.consultations[2].prescriptions, /METFORMAX.*\n.*JANUVIA/);
  assert.match(patient.consultations[2].prescriptions, /5 jour\(s\) sur 7 jour\(s\)/);
  assert.ok(patient.documents.some((d) => d.document_type === 'ordonnance'));
});

test('SumEHR officiel : problèmes, traitements et vaccins, doublon compté', async () => {
  const { patients, formats } = await parse(fixture('officiel-sumehr.xml'));
  assert.deepEqual(formats, ['SUMEHR']);
  const [patient] = patients;
  assert.equal(patient.identity.niss, '49112002395');
  assert.equal(patient.history.filter((h) => h.type === 'maladie_chronique').length, 5);
  assert.equal(patient.history.find((h) => h.title === 'Brill-Symmers').is_active, false);
  assert.equal(patient.medications.length, 4);
  assert.equal(patient.vaccinations.length, 4);
  assert.equal(patient.counts.duplicates, 1);
  // Aucune allergie dans le fichier : signalé comme manquant, jamais comme « aucune allergie »
  assert.deepEqual([patient.allergies.length, patient.missing], [0, ['allergies']]);
});

test('fichiers ISO-8859-1 officiels', async () => {
  const { patients, problems } = await parse(fixture('officiel-resume-clinique-latin1.xml'), fixture('officiel-contact-latin1.xml'));
  assert.deepEqual([patients.length, problems], [2, []]);
  assert.deepEqual(titles(patients[0].allergies), ['allergie ou réaction allergique NCA']);
  assert.equal(patients[1].consultations.length, 1);
});

test('chaque texte des exemples se retrouve dans la reprise', async () => {
  for (const name of ['officiel-smf.xml', 'officiel-pmf.xml', 'officiel-sumehr.xml', 'fictif-smf.xml']) {
    const texts = new Set();
    const collect = (node) => elements(node).forEach((child) => {
      const value = textOf(child);
      if (['text', 'intendedname', 'deliveredname', 'instructionforpatient', 'telecomnumber', 'batch', 'familyname', 'street', 'city'].includes(child.name) && value) texts.add(value);
      collect(child);
    });
    const reader = createXmlReader({ records: ['folder'], onRecord: collect });
    reader.feed(fixtureText(name));
    reader.end();
    const { patients } = await parse(fixture(name));
    const kept = allText(patients).replace(/\\n| ; /g, ' ');
    const lost = [...texts].filter((value) => !kept.includes(JSON.stringify(value.replace(/\s*\n\s*/g, ' ')).slice(1, -1)));
    assert.deepEqual(lost, [], name);
  }
});

test('chaque élément a un sort : repris, gardé en texte, doublon ou non repris', async () => {
  for (const name of ['officiel-smf.xml', 'officiel-pmf.xml', 'officiel-sumehr.xml', 'fictif-smf.xml']) {
    const inFile = fixtureText(name).match(/<item>/g).length;
    const { patients } = await parse(fixture(name));
    const counts = patients.map((p) => p.counts);
    const sum = (key) => counts.reduce((total, c) => total + c[key], 0);
    assert.equal(sum('elements'), inFile, name);
    assert.equal(sum('taken') + sum('text') + sum('duplicates') + sum('ignored'), inFile, name);
  }
});

test('SMF fictif : posologie, mesures, labo structuré, pièces jointes refusées comptées', async () => {
  const { patients, ignored } = await parse(fixture('fictif-smf.xml'));
  const [patient, second] = patients;
  assert.deepEqual([patient.identity.family, ...patient.identity.given, patient.identity.address[0].line[0]], ['Noël-Lefèvre', 'Élodie', 'Zoé', "Rue de l'Été 7 bte 3"]);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.archived]), [
    ['MEDICAMENT FICTIF A 10MG', 'matin : 1 compr. ; soir : 0.5 compr.', false], ['Médicament fictif B', '1 par jour au souper', true],
  ]);
  // Poids avec son unité : mesure. Taille sans unité : texte seulement, 1.62 n'est pas 1,62 cm
  assert.deepEqual([patient.vitals[0].weight, patient.vitals[0].height], [61.5, undefined]);
  assert.match(patient.consultations[0].examen_clinique, /Taille : 1\.62/);
  assert.equal(patient.consultations[0].motif, 'Toux depuis 3 jours');
  assert.match(patient.consultations[0].anamnese, /^Pas de fièvre & pas de dyspnée/);
  const [hb] = patient.labs[0].results;
  assert.deepEqual([hb.name, hb.numeric_value, hb.unit, hb.reference_low, hb.reference_high, hb.flag], ['Hémoglobine', 9.8, 'g/dl', 12, 16, 'low']);
  assert.equal(patient.labs[0].laboratory_name, 'Labo Fictif');
  assert.deepEqual(patient.identity.care_wishes, '');
  assert.ok(patient.warnings.some((w) => w.startsWith('À la demande du patient')));
  assert.deepEqual(ignored.map((i) => [i.label, i.count]), [['Pièce jointe', 1], ['Pièce jointe', 1]]);

  assert.deepEqual([second.identity.niss, second.identity.birthDate, second.identity.birthText, second.identity.deceased], [null, null, '1920', true]);
});

test('NISS invalide : jamais enregistré, mais montré', async () => {
  const wrong = nissOf('010203', 995).replace(/.$/, (d) => String((Number(d) + 1) % 10));
  const patient = await one(undefined, { niss: wrong });
  assert.equal(patient.identity.niss, null);
  assert.ok(patient.warnings.some((w) => w.includes(wrong)));
  // Le zéro de tête perdu ne revient que si la date de naissance le confirme
  const niss = nissOf('010203', 995);
  assert.equal((await one(undefined, { niss: niss.slice(1) })).identity.niss, niss);
  assert.equal((await one(undefined, { niss: niss.slice(1), birth: '<date>1950-01-01</date>' })).identity.niss, null);
});

test('date de naissance : reprise du NISS si elle manque, signalée si elle diffère', async () => {
  const niss = nissOf('010203', 995);
  const missing = await one(undefined, { niss, birth: '<year>1901</year>' });
  assert.equal(missing.identity.birthDate, '1901-02-03');
  const other = await one(undefined, { niss, birth: '<date>1955-05-05</date>' });
  assert.equal(other.identity.birthDate, '1955-05-05');
  assert.ok(other.warnings.some((w) => w.includes('ne correspond pas au NISS')));
});

test('dates partielles : gardées en texte, jamais complétées', async () => {
  const patient = await one(summary(
    item('problem', `${text('Asthme')}<beginmoment><year>1999</year></beginmoment>${life('active')}`),
    item('vaccine', `${text('Vaccin X')}<beginmoment><yearmonth>2015-04</yearmonth></beginmoment>${life('administrated')}`),
    item('problem', `${text('Fracture')}<beginmoment><date>2020-02-31</date></beginmoment>${life('inactive')}`),
  ));
  assert.deepEqual(patient.history.map((h) => [h.title, h.date_onset]), [['Asthme', undefined], ['Fracture', undefined]]);
  assert.match(patient.history[0].notes, /Début : 1999/);
  assert.match(patient.history[1].notes, /Début : 2020-02-31/);
  assert.equal(patient.vaccinations.length, 0);
  assert.match(patient.documents.at(-1).file.text, /Vaccin X.*04\/2015/);
});

test('traitements : arrêté, terminé ou non pertinent ne sont pas des traitements en cours', async () => {
  const medication = (name, more) => item('medication', `${text(name)}${more}`);
  const patient = await one(summary(
    medication('A', life('active')),
    medication('B', life('stopped')),
    medication('C', '<endmoment><date>2020-01-01</date></endmoment>'),
    medication('D', '<isrelevant>false</isrelevant>'),
    medication('E', ''),
    medication('F', `<endmoment><date>2020-01-01</date></endmoment>${life('active')}`),
    medication('G', life('cancelled')),
  ));
  assert.deepEqual(patient.medications.map((m) => [m.name, m.archived]), [['A', false], ['B', true], ['C', true], ['D', true], ['E', false], ['F', false]]);
  assert.ok(patient.warnings.some((w) => w.includes('terminé ou non pertinent : F')));
  assert.match(patient.documents.at(-1).file.text, /Médicament : G \(annulé\)/);
});

test("« aucune allergie » de l'ancien logiciel n'est jamais enregistré comme une certitude", async () => {
  const patient = await one(transaction('sumehr', '<item><id S="ID-KMEHR" SV="1.0">1</id><cd S="CD-ITEM" SV="1.11" nullFlavor="NA">allergy</cd></item>'));
  assert.deepEqual([patient.allergies, patient.identity.allergiesText, patient.missing.includes('allergies')], [[], '', true]);
  assert.ok(patient.warnings.some((w) => w.includes('à confirmer avec le patient')));
});

test("deux éléments différents avec le même identifiant local sont gardés tous les deux", async () => {
  const patient = await one(summary(
    item('problem', `${text('Goutte')}${life('active')}`, 'X1'),
    item('problem', `${text('Migraine')}${life('active')}`, 'X1'),
    item('problem', `${text('Migraine')}${life('active')}`, 'X1'),
  ));
  assert.deepEqual(titles(patient.history), ['Goutte', 'Migraine']);
  assert.equal(patient.counts.duplicates, 1);
});

test("un résumé plus ancien ne réveille pas un traitement arrêté", async () => {
  const patient = await one(
    transaction('sumehr', item('medication', `${text('Ancien')}${life('active')}`), { date: '2020-01-01' })
    + transaction('sumehr', item('medication', `${text('Nouveau')}${life('active')}`), { date: '2024-01-01' }),
  );
  assert.deepEqual(titles(patient.medications), ['Nouveau']);
  assert.ok(patient.documents.some((d) => d.title.startsWith('SumEHR du 01/01/2020') && d.file.text.includes('Ancien')));
});

test('la même lecture redonne les mêmes clés, sans collision', async () => {
  const refs = async () => (await parse(fixture('officiel-pmf.xml'))).patients.flatMap((p) => [p.ref, ...['allergies', 'history', 'medications', 'consultations', 'documents'].flatMap((name) => p[name].map((r) => r.ref))]);
  const first = await refs();
  assert.deepEqual(await refs(), first);
  assert.equal(new Set(first).size, first.length);
});

test('un élément inconnu reste lisible', async () => {
  const patient = await one(`${summary()}${transaction('nouveautype', `<text L="fr">Texte libre</text>${item('chosenouvelle', text('Valeur'))}`)}`, { more: '<text L="fr">Remarque du dossier</text>' });
  assert.ok(patient.documents.some((d) => d.file.text.includes('Texte libre') && d.file.text.includes('chosenouvelle : Valeur')));
  assert.match(patient.documents.at(-1).file.text, /Remarque du dossier/);
});

const LAB = '<hcparty><id S="ID-HCPARTY" SV="1.0">81234567</id><cd S="CD-HCPARTY" SV="1.0">orglaboratory</cd><name>Labo du Parc</name><telecom><cd S="CD-ADDRESS" SV="1.0">work</cd><cd S="CD-TELECOM" SV="1.0">phone</cd><telecomnumber>02 000 00 00</telecomnumber></telecom></hcparty>';
const report = (inside) => transaction('labresult', inside).replace('<author><hcparty>', `<author>${LAB}<hcparty>`);
const fhirLab = (niss) => JSON.stringify({
  resourceType: 'Bundle', type: 'document', entry: [
    { fullUrl: 'urn:p', resource: { resourceType: 'Patient', id: 'p', identifier: [{ system: 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin', value: niss }], name: [{ family: 'Essai', given: ['Ann'] }], birthDate: '1901-02-03' } },
    { fullUrl: 'urn:o', resource: { resourceType: 'Observation', id: 'o', status: 'final', category: [{ coding: [{ code: 'laboratory' }] }], subject: { reference: 'urn:p' }, code: { text: 'Glucose' }, effectiveDateTime: '2024-02-28', valueQuantity: { value: 92, unit: 'mg/dL' } } },
    { fullUrl: 'urn:r', resource: { resourceType: 'DiagnosticReport', id: 'r', status: 'final', category: [{ coding: [{ code: 'LAB' }] }], subject: { reference: 'urn:p' }, code: { text: 'Biologie' }, effectiveDateTime: '2024-02-28', identifier: [{ system: 'urn:labo', value: 'R-77' }], result: [{ reference: 'urn:o' }] } },
  ],
});
const linked = (content, mime) => `<lnk TYPE="multimedia" MEDIATYPE="${mime}">${Buffer.from(content).toString('base64')}</lnk>`;

test('labo : son nom, son numéro INAMI, ses coordonnées et la demande sont notés avec le résultat', async () => {
  const at = (type, inside) => item(type, `<content>${inside}</content>`);
  const patient = await one(report([
    at('requestnumber', '<text L="fr">D-42</text>'), at('specimendatetime', '<date>2024-02-28</date><time>07:30:00</time>'),
    item('lab', '<content><cd S="LOCAL" SV="1.0" SL="L" DN="Glucose">GLU</cd></content><content><decimal>92</decimal></content>'),
  ].join('')), {});
  const [lab] = patient.labs;
  assert.deepEqual([lab.laboratory_name, lab.laboratory_code, lab.order_number, lab.results.length], ['Labo du Parc', '81234567', 'D-42', 1]);
  assert.equal(lab.sample_date.slice(0, 10), '2024-02-28');
  assert.equal(lab.result_date.slice(0, 10), '2024-03-01');
  assert.match(lab.notes, /Laboratoire : Labo du Parc \(laboratoire\), INAMI 81234567, 02 000 00 00/);
});

test('labo 2.0 : les valeurs du fichier FHIR contenu dans le KMEHR sont lues, le PDF reste à côté', async () => {
  const niss = nissOf('010203', 12);
  const patient = await one(report(linked('%PDF-1.4', 'application/pdf') + linked(fhirLab(niss), 'application/fhir+json')), { niss });
  const [lab] = patient.labs;
  assert.deepEqual([patient.labs.length, lab.laboratory_name, lab.laboratory_code, lab.order_number, lab.results[0].name, lab.results[0].numeric_value], [1, 'Labo du Parc', '81234567', 'R-77', 'Glucose', 92]);
  assert.deepEqual(patient.documents.filter((d) => d.document_type === 'resultat_labo').map((d) => d.file.mime), ['application/pdf']);
});

test('labo 2.0 : le résultat d’une autre personne, ou illisible, ne donne aucune valeur', async () => {
  const born = await one(report(linked(fhirLab('').replace('1901-02-03', '1950-05-05'), 'application/fhir+json')), {});
  assert.equal(born.labs.length, 0, 'une autre naissance suffit');
  const other = await one(report(linked(fhirLab(nissOf('010203', 14)), 'application/fhir+json')), { niss: nissOf('010203', 12) });
  assert.equal(other.labs.length, 0);
  assert.ok(other.warnings.some((w) => w.includes("d'une autre personne")));
  const broken = await one(report(linked('{"resourceType":', 'application/fhir+json')), {});
  assert.deepEqual([broken.labs.length, broken.documents.filter((d) => d.document_type === 'resultat_labo').length], [0, 1]);
});
