import test from 'node:test';
import assert from 'node:assert/strict';
import { newReport, parseImport, readPatients } from '../../src/components/import/parse/index.js';
import { openSources } from '../../src/components/import/parse/source.js';
import { htmlText, textReader } from '../../src/components/import/parse/fhirText.js';
import { TODAY, file, fixture, message, nissOf, patientFolder, zip } from './importFixtures.js';

process.env.TZ = 'Europe/Brussels';

const NISS = nissOf('010203', 995);
const BE = 'https://www.ehealth.fgov.be/standards/fhir';
const SSIN = `${BE}/core/NamingSystem/ssin`;
const SNOMED = 'http://snomed.info/sct';
const LOINC = 'http://loinc.org';
const HL7 = 'http://terminology.hl7.org/CodeSystem';
const ADHERENCE = 'http://hl7.org/fhir/5.0/StructureDefinition/extension-MedicationStatement.adherence';

const code = (system, value, display) => ({ coding: [{ system, code: value, ...(display && { display }) }] });
const state = (table, value) => code(`${HL7}/${table}`, value);
const subject = { reference: 'Patient/p1' };
const person = (more) => ({
  resourceType: 'Patient', id: 'p1', identifier: [{ system: SSIN, value: NISS }], name: [{ use: 'official', family: 'Essai', given: ['Ann'] }],
  birthDate: '1901-02-03', gender: 'female', ...more,
});
const allergy = (more) => ({
  resourceType: 'AllergyIntolerance', id: 'a1', patient: subject, clinicalStatus: state('allergyintolerance-clinical', 'active'), code: { text: 'Pénicilline' }, ...more,
});
const condition = (id, text, more) => ({
  resourceType: 'Condition', id, subject, clinicalStatus: state('condition-clinical', 'active'), code: { text }, ...more,
});
const observation = (id, loinc, more) => ({ resourceType: 'Observation', id, subject, status: 'final', code: code(LOINC, loinc), effectiveDateTime: '2024-03-01T10:00:00+01:00', ...more });
const quantity = (value, unit) => ({ valueQuantity: { value, unit, system: 'http://unitsofmeasure.org', code: unit } });
const bundle = (...resources) => ({ resourceType: 'Bundle', type: 'collection', entry: resources.map((resource) => ({ fullUrl: `urn:uuid:${resource.id}`, resource })) });

const json = (value, name = 'export.json') => file(JSON.stringify(value), name);
const lines = (name, ...resources) => file(resources.map((resource) => (typeof resource === 'string' ? resource : JSON.stringify(resource))).join('\n'), name);
const parse = (files, options) => parseImport([files].flat(), { today: TODAY, ...options });
const problem = async (content, options) => {
  const { patients, problems } = await parse(content, options);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  return { patients, ...problems[0] };
};
/** Un seul patient, avec ses éléments. */
const one = async (...resources) => {
  const { patients, problems } = await parse(json(bundle(person(), ...resources)));
  assert.deepEqual([patients.length, problems], [1, []]);
  return patients[0];
};
const titles = (records) => records.map((record) => record.title || record.name || record.vaccine_name);
const rest = (patient) => patient.documents.find((d) => d.title.startsWith('Autres informations'))?.file.text || '';
const warned = (patient, pattern) => assert.ok(patient.warnings.some((w) => pattern.test(w)), `${pattern} absent de ${JSON.stringify(patient.warnings)}`);

// Fichiers

test('formes acceptées : Bundle de tout type, imbriqué, élément seul, tableau, NDJSON et Parameters', async () => {
  const both = [person(), allergy()];
  const typed = ['collection', 'document', 'searchset', 'transaction', 'batch', 'history'].map((type) => json({ ...bundle(...both), type }));
  const forms = [
    ...typed,
    json({ resourceType: 'Bundle', type: 'collection', entry: [{ resource: bundle(person()) }, { resource: bundle(allergy()) }] }),
    json(both),
    lines('export.ndjson', ...both),
    lines('export.txt', ...both, ''),
    json({ resourceType: 'Parameters', parameter: [{ name: 'return', resource: bundle(...both) }] }),
    file(`\uFEFF${JSON.stringify(bundle(...both), null, 2)}`, 'export.xml'),
  ];
  for (const [i, form] of forms.entries()) {
    const { patients, problems, formats } = await parse(form);
    assert.deepEqual([patients.length, patients[0]?.format, formats, problems], [1, 'FHIR', ['FHIR'], []], `forme ${i}`);
    assert.deepEqual([patients[0].identity.family, patients[0].identity.niss, titles(patients[0].allergies)], ['Essai', NISS, ['Pénicilline']], `forme ${i}`);
  }
  const { patients } = await parse(json(person()));
  assert.equal(patients[0].identity.birthDate, '1901-02-03');
});

test('export « bulk » : un fichier par type, dans n\'importe quel ordre, aussi en ZIP', async () => {
  const second = { ...person(), id: 'p2', identifier: [], name: [{ family: 'Deux', given: ['Jo'] }] };
  const files = [
    ['AllergyIntolerance.ndjson', [allergy(), allergy({ id: 'a2', patient: { reference: 'Patient/p2' }, code: { text: 'Latex' } })]],
    ['Condition.ndjson', [condition('c1', 'Asthme')]],
    ['Patient.ndjson', [person(), second]],
  ].map(([name, list]) => [name, list.map((r) => JSON.stringify(r)).join('\n')]);
  const read = async (chosen, options) => {
    const { patients, problems } = await parse(chosen, options);
    assert.deepEqual(problems, []);
    return patients.map((p) => [p.identity.family, titles(p.allergies), titles(p.history), p.file]);
  };
  const expected = [['Essai', ['Pénicilline'], ['Asthme'], 'Patient.ndjson'], ['Deux', ['Latex'], [], 'Patient.ndjson']];
  assert.deepEqual(await read(files.map(([name, content]) => file(content, name))), expected);
  assert.deepEqual(await read(file(zip(files), 'export.zip')), expected);
  // Même résultat quand les patients sont lus par petits groupes
  assert.deepEqual(await read(file(zip(files), 'export.zip'), { limits: { batch: 1 } }), expected);
});

test('KMEHR et FHIR choisis ensemble sont lus tous les deux', async () => {
  const { patients, formats } = await parse([json(bundle(person())), file(message(patientFolder({ family: 'Autre' })))]);
  assert.deepEqual([patients.map((p) => p.identity.family).sort(), formats.sort()], [['Autre', 'Essai'], ['FHIR', 'SMF']]);
});

