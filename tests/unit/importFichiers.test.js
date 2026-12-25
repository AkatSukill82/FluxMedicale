import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImport } from '../../src/components/import/parse/index.js';
import { createXmlReader } from '../../src/components/import/parse/xml.js';
import { TODAY, file, fixture, item, life, message, nissOf, patientFolder, text, transaction, zip } from './importFixtures.js';

const parse = (files, options) => parseImport([files].flat(), { today: TODAY, ...options });
const problem = async (content, name, options) => {
  const { patients, problems } = await parse(file(content, name), options);
  assert.equal(problems.length, 1, JSON.stringify(problems));
  return { patients, ...problems[0] };
};

// Encodages

const accents = (declaration) => message(patientFolder({ family: 'Müller-Étienne', given: 'François' }, transaction('clinicalsummary', item('problem', text('Hépatite œdémateuse')))), { declaration });

test('encodages : UTF-8, ISO-8859-1, Windows-1252, UTF-16 et annonce fausse', async () => {
  const latin1 = (xml) => Buffer.from(xml, 'latin1');
  const cases = [
    [Buffer.from(accents('<?xml version="1.0" encoding="UTF-8"?>')), 'Hépatite œdémateuse'],
    [Buffer.from(`\uFEFF${accents('')}`), 'Hépatite œdémateuse'],
    [latin1(accents('<?xml version="1.0" encoding="ISO-8859-1"?>').replace('œ', '\x9c')), 'Hépatite œdémateuse'],
    [latin1(accents('<?xml version="1.0" encoding="windows-1252"?>').replace('œ', '\x9c')), 'Hépatite œdémateuse'],
    [latin1(accents('<?xml version="1.0" encoding="UTF-8"?>').replace('œ', '\x9c')), 'Hépatite œdémateuse', /annonce de l'UTF-8/],
    [Buffer.from(accents('<?xml version="1.0" encoding="ISO-8859-1"?>')), 'Hépatite œdémateuse'],
    [Buffer.from(`\uFEFF${accents('<?xml version="1.0" encoding="UTF-16"?>')}`, 'utf16le'), 'Hépatite œdémateuse'],
  ];
  for (const [bytes, expected, warning] of cases) {
    const { patients, problems } = await parse(file(bytes));
    assert.deepEqual([patients[0].identity.family, patients[0].identity.given[0], patients[0].history[0].title], ['Müller-Étienne', 'François', expected]);
    if (warning) assert.match(problems[0].message, warning);
    else assert.deepEqual(problems, []);
  }
});

// XML abîmé ou piégé

test('DOCTYPE et entités : refusés sans rien développer', async () => {
  const bomb = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>${message(patientFolder(), { declaration: '' })}`;
  assert.equal((await problem(bomb)).code, 'doctype');
  const external = `<!DOCTYPE x SYSTEM "file:///etc/passwd">${message(patientFolder(), { declaration: '' })}`;
  assert.equal((await problem(external)).code, 'doctype');
  const unknown = await problem(message(patientFolder({ family: '&secret;' })));
  assert.match(unknown.message, /entité inconnue/);
});

test('fichier coupé : les dossiers complets sont gardés et le manque est dit', async () => {
  const whole = message(patientFolder({ family: 'Un' }) + patientFolder({ family: 'Deux' }) + patientFolder({ family: 'Trois' }));
  const cut = await problem(whole.slice(0, whole.indexOf('Trois') + 3));
  assert.deepEqual(cut.patients.map((p) => p.identity.family), ['Un', 'Deux']);
  assert.match(cut.message, /Les 2 premiers dossiers ont été lus, la suite ne l'est pas/);
});

test('XML mal formé : balises croisées, attribut répété, caractère interdit', async () => {
  for (const bad of ['<a><b></a></b>', '<a x="1" x="2"/>', '<a>&#0;</a>', '<a>1 & 2</a>', '<a x=1/>', '<a/><b/>', '<a']) {
    const reader = createXmlReader({ records: ['a'], onRecord() {} });
    assert.throws(() => { reader.feed(bad); reader.end(); }, { code: 'malformed' }, bad);
  }
});

test('limites : profondeur, taille de balise, nombre et volume d\'éléments', () => {
  const read = (xml, limits) => { const reader = createXmlReader({ records: ['a'], onRecord() {}, limits }); reader.feed(xml); reader.end(); };
  assert.throws(() => read('<a>'.repeat(65)), { code: 'limit' });
  assert.throws(() => read(`<a x="${'y'.repeat(70_000)}"/>`), { code: 'limit' });
  assert.throws(() => read(`<a>${'<b/>'.repeat(200)}</a>`, { nodes: 100 }), { code: 'limit' });
  assert.throws(() => read(`<a>${'y'.repeat(200)}</a>`, { text: 100 }), { code: 'limit' });
  read(`<a>${'<b/>'.repeat(90)}</a>`, { nodes: 100 });
});

test('même résultat quel que soit le découpage du flux, CDATA et commentaires compris', () => {
  const xml = '<?xml version="1.0"?><!-- <a> --><r><a t="x &gt; y"><![CDATA[1 < 2 && ]]>&amp; 3<!-- - -- --> <b>é</b></a></r>';
  const read = (step) => {
    const found = [];
    const reader = createXmlReader({ records: ['a'], onRecord: (node) => found.push(node) });
    for (let i = 0; i < xml.length; i += step) reader.feed(xml.slice(i, i + step));
    reader.end();
    return JSON.stringify(found);
  };
  const whole = read(xml.length);
  assert.match(whole, /1 < 2 && & 3/);
  for (const step of [1, 2, 3, 5, 8]) assert.equal(read(step), whole);
});

test("ce qui n'est pas un export est expliqué", async () => {
  assert.match((await problem('<html><body>Bonjour</body></html>')).message, /pas au format KMEHR/);
  assert.match((await problem('%PDF-1.4 truc', 'a.pdf')).message, /patient par patient/);
  assert.match((await problem('', 'vide.xml')).message, /vide/);
  assert.match((await problem(message(''))).message, /aucun dossier/);
  assert.match((await problem(message('<Base64EncryptedData>AAAA</Base64EncryptedData>'))).message, /chiffré/);
});

// Archives

test('ZIP : un fichier PMF par patient, et ce qui ne se lit pas est compté', async () => {
  const pmf = (family) => message(patientFolder({ family }), { kind: 'gppatientmigration' });
  const archive = zip([['a/Un.xml', pmf('Un')], ['a/Deux.xml', pmf('Deux')], ['lisezmoi.pdf', '%PDF-1.4'], ['autre.zip', zip([['x', 'y']])]]);
  const { patients, problems, ignored, formats } = await parse(file(archive, 'export.zip'));
  assert.deepEqual(patients.map((p) => p.identity.family), ['Un', 'Deux']);
  assert.deepEqual([problems, formats], [[], ['PMF']]);
  assert.deepEqual(ignored.map((i) => [i.label, i.reason]), [['Fichier pdf', 'format non reconnu'], ['Fichier zip', "archive dans l'archive : décompressez-la d'abord"]]);
});

test('ZIP piégé, chiffré ou abîmé : refusé', async () => {
  const content = message(patientFolder());
  assert.match((await problem(zip([['a.xml', 'a'.repeat(5_000_000)]]), 'x.zip')).message, /anormalement grand/);
  assert.match((await problem(zip([['a.xml', content]], { size: 10 }), 'x.zip')).message, /plus grand qu'annoncé/);
  assert.match((await problem(zip([['a.xml', content], ['b.xml', content]], { offset: 0 }), 'x.zip')).message, /se chevauchent/);
  assert.match((await problem(zip([['a.xml', content]], { flags: 1 }), 'x.zip')).message, /mot de passe/);
  assert.match((await problem(zip([['a.xml', content]], { method: 99 }), 'x.zip')).message, /compression inconnue/);
  assert.match((await problem(zip([['a.xml', content]]).subarray(0, 80), 'x.zip')).message, /incomplète/);
  assert.match((await problem(zip([['a.xml', content], ['b.xml', content]]), 'x.zip', { limits: { entries: 1 } })).message, /trop de fichiers/);
  assert.match((await problem(zip([['[Content_Types].xml', '<Types/>'], ['xl/workbook.xml', '<w/>']]), 'liste.xlsx')).message, /fichier Excel/);
});

test('un fichier abîmé parmi plusieurs ne bloque pas les autres', async () => {
  const { patients, problems } = await parse([file('<kmehrmessage><folder>', 'casse.xml'), fixture('officiel-smf.xml')]);
  assert.equal(patients.length, 1);
  assert.equal(problems[0].file, 'casse.xml');
});

// CSV

test('CSV français, néerlandais et anglais, séparateurs , et ;', async () => {
  const niss = nissOf('010203', 995);
  const cases = [
    `Nom;Prénom;Date de naissance;NISS;Sexe;GSM;Code postal;Localité\nDupont;Ann;03/02/1901;${niss};F;0470000000;4000;Liège`,
    `Naam,Voornaam,Geboortedatum,Rijksregisternummer,Geslacht,GSM,Postcode,Gemeente\n"Dupont",Ann,3-2-1901,${niss.replace(/(\d\d)(\d\d)(\d\d)(\d{3})(\d\d)/, '$1.$2.$3-$4.$5')},V,0470000000,4000,Liège`,
    `Last name\tFirst name\tDate of birth\tSSIN\tSex\tMobile\tZip code\tCity\r\nDupont\tAnn\t1901-02-03\t${niss}\tfemale\t0470000000\t4000\tLiège\r\n`,
  ];
  for (const csv of cases) {
    const { patients, problems } = await parse(file(csv, 'liste.csv'));
    assert.deepEqual([patients.length, problems], [1, []]);
    const { identity } = patients[0];
    assert.deepEqual([identity.family, identity.given, identity.birthDate, identity.niss, identity.gender], ['Dupont', ['Ann'], '1901-02-03', niss, 'female']);
    assert.deepEqual([identity.telecom, identity.address], [[{ system: 'phone', value: '0470000000', use: 'mobile' }], [{ line: [], city: 'Liège', postalCode: '4000' }]]);
  }
});

test('CSV : guillemets, retours à la ligne, colonnes inconnues gardées et comptées', async () => {
  const csv = 'Nom;Prénom;Date de naissance;Allergies;Antécédents;Médicaments;Couleur\n"D""Hondt; ép. X";Ann;03/02/1901;"Pénicilline\nlatex";HTA;"A 1x/j, B 2x/j";bleu\nMartin;Jo;1/1/1900;Néant;;;\n';
  const { patients, ignored } = await parse(file(Buffer.from(csv, 'latin1'), 'liste.csv'));
  const [first, second] = patients;
  assert.equal(first.identity.family, 'D"Hondt; ép. X');
  assert.equal(first.identity.allergiesText, 'Pénicilline\nlatex');
  assert.deepEqual(first.history.map((h) => h.title), ['HTA']);
  assert.deepEqual(first.medications.map((m) => m.name), ['A 1x/j, B 2x/j']);
  assert.match(first.documents[0].file.text, /Couleur : bleu/);
  assert.deepEqual(ignored, [{ label: 'Colonne « Couleur »', reason: 'non reconnue : gardée en texte dans les documents du patient', count: 1 }]);
  // « Néant » n'est pas repris comme une certitude
  assert.deepEqual([second.identity.allergiesText, second.missing.includes('allergies')], ['', true]);
  assert.ok(second.warnings.some((w) => w.includes('à confirmer avec le patient')));
});

test('CSV : colonnes non reconnues, date illisible, guillemet non refermé', async () => {
  assert.equal((await problem('a;b\n1;2', 'x.csv')).code, 'columns');
  const { patients } = await parse(file('Nom;Date de naissance\nDupont;12/05/85', 'x.csv'));
  assert.equal(patients[0].identity.birthDate, null);
  assert.ok(patients[0].warnings.some((w) => w.includes('illisible')));
  const open = await problem('Nom;Date de naissance\nUn;1/1/1900\n"Deux;1/1/1900', 'x.csv');
  assert.deepEqual([open.code, open.patients.length], ['malformed', 1]);
});

// Volume

test('2000 patients : lecture rapide et sans rien garder du fichier', async () => {
  const one = (n) => patientFolder({ niss: nissOf('010203', (n % 900) + 1), family: `Nom${n}`, local: String(n) },
    transaction('clinicalsummary', Array.from({ length: 12 }, (_, i) => item('problem', `${text(`Problème ${i}`)}${life('active')}`, `H${i}`)).join(''))
    + Array.from({ length: 8 }, (_, i) => transaction('contactreport', item('transactionreason', text(`Motif ${i}`)), { id: `T${i}`, date: `2023-0${i + 1}-01` })).join(''));
  const content = message(Array.from({ length: 2000 }, (_, n) => one(n)).join(''));
  const start = performance.now();
  const { patients } = await parse(file(content));
  const seconds = (performance.now() - start) / 1000;
  assert.equal(patients.length, 2000);
  assert.equal(patients.reduce((sum, p) => sum + p.counts.elements, 0), 2000 * 20);
  assert.ok(seconds < 15, `${(content.length / 1e6).toFixed(0)} Mo lus en ${seconds.toFixed(1)} s`);
});
