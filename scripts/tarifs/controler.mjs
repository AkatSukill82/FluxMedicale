/**
 * Compare src/data/tarifs/officiel.js aux circulaires tarifaires (PDF) de l'INAMI : une autre
 * source que les tables dont le fichier est tiré, sauf pour 2027.
 *
 *   node scripts/tarifs/controler.mjs <dossier de travail>
 *
 * Pour chaque code et chaque date, les montants du PDF et ceux du fichier doivent être les mêmes,
 * dans les deux sens : rien d'oublié, rien en trop.
 */
import { circular } from './sources.mjs';
import { SOURCES, TARIFFS } from '../../src/data/tarifs/officiel.js';

const dir = process.argv[2];
if (!dir) throw new Error('Indiquez le dossier de travail.');

const CIRCULARS = [
  ['2025-01-01', 'tarif_medecins_partie01_20250101corr.pdf'],
  ['2025-02-15', 'tarif_medecins_partie01_20250215corr.pdf'],
  ['2025-01-01', 'tarif_medecins_partie07_20250101.pdf'],
  ['2025-01-01', 'tarif_medecins_partie11_20250101.pdf'],
  ['2026-01-01', 'tarif_medecins_partie01_20260101.pdf'],
  ['2026-09-01', 'tarif_medecins_partie01_20260901.pdf'],
  ['2026-01-01', 'tarif_medecins_partie07_20260101_corr.pdf'],
  ['2026-01-01', 'tarif_medecins_partie11_20260101_corr3.pdf'],
  ['2026-09-01', 'tarif_medecins_partie11_20260901.pdf'],
  ['2027-01-01', 'tarif_medecins_partie07_20270101.pdf'],
  ['2027-01-01', 'tarif_medecins_partie11_20270101.pdf'],
];
/** Publiés mais laissés de côté : supplément de permanence dont les conditions ne sont pas remplies. */
const IGNORED = new Set(['101113 485/0/0', '101113 472/0/0']);

const errors = [];
const fail = (message) => errors.push(message);

for (const [code, { fr, nl, periods }] of Object.entries(TARIFFS)) {
  if (!fr || !nl) fail(`${code} : libellé manquant`);
  let previous = '';
  for (const [from, to, source, variants] of periods) {
    if (from <= previous || to < from) fail(`${code} : périodes qui se chevauchent (${from})`);
    previous = to;
    if (!SOURCES[source]) fail(`${code} : source inconnue`);
    for (const [name, [fee, bim, std]] of Object.entries(variants)) {
      if (![fee, bim].every(Number.isInteger) || !(std === null || Number.isInteger(std))) fail(`${code} ${name} : montant illisible`);
      if (bim > fee || std > fee || bim < std) fail(`${code} ${name} ${from} : parts incohérentes`);
    }
  }
}

const show = (amounts) => amounts.map((a) => a ?? '-').join('/');
let checked = 0;
const seen = new Set();
for (const [date, name] of CIRCULARS) {
  const published = new Map();
  for (const { code, amounts } of await circular(dir, name)) {
    if (!TARIFFS[code]) continue;
    const triple = show(amounts.length === 2 ? [...amounts, null] : amounts.slice(0, 3));
    if (IGNORED.has(`${code} ${triple}`)) continue;
    if (!published.has(code)) published.set(code, new Set());
    published.get(code).add(triple);
  }
  for (const [code, triples] of published) {
    const period = TARIFFS[code].periods.find(([from, to]) => from <= date && date <= to);
    const ours = new Set(Object.values(period?.[3] || {}).map(show));
    for (const triple of triples) if (!ours.has(triple)) fail(`${name} : ${code} ${triple} absent du fichier`);
    for (const triple of ours) if (!triples.has(triple)) fail(`${name} : ${code} ${triple} absent du PDF`);
    checked += triples.size;
    seen.add(code);
  }
  console.log(`${name} : ${published.size} codes`);
}

console.log(`${checked} tarifs comparés, ${seen.size} codes sur ${Object.keys(TARIFFS).length}.`);
const unseen = Object.keys(TARIFFS).filter((code) => !seen.has(code));
if (unseen.length) console.log(`Seulement dans les tables NomenSoft : ${unseen.join(', ')}`);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; } else console.log('Aucune différence.');
