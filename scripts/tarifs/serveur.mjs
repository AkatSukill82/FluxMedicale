/**
 * Écrit base44/shared/officialRatesData.ts : les montants de src/data/tarifs/, sans les libellés, pour que le
 * serveur contrôle le prix d'une attestation. Il ne peut pas importer src/.
 *
 *   node scripts/tarifs/serveur.mjs
 *
 * generer.mjs le lance tout seul ; tests/unit/officialRates.test.js échoue si les deux ne concordent plus.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as general from '../../src/data/tarifs/officiel.js';
import * as specialist from '../../src/data/tarifs/specialistes.js';

const OUT = new URL('../../base44/shared/officialRatesData.ts', import.meta.url);

const show = (amount) => amount ?? 'x';
/** Honoraire, part BIM, part sans BIM. Une part égale à celle d'avant ne se répète pas. */
const amountsText = ([fee, bim, std]) => [fee, ...(bim === fee && std === bim ? [] : [show(bim)]), ...(std === bim ? [] : [show(std)])].join('/');

export function serverRates() {
  const lists = [
    Object.entries(general.TARIFFS).map(([code, { periods }]) => [code, periods]),
    Object.entries(specialist.TARIFFS).map(([code, row]) => [code, row[4]]),
  ];
  const periods = lists.flat().flatMap(([, list]) => list);
  const ranges = [...new Set(periods.map(([from, to]) => `${from} ${to}`))].sort();
  const names = [...new Set(periods.flatMap(([, , , variants]) => Object.keys(variants)))].sort();
  const letter = (name) => String.fromCharCode(97 + names.indexOf(name));
  const rows = (list) => list.map(([code, own]) => `${code} ${own.map(([from, to, , variants]) => (
    ranges.indexOf(`${from} ${to}`) + Object.entries(variants).map(([name, amounts]) => letter(name) + amountsText(amounts)).join('')
  )).join(' ')}`).join('\n');
  return `/**
 * Tarifs officiels de l'INAMI, pour le contrôle des prix par le serveur. Montants en centimes.
 *
 * Fichier généré par scripts/tarifs/serveur.mjs depuis src/data/tarifs/ : ne pas le modifier à la main.
 *
 * Une ligne : le code, puis ses périodes. Une période : le numéro de ses dates dans RANGES, puis, pour chaque
 * situation du patient, sa lettre dans SITUATIONS et ses montants : honoraire/part BIM/part sans BIM. Une part
 * absente est égale à celle d'avant ; « x » : l'INAMI ne publie pas ce cas.
 */
/** Jour où la liste a été relevée. Un tarif plus récent peut exister dans la base. */
export const READ_ON = '${general.READ_ON}';
export const RANGES = [
${ranges.map((range) => `  '${range}',`).join('\n')}
];
export const SITUATIONS = '${names.join(' ')}'.split(' ');

/** Codes du médecin généraliste. */
export const GENERAL = \`
${rows(lists[0])}
\`;

/** Codes des autres médecins. */
export const SPECIALIST = \`
${rows(lists[1])}
\`;
`;
}

export const writeServerRates = () => writeFileSync(OUT, serverRates());

if (process.argv[1] === fileURLToPath(import.meta.url)) writeServerRates();
