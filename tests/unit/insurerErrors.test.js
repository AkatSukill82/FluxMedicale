import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  allCodes, explainRefusal, findInsurerError, NATURES, parseInsurerErrors, searchInsurerErrors, SOURCE,
} from '../../src/components/facturation/insurerErrors/index.js';
import platformRows from '../../src/components/facturation/insurerErrors/platformErrors.js';
import writtenRows from '../../src/components/facturation/insurerErrors/written.js';

const entries = allCodes().map(findInsurerError);
const read = (text) => parseInsurerErrors(text).codes.map(({ code }) => code);
const doubts = (text) => parseInsurerErrors(text).doubtful.map(({ value }) => value);

// À adapter après « node scripts/insurer-errors/build.mjs » : l'INAMI publie une mise à jour de temps en temps.
test('liste officielle : mise à jour 35, 2124 codes dont 39 supprimés', () => {
  assert.equal(SOURCE.update, 35);
  assert.equal(SOURCE.published, '08/12/2026');
  assert.equal(entries.length, 2124);
  assert.equal(new Set(allCodes()).size, 2124);
  assert.equal(entries.filter(({ removed }) => removed).length, 39);
});

test('chaque code a un libellé officiel, une nature et une explication complète', () => {
  for (const entry of entries) {
    assert.match(entry.code, /^\d{4}[0-9A-Z]{2}$/);
    assert.ok(entry.official.fr.trim().length > 5, `${entry.code} : libellé français`);
    assert.ok(entry.official.nl.trim().length > 5, `${entry.code} : libellé néerlandais`);
    assert.ok(NATURES[entry.nature], `${entry.code} : nature ${entry.nature}`);
    for (const field of ['titre', 'pourquoi', 'quoiFaire', 'qui']) {
      assert.ok(entry[field]?.trim().length > 5, `${entry.code} : ${field}`);
    }
  }
});

test('explications sans jargon, sans trou et sans texte cassé', () => {
  const jargon = /enregistrement (de )?type|\bzones?\b|\bET \d|check-digit|\bO\.?A\.?\b|\{x\}/i;
  const broken = /undefined|\bnull\b|\bNaN\b/;
  for (const { code, titre, pourquoi, quoiFaire } of [...entries, ...platformRows.map(([code]) => findInsurerError(code))]) {
    assert.ok(titre.length <= 90, `${code} : titre trop long (${titre})`);
    for (const text of [titre, pourquoi, quoiFaire]) {
      assert.doesNotMatch(text, jargon, `${code} : ${text}`);
      assert.doesNotMatch(text, broken, `${code} : ${text}`);
      assert.doesNotMatch(text, / {2}|(?<!\.)\.\.(?!\.)|\bde le\b|\bde les\b|(?<!\p{L})à le\b/u, `${code} : ${text}`);
    }
    assert.match(pourquoi, /[.!?]$/, code);
    assert.match(quoiFaire, /[.!?]$/, code);
  }
  assert.doesNotMatch(JSON.stringify(entries), /undefined/);
});

test('au moins 500 codes expliqués à la main, tous en vigueur et écrits une seule fois', () => {
  const codes = writtenRows.flatMap(([list]) => list.split(' '));
  assert.equal(new Set(codes).size, codes.length, 'code écrit deux fois');
  assert.ok(codes.length >= 500, `${codes.length}`);
  for (const code of codes) {
    const entry = findInsurerError(code);
    assert.ok(entry.known, `${code} absent de la liste officielle`);
    assert.ok(!entry.removed, `${code} supprimé`);
  }
  const places = new Set(writtenRows.map((row) => row[5]).filter(Boolean));
  assert.deepEqual([...places].sort(), ['attestation', 'compte', 'date', 'patient', 'profil']);
});