test("ce qui n'est pas un export FHIR lisible est expliqué", async () => {
  assert.match((await problem(json({ bonjour: 1 }))).message, /pas au format FHIR/);
  assert.match((await problem(json([{ bonjour: 1 }, 'deux', null]))).message, /pas au format FHIR/);
  assert.match((await problem(json({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', diagnostics: 'Patient secret' }] }))).message, /^Ce fichier contient un message d'erreur de l'ancien logiciel, pas des dossiers/);
  assert.equal((await problem(file('{"resourceType":"Bundle","entry":[{"resource":', 'a.json'))).code, 'malformed');
  assert.match((await problem(json(bundle(allergy())))).message, /aucun dossier de patient/);
  const big = await problem(file(JSON.stringify(bundle(person()), null, 1), 'a.json'), { limits: { json: 100 } });
  assert.match(big.message, /trop grand.*NDJSON/s);
  let deep = { extension: [] };
  for (let i = 0; i < 5000; i += 1) deep = { extension: [deep] };
  const nested = await problem(json({ ...person(), extension: [deep] }));
  assert.deepEqual([nested.code, nested.patients.length], ['limit', 0]);
});

test('un fichier abîmé ou étranger ne bloque pas les autres', async () => {
  const { patients, problems, ignored } = await parse([json(bundle(person(), allergy())), file('{"resourceType":', 'casse.json'), json({ output: [] }, 'manifest.json')]);
  assert.deepEqual([patients.length, problems.map((p) => p.file)], [1, ['casse.json']]);
  assert.deepEqual(ignored.map((i) => i.label), ['Fichier json']);
});

test("NDJSON : une ligne abîmée n'empêche pas les autres, même la première", async () => {
  const broken = '{"resourceType":"Condition","id":';
  for (const content of [[person(), broken, allergy(), broken], [broken, person(), broken, allergy()]]) {
    const { patients, message: text } = await problem(lines('a.ndjson', ...content));
    assert.deepEqual([patients.length, titles(patients[0].allergies)], [1, ['Pénicilline']]);
    assert.match(text, /^2 lignes abîmées/);
  }
});

test("clé __proto__, identifiant étrange ou valeur d'un autre type : rien ne casse", async () => {
  const odd = `{"resourceType":"AllergyIntolerance","id":"__proto__","__proto__":{"polluted":1},"patient":{"reference":"Patient/constructor"},"code":{"text":"Latex","__proto__":{"text":"non"}}}`;
  const { patients, problems } = await parse(lines('a.ndjson', person({ id: 'constructor' }), odd,
    { resourceType: 'Condition', id: { a: 1 }, subject: { reference: 'Patient/constructor' }, code: 'Texte seul', clinicalStatus: 5, note: 'x', onsetDateTime: {} },
    { resourceType: 'Observation', subject: { reference: 'Patient/constructor' }, code: [null], component: 'non', valueQuantity: [], status: [] },
    { resourceType: 'MedicationStatement', subject: { reference: 'Patient/constructor' }, medicationCodeableConcept: { text: 'Produit' }, dosage: 'matin', status: {} },
    { resourceType: 'Encounter', subject: { reference: 'Patient/constructor' }, period: 'hier', status: 'finished', participant: 3 },
    { resourceType: 'DocumentReference', subject: { reference: 'Patient/constructor' }, content: [{ attachment: { contentType: 5, data: '@@' } }] },
    { resourceType: '../../x', subject: { reference: 'Patient/constructor' } }));
  assert.deepEqual([patients.length, problems], [1, []]);
  assert.deepEqual([titles(patients[0].allergies), titles(patients[0].history), titles(patients[0].medications)], [['Latex'], ['Texte seul'], ['Produit']]);
  assert.equal({}.polluted, undefined);
  const { counts } = patients[0];
  assert.equal(counts.taken + counts.text + counts.duplicates + counts.ignored, 7);
});

test('aucune requête réseau : une adresse est comptée, jamais ouverte', async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => { calls += 1; throw new Error('réseau interdit'); };
  try {
    const patient = await one(
      { resourceType: 'DocumentReference', id: 'd1', subject, status: 'current', type: { text: 'Rapport' }, content: [{ attachment: { contentType: 'application/pdf', url: 'https://exemple.invalid/a.pdf' } }] },
      allergy({ patient: { reference: 'https://exemple.invalid/fhir/Patient/p1' } }),
    );
    assert.deepEqual([calls, patient.allergies.length], [0, 1]);
    assert.deepEqual(patient.ignored.map((i) => [i.label, i.reason]), [['Pièce jointe', "le fichier n'est pas dans l'export, seulement son adresse"]]);
    assert.match(rest(patient), /Rapport/);
  } finally { globalThis.fetch = real; }
});

// Références

test('références : toutes les façons de désigner le patient', async () => {
  const id = '3f2a1b7c-0000-4000-8000-000000000001';
  const forms = [
    { reference: `Patient/${id}` }, { reference: `https://exemple.invalid/fhir/Patient/${id}` }, { reference: `Patient/${id}/_history/3` }, { reference: `urn:uuid:${id}` },
    { reference: `Patient?identifier=${SSIN}|${NISS}` }, { identifier: { system: SSIN, value: NISS } }, { type: 'Patient', identifier: { system: 'urn:dossiers', value: 'D-1' } },
    { identifier: { system: SSIN, value: NISS.replace(/(\d\d)(\d\d)(\d\d)(\d{3})(\d\d)/, '$1.$2.$3-$4.$5') } },
  ];
  const patientResource = person({ id, identifier: [{ system: SSIN, value: NISS }, { system: 'urn:dossiers', value: 'D-1' }] });
  const resources = forms.map((patient, i) => allergy({ id: `a${i}`, patient, code: { text: `Produit ${i}` } }));
  const { patients, problems } = await parse(json(bundle(patientResource, ...resources)));
  assert.deepEqual([patients.length, patients[0].allergies.length, problems], [1, forms.length, []]);

  // fullUrl seul : la ressource n'a pas d'identifiant, ou la référence est écrite autrement
  const entry = (fullUrl, resource) => ({ fullUrl, resource });
  const without = { ...person(), id: undefined };
  for (const [fullUrl, reference] of [[`urn:uuid:${id}`, `Patient/${id}`], ['urn:oid:1.2.3', 'urn:oid:1.2.3'], ['https://a.invalid/Patient/9', 'Patient/9'], ['https://a.invalid/Patient/9', 'https://a.invalid/Patient/9']]) {
    const read = await parse(json({ resourceType: 'Bundle', type: 'collection', entry: [entry(fullUrl, without), entry('urn:uuid:x', allergy({ patient: { reference } }))] }));
    assert.deepEqual([read.patients[0].allergies.length, read.problems], [1, []], `${fullUrl} ${reference}`);
  }

  // Patient contenu dans l'élément même
  const inside = await parse(json(allergy({ contained: [person({ id: 'moi' })], patient: { reference: '#moi' } })));
  assert.deepEqual([inside.patients[0].identity.niss, inside.patients[0].allergies.length], [NISS, 1]);
});

test("un numéro ne vaut que sur son serveur, et un fichier joint que pour son patient", async () => {
  const entry = (fullUrl, resource) => ({ fullUrl, resource });
  const elsewhere = await parse(json({ resourceType: 'Bundle', type: 'collection', entry: [
    entry('https://a.invalid/Patient/p1', person()), entry('https://a.invalid/AllergyIntolerance/a1', allergy({ patient: { reference: 'https://b.invalid/Patient/p1' } })),
  ] }));
  assert.deepEqual([elsewhere.patients[0].allergies.length, elsewhere.problems.length], [0, 1]);

  const document = (id, patient) => ({ resourceType: 'DocumentReference', id, subject: { reference: patient }, status: 'current', content: [{ attachment: { contentType: 'application/pdf', url: 'Binary/b1' } }] });
  const other = person({ id: 'p2', identifier: [], name: [{ family: 'Tiers', given: ['Jo'] }], birthDate: '1905-06-07' });
  const files = (...documents) => lines('a.ndjson', person(), other, ...documents, { resourceType: 'Binary', id: 'b1', contentType: 'application/pdf', data: 'JVBERi0xLjQK' });
  const count = ({ patients }) => patients.map((p) => p.documents.filter((d) => d.file.base64).length);
  assert.deepEqual(count(await parse(files(document('d1', 'Patient/p2')))), [0, 1]);
  assert.deepEqual(count(await parse(files(document('d1', 'Patient/p1'), document('d2', 'Patient/p2')))), [0, 0], 'cité par deux patients : à personne');
});

test("références internes : celles de l'élément, pas celles de l'élément qui le cite", async () => {
  const labo = (name) => [{ resourceType: 'Organization', id: 'o', name }];
  const patient = await one(
    { resourceType: 'DiagnosticReport', id: 'r1', subject, status: 'final', category: [state('v2-0074', 'LAB')], contained: labo('Labo du rapport'), performer: [{ reference: '#o' }], effectiveDateTime: '2024-03-01', result: [{ reference: 'Observation/o1' }] },
    observation('o1', '1-1', { code: { text: 'Fer' }, valueString: 'bas', contained: [{ resourceType: 'Specimen', id: 'o', type: { text: 'Sang' }, collection: { collectedDateTime: '2024-02-28' } }], specimen: { reference: '#o' } }),
  );
  assert.deepEqual([patient.labs[0].laboratory_name, patient.labs[0].sample_date.slice(0, 10)], ['Labo du rapport', '2024-02-28']);
  assert.match(patient.labs[0].notes, /Sang/);
});

test("un export coupé en pages : la page qui manque est signalée", async () => {
  const page = (link, ...resources) => json({ ...bundle(...resources), type: 'searchset', link: [{ relation: link, url: 'https://exemple.invalid/?page=2' }] }, `${link}.json`);
  assert.match((await problem(page('next', person()))).message, /page suivante/);
  const { problems, patients } = await parse([page('next', person()), page('self', allergy())]);
  assert.deepEqual([problems, patients[0].allergies.length], [[], 1]);
});

test('sans patient retrouvé : jamais rattaché au hasard, compté et signalé', async () => {
  const { patients, problems, ignored } = await parse(json(bundle(person(), allergy({ patient: { reference: 'Patient/inconnu' } }), condition('c1', 'Asthme', { subject: undefined }),
    { resourceType: 'Organization', id: 'o1', name: 'Labo' })));
  assert.deepEqual([patients.length, patients[0].allergies.length, patients[0].history.length], [1, 0, 0]);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /^2 éléments/);
  assert.deepEqual(ignored.map((i) => [i.label, i.count]), [['Annuaire (prestataires, lieux, produits)', 1], ['Allergie', 1], ['Problème de santé', 1]]);
});

test('le même patient dans deux fichiers donne un seul dossier', async () => {
  const other = person({ id: 'autre' });
  const sameNiss = await parse([json(bundle(person(), allergy())), json(bundle(other, condition('c1', 'Asthme', { subject: { reference: 'Patient/autre' } })), 'b.json')]);
  assert.deepEqual([sameNiss.patients.length, sameNiss.patients[0].allergies.length, sameNiss.patients[0].history.length], [1, 1, 1]);
  const sameId = await parse([json(bundle(person({ identifier: [] }), allergy())), json(bundle(person({ identifier: [] }), condition('c1', 'Asthme')), 'b.json')]);
  assert.deepEqual([sameId.patients.length, sameId.patients[0].allergies.length, sameId.patients[0].history.length], [1, 1, 1]);
});

test('le même numéro « Patient/p1 » pour deux personnes, dans deux fichiers : dossiers séparés', async () => {
  const other = person({ identifier: [{ system: SSIN, value: nissOf('050607', 101) }], name: [{ family: 'Tiers', given: ['Jo'] }], birthDate: '1905-06-07' });
  const { patients } = await parse([json(bundle(person(), allergy())), json(bundle(other, allergy({ code: { text: 'Latex' } })), 'b.json')]);
  assert.deepEqual(patients.map((p) => [p.identity.family, titles(p.allergies)]), [['Essai', ['Pénicilline']], ['Tiers', ['Latex']]]);
  // La même personne, vue par deux logiciels qui ont chacun leur « n° 1 »
  const at = (text, day) => json(bundle(person(), { ...allergy({ code: { text } }), meta: { lastUpdated: day } }), `${text}.json`);
  const both = await parse([at('Pénicilline', '2024-01-01T10:00:00Z'), at('Latex', '2024-02-01T10:00:00Z')]);
  assert.deepEqual(both.patients.map((p) => titles(p.allergies)), [['Pénicilline', 'Latex']]);
  // Un troisième fichier qui dit seulement « Patient/p1 » ne désigne personne avec certitude
  const third = await parse([json(bundle(person())), json(bundle(other), 'b.json'), lines('c.ndjson', allergy())]);
  assert.deepEqual([third.patients.map((p) => p.allergies.length), third.problems.length], [[0, 0], 1]);
});

test('le même élément revient : le plus récent est gardé, un élément supprimé ne revient pas', async () => {
  const at = (lastUpdated) => ({ meta: { lastUpdated } });
  const patient = await one(
    allergy({ ...at('2024-01-01T10:00:00Z'), code: { text: 'Ancienne version' } }), allergy({ ...at('2024-02-01T10:00:00Z'), code: { text: 'Version récente' } }),
    condition('c1', 'Asthme'), condition('c1', 'Asthme'),
  );
  assert.deepEqual([titles(patient.allergies), titles(patient.history), patient.counts.duplicates], [['Version récente'], ['Asthme'], 2]);
  const history = { ...bundle(person(), condition('c2', 'Goutte')), type: 'history' };
  history.entry.unshift({ request: { method: 'DELETE', url: 'Condition/c2' }, response: { lastModified: '2024-03-01T10:00:00Z' } });
  const { patients: [deleted] } = await parse(json(history));
  assert.deepEqual([deleted.history, deleted.counts.ignored], [[], 1]);
});

// Patient

test('fiche du patient', async () => {
  const { patients: [patient] } = await parse(json(bundle(person({
    identifier: [
      { system: `${BE}/core/NamingSystem/insurancymembership`, value: '123456' }, { system: `${BE}/core/NamingSystem/insurancenumber`, value: '319' },
      { system: `${BE}/NamingSystem/ssin`, value: NISS }, { system: 'https://logiciel.invalid/dossier', value: 'D-77' },
    ],
    name: [{ use: 'maiden', family: 'Jeune', given: ['Ann'] }, { use: 'official', family: 'Essai', given: ['Ann', 'Zoé'] }],
    telecom: [
      { system: 'phone', value: '02 000 00 00', use: 'home' }, { system: 'phone', value: '0470 00 00 00', use: 'mobile' }, { system: 'email', value: 'ann@exemple.invalid' },
      { system: 'phone', value: '09 999 99 99', use: 'old' }, { system: 'fax', value: '02 111 11 11' },
    ],
    address: [
      { line: ['Rue Ancienne 1'], city: 'Namur', postalCode: '5000', period: { end: '2010-01-01' } },
      { use: 'home', line: ['Rue Neuve 2', 'bte 3'], city: 'Liège', postalCode: '4000', country: 'be' },
    ],
    deceasedDateTime: '2023-05-06', maritalStatus: code(`${HL7}/v3-MaritalStatus`, 'M'), communication: [{ language: { text: 'Français' }, preferred: true }],
    contact: [{ relationship: [{ text: 'mère' }], name: { family: 'Vogels', given: ['Leia'] }, telecom: [{ system: 'phone', value: '0471 11 11 11' }] }],
    generalPractitioner: [{ reference: 'Practitioner/dr' }], active: false, link: [{ other: { reference: 'Patient/p9' }, type: 'replaced-by' }],
  }), { resourceType: 'Practitioner', id: 'dr', name: [{ family: 'Soin', given: ['Eva'], prefix: ['Dr'] }] })));
  const { identity } = patient;
  assert.deepEqual([identity.niss, identity.family, identity.given, identity.gender, identity.deceased], [NISS, 'Essai', ['Ann', 'Zoé'], 'female', true]);
  assert.deepEqual([identity.mutuelle, identity.numero_mutuelle, identity.attending_physician, identity.localId], ['319', '123456', 'Dr Eva Soin', 'D-77']);
  assert.deepEqual(identity.telecom, [{ system: 'phone', value: '0470 00 00 00', use: 'mobile' }, { system: 'phone', value: '02 000 00 00', use: 'home' }, { system: 'email', value: 'ann@exemple.invalid', use: 'home' }]);
  assert.deepEqual(identity.address, [{ line: ['Rue Neuve 2, bte 3'], city: 'Liège', postalCode: '4000', country: 'BE' }]);
  for (const kept of ['Jeune', 'Rue Ancienne 1', '09 999 99 99', '02 111 11 11', '06/05/2023', 'marié', 'Français', 'Leia Vogels', 'mère', '0471 11 11 11', 'D-77']) assert.ok(rest(patient).includes(kept), kept);
  warned(patient, /inactif/);
  warned(patient, /remplacé/);
});

test('NISS invalide, masqué ou absent ; date de naissance partielle', async () => {
  const wrong = NISS.replace(/.$/, (d) => String((Number(d) + 1) % 10));
  const read = async (more) => (await parse(json(person(more)))).patients[0];
  const invalid = await read({ identifier: [{ system: SSIN, value: wrong }] });
  assert.equal(invalid.identity.niss, null);
  warned(invalid, new RegExp(wrong));
  const pseudo = await read({ identifier: [{ system: SSIN, value: 'urn:be:fgov:ehealth:pseudo:v2:BAEe:eyJh' }] });
  assert.deepEqual([pseudo.identity.niss, pseudo.identity.nissRaw], [null, '']);
  warned(pseudo, /masqué/);
  assert.ok(!pseudo.warnings.some((w) => /invalide/.test(w)));
  const partial = await read({ birthDate: '1901' });
  assert.deepEqual([partial.identity.birthDate, partial.identity.birthText], ['1901-02-03', '1901']);
  assert.equal((await read({ birthDate: '1950-03', identifier: [] })).identity.birthDate, null);
  assert.equal((await read({ name: [{ text: 'Ann Essai' }] })).identity.family, 'Ann Essai');
  assert.deepEqual([(await read({ deceasedDateTime: '' })).identity.deceased, (await read({ deceasedBoolean: false })).identity.deceased], [false, false]);
});

// Allergies

test("« pas d'allergie connue » n'est pas une allergie", async () => {
  const none = [code(SNOMED, '716186003'), code(SNOMED, '409137002'), code(SNOMED, '428607008'), code(SNOMED, '429625007'),
    code('http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips', 'no-known-allergies'), { text: 'Geen gekende allergie' }, { text: "Pas d'allergie connue" }, { text: 'No Known Drug Allergies' }, { text: 'Aucune allergie médicamenteuse connue' }, code(SNOMED, '999999', 'No known latex allergy (situation)')];
  for (const concept of none) {
    const patient = await one(allergy({ code: concept }));
    assert.deepEqual([patient.allergies, patient.identity.allergiesText, patient.missing.includes('allergies'), patient.counts.text], [[], '', true, 1], JSON.stringify(concept));
    warned(patient, /à confirmer avec le patient/);
  }
  // Un texte qui dit autre chose reste une allergie
  for (const text of ["Pas d'allergie au latex mais intolérance au lait", 'Pénicilline']) assert.equal((await one(allergy({ code: { text } }))).allergies.length, 1, text);
});

test('allergies : écartée, terminée, médicament, gravité et réactions', async () => {
  const verification = (value) => ({ verificationStatus: state('allergyintolerance-verification', value) });
  const patient = await one(
    allergy({ category: ['medication'], criticality: 'high', onsetDateTime: '2004', note: [{ text: 'Vue aux urgences' }], reaction: [{ manifestation: [{ text: 'Œdème' }], severity: 'severe', onset: '2012-06-12' }] }),
    allergy({ id: 'a2', code: { text: 'Écartée' }, ...verification('refuted') }), allergy({ id: 'a3', code: { text: 'Erreur' }, ...verification('entered-in-error') }),
    allergy({ id: 'a4', code: { text: 'Finie' }, clinicalStatus: state('allergyintolerance-clinical', 'resolved'), category: ['food'] }),
    allergy({ id: 'a5', code: code('http://www.whocc.no/atc', 'J01CA04') }), allergy({ id: 'a6', code: undefined }),
  );
  assert.deepEqual(patient.allergies.map((a) => [a.title, a.is_active, a.allergen_type]), [
    ['Pénicilline', true, 'medicament'], ['Finie', false, 'alimentaire'], ['ATC J01CA04', true, 'medicament'], ['Allergie à préciser', true, undefined],
  ]);
  const [first] = patient.allergies;
  assert.equal(first.date_onset, undefined);
  for (const kept of ['Début : 2004', 'Risque : élevé', 'Œdème', 'Gravité : grave', '12/06/2012', 'Vue aux urgences']) assert.ok(first.notes.includes(kept), `${kept} : ${first.notes}`);
  assert.match(rest(patient), /Écartée/);
  warned(patient, /écartée ou annulée.*Écartée/);
  warned(patient, /code sans texte : ATC J01CA04/);
  warned(patient, /terminée.*Finie/);
});

// Antécédents

test('problèmes de santé : actifs, terminés, écartés, hypothèses, codes et catégories belges', async () => {
  const category = (value) => ({ category: [code(`${BE}/core-clinical/CodeSystem/be-cs-problem-category`, value)] });
  const clinical = (value) => ({ clinicalStatus: value && state('condition-clinical', value) });
  const verification = (value) => ({ verificationStatus: state('condition-ver-status', value) });
  const patient = await one(
    condition('c1', undefined, { code: { coding: [{ system: SNOMED, code: '38341003', display: 'Hypertension' }, { system: 'http://hl7.org/fhir/sid/icd-10', code: 'I10' }] }, onsetDateTime: '2015-04-02' }),
    condition('c2', 'Appendicite', { ...clinical('resolved'), onsetPeriod: { start: '1999' }, abatementDateTime: '1999-05-01' }),
    condition('c3', 'Fracture', { ...clinical('inactive'), ...category('antecedent') }), condition('c4', 'Tabac', category('risk')),
    condition('c5', 'Écarté', verification('refuted')), condition('c6', 'Erreur', verification('entered-in-error')), condition('c7', 'Peut-être', verification('differential')),
    condition('c8', 'Provisoire', verification('provisional')), condition('c9', 'Sans état', clinical(null)), condition('c10', 'Fini mais actif', { abatementDateTime: '2020-01-01' }),
    condition('c11', undefined, { code: code('http://hl7.org/fhir/sid/icpc-2', 'R96') }), condition('c12', undefined, { code: undefined }),
  );
  assert.deepEqual(patient.history.map((h) => [h.title, h.type, h.is_active]), [
    ['Hypertension', 'maladie_chronique', true], ['Appendicite', 'maladie_passee', false], ['Fracture', 'maladie_passee', false], ['Facteur de risque : Tabac', 'maladie_passee', true],
    ['Provisoire', 'maladie_chronique', true], ['Sans état', 'maladie_passee', true], ['Fini mais actif', 'maladie_chronique', true], ['ICPC-2 R96', 'maladie_chronique', true],
  ]);
  assert.deepEqual([patient.history[0].icd10_code, patient.history[0].date_onset, patient.history[1].date_end], ['I10', '2015-04-02', '1999-05-01']);
  assert.match(patient.history[0].notes, /SNOMED 38341003/);
  assert.match(patient.history[1].notes, /Début : 1999/);
  assert.match(rest(patient), /Écarté/);
  assert.match(rest(patient), /Peut-être.*hypothèse/);
  assert.ok(!JSON.stringify(patient).includes('Erreur'), 'noté par erreur : compté, jamais montré');
  assert.deepEqual(patient.ignored.map((i) => i.reason), ["noté comme erreur dans l'ancien logiciel", "l'élément est vide dans le fichier"]);
  warned(patient, /date de fin passée : Fini mais actif/);
  warned(patient, /non confirmé.*Provisoire/);
});

test('le même problème noté à chaque contact : une seule ligne, avec ses dates', async () => {
  const patient = await one(
    condition('c1', 'Asthme', { onsetDateTime: '2020-01-10' }), condition('c2', 'Asthme', { onsetDateTime: '2021-02-11' }),
    condition('c3', 'Asthme', { onsetDateTime: '2019-03-12', clinicalStatus: state('condition-clinical', 'resolved') }),
    { resourceType: 'Procedure', id: 'i1', subject, status: 'completed', code: { text: 'Infiltration' }, performedDateTime: '2020-05-01' },
    { resourceType: 'Procedure', id: 'i2', subject, status: 'completed', code: { text: 'Infiltration' }, performedDateTime: '2021-05-01' },
  );
  assert.deepEqual(patient.history.map((h) => [h.title, h.is_active, h.date_onset]), [['Asthme', true, '2020-01-10'], ['Intervention : Infiltration', false, '2020-05-01']]);
  for (const day of ['11/02/2021', '12/03/2019']) assert.ok(patient.history[0].notes.includes(day), day);
  assert.match(patient.history[1].notes, /01\/05\/2021/);
});

test('interventions faites ou non, antécédents familiaux', async () => {
  const patient = await one(
    { resourceType: 'Procedure', id: 'i1', subject, status: 'completed', code: { text: 'Appendicectomie' }, performedPeriod: { start: '1999-05-01', end: '1999-05-01' }, note: [{ text: 'Sans suite' }] },
    { resourceType: 'Procedure', id: 'i2', subject, status: 'not-done', code: { text: 'Coloscopie' } },
    {
      resourceType: 'FamilyMemberHistory', id: 'f1', patient: subject, status: 'completed', relationship: code(`${HL7}/v3-RoleCode`, 'FTH'), deceasedAge: { value: 60, code: 'a' },
      condition: [{ code: { text: 'Infarctus' }, onsetAge: { value: 52, unit: 'years', code: 'a' } }, { code: { text: 'Diabète' } }],
    },
  );
  assert.deepEqual(patient.history.map((h) => [h.title, h.type, h.family_member]), [
    ['Intervention : Appendicectomie', 'maladie_passee', undefined], ['Infarctus (père)', 'antecedent_familial', 'pere'], ['Diabète (père)', 'antecedent_familial', 'pere'],
  ]);
  assert.equal(patient.history[0].date_onset, '1999-05-01');
  assert.match(patient.history[1].notes, /52 an\(s\)/);
  assert.match(rest(patient), /Coloscopie.*non fait/);
});

// Traitements

const line = (id, name, more, adherence, registration) => ({
  resourceType: 'MedicationStatement', id, subject, status: 'unknown', medicationCodeableConcept: { text: name }, effectivePeriod: { start: '2024-01-02' }, ...more,
  extension: [
    ...(adherence ? [{ url: ADHERENCE, extension: [{ url: 'code', valueCodeableConcept: code(`${BE}/terminology/CodeSystem/BeMedicationLineAdherenceStatus`, adherence) }] }] : []),
    ...(registration ? [{ url: `${BE}/medication/StructureDefinition/BeExtMedicationLineRegistrationStatus`, valueCode: registration }] : []),
  ],
});

test('ligne de médication belge : « unknown » ne dit rien, la prise réelle est ailleurs', async () => {
  const past = { effectivePeriod: { start: '2023-01-01', end: '2023-02-01' } };
  const patient = await one(
    line('m1', 'Pris', {}, 'taking'), line('m2', 'Arrêté', {}, 'stopped-as-directed'), line('m3', 'Suspendu', {}, 'on-hold'), line('m4', 'Non pris', {}, 'not-taking'),
    line('m5', 'Inconnu', {}, 'unknown'), line('m6', 'Sans extension'), line('m7', 'Fini', past), line('m8', 'Pris mais fini', past, 'taking'),
    line('m9', 'Erreur', {}, 'taking', 'entered-in-error'), line('m10', 'Brouillon', {}, 'taking', 'draft'),
  );
  assert.deepEqual(patient.medications.map((m) => [m.name, m.archived]), [
    ['Pris', false], ['Arrêté', true], ['Suspendu', true], ['Non pris', true], ['Inconnu', false], ['Sans extension', false], ['Fini', true], ['Pris mais fini', false],
  ]);
  assert.equal(patient.medications[0].startDate, '2024-01-02');
  for (const name of ['Inconnu', 'Sans extension']) warned(patient, new RegExp(`n'est pas clair.*${name}`));
  warned(patient, /suspendu.*Suspendu/);
  warned(patient, /noté actif mais.*Pris mais fini/);
  assert.ok(!patient.warnings.some((w) => /: Pris\./.test(w)));
  assert.match(rest(patient), /Brouillon/);
  assert.equal(patient.counts.ignored, 1);
});

test("ordonnances : seules celles en cours sont des traitements, produit lié ou contenu", async () => {
  const request = (id, name, more) => ({ resourceType: 'MedicationRequest', id, subject, status: 'active', intent: 'order', medicationCodeableConcept: { text: name }, authoredOn: '2024-02-03', ...more });
  const patient = await one(
    request('r1', 'Actif'), request('r2', 'Terminé', { status: 'completed' }), request('r3', 'Annulé', { status: 'cancelled' }), request('r4', 'Brouillon', { status: 'draft' }),
    request('r5', 'Proposé', { intent: 'proposal' }), request('r6', 'Prévu', { intent: 'plan' }), request('r7', 'Interdit', { doNotPerform: true }), request('r8', 'Faux', { status: 'entered-in-error' }),
    request('r9', '', { medicationCodeableConcept: undefined, medicationReference: { reference: 'Medication/k1' } }),
    request('r10', '', { medicationCodeableConcept: undefined, medicationReference: { reference: '#k2' }, contained: [{ resourceType: 'Medication', id: 'k2', code: { text: 'Produit contenu' } }] }),
    request('r11', '', { medicationCodeableConcept: undefined, medicationReference: { display: 'Produit nommé' } }),
    line('m1', 'Jamais pris', { status: 'not-taken' }),
    { resourceType: 'MedicationDispense', id: 'd1', subject, status: 'completed', medicationCodeableConcept: { text: 'Délivré' } },
    { resourceType: 'Medication', id: 'k1', code: code(`${BE}/medication/NamingSystem/cnk-codes`, '1234567', 'Produit lié') },
  );
  assert.deepEqual(patient.medications.map((m) => [m.name, m.archived, m.startDate]), [
    ['Actif', false, '2024-02-03'], ['Terminé', true, '2024-02-03'], ['Produit lié', false, '2024-02-03'], ['Produit contenu', false, '2024-02-03'], ['Produit nommé', false, '2024-02-03'],
  ]);
  assert.match(patient.medications[2].notes, /CNK 1234567/);
  for (const kept of ['Annulé', 'Brouillon', 'Proposé', 'Prévu', 'Jamais pris', 'Délivré']) assert.ok(rest(patient).includes(kept), kept);
  assert.match(rest(patient), /Interdit.*à ne pas donner/);
  warned(patient, /à ne pas donner.*Interdit/);
});

test('le même produit noté comme traitement et comme ordonnance : une seule ligne', async () => {
  const cnk = { medicationCodeableConcept: { ...code(`${BE}/medication/NamingSystem/cnk-codes`, '1234567'), text: 'Produit A 5 mg' } };
  const request = (id, more) => ({ resourceType: 'MedicationRequest', id, subject, status: 'active', intent: 'order', authoredOn: '2024-02-03', ...more });
  const patient = await one(
    line('m1', '', { ...cnk, dosage: [{ text: '1 par jour' }] }, 'taking'), request('r1', { ...cnk, dosageInstruction: [{ text: '2 par jour' }] }),
    request('r2', { medicationCodeableConcept: { text: 'produit a 5 MG' } }), request('r3', { medicationCodeableConcept: { text: 'Produit A 10 mg' } }),
    request('r4', { status: 'completed', authoredOn: '2020-01-01', medicationCodeableConcept: { text: 'Produit B' } }),
    request('r5', { status: 'completed', authoredOn: '2021-01-01', medicationCodeableConcept: { text: 'Produit B' } }),
  );
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.archived]), [['Produit A 5 mg', '1 par jour', false], ['Produit A 10 mg', '', false], ['Produit B', '', true]]);
  // Une autre posologie sur l'ordonnance n'est jamais perdue
  assert.match(patient.medications[0].notes, /03\/02\/2024.*2 par jour/);
  warned(patient, /posologie.*Produit A 5 mg/i);
  assert.match(patient.medications[2].notes, /01\/01\/2021/);
});

