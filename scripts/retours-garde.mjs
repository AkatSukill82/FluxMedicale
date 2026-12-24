/**
 * Garde-fou de l'agent des retours, lancé par Claude Code avant chacun de ses outils
 * (voir `hooks` dans `.claude/agents/retours.md`). Code 2 : l'action est refusée.
 *
 * L'agent lit des textes écrits par n'importe quel utilisateur. Il n'a donc que les commandes
 * de son travail, et ne touche ni à ses propres règles, ni à la clé, ni au reste de l'ordinateur.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const COMMANDS = [
  /^npm run retours( -- (liste|priorite|accord|controle|envoyer)( .*)?)?$/,
  /^npm run release -- .+$/,
  /^npm (test|run (lint|build|test:e2e))$/,
  /^npm run (test:e2e|capture) -- [^-].*$/,
  /^node --test( tests\/(unit|server|e2e)\/[\w.-]+\.js)+$/,
  /^git (status|log|show|diff|add|commit|restore)( .*)?$/,
  /^git fetch origin main$/,
  /^git pull --ff-only origin main$/,
];
const OPTIONS = /(^|\s)(--output|--ext-diff|--textconv|--no-index|--amend|--no-verify|--exec)\b|(^|\s)-n(\s|$)/;
const PRIVATE = /(^|\/)\.env|(^|\/)\.git(\/|$)/i;
const RULES = /(^|\/)(\.[^/]+|CLAUDE[^/]*\.md|AGENTS\.md|node_modules)(\/|$)|^scripts\/|^\w+\.config\.\w+$/i;

/** Remplace les textes entre guillemets. Un « $ » ou un accent grave y lancerait encore une commande. */
const withoutQuotes = (command) => command.replace(/"[^"$`\\]*"|'[^']*'/g, 'x');

/** Raison du refus, ou `undefined` si l'action est permise. */
export function refusal({ tool_name: tool, tool_input: input = {} }) {
  if (tool === 'Bash') {
    const command = withoutQuotes(String(input.command || '').trim());
    if (/[;&|<>$`\\\n\r(){}"'*?~]/.test(command)) return 'Une seule commande à la fois, sans enchaînement ni redirection.';
    if (!COMMANDS.some((pattern) => pattern.test(command)) || OPTIONS.test(command)) return "Cette commande n'est pas prévue pour l'agent des retours. L'envoi passe par : npm run retours -- envoyer";
    return undefined;
  }
  if (PRIVATE.test(String(input.glob || ''))) return 'Fichier privé.';
  const given = input.file_path ?? input.notebook_path ?? input.path;
  if (!given) return ['Edit', 'Write', 'NotebookEdit'].includes(tool) ? 'Fichier absent.' : undefined;
  const relative = path.relative(root, path.resolve(root, String(given))).replaceAll('\\', '/');
  if (relative.startsWith('..') || path.isAbsolute(relative)) return 'Hors du projet.';
  if (PRIVATE.test(relative)) return 'Fichier privé.';
  if (!['Read', 'Grep', 'Glob'].includes(tool) && RULES.test(relative)) return "L'agent ne change pas ses propres règles.";
  return undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  let reason;
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    reason = refusal(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    reason = 'Demande illisible.';
  }
  if (reason) {
    console.error(reason);
    process.exitCode = 2;
  }
}
