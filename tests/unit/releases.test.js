import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyEdits, contentsWithEdits, withEdits } from '../../src/components/releases/releases.js';
import { CONTENTS } from '../../src/data/contents.js';
import { addVersion, isVersionMissing, KINDS, nextNumber, packageNumber } from '../../scripts/version.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => JSON.parse(fs.readFileSync(root + path, 'utf8'));
const VERSIONS = read('src/data/versions.json');

test('les versions livrées sont complètes, dans l’ordre, et suivies par package.json', () => {
  const ids = VERSIONS.flatMap((version) => version.items.map((item) => item.id));
  assert.equal(new Set(ids).size, ids.length, 'identifiants uniques');
  for (const { number, date, title, items } of VERSIONS) {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(title && items.length && items.every((item) => KINDS.includes(item.kind) && item.text), number);
  }
  const rank = (number) => number.split('.').reduce((sum, part, i) => sum + Number(part) * 1000 ** (2 - i), 0);
  VERSIONS.slice(1).forEach((version, i) => assert.ok(rank(VERSIONS[i].number) > rank(version.number), version.number));
  assert.equal(read('package.json').version, packageNumber(VERSIONS[0].number));
  assert.equal(read('package-lock.json').version, packageNumber(VERSIONS[0].number));
});

test('la liste des fonctions a des identifiants uniques et des liaisons connues', () => {
  const known = fs.readFileSync(`${root}src/lib/integrationStatus.js`, 'utf8');
  for (const { id, items } of CONTENTS) {
    assert.equal(new Set(items.map((item) => item.id)).size, items.length, id);
    for (const { service } of items) if (service) assert.match(known, new RegExp(`^  ${service}: \\{`, 'm'), service);
  }
});

test('une nouvelle version s’ajoute en tête', () => {
  assert.deepEqual([nextNumber('0.9'), nextNumber('0.9', true), nextNumber('0.9.1', true), nextNumber('0.9.1')], ['0.10', '0.9.1', '0.9.2', '0.10']);
  const [first, second] = addVersion(VERSIONS, { title: 'Essai', lines: ['nouveau: Une fonction', 'corrige : Une erreur : réparée'], date: '2027-01-02' });
  assert.equal(second, VERSIONS[0]);
  assert.deepEqual(first.items.map((item) => [item.kind, item.text]), [['nouveau', 'Une fonction'], ['corrige', 'Une erreur : réparée']]);
  assert.throws(() => addVersion(VERSIONS, { title: 'Essai', lines: ['sans sorte'] }));
  assert.throws(() => addVersion(VERSIONS, { title: '', lines: ['nouveau: x'] }));
});

test('l’application ne part pas sans nouvelle version', () => {
  const [now, before] = [[{ number: '0.10' }], [{ number: '0.9' }]];
  assert.equal(isVersionMissing(['src/pages/Agenda.jsx'], before, before), true);
  assert.equal(isVersionMissing(['base44/entities/Patient.jsonc'], before, before), true);
  assert.equal(isVersionMissing(['src/pages/Agenda.jsx'], before, now), false);
  assert.equal(isVersionMissing(['README.md', 'tests/unit/a.test.js'], before, before), false);
});

test('les corrections de l’administrateur ne cachent jamais ce qu’apporte la version suivante', () => {
  const lines = [{ id: 'a', text: 'Ancien' }, { id: 'b', text: 'Autre' }];
  const edits = [
    { id: '1', place: 'contenu:x', target: 'a', text: 'Premier essai' },
    { id: '2', place: 'contenu:x', target: 'a', text: 'Corrigé' },
    { id: '3', place: 'contenu:x', target: 'b', hidden: true },
    { id: '4', place: 'contenu:x', text: 'Ajouté' },
    { id: '5', place: 'contenu:y', target: 'a', text: 'Ailleurs' },
  ];
  const shown = applyEdits('contenu:x', [...lines, { id: 'c', text: 'Nouvelle fonction' }], edits);
  assert.deepEqual(shown.map((line) => [line.text, line.isHidden === true]), [['Corrigé', false], ['Autre', true], ['Nouvelle fonction', false], ['Ajouté', false]]);
  assert.equal(shown[0].editId, '2');
  assert.equal(contentsWithEdits([{ id: 'y', items: lines }], edits)[0].items[0].text, 'Ailleurs');
});

test('cacher le titre cache la version', () => {
  const [version] = withEdits([{ number: '0.9', title: 'Titre', items: [] }], [{ id: '1', place: 'titre:0.9', target: 'titre', hidden: true }]);
  assert.equal(version.isHidden, true);
});