test('posologie composée en français, sans rien inventer', () => {
  const { readPosology } = textReader();
  const timing = (repeat, more) => ({ timing: { repeat }, ...more });
  const dose = (value, unit) => ({ doseAndRate: [{ doseQuantity: { value, unit } }] });
  const cases = [
    [{ text: '1 le matin' }, '', '1 le matin'],
    [timing({ frequency: 2, period: 1, periodUnit: 'd' }, dose(1, 'compr.')), '1 compr.', '2 fois par jour'],
    [timing({ frequency: 1, period: 8, periodUnit: 'h' }), '', '1 fois toutes les 8 heures'],
    [timing({ frequency: 1, frequencyMax: 3, period: 1, periodUnit: 'd', when: ['MORN', 'HS'] }), '', '1 à 3 fois par jour, matin, au coucher'],
    [timing({ period: 2, periodUnit: 'wk', dayOfWeek: ['mon', 'thu'] }), '', 'toutes les 2 semaines, lundi, jeudi'],
    [timing({ timeOfDay: ['08:00:00'], boundsDuration: { value: 7, code: 'd', unit: 'days' } }), '', 'à 08:00, pendant 7 jour(s)'],
    [timing({ boundsPeriod: { start: '2024-01-01', end: '2024-01-10' } }), '', 'début 01/01/2024, fin 10/01/2024'],
    [timing({ when: ['AC'], offset: 30 }, { asNeededBoolean: true }), '', '30 minutes avant les repas, si nécessaire'],
    [{ asNeededCodeableConcept: { text: 'douleur' }, route: { text: 'orale' }, patientInstruction: 'Avec un grand verre' }, '', 'si nécessaire : douleur, Voie : orale, Avec un grand verre'],
    [{ timing: { code: code(`${HL7}/v3-GTSAbbreviation`, 'QOD') } }, '', 'un jour sur deux'],
    [{ timing: { code: code(`${HL7}/v3-GTSAbbreviation`, 'BIDX') } }, '', 'v3-GTSAbbreviation BIDX'],
    [timing({ frequency: 1, period: 1, periodUnit: 'lune', bizarre: 'oui' }), '', '1 fois, période : 1 lune, bizarre : oui'],
    [timing({ frequency: 3, period: 1, periodUnit: 'd' }, { text: 'Pour le cœur' }), '', 'Pour le cœur (3 fois par jour)'],
    ['texte seul', '', 'texte seul'],
  ];
  for (const [dosage, amount, frequency] of cases) assert.deepEqual(readPosology([dosage]), { dosage: amount, frequency }, JSON.stringify(dosage));
  assert.deepEqual(readPosology([{ sequence: 2, ...timing({ frequency: 1, period: 2, periodUnit: 'wk' }), ...dose(40, 'mg') }, { sequence: 1, ...dose(80, 'mg') }]),
    { dosage: '', frequency: '80 mg ; puis 40 mg : 1 fois toutes les 2 semaines' });
  assert.deepEqual(readPosology(undefined), { dosage: '', frequency: '' });
});

