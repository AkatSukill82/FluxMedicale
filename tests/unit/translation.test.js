import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { transformSync } from '@babel/core';
import markPhrases from '../../scripts/i18n/plugin.mjs';
import { collect, missing } from '../../scripts/traductions.mjs';
import { keepNames } from '../../src/i18n/names.js';
import { addPhrases, isTranslating, joinPhrases, localize, setDictionary, tpl, tr } from '../../src/i18n/translate.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/i18n/${name}.json`, import.meta.url), 'utf8'));
const { phrases, motifs } = read('nl');
const LANGUAGES = { nl: read('nl'), en: read('en') };
const MODELS = { nl: read('nl.modeles').phrases, en: read('en.modeles').phrases };
const slots = (text) => (text.match(/\{\d+\}/g) || []).sort().join(' ');
const dutch = (more = {}) => setDictionary({
  phrases: {
    patient: 'patiënt', patients: 'patiënten', Grippe: 'Griep', 'Médecin': 'Arts', MyCareNet: 'MyCareNet', '(partiel)': '(gedeeltelijk)',
    '{0} sur {1}': '{0} van {1}', 'Bonjour {0}, à {1}': '{1}: dag {0}', 'sans vaccin {0}': 'zonder vaccin tegen {0}', ou: 'of', Nom: 'Naam', ...more,
  },
  motifs: { 'RDV demain : {0}': 'Afspraak morgen: {0}' },
});
afterEach(() => setDictionary(null));

test('en français, rien ne change', () => {
  assert.equal(isTranslating(), false);
  assert.equal(tr('Médecin'), 'Médecin');
  const props = { children: 'Médecin', __tr: 't' };
  assert.deepEqual(localize('p', props), { children: 'Médecin' });
});

test('une phrase connue se traduit, le reste passe tel quel', () => {
  dutch();
  assert.equal(tr(' Médecin '), ' Arts ');
  assert.equal(tr('médecin'), 'arts', 'première lettre dans l’autre casse');
  assert.equal(tr('Toux depuis 3 jours'), 'Toux depuis 3 jours');
  assert.equal(tr('12 patients'), '12 patiënten');
  assert.equal(tr('Grippe, MyCareNet'), 'Griep, MyCareNet');
  assert.equal(tr('Grippe, toux sèche'), 'Grippe, toux sèche', 'une note du médecin reste entière');
  assert.equal(tr('Grippe (partiel)'), 'Griep (gedeeltelijk)');
  assert.equal(tr('Nom :'), 'Naam:');
  assert.equal(tr('RDV demain : Marie'), 'Afspraak morgen: Marie');
  assert.equal(tr(12), 12);
});

test('une phrase à trous garde le français dans les données', () => {
  dutch();
  const text = tpl(['Bonjour ', ', à ', ''], ['Marie', '10:00'], 'aa');
  assert.equal(text, 'Bonjour Marie, à 10:00');
  assert.equal(tr(text), '10:00: dag Marie');
  const joined = joinPhrases([tpl(['sans vaccin ', ''], ['Grippe'], 'a'), 'Médecin'], ' ou ');
  assert.equal(joined, 'sans vaccin Grippe ou Médecin');
  assert.equal(tr(joined), 'zonder vaccin tegen Griep of Arts');
});

test('un élément garde sa valeur, ses icônes et ses liens', () => {
  dutch();
  assert.deepEqual(localize('option', { children: 'Médecin' }), { children: 'Arts', value: 'Médecin' });
  assert.deepEqual(localize('p', { children: 'Médecin', translate: 'no' }), { children: 'Médecin', translate: 'no' });
  assert.equal(localize('textarea', { children: 'Médecin' }).children, 'Médecin');
  assert.equal(localize('p', { title: 'Médecin' }).title, 'Arts');
  assert.equal(localize(function Card() {}, { title: 'Médecin' }).title, 'Médecin', 'une donnée de composant');
  const icon = { icon: true };
  assert.deepEqual(localize('p', { children: [icon, 3, ' sur ', 'Grippe'], __tr: 'xata' }).children, [icon, 3, ' van ', 'Griep']);
});

test('les textes officiels n’écrasent pas le dictionnaire', () => {
  dutch();
  addPhrases([['Grippe', 'Influenza'], ['Avis', 'Advies'], ['Sans', '']]);
  assert.deepEqual(['Grippe', 'Avis', 'Sans'].map(tr), ['Griep', 'Advies', 'Sans']);
});

