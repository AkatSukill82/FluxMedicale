/**
 * Numéro de version et nouveautés, dans `src/data/versions.json` et `package.json`.
 *
 *   npm run release -- "Titre" "nouveau: …" "mieux: …" "corrige: …"   nouvelle version (0.9 devient 0.10)
 *   npm run release -- --petite "Titre" "corrige: …"                   petite correction (0.9 devient 0.9.1)
 *   npm run release:check                                             la version suit-elle les changements ?
 *
 * `--check` sert aussi à `.githooks/pre-push`, qui refuse d'envoyer l'application sans nouvelle version.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const VERSIONS = 'src/data/versions.json';
export const KINDS = ['nouveau', 'mieux', 'corrige'];

/** Ce que voit l'utilisateur. Le reste (essais, scripts, notes) ne demande pas de version. */
const APP = /^(src|base44|public)\/|^index\.html$/;

export const nextNumber = (current, isSmall) => {
  const [major, minor, patch = 0] = current.split('.').map(Number);
  return isSmall ? `${major}.${minor}.${patch + 1}` : `${major}.${minor + 1}`;
};

/** « 0.9 » s'écrit « 0.9.0 » dans package.json. */
export const packageNumber = (number) => (number.split('.').length === 2 ? `${number}.0` : number);

/** Ajoute une version en tête de liste. */
export function addVersion(versions, { title, lines, isSmall = false, date }) {
  const items = lines.map((line) => {
    const [, kind, text] = /^(\w+)\s*:\s*(.+)$/s.exec(line) || [];
    if (!KINDS.includes(kind)) throw new Error(`Commencez chaque ligne par ${KINDS.join(', ')} : « ${line} »`);
    return { kind, text: text.trim() };
  });
  if (!title?.trim() || !items.length) throw new Error('Il faut un titre et au moins une ligne.');
  const number = nextNumber(versions[0].number, isSmall);
  return [{ number, date, title: title.trim(), items: items.map((item, i) => ({ id: `${number}-${i + 1}`, ...item })) }, ...versions];
}

/** `changed` : fichiers modifiés depuis `before`, la liste des versions déjà envoyées. */
export const isVersionMissing = (changed, before, now) =>
  changed.some((file) => APP.test(file) && file !== VERSIONS && !file.startsWith('src/data/sam/')) && before[0]?.number === now[0].number;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function check(from = 'origin/main', to = 'HEAD') {
  let before = [];
  try {
    before = JSON.parse(git('show', `${from}:${VERSIONS}`));
  } catch { /* première version suivie */ }
  const now = JSON.parse(git('show', `${to}:${VERSIONS}`));
  if (isVersionMissing(git('diff', '--name-only', from, to).split('\n'), before, now)) {
    console.error('L\'application a changé sans nouvelle version. Lancez : npm run release -- "Titre" "nouveau: …"');
    process.exit(1);
  }
  console.log(`Version ${now[0].number}`);
}

function release(args) {
  const isSmall = args.includes('--petite');
  const [title, ...lines] = args.filter((arg) => arg !== '--petite');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());
  const versions = addVersion(JSON.parse(fs.readFileSync(root + VERSIONS, 'utf8')), { title, lines, isSmall, date });
  const [{ number }] = versions;
  // Une nouveauté par ligne : le fichier reste facile à relire.
  const text = JSON.stringify(versions, null, 2).replace(/\{\n\s+"id": (.+),\n\s+"kind": (.+),\n\s+"text": (.+)\n\s+\}/g, '{ "id": $1, "kind": $2, "text": $3 }');
  fs.writeFileSync(root + VERSIONS, `${text}\n`);
  for (const [file, count] of [['package.json', 1], ['package-lock.json', 2]]) {
    let left = count;
    const content = fs.readFileSync(root + file, 'utf8')
      .replace(/^(\s{2,6}"version": )"[^"]+"/gm, (line, start) => (left-- > 0 ? `${start}"${packageNumber(number)}"` : line));
    fs.writeFileSync(root + file, content);
  }
  console.log(`Version ${number} : ${title}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [first, ...rest] = process.argv.slice(2);
  try {
    if (first === '--check') check(...rest);
    else release([first, ...rest].filter((arg) => arg !== undefined));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