test("les 32 codes de l'ancienne liste de l'app, comparés à la liste officielle", () => {
  const official = {
    101420: "Numéro tiers payant inconnu dans le fichier de l'O.A.",
    102311: 'Année - mois facturés postérieurs à la date de création',
    103602: 'IBAN compte financier A avec check-digit erroné',
    103605: 'IBAN compte financier A incorrect',
    103620: 'IBAN compte financier A inconnu dans le fichier "TIERS"',
    200110: 'Enregistrement de type 20 non précédé par un enregistrement de type 10 ou 80',
    200130: 'Facture refusée - voir motif du refus dans courrier séparé',
    201510: "Numéro de l'établissement de séjour absent",
    202703: 'CT1 - CT2 non autorisé',
    202710: 'Combinaison CT1 - CT2 non autorisée',
    203420: "Numéro d'envoi précédent inconnu",
    204710: 'Date de facturation postérieure à la date actuelle',
    300110: 'Enregistrement de type 30 non précédé par un enregistrement de type 20 ou 30',
    500130: 'Prestation refusée - voir motif du refus dans la zone de commentaires',
    500403: '(Pseudo-)code nomenclature non autorisé',
    500423: 'Prestation déjà facturée',
    500433: 'Code nomenclature DMG non autorisé dans efac',
    500434: 'Prestation "en attente" de traitement par le médecin-conseil',
    500444: 'Prestation non cumulable avec une autre prestation effectuée le même jour',
    500450: "(Pseudo-)code nomenclature incompatible avec l'affiliation du bénéficiaire dans une maison médicale",
    500460: '(Pseudo-)code nomenclature non autorisé pour les habitants de la Flandre',
    500510: "Date première prestation effectuée postérieure à la date de réception de l'envoi",
    500610: 'Date dernière prestation effectuée postérieure à la date actuelle',
    501540: 'Dispensateur non habilité pour porter en compte la prestation',
    502255: "Nombre d'unités maximum de prestation dépassé",
  };
  for (const [code, label] of Object.entries(official)) {
    const entry = findInsurerError(code);
    assert.ok(entry.known, code);
    assert.ok(entry.official.fr.startsWith(label), `${code} : ${entry.official.fr}`);
  }
  // « 200130 » était présenté comme « Patient décédé ».
  assert.doesNotMatch(findInsurerError('200130').titre, /décédé/);
  // Absents de la liste de l'INAMI : l'app les expliquait quand même.
  for (const code of ['200120', '500520', '500620', '600110', '700110', '700120', '175', '300120']) {
    const entry = findInsurerError(code);
    assert.equal(entry.known, false, code);
    assert.equal(entry.titre, 'Code inconnu');
    assert.match(entry.quoiFaire, /appelez la mutuelle/);
  }
});