// Vaccins

test('vaccins : seulement ceux qui sont faits, lot belge, type reconnu ou « autre »', async () => {
  const vaccine = (id, vaccineCode, more) => ({ resourceType: 'Immunization', id, patient: subject, status: 'completed', vaccineCode, occurrenceDateTime: '2023-10-12', ...more });
  const product = (...extension) => ({ extension: [{ url: `${BE}/vaccination/StructureDefinition/be-ext-administeredProduct`, extension }] });
  const patient = await one(
    vaccine('v1', { text: 'Influenza, split virus' }, { lotNumber: 'L1', site: { text: 'Bras gauche' }, protocolApplied: [{ doseNumberPositiveInt: 2 }] }),
    vaccine('v2', code(SNOMED, '28531000087107'), product({ url: 'coded', valueCodeableConcept: { ...code('http://www.whocc.no/atc', 'J07BN01'), text: 'Vaccin C' } }, { url: 'lotNumber', valueString: 'B037' }, { url: 'expirationDate', valueDate: '2025-01-31' })),
    vaccine('v3', code(SNOMED, '871742003'), product({ url: 'reference', valueReference: { reference: 'Medication/k1' } })),
    vaccine('v4', { text: 'Haemophilus influenzae b' }), vaccine('v5', { text: 'Produit X' }, { protocolApplied: [{ targetDisease: [{ text: 'Tétanos' }] }] }),
    vaccine('v6', { text: 'Refusé' }, { status: 'not-done' }), vaccine('v7', { text: 'Erreur' }, { status: 'entered-in-error' }), vaccine('v9', { text: 'Pas donné' }, { notGiven: true }),
    vaccine('v8', { text: 'Sans jour' }, { occurrenceDateTime: undefined, occurrenceString: 'Été 2011' }),
    { resourceType: 'Medication', id: 'k1', code: { text: 'Vaccin T' }, batch: { lotNumber: 'T9', expirationDate: '2026-01-01' } },
  );
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccine_name, v.vaccine_type, v.vaccine_code, v.lot_number, v.expiry_date]), [
    ['Influenza, split virus', 'GRIPPE', undefined, 'L1', undefined], ['Vaccin C', 'COVID', 'J07BN01', 'B037', '2025-01-31'], ['Vaccin T', 'TETANOS', undefined, 'T9', '2026-01-01'],
    ['Haemophilus influenzae b', 'AUTRE', undefined, undefined, undefined], ['Produit X', 'TETANOS', undefined, undefined, undefined],
  ]);
  assert.deepEqual([patient.vaccinations[0].vaccination_date, patient.vaccinations[0].site, patient.vaccinations[0].dose_number], ['2023-10-12', 'Bras gauche', 2]);
  assert.match(rest(patient), /Refusé.*non fait/);
  assert.match(rest(patient), /Pas donné.*Non donné : oui/);
  assert.match(rest(patient), /Sans jour.*Été 2011/);
  warned(patient, /Vaccin sans date complète.*Sans jour/);
});

