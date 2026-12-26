import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkFile, fileRefusal, LETTERS, LOGOS, PAPERS, PICTURES } from '../../src/lib/fileCheck.js';

const make = (name, start, { type = '', size } = {}) => new File([Uint8Array.from(start, (char) => char.charCodeAt(0)), ...(size ? [new Uint8Array(size)] : [])], name, { type });
const PDF = '%PDF-1.7\n';
const JPG = '\xFF\xD8\xFF\xE0';

test('un vrai document passe, quelle que soit la casse de son nom', async () => {
  for (const [file, types] of [
    [make('radio.PDF', PDF), PAPERS], [make('photo.jpg', JPG), PICTURES], [make('photo.heic', '\0\0\0\x18ftypheic'), PICTURES],
    [make('capture.png', JPG), PAPERS], [make('lettre.docx', 'PK\x03\x04'), LETTERS], [make('ancien.doc', '{\\rtf1'), LETTERS], [make('logo.png', '\x89PNG\r\n'), LOGOS],
  ]) assert.equal(await fileRefusal(file, { types }), null, file.name);
  // Fichiers fabriqués ou repris par l'app
  for (const file of [make('note.txt', 'Texte'), make('dossier.xml', '<?xml'), make('dictee.webm', '\x1A\x45\xDF\xA3'), make('dictee.mp4', '\0\0\0\x1Cftypiso5'), make('irm.dcm', `${'\0'.repeat(128)}DICM`)]) {
    assert.equal(await fileRefusal(file), null, file.name);
  }
});

test('une page web ou un programme ne passe pas, même renommé', async () => {
  const page = '<!doctype html><script>alert(1)</script>';
  for (const file of [make('page.html', page), make('dessin.svg', '<svg onload="x()">'), make('outil.exe', 'MZ'), make('sans-terminaison', PDF), make('radio.pdf.js', PDF), make('radio.pdf', PDF, { type: 'text/html' })]) {
    assert.match(await fileRefusal(file), /n'est pas accepté/, file.name);
  }
  for (const file of [make('radio.pdf', page), make('photo.png', 'MZ\x90'), make('lettre.docx', page), make('note.txt', 'MZ\0\0')]) {
    assert.match(await fileRefusal(file), /abîmé/, file.name);
  }
});

test('un fichier vide ou trop lourd ne passe pas', async () => {
  assert.equal(await fileRefusal(make('vide.pdf', '')), 'Ce fichier est vide.');
  assert.equal(await fileRefusal(make('gros.pdf', PDF, { size: 10 * 1024 * 1024 })), 'Le fichier dépasse 10 Mo.');
  await assert.rejects(checkFile(make('logo.jpg', JPG, { size: 1024 * 1024 }), { types: LOGOS, maxMb: 1 }), /dépasse 1 Mo/);
});

test('aucun écran ne dépose un fichier sans passer par ce contrôle', () => {
  const root = new URL('../../', import.meta.url);
  const direct = execFileSync('git', ['grep', '-lE', 'Core\\.Upload(Private)?File\\(', '--', 'src'], { cwd: root }).toString().trim().split('\n');
  assert.deepEqual(direct, ['src/lib/privateFiles.js']);
  const door = readFileSync(new URL('src/lib/privateFiles.js', root), 'utf8');
  for (const [, body] of door.matchAll(/async function upload\w+\(file\) \{([\s\S]*?)\n\}/g)) assert.match(body, /^\s*await checkFile\(/);
});
