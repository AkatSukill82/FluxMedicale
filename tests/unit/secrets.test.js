import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { contentPolicy } from '../../scripts/csp.mjs';
import { findKeys } from '../support/keys.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, maxBuffer: 5e7 })
  .toString().split('\0').filter((name) => name && !/\.(png|jpe?g|ico|woff2?|ttf|exe|zip|pdf|docx|xlsx|gz)$/i.test(name));
const read = (name) => { try { return statSync(root + name).size < 6e6 ? readFileSync(root + name, 'utf8') : ''; } catch { return ''; } };

test('aucune clé, aucun mot de passe et aucun jeton dans le projet', () => {
  assert.ok(files.length > 300, `${files.length} fichiers lus`);
  // Le nom du fichier suffit pour la retrouver : la clé elle-même n'est jamais affichée.
  assert.deepEqual(files.flatMap((name) => findKeys(read(name)).map((kind) => `${name} : ${kind}`)), []);
});

test('le détecteur reconnaît les clés courantes', () => {
  const samples = {
    'clé privée': `-----BEGIN ${''}PRIVATE KEY-----`, Google: `AIza${'x'.repeat(35)}`, Stripe: `sk_${'live'}_${'a1'.repeat(14)}`,
    Anthropic: `sk-ant-${'a'.repeat(30)}`, GitHub: `ghp_${'a1'.repeat(20)}`, Base44: `b44k_${'a1'.repeat(10)}`,
    'jeton de session': `eyJ${'a'.repeat(20)}.eyJ${'b'.repeat(20)}.${'c'.repeat(20)}`, 'mot de passe écrit dans le code': `apiKey = '${'Ab3'.repeat(8)}'`,
  };
  for (const [kind, text] of Object.entries(samples)) assert.deepEqual(findKeys(`const x = ${text};`), [kind]);
  assert.deepEqual(findKeys("secrets.get('MFA_ENCRYPTION_KEY'); const token = readToken(); password: 'motdepasse'"), []);
});

test('un fichier de réglages privé ne peut pas être envoyé sur GitHub', () => {
  const ignored = (name) => { try { execFileSync('git', ['check-ignore', '-q', '--no-index', name], { cwd: root }); return true; } catch { return false; } };
  for (const name of ['.env', '.env.local', '.env.retours', 'cle.pem', 'eid.p12', 'cabinet.pfx', 'serveur.key', 'base44/.app.jsonc']) assert.ok(ignored(name), name);
  assert.deepEqual(files.filter((name) => /(^|\/)\.env|\.(pem|p12|pfx|key|jks|keystore)$/i.test(name)), []);
});

test('les clés ne sont lues que par les fonctions du serveur', () => {
  const inApp = files.filter((name) => name.startsWith('src/') && /base44:runtime|secrets\.get\(|Deno\.env/.test(read(name)));
  assert.deepEqual(inApp, []);
  const typed = files.filter((name) => name.startsWith('base44/') && /secrets\.get\([^)]*\)\s*(\|\||\?\?)\s*['"`]\w/.test(read(name)));
  assert.deepEqual(typed, [], 'une clé absente ne se remplace pas par une valeur écrite dans le code');
});

test('la page n’accepte que ses propres scripts et ne parle qu’à Base44', () => {
  const rules = Object.fromEntries(contentPolicy('https://exemple.test/api').split('; ').map((rule) => { const [name, ...sources] = rule.split(' '); return [name, sources]; }));
  assert.deepEqual(rules['script-src'], ["'self'"]);
  assert.deepEqual(rules['connect-src'].filter((source) => /^(http|ws)/.test(source)), ['https://base44.app', 'https://exemple.test', 'wss://base44.app', 'wss://exemple.test', 'http://127.0.0.1:21964']);
  assert.deepEqual([rules['base-uri'], rules['form-action']], [["'self'"], ["'self'"]]);
});