// Mesures et laboratoire

test('mesures : seulement avec la bonne unité, sans conversion cachée', async () => {
  const patient = await one(
    observation('o1', '29463-7', quantity(61.5, 'kg')), observation('o2', '8302-2', quantity(1.62, 'm')),
    observation('o3', '85354-9', { component: [{ code: code(LOINC, '8480-6'), ...quantity(120, 'mm[Hg]') }, { code: code(LOINC, '8462-4'), ...quantity(80, 'mm[Hg]') }] }),
    observation('o4', '8867-4', quantity(70, '/min')), observation('o5', '3141-9', { ...quantity(3500, 'g'), effectiveDateTime: '2024-03-02' }),
    observation('o6', '29463-7', { ...quantity(150, '[lb_av]'), effectiveDateTime: '2024-03-03' }), observation('o7', '39156-5', { ...quantity(23, 'kg/m2'), effectiveDateTime: '2024-03-04' }),
    observation('o8', '8302-2', { ...quantity(162, 'cm'), effectiveDateTime: '2024-03-04', status: 'cancelled' }),
    observation('o9', '29463-7', { valueQuantity: { value: 60, code: 'kg', comparator: '<' }, effectiveDateTime: '2024-03-05' }),
    observation('o10', '72166-2', { code: { text: 'Tabac' }, valueCodeableConcept: { text: 'Ancien fumeur' }, status: 'preliminary' }),
  );
  assert.deepEqual(patient.vitals.map(({ ref, ...v }) => v), [
    { measured_at: '2024-03-01T09:00:00.000Z', measured_by: "Repris de l'ancien logiciel", weight: 61.5, systolic_bp: 120, diastolic_bp: 80, heart_rate: 70 },
    { measured_at: '2024-03-04T11:00:00.000Z', measured_by: "Repris de l'ancien logiciel", bmi: 23 },
  ]);
  for (const kept of ['Taille : 1.62 m', 'Poids : 3500 g', 'Poids : 150 livre(s)', 'Poids : < 60 kg']) assert.ok(rest(patient).includes(kept), kept);
  assert.match(rest(patient), /Tabac : Ancien fumeur.*provisoire/);
  assert.ok(!rest(patient).includes('162 cm'));
  assert.deepEqual(patient.ignored.map((i) => [i.label, i.reason]), [['Observation', "annulé dans l'ancien logiciel"]]);
});