test('la compilation prépare les phrases à trous, sans toucher aux autres', () => {
  const known = Object.keys(phrases).find((key) => /^\p{L}[\p{L} ]+ \{0\}$/u.test(key));
  const compile = (code) => transformSync(code, { filename: 'src/x.jsx', babelrc: false, configFile: false, parserOpts: { plugins: ['jsx'] }, plugins: [markPhrases] }).code;
  const start = known.replace('{0}', '');
  assert.match(compile(`const a = \`${start}\${x}\`;`), /_tpl\(\[/);
  assert.match(compile(`const a = <p>${start}{x}</p>;`), /__tr="ta"/);
  assert.doesNotMatch(compile('const a = `zzz${x}`;'), /_tpl/);
});

test('toutes les phrases de l’application ont leur traduction', () => {
  const list = missing().filter(({ kind }) => kind !== 'note');
  assert.deepEqual(list.map(({ file, line, text, languages }) => `${languages} ${file}:${line} ${text}`).slice(0, 20), [], 'à traduire : npm run traductions');
});

test('les valeurs et la mise en page restent dans chaque traduction', () => {
  for (const [language, words] of Object.entries(LANGUAGES)) {
    const wrong = Object.entries({ ...words.phrases, ...words.motifs, ...MODELS[language] }).filter(([french, text]) => slots(french) !== slots(text)
      || !text.trim() || french.split('\n').length !== text.split('\n').length);
    assert.deepEqual(wrong, [], language);
  }
});

test('traduire deux fois ne change plus rien', () => {
  for (const [language, { phrases: words }] of Object.entries(LANGUAGES)) {
    assert.deepEqual(Object.values(words).filter((text) => text in words && words[text] !== text), [], language);
  }
});

test('le néerlandais et l’anglais couvrent les mêmes phrases', () => {
  const keys = (list) => Object.keys(list).sort();
  assert.deepEqual(keys(LANGUAGES.en.phrases), keys(phrases));
  assert.deepEqual(keys(LANGUAGES.en.motifs), keys(motifs));
  assert.deepEqual(keys(MODELS.en), keys(MODELS.nl));
});

test('en anglais, plus aucune ponctuation française', () => {
  const left = Object.values({ ...LANGUAGES.en.phrases, ...LANGUAGES.en.motifs, ...MODELS.en }).filter((text) => /[«»]|\p{L} [:;?!](\s|$)/u.test(text));
  assert.deepEqual(left, []);
});

test('un nom de famille courant n’est pas un mot du dictionnaire', () => {
  const names = ['Blanc', 'Petit', 'Rose', 'Lambert', 'Martin', 'Simon', 'Dubois', 'Leroy', 'Michel', 'Bernard', 'Noël', 'Claes', 'Mercier', 'Charlier', 'Legrand', 'Lejeune', 'Roux', 'Marchal', 'Denis', 'Léonard', 'Gérard', 'Renard',
    'Poncelet', 'Fontaine', 'Collin', 'Moreau', 'Marie', 'Louise', 'Emma', 'Olivia', 'Violette', 'Clémence', 'Victor', 'Pascal', 'Boucher', 'Berger', 'Fleur', 'Aimée', 'Désirée', 'Juste', 'Loup', 'Leloup', 'Lebrun', 'Legros', 'Carlier', 'Maes', 'Mars', 'Avril', 'Hiver'];
  for (const [language, dictionary] of Object.entries(LANGUAGES)) {
    setDictionary(dictionary);
    assert.deepEqual(names.filter((name) => tr(name) !== name), [], language);
  }
});

test('chaque phrase du code est repérée une seule fois', () => {
  const list = collect().map(({ kind, text }) => `${kind}:${text}`);
  assert.equal(new Set(list).size, list.length);
});

test('un titre et son objet se traduisent ensemble, une note qui y ressemble reste entière', () => {
  dutch({ Modifier: 'Wijzigen', 'Antécédents': 'Voorgeschiedenis' });
  assert.equal(tr('Modifier : Antécédents'), 'Wijzigen: Voorgeschiedenis');
  assert.equal(tr('Médecin : toux sèche'), 'Médecin : toux sèche');
});

test('un second dictionnaire garde les phrases déjà composées', () => {
  dutch();
  const text = tpl(['', ' sur ', ''], [3, 9], 'aa');
  addPhrases([['Œil rouge', 'Rood oog']]);
  assert.equal(tr(text), '3 van 9');
  assert.equal(tr('Œil rouge'), 'Rood oog');
});

test('un patient qui s’appelle « Noir » garde son nom, partout', async () => {
  dutch({ Noir: 'Zwart', Page: 'Pagina', Rouge: 'Rood' });
  assert.equal(tr('Noir, Marc'), 'Noir, Marc');
  assert.equal(tr('Noir'), 'Zwart', 'une couleur, tant qu’aucun patient ne porte ce nom');
  const client = keepNames({ entities: { Patient: { filter: async () => [{ name: [{ family: 'Noir', given: ['Page'] }] }] }, Stock: { list: async () => [{ name: 'Rouge' }] } } });
  await client.entities.Patient.filter({});
  await client.entities.Stock.list();
  assert.equal(tr('Noir'), 'Noir');
  assert.equal(tr('Noir, Page'), 'Noir, Page');
  assert.deepEqual(localize('td', { children: ['Page', ' ', 'Noir'] }).children, ['Page', ' ', 'Noir']);
  assert.equal(tr('Rouge'), 'Rood');
});
