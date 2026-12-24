import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { call, DOCTOR, SECRETARY, setUp } from '../support/server.js';

/** L'outil de l'agent, lancé pour de vrai : un dépôt jetable, un faux GitHub, et la vraie fonction serveur. */
const KEY = 'cle-de-l-agent-pour-les-essais-1234567890';
const project = fileURLToPath(new URL('../../', import.meta.url));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fluxmed-retours-'));
const repo = path.join(folder, 'projet');
const remote = path.join(folder, 'github.git');

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.writeFileSync(path.join(repo, file), text);
};
const version = (number) => write('src/data/versions.json', JSON.stringify([{ number, items: [] }]));
const onMain = (file) => { try { return git('--git-dir', remote, 'show', `main:${file}`); } catch { return undefined; } };

const service = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { status, data } = await call('feedback', JSON.parse(Buffer.concat(chunks)));
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
});
await new Promise((done) => { service.listen(0, '127.0.0.1', done); });
after(() => { service.close(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); });

// Sans ces deux variables, les essais lancés par l'outil se croiraient dans celui-ci.
const { NODE_TEST_CONTEXT: _context, NODE_OPTIONS: _options, ...inherited } = process.env;
const env = { ...inherited, FLUXMED_SERVER: `http://127.0.0.1:${service.address().port}`, FEEDBACK_AGENT_KEY: KEY, FLUXMED_APP_ID: 'essai' };
const retours = (...args) => new Promise((done) => {
  execFile(process.execPath, ['scripts/retours.mjs', ...args], { cwd: repo, env, encoding: 'utf8' }, (error, stdout, stderr) => done({ ok: !error, text: stdout + stderr }));
});

execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
for (const [name, value] of [['user.name', 'Essai'], ['user.email', 'essai@test.be'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.hooksPath', 'aucun']]) git('config', name, value);
git('remote', 'add', 'origin', remote);
for (const file of ['scripts/retours.mjs', 'scripts/version.mjs']) write(file, fs.readFileSync(project + file, 'utf8'));
write('.gitignore', 'node_modules\n');
write('package.json', '{ "type": "module", "version": "0.1.0" }');
write('src/pages/Agenda.jsx', 'export default () => <p>Bonjour</p>;\n');
write('src/lib/practice.js', 'export const isMember = () => false;\n');
for (const file of ['tests/unit/a.test.js', 'tests/server/a.test.js']) write(file, "import { test } from 'node:test';\ntest('a', () => {});\n");
for (const file of ['node_modules/eslint/bin/eslint.js', 'node_modules/vite/bin/vite.js', 'tests/e2e/run.js']) write(file, '');
version('0.1');
git('add', '-A');
git('commit', '-qm', 'Départ');
git('push', '-q', 'origin', 'main');
const start = git('rev-parse', 'HEAD');

/** Repart de zéro, avec un retour ouvert et le travail de l'agent déjà enregistré. */
function prepare(files, records = [{}]) {
  git('--git-dir', remote, 'update-ref', 'refs/heads/main', start);
  git('fetch', '-q', '--force', 'origin', 'main:refs/remotes/origin/main');
  git('reset', '-q', '--hard', start);
  write('node_modules/vite/bin/vite.js', '');
  for (const [file, text] of Object.entries(files)) write(file, text);
  version('0.2');
  git('add', '-A');
  git('commit', '-qm', 'Travail');
  const Feedback = records.map((record, i) => ({ id: `r${i + 1}`, author_id: 'u2', author_email: SECRETARY.email, kind: 'probleme', text: 'Texte', status: 'recu', priority: 2, ...record }));
  return setUp({ User: [DOCTOR, SECRETARY], Feedback });
}
const PAGE = { 'src/pages/Agenda.jsx': 'export default () => <p>Bonsoir</p>;\n' };
const RIGHTS = { 'src/lib/practice.js': 'export const isMember = () => true;\n' };

test('un changement d’affichage part, et la personne est prévenue', async () => {
  const { tables } = prepare(PAGE);
  const { ok, text } = await retours('envoyer', 'r1', "C'est corrigé.");
  assert.ok(ok, text);
  assert.match(onMain('src/pages/Agenda.jsx'), /Bonsoir/);
  assert.deepEqual([tables.Feedback[0].status, tables.Feedback[0].fixed_in, tables.Feedback[0].reply], ['fait', '0.2', "C'est corrigé."]);
});

test('un changement sensible attend un accord qui le couvre', async () => {
  const { tables } = prepare({ ...PAGE, ...RIGHTS }, [{}, { status: 'valide', proposal: 'Agrandir le bouton', proposal_id: 'p', files: ['src/lib/money.js'] }]);
  const refused = async (reason, ...args) => {
    const { ok, text } = await retours('envoyer', ...args);
    assert.equal(ok, false);
    assert.match(text, reason);
    assert.match(onMain('src/lib/practice.js'), /false/);
  };
  await refused(/accord de l'administrateur est nécessaire/, 'r1', 'Fait');
  await refused(/doit être celui d'un des retours/, 'r1', 'Fait', '--accord', 'r2');
  await refused(/ne couvre pas :\nsrc\/lib\/practice\.js/, 'r2', 'Fait', '--accord', 'r2');
  await refused(/Pas d'accord donné/, 'r1', 'Fait', '--accord', 'r1');

  assert.ok((await retours('accord', 'r1', 'Ouvrir les dossiers au cabinet.', 'src/lib/practice.js')).ok);
  await refused(/Pas d'accord donné/, 'r1', 'Fait', '--accord', 'r1');
  const { proposal_id } = tables.Feedback[0];
  assert.equal((await call('feedback', { action: 'update', id: 'r1', status: 'valide', proposal_id })).status, 200);
  const { ok, text } = await retours('envoyer', 'r1', 'Fait', '--accord', 'r1');
  assert.ok(ok, text);
  assert.match(onMain('src/lib/practice.js'), /true/);
  assert.equal(tables.Feedback[0].status, 'fait', 'l’accord ne ressert pas');
});

test('l’outil ne s’envoie jamais lui-même, même avec un accord', async () => {
  prepare({ 'scripts/version.mjs': '// vide\n' }, [{ status: 'valide', proposal: 'x', proposal_id: 'p', files: ['scripts/version.mjs'] }]);
  const { ok, text } = await retours('envoyer', 'r1', 'Fait', '--accord', 'r1');
  assert.equal(ok, false);
  assert.match(text, /ne se changent pas d'ici/);
});

test('ce qui arrive pendant les essais ne part pas', async () => {
  prepare(PAGE);
  write('node_modules/vite/bin/vite.js', `
    const { execFileSync } = await import('node:child_process');
    const { writeFileSync } = await import('node:fs');
    writeFileSync('src/lib/practice.js', 'export const isMember = () => true;');
    execFileSync('git', ['commit', '-qam', 'Pendant les essais']);
  `);
  const { ok, text } = await retours('envoyer', 'r1', 'Fait');
  assert.equal(ok, false);
  assert.match(text, /a changé pendant les essais/);
  assert.match(onMain('src/pages/Agenda.jsx'), /Bonjour/);
});

test('un essai qui échoue ou une version oubliée arrête l’envoi', async () => {
  prepare({ ...PAGE, 'tests/unit/b.test.js': "import { test } from 'node:test';\ntest('b', () => { throw new Error('non'); });\n" });
  assert.match((await retours('envoyer', 'r1', 'Fait')).text, /échec, rien n'est envoyé/);
  prepare(PAGE);
  version('0.1');
  git('commit', '-qam', 'Version oubliée');
  assert.match((await retours('envoyer', 'r1', 'Fait')).text, /sans nouvelle version/);
  assert.match(onMain('src/pages/Agenda.jsx'), /Bonjour/);
});