const lab = (id, name, more) => observation(id, '1-1', { category: [state('observation-category', 'laboratory')], code: { text: name }, ...more });

test('laboratoire : rapport, sous-groupes, comparateurs, bornes, interprétation et commentaire', async () => {
  const flag = (value) => ({ interpretation: [state('v3-ObservationInterpretation', value)] });
  const range = (low, high) => ({ referenceRange: [{ ...(low && { low: { value: low, unit: 'g/dl' } }), ...(high && { high: { value: high, unit: 'g/dl' } }) }] });
  const patient = await one(
    {
      resourceType: 'DiagnosticReport', id: 'r1', subject, status: 'preliminary', category: [state('v2-0074', 'LAB')], code: { text: 'Prise de sang' }, effectiveDateTime: '2024-03-01T08:30:00+01:00',
      issued: '2024-03-02T10:00:00+01:00', performer: [{ reference: 'Organization/labo' }], conclusion: 'Anémie', result: ['g', 'o3', 'o4', 'o5', 'o6'].map((id) => ({ reference: `Observation/${id}` })),
      presentedForm: [{ contentType: 'application/pdf', data: 'JVBERi0xLjQK', title: 'Protocole' }],
    },
    { resourceType: 'Organization', id: 'labo', name: 'Labo Fictif' },
    lab('g', 'Hématologie', { hasMember: [{ reference: 'Observation/o1' }, { reference: 'Observation/o2' }, { reference: 'Observation/g' }], status: 'unknown' }),
    lab('o1', 'Hémoglobine', { ...quantity(9.8, 'g/dl'), ...range(12, 16), ...flag('L'), note: [{ text: 'Contrôlé' }], code: { ...code(LOINC, '718-7'), text: 'Hémoglobine' } }),
    lab('o2', 'Potassium', { ...quantity(6.9, 'mmol/l'), ...flag('HH') }), lab('o3', 'CRP', { valueQuantity: { value: 5, unit: 'mg/l', comparator: '<' }, ...flag('N') }),
    lab('o4', 'Culture', { valueCodeableConcept: { text: 'Négative' }, ...flag('A') }), lab('o5', 'Annulé', { valueString: 'x', status: 'cancelled' }),
    lab('o6', 'Ferritine', { dataAbsentReason: { text: 'Hémolysé' }, referenceRange: [{ text: '20 à 200' }], status: 'preliminary' }),
  );
  assert.equal(patient.labs.length, 1);
  const [report] = patient.labs;
  assert.deepEqual([report.laboratory_name, report.sample_date, report.result_date, report.status, report.has_abnormal, report.has_critical],
    ['Labo Fictif', '2024-03-01T07:30:00.000Z', '2024-03-02T09:00:00.000Z', 'partial', true, true]);
  assert.match(report.notes, /Anémie/);
  assert.deepEqual(report.results.map((r) => [r.name, r.value, r.numeric_value, r.unit, r.flag, r.category]), [
    ['Hémoglobine', '9.8', 9.8, 'g/dl', 'low', 'Hématologie'], ['Potassium', '6.9', 6.9, 'mmol/l', 'critical_high', 'Hématologie'], ['CRP', '< 5', undefined, 'mg/l', 'normal', undefined],
    ['Culture', 'Négative', undefined, undefined, 'abnormal', undefined], ['Ferritine', '', undefined, undefined, undefined, undefined],
  ]);
  const [hb, , , , ferritin] = report.results;
  assert.deepEqual([hb.code, hb.reference_low, hb.reference_high, hb.reference_range, hb.comment], ['718-7', 12, 16, '12 - 16', 'Contrôlé']);
  assert.deepEqual([ferritin.reference_range, ferritin.comment], ['20 à 200', 'Hémolysé, provisoire']);
  assert.deepEqual(patient.documents.filter((d) => d.file.base64).map((d) => [d.document_type, d.title, d.document_date]), [['resultat_labo', 'Résultat de laboratoire du 01/03/2024', '2024-03-01']]);
});

test('laboratoire belge : la date du prélèvement, la demande et le prélèvement restent avec le résultat', async () => {
  const { patients: [patient], problems } = await parse(json(bundle(person(),
    { resourceType: 'DiagnosticReport', id: 'r1', subject, status: 'final', category: [state('v2-0074', 'LAB')], code: { text: 'Bloed' }, effectiveDateTime: '2024-03-05', basedOn: [{ reference: 'ServiceRequest/s1' }], result: [{ reference: 'Observation/o1' }] },
    lab('o1', 'Fer', { ...quantity(5, 'µmol/l'), specimen: { reference: 'Specimen/e1' }, note: [{ text: 'Ja', extension: [{ url: `${BE}/lab/StructureDefinition/annotation-code`, valueCodeableConcept: code(`${BE}/lab/CodeSystem/be-cs-coded-annotation-types`, 'lab-test-accreditation') }] }] }),
    { resourceType: 'ServiceRequest', id: 's1', subject, status: 'completed', intent: 'order', note: [{ text: 'Fatigue' }] },
    { resourceType: 'Specimen', id: 'e1', type: { text: 'Sérum' }, collection: { collectedDateTime: '2024-03-01T08:00:00+01:00' } })));
  assert.deepEqual([problems, patient.labs[0].sample_date, patient.labs[0].results[0].comment], [[], '2024-03-01T07:00:00.000Z', 'Accréditation : Ja']);
  assert.match(patient.labs[0].notes, /Fatigue[^]*Sérum/);
  assert.ok(!rest(patient).includes('Fatigue'));
});