test('code inconnu : dit ce qui se déduit, sans rien inventer', () => {
  const entry = findInsurerError('500802X');
  assert.equal(entry.known, false);
  assert.match(entry.pourquoi, /6 caractères/);
  const deduced = findInsurerError('500899');
  assert.equal(deduced.known, false);
  assert.equal(deduced.official, null);
  assert.match(deduced.pourquoi, /pas dans la liste officielle/);
  assert.match(deduced.pourquoi, /les prestations.*le numéro national du patient/);
  assert.match(findInsurerError('990101').pourquoi, /aucune partie d'une facture/);
  assert.equal(findInsurerError(''), null);
  assert.equal(findInsurerError(undefined), null);
});

test("un code s'écrit avec des espaces, une lettre devant ou en minuscules", () => {
  for (const written of ['500423', ' 500 423 ', 'R-500423', 'R 500423', '500-423', 500423]) assert.equal(findInsurerError(written).code, '500423');
  assert.equal(findInsurerError('5004k7').code, '5004K7');
  assert.equal(findInsurerError('soa-02002').code, 'SOA-02002');
});

test('texte collé : les codes sont trouvés', () => {
  assert.deepEqual(read('500423'), ['500423']);
  assert.deepEqual(read('500423, 200130 et 202403'), ['500423', '200130', '202403']);
  assert.deepEqual(read('500423\n500403'), ['500423', '500403']);
  assert.deepEqual(read('Prestation 101076 refusée : 500423 Prestation déjà facturée'), ['500423']);
  assert.deepEqual(read('foutcode 500540: rechthebbende niet in orde'), ['500540']);
  assert.deepEqual(read('Erreurs : 202403, 202420'), ['202403', '202420']);
  assert.deepEqual(read('F-200130 facture'), ['200130']);
  assert.deepEqual(read('SOA-02002 Service temporarily unavailable'), ['SOA-02002']);
  assert.deepEqual(read('500423 500423'), ['500423']);
  // Le libellé officiel qui suit lève le doute.
  assert.deepEqual(read("200130 Facture refusée - voir motif du refus dans courrier séparé"), ['200130']);
});

test('texte collé : ni NISS, ni date, ni montant, ni compte, ni téléphone', () => {
  for (const text of [
    'NISS 85.07.30-033.28', '85073003328', '500403-123.45', '500403 123 45', 'né le 30/07/1985, vu le 12-03-2026', '20260312',
    'BE68 5390 0754 7034', 'BE68539007547034', 'tel 02/500.40.30', 'Numéro INAMI 1-12345-67-004', '0101076', 'total 25,20 EUR',
    'Bonjour, ma facture est refusée', '', null, undefined,
  ]) {
    assert.deepEqual(parseInsurerErrors(text), { codes: [], doubtful: [] }, String(text));
  }
});

test('texte collé : ce qui prête à confusion est signalé, pas affirmé', () => {
  const cases = [
    ['200130,00', '200130'], ['montant 200130 €', '200130'], ['€ 200130 payés', '200130'], ['Facture de 202403 à revoir', '202403'],
    ['tel 0476 500403', '500403'], ['code de prestation 500403', '500403'], ['consultation 101076 du matin', '101076'],
    ['facture 2026-500403 reçue', '500403'], ['le 503005 du patient', '503005'],
  ];
  for (const [text, value] of cases) {
    assert.deepEqual(read(text), [], text);
    assert.deepEqual(doubts(text), [value], text);
    assert.ok(parseInsurerErrors(text).doubtful[0].reason.length > 5);
  }
  assert.deepEqual(read('Facture du mois 202403, erreur 202420'), ['202420']);
  assert.deepEqual(doubts('Facture du mois 202403, erreur 202420'), ['202403']);
});

test("refus d'une attestation : code noté, message et cas vides", () => {
  assert.deepEqual(explainRefusal('500423, 500403', '').entries.map(({ code }) => code), ['500423', '500403']);
  assert.deepEqual(explainRefusal('500423', 'erreur 500423 et 500540').entries.map(({ code }) => code), ['500423', '500540']);
  assert.equal(explainRefusal('175', 'ancien code').entries[0].known, false);
  assert.deepEqual(explainRefusal(null, undefined), { entries: [], message: '' });
  assert.deepEqual(explainRefusal('Refus technique', 'voir courrier'), { entries: [], message: 'Refus technique\nvoir courrier' });
});

test('recherche par mots, en français et en néerlandais, sans accents', () => {
  const first = (words) => searchInsurerErrors(words)[0]?.code;
  assert.equal(first('doublon'), '500423');
  assert.equal(first('patient decede'), '500549');
  assert.equal(first('PATIENT DÉCÉDÉ'), '500549');
  assert.equal(first('overleden'), '500549');
  assert.equal(first('reeds gefactureerd'), '500423');
  assert.match(searchInsurerErrors('maison médicale').map(({ titre }) => titre).join(), /maison médicale/);
  assert.ok(searchInsurerErrors('IBAN').length > 0);
  assert.deepEqual(searchInsurerErrors('xyzzy'), []);
  assert.deepEqual(searchInsurerErrors(''), []);
  assert.deepEqual(searchInsurerErrors('le la les'), []);
  assert.ok(searchInsurerErrors('âge').every(({ titre }) => !/message/i.test(titre)));
  assert.ok(searchInsurerErrors('patient', 5).length === 5);
});

test("la liste reste hors du paquet principal : elle n'est importée qu'à la demande", () => {
  const folder = new URL('../../src/components/facturation/insurerErrors/', import.meta.url);
  for (const file of ['RefusalExplanation.jsx', 'UnderstandRefusal.jsx']) {
    const source = readFileSync(new URL(file, folder), 'utf8');
    assert.doesNotMatch(source, /from '\.\/(index|officialCodes|written)/, file);
  }
  assert.match(readFileSync(new URL('RefusalExplanation.jsx', folder), 'utf8'), /import\('\.\/index\.js'\)/);
});
