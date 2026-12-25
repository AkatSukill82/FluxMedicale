import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Compile l'application pour les essais, puis les lance. `npm run test:e2e -- lab agenda` : seulement ceux-là ; `--build` : sans essai ; `--demo` : à essayer à la main. */
/** Un autre dossier, pour lancer les essais de deux copies de travail en même temps. */
const isDemo = process.argv.includes('--demo');
const BUILD = process.env.E2E_BUILD || `node_modules/.cache/fluxmed-${isDemo ? 'demo' : 'e2e'}`;
const root = fileURLToPath(new URL('../../', import.meta.url));
const run = (args, env) => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } }).status;

const build = run(
  ['node_modules/vite/bin/vite.js', 'build', '--outDir', BUILD, '--emptyOutDir', '--minify', 'false', '--logLevel', 'error'],
  { VITE_BASE44_APP_ID: 'test', ...(isDemo && { VITE_BASE44_BACKEND_URL: 'http://localhost:5290' }) },
);
if (build || process.argv.includes('--build')) process.exit(build);
if (isDemo) process.exit(run(['tests/e2e/server.js', '5290'], { DIST: BUILD }));

const wanted = process.argv.slice(2);
const files = readdirSync(new URL('.', import.meta.url))
  .filter((name) => name.endsWith('.test.js') && (!wanted.length || wanted.some((word) => name.startsWith(word))));
// Deux navigateurs à la fois : au-delà, un ordinateur modeste sature.
process.exit(run(['--test', '--test-concurrency=2', ...files.map((name) => `tests/e2e/${name}`)]));