test('analyses sans rapport : regroupées par jour et par laboratoire', async () => {
  const labo = (id) => ({ performer: [{ display: id }] });
  const patient = await one(
    lab('o1', 'Urée', { ...quantity(30, 'mg/dl'), ...labo('A') }), lab('o2', 'Glucose', { ...quantity(90, 'mg/dl'), ...labo('A') }), lab('o3', 'Urée', { ...quantity(31, 'mg/dl'), ...labo('B') }),
    lab('o4', 'Urée', { ...quantity(32, 'mg/dl'), ...labo('A'), effectiveDateTime: '2024-04-01' }), lab('o5', 'Sans date', { ...quantity(1, 'mg/dl'), effectiveDateTime: undefined }),
  );
  assert.deepEqual(patient.labs.map((l) => [l.laboratory_name, l.results.map((r) => r.value)]), [['A', ['30', '90']], ['B', ['31']], ['A', ['32']]]);
  assert.match(rest(patient), /Sans date : 1 mg\/dl/);
});

// Contacts et documents

test('contacts : une consultation par contact terminé, avec tout ce qui y est lié', async () => {
  const encounter = { reference: 'Encounter/e1' };
  const note = { resourceType: 'DocumentReference', id: 'd1', subject, status: 'current', type: { text: 'Note' }, context: { encounter: [encounter] }, content: [{ attachment: { contentType: 'text/plain; charset=utf-8', data: Buffer.from('Toux sèche & fièvre').toString('base64') } }] };
  const patient = await one(
    {
      resourceType: 'Encounter', id: 'e1', subject, status: 'finished', class: { system: `${HL7}/v3-ActCode`, code: 'AMB' }, reasonCode: [{ text: 'Toux' }], period: { start: '2024-03-01T10:00:00+01:00', end: '2024-03-01T10:15:00+01:00' },
      participant: [{ individual: { display: 'Dr Eva Soin' } }], diagnosis: [{ condition: { reference: 'Condition/c1' } }],
    },
    { resourceType: 'Encounter', id: 'e2', subject, status: 'planned', reasonCode: [{ text: 'Futur' }], period: { start: '2025-01-01' } },
    { resourceType: 'Encounter', id: 'e3', subject, status: 'cancelled', reasonCode: [{ text: 'Absent' }], period: { start: '2024-01-01' } },
    { resourceType: 'Encounter', id: 'e4', subject, status: 'finished', reasonCode: [{ text: 'Sans date' }] },
    condition('c1', 'Bronchite', { encounter }), observation('o1', '29463-7', { ...quantity(61.5, 'kg'), encounter }), observation('o2', '1-1', { code: { text: 'Auscultation' }, valueString: 'Sibilances', encounter }),
    { resourceType: 'MedicationRequest', id: 'm1', subject, encounter, status: 'active', intent: 'order', medicationCodeableConcept: { text: 'Sirop' }, dosageInstruction: [{ text: '3 fois par jour' }] },
    note, { ...note, resourceType: 'DiagnosticReport', id: 'r1', status: 'final', code: { text: 'Note' }, encounter, context: undefined, type: undefined, content: undefined, presentedForm: [note.content[0].attachment] },
    { resourceType: 'ClinicalImpression', id: 'k1', subject, status: 'completed', encounter, summary: 'Infection virale probable' },
  );
  assert.equal(patient.consultations.length, 1);
  const [visit] = patient.consultations;
  assert.deepEqual([visit.motif, visit.date_consultation], ['Toux', '2024-03-01T09:00:00.000Z']);
  assert.match(visit.anamnese, /Toux sèche & fièvre/);
  assert.equal(visit.anamnese.split('Toux sèche').length, 2, 'la même note une seule fois');
  assert.match(visit.anamnese, /Contact du 01\/03\/2024 à 10:00.*Dr Eva Soin/);
  assert.match(visit.examen_clinique, /Poids : 61\.5 kg\n.*Auscultation : Sibilances/);
  assert.match(visit.diagnostic, /Bronchite/);
  assert.match(visit.diagnostic, /Infection virale probable/);
  assert.match(visit.prescriptions, /Sirop.*3 fois par jour/);
  assert.deepEqual([titles(patient.history), titles(patient.medications), patient.vitals[0].consultation], [['Bronchite'], ['Sirop'], visit.ref]);
  assert.match(rest(patient), /Futur/);
  assert.match(rest(patient), /Absent/);
  assert.ok(patient.documents.some((d) => d.title === 'Contact sans date' && d.file.text.includes('Sans date')));
});

test('documents : pièces jointes, Binary, Media, HTML en texte simple, formats refusés', async () => {
  const pdf = 'JVBERi0xLjQK';
  const doc = (id, attachment, more) => ({ resourceType: 'DocumentReference', id, subject, status: 'current', date: '2024-03-01T10:00:00Z', content: [{ attachment }], ...more });
  const html = '<div><script>alert(1)</script><p>Bonjour &amp; <b>merci</b></p><table><tr><td>Hb</td><td>9.8</td></tr></table></div>';
  const patient = await one(
    doc('d1', { contentType: 'application/pdf', url: 'Binary/b1' }, { type: { text: 'Lettre de sortie' } }), doc('d2', { contentType: 'text/html', data: Buffer.from(html).toString('base64') }, { type: { text: 'Rapport' }, securityLabel: [code(`${HL7}/v3-Confidentiality`, 'R')] }),
    doc('d3', { contentType: 'application/zip', data: 'UEsDBA==' }, { type: { text: 'Archive' } }), doc('d4', { contentType: 'application/pdf', data: 'JVBERi0xLjUK' }, { status: 'entered-in-error', type: { text: 'Faux' } }),
    doc('d5', { contentType: 'application/pdf', data: pdf }, { type: { text: 'Copie' } }),
    { resourceType: 'Media', id: 'i1', subject, status: 'completed', content: { contentType: 'image/png', data: 'iVBORw0KGgo=', title: 'Lésion' } },
    { resourceType: 'Composition', id: 'k1', subject, status: 'final', title: 'Synthèse', date: '2024-02-01', type: { text: 'Résumé' }, section: [{ title: 'Histoire', text: { div: '<div>Suivi <br/>régulier</div>' }, section: [{ title: 'Détail', text: { div: '<div>Rien</div>' } }] }] },
    { resourceType: 'Binary', id: 'b1', contentType: 'application/pdf', data: pdf },
  );
  const kept = patient.documents.filter((d) => !d.title.startsWith('Autres'));
  assert.deepEqual(kept.map((d) => [d.title, d.document_type, d.file.mime, d.is_confidential]), [
    ['Lettre de sortie du 01/03/2024', 'courrier', 'application/pdf', false], ['Rapport du 01/03/2024', 'compte_rendu', 'text/plain', true], ['Lésion', 'autre', 'image/png', false],
    ['Synthèse du 01/02/2024', 'compte_rendu', 'text/plain', false],
  ]);
  assert.equal(kept[0].file.base64, pdf);
  assert.match(kept[1].file.text, /^Bonjour & merci\nHb \| 9\.8/);
  assert.ok(!kept[1].file.text.includes('alert'));
  assert.match(kept[3].file.text, /Histoire\nSuivi\nrégulier\nDétail\nRien/);
  assert.deepEqual(patient.ignored.map((i) => i.reason).sort(), ['format non accepté (application/zip)', "noté comme erreur dans l'ancien logiciel"]);
  assert.equal(patient.counts.duplicates, 1);
});

test('HTML : texte simple, sans rien qui s\'exécute ni boucle sur un texte piégé', () => {
  assert.equal(htmlText('<p>a &lt; b &#233; &eacute; &inconnu;</p>1 < 2<style>p{}</style><ul><li>x</li><li>y</li></ul>'), 'a < b é é &inconnu;\n1 < 2\n- x\n- y');
  const start = performance.now();
  htmlText('<!--'.repeat(200_000));
  htmlText('<a '.repeat(200_000));
  assert.ok(performance.now() - start < 1000);
});

// Le reste

test('le reste : lisible en texte, ou compté avec une raison', async () => {
  const patient = await one(
    { resourceType: 'CarePlan', id: 'x1', subject, status: 'active', intent: 'plan', title: 'Suivi diabète', activity: [{ detail: { description: 'Podologue' } }] },
    { resourceType: 'Goal', id: 'x2', subject, lifecycleStatus: 'active', description: { text: 'Perdre 5 kg' } }, { resourceType: 'ServiceRequest', id: 'x3', subject, status: 'active', intent: 'order', code: { text: 'Radio du genou' } },
    { resourceType: 'QuestionnaireResponse', id: 'x4', subject, status: 'completed', item: [{ linkId: '1', text: 'Fumez-vous ?', answer: [{ valueBoolean: false }] }, { linkId: '2', item: [{ linkId: '2.1', text: 'Combien ?', answer: [{ valueInteger: 3 }] }] }] },
    { resourceType: 'Flag', id: 'x5', subject, status: 'active', code: { text: 'Porteur BMR' } }, { resourceType: 'RelatedPerson', id: 'x6', patient: subject, name: [{ family: 'Proche' }], relationship: [{ text: 'fils' }] },
    { resourceType: 'Appointment', id: 'x7', status: 'booked', start: '2024-07-01T09:00:00Z', description: 'Contrôle', participant: [{ actor: subject, status: 'accepted' }] },
    { resourceType: 'NouveauType', id: 'x8', subject, description: 'Chose nouvelle', inconnu: [{ detail: 'précieux' }] },
    { resourceType: 'Claim', id: 'x9', patient: subject }, { resourceType: 'ExplanationOfBenefit', id: 'x10', patient: subject }, { resourceType: 'AuditEvent', id: 'x11', patient: subject },
    { resourceType: 'Coverage', id: 'x12', beneficiary: subject, status: 'active', subscriberId: '998877', payor: [{ identifier: { system: `${BE}/core/NamingSystem/insurancenumber`, value: '509' } }] },
  );
  for (const kept of ['Suivi diabète', 'Podologue', 'Perdre 5 kg', 'Radio du genou', 'Porteur BMR', 'Proche', 'fils', 'Contrôle', '01/07/2024 à 11:00', 'Chose nouvelle', 'précieux']) assert.ok(rest(patient).includes(kept), kept);
  const all = JSON.stringify(patient.documents);
  assert.match(all, /Fumez-vous \? : non\\n.*Combien \? : 3/);
  warned(patient, /Porteur BMR/);
  assert.deepEqual([patient.identity.mutuelle, patient.identity.numero_mutuelle], ['509', '998877']);
  assert.deepEqual(patient.ignored.map((i) => [i.label, i.count]), [['Facturation', 2], ['Historique technique', 1]]);
  const { elements, taken, text, duplicates, ignored } = patient.counts;
  assert.deepEqual([elements, taken + text + duplicates + ignored, ignored], [12, 12, 3]);
});

test("sens incertain : gardé en texte avec un avertissement, hors des champs", async () => {
  const patient = await one(
    allergy({ modifierExtension: [{ url: 'https://exemple.invalid/contraire', valueBoolean: true }] }), condition('c1', 'Asthme', { implicitRules: 'https://exemple.invalid/regles' }),
    { resourceType: 'MedicationStatement', id: 'm1', subject, status: 'active', medicationCodeableConcept: { text: 'Produit' }, dosage: [{ text: '1', modifierExtension: [{ url: 'https://exemple.invalid/non', valueBoolean: true }] }] },
  );
  assert.deepEqual([patient.allergies, patient.history, patient.medications, patient.counts.text], [[], [], [], 3]);
  assert.match(rest(patient), /Pénicilline.*contraire : oui/);
  for (const name of ['Pénicilline', 'Asthme', 'Produit']) warned(patient, new RegExp(`règle propre.*${name}`));
});

test('confidentiel, codes sans texte et choix du libellé', async () => {
  const translated = { system: SNOMED, code: '1', display: 'Asthma', _display: { extension: [{ url: 'http://hl7.org/fhir/StructureDefinition/translation', extension: [{ url: 'lang', valueCode: 'fr-BE' }, { url: 'content', valueString: 'Asthme' }] }] } };
  const patient = await one(
    condition('c1', 'Dépression', { meta: { security: [{ system: `${HL7}/v3-Confidentiality`, code: 'V' }] } }), condition('c2', undefined, { code: { coding: [{ system: LOINC, code: '2', display: 'Other' }, translated] } }),
    condition('c3', undefined, { code: { coding: [{ system: LOINC, code: '2', display: 'First' }, { system: SNOMED, code: '3', display: 'Second' }] } }), condition('c4', undefined, { code: code(SNOMED, '195967001') }),
  );
  assert.deepEqual(titles(patient.history), ['Dépression', 'Asthme', 'First', 'SNOMED 195967001']);
  assert.match(patient.history[0].notes, /confidentiel/);
  warned(patient, /Donné par un code sans texte : SNOMED 195967001/);
});

test('XML : même résultat que le JSON', async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Bundle xmlns="http://hl7.org/fhir"><type value="collection"/>
<entry><fullUrl value="urn:uuid:p1"/><resource><Patient><id value="p1"/><identifier><system value="${SSIN}"/><value value="${NISS}"/></identifier><name><use value="official"/><family value="Essai"/><given value="Ann"/></name><gender value="female"/><birthDate value="1901-02-03"/></Patient></resource></entry>
<entry><resource><AllergyIntolerance><id value="a1"/><clinicalStatus><coding><system value="${HL7}/allergyintolerance-clinical"/><code value="active"/></coding></clinicalStatus><code><text value="Pénicilline"/></code><patient><reference value="Patient/p1"/></patient></AllergyIntolerance></resource></entry>
<entry><resource><MedicationStatement><id value="m1"/><contained><Medication><id value="k"/><code><text value="Produit A"/></code></Medication></contained><extension url="${ADHERENCE}"><extension url="code"><valueCodeableConcept><coding><code value="taking"/></coding></valueCodeableConcept></extension></extension><status value="unknown"/><medicationReference><reference value="#k"/></medicationReference><subject><reference value="Patient/p1"/></subject><dosage><timing><repeat><frequency value="2"/><period value="1"/><periodUnit value="d"/></repeat></timing></dosage></MedicationStatement></resource></entry>
<entry><resource><Observation><id value="o1"/><status value="final"/><code><coding><system value="${LOINC}"/><code value="29463-7"/></coding></code><subject><reference value="Patient/p1"/></subject><effectiveDateTime value="2024-03-01"/><valueQuantity><value value="61.5"/><unit value="kg"/></valueQuantity></Observation></resource></entry>
<entry><resource><Composition><id value="k1"/><status value="final"/><title value="Synthèse"/><subject><reference value="Patient/p1"/></subject><section><title value="Histoire"/><text><div xmlns="http://www.w3.org/1999/xhtml"><p>a &lt; b</p><table><tr><td>Hb</td><td>9</td></tr></table></div></text></section></Composition></resource></entry></Bundle>`;
  const { patients: [patient], problems, formats } = await parse(file(xml, 'export.xml'));
  assert.deepEqual([problems, formats, patient.identity.niss, titles(patient.allergies)], [[], ['FHIR'], NISS, ['Pénicilline']]);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.archived]), [['Produit A', '2 fois par jour', false]]);
  assert.equal(patient.vitals[0].weight, 61.5);
  assert.match(patient.documents[0].file.text, /Histoire\na < b\nHb \| 9/);
  const single = await parse(file(xml.match(/<Patient>.*<\/Patient>/)[0].replace('<Patient>', '<f:Patient xmlns:f="http://hl7.org/fhir">').replace('</Patient>', '</f:Patient>').replace(/<(\/?)(?!\/?f:)/g, '<$1f:'), 'seul.xml'));
  assert.deepEqual([single.patients.length, single.patients[0].identity.family], [1, 'Essai']);
  assert.equal((await problem(file(xml.replace('<Bundle', '<!DOCTYPE x><Bundle'), 'piege.xml'))).code, 'doctype');
});

test('fichier fictif : chaque élément a un sort, et la même lecture redonne les mêmes clés', async () => {
  const sources = await openSources([fixture('fictif-fhir.json')]);
  const read = async () => { const patients = []; for await (const patient of readPatients(sources, newReport(), { today: TODAY })) patients.push(patient); return patients; };
  const [first, second] = [await read(), await read()]; // l'écriture relit les mêmes fichiers
  assert.equal(first.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(second)), JSON.parse(JSON.stringify(first)));
  for (const { counts } of first) assert.equal(counts.taken + counts.text + counts.duplicates + counts.ignored, counts.elements);
  const refs = first.flatMap((p) => ['allergies', 'history', 'medications', 'vaccinations', 'labs', 'vitals', 'consultations', 'documents'].flatMap((name) => p[name].map((r) => `${p.ref}.${r.ref}`)));
  assert.equal(new Set(refs).size, refs.length);
});

test('1000 patients en NDJSON : lecture rapide, par petits groupes', async () => {
  const everyone = Array.from({ length: 1000 }, (_, n) => person({ id: `p${n}`, identifier: [], name: [{ family: `Nom${n}`, given: ['Ann'] }] }));
  const all = everyone.flatMap(({ id }) => Array.from({ length: 20 }, (_, i) => condition(`${id}-${i}`, `Problème ${i}`, { subject: { reference: `Patient/${id}` }, note: [{ text: 'x'.repeat(200) }] })));
  const start = performance.now();
  const { patients, problems } = await parse([lines('Condition.ndjson', ...all), lines('Patient.ndjson', ...everyone)], { limits: { batch: 1_000_000 } });
  const seconds = (performance.now() - start) / 1000;
  assert.deepEqual([patients.length, problems, patients.reduce((sum, p) => sum + p.history.length, 0)], [1000, [], 20_000]);
  assert.ok(seconds < 15, `lu en ${seconds.toFixed(1)} s`);
});
