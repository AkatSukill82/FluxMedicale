/**
 * Écrit src/data/tarifs/officiel.js à partir des documents de l'INAMI (voir sources.mjs).
 *
 *   node scripts/tarifs/generer.mjs <dossier de travail> [AAAA-MM-JJ du relevé]
 *
 * À relancer, avec un dossier vide, à chaque publication de tarifs : au moins début janvier,
 * quand l'INAMI publie les consultations de la nouvelle année. Puis lancer controler.mjs.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cents, circular, nomensoft } from './sources.mjs';

const [dir, readOn = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
if (!dir) throw new Error('Indiquez le dossier de travail.');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/data/tarifs/officiel.js');

/** Les factures plus anciennes ne sont plus à faire : le délai de facturation est de deux ans. */
const SINCE = '2025-01-01';
/** Circulaires publiées avant que les tables soient à jour. */
const CIRCULARS = [
  { from: '2027-01-01', name: 'tarif_medecins_partie07_20270101.pdf' },
  { from: '2027-01-01', name: 'tarif_medecins_partie11_20270101.pdf' },
];

/** Médecin (3011), titulaire du diplôme (3003) et médecin généraliste, dans la table des qualifications. */
const GP = new Set(['3003', '3011', '3049', '3050', '3135', '3150', '3162', '3250', '3350']);
/** Réservés par la table à d'autres médecins, mais assez souvent cherchés pour en donner le bon prix. */
const EXTRA = ['475075', '471251', '471273', '350055', '353194', '353231', '149612', '149634', '149656', '400374', '109012'];
/** Payés sans que le médecin les atteste, propres à l'hôpital, ou calculés selon une autre prestation. */
const EXCLUDED = /^(P1_GEN_TRANSP|P1_REIS|P1_WEEFSELS|P2_DIALYSE|P2_DAGHOP|25§3|26§1|26§1ter)$/;

/** Groupes tarifaires de l'INAMI (fee_code_grp) → situation du patient. */
const SITUATIONS = {
  CAT001: 'base',
  CAT003: 'dmg',
  CAT004: 'jeuneDmg',
  CAT010: 'trajet',
  CAT014: 'sansDmg',
  CAT015: 'fragileDmg',
  CAT019: 'enfantDmg',
  CAT020: 'enfant',
  CAT021: 'dixAns',
  CAT022: 'adulte',
  CAT023: 'adulte',
  CAT065: 'moins7',
  CAT070: 'palliatif',
  CAT940: 'base',
};
const COLUMN = { '01': 'fee', '02': 'both', '03': 'bim', '04': 'std', '05': 'ownBoth', 13: 'ownBim', 14: 'ownStd' };

const iso = (date) => date.split('-').reverse().join('-');
const table = await nomensoft(dir);

const qualified = new Set(table('NOMEN_ATTRIB_CODE_LIM', (v) => v[1] === '3' && v[3] === '30000' && GP.has(v[4]) && v[7] === '31-12-2999')
  .map((row) => row.nomen_code));
const summary = new Map(table('NOMEN_SUMMARY_LIM', (v) => (qualified.has(v[0]) || EXTRA.includes(v[0])))
  .filter((row) => row.ambhos_pat_cat !== '2' && iso(row.dend) >= SINCE && !EXCLUDED.test(row.nomen_sub_art)
    && !/capitation/i.test(row.nomen_desc_fr))
  .map((row) => [row.nomen_code, row]));
const feeCodes = new Map(table('NOMEN_FEECODES_EXT', () => true).map((row) => [row.fee_code, row]));

// --- Montants des tables, par code et par période ---
const periods = new Map();
for (const row of table('NOMEN_CODE_FEE_LIM_HIST', (v) => summary.has(v[0]) && iso(v[2]) >= SINCE)) {
  const { fee_code_cat: cat, fee_code_grp: grp } = feeCodes.get(row.fee_code);
  const situation = SITUATIONS[grp];
  const column = COLUMN[cat];
  // Le tarif de référence (2) n'est pas un honoraire à attester.
  if (!situation || !column || row.fee_code === '2') continue;
  const key = `${row.nomen_code}|${iso(row.dbegin_fee)}|${iso(row.dend_fee)}`;
  if (!periods.has(key)) periods.set(key, {});
  const variants = periods.get(key);
  variants[situation] ??= {};
  if (column in variants[situation]) throw new Error(`Deux montants pour ${key} ${situation} ${column}`);
  variants[situation][column] = cents(row.fee.replace('.', ','));
}

/** [honoraire, mutuelle BIM, mutuelle sans BIM] ; la part du patient publiée doit être la différence. */
const amountsOf = (code, { fee, both, bim = both, std = both, ownBoth, ownBim = ownBoth, ownStd = ownBoth }) => {
  if (fee === undefined || (bim === undefined && std === undefined)) return null;
  for (const [share, own] of [[bim, ownBim], [std, ownStd]]) {
    if (share !== undefined && own !== undefined && fee - share !== own) {
      throw new Error(`${code} : ${fee} - ${share} n'est pas ${own}`);
    }
  }
  return [fee, bim ?? null, std ?? null];
};

const byCode = new Map([...summary.keys()].map((code) => [code, []]));
for (const [key, raw] of periods) {
  const [code, from, to] = key.split('|');
  const variants = Object.fromEntries(Object.entries(raw)
    .map(([situation, columns]) => [situation, amountsOf(code, columns)]).filter(([, amounts]) => amounts));
  // Pas de tarif « sans DMG » (New Deal) : c'est le tarif de base, que l'INAMI nomme ainsi depuis novembre 2026.
  if (variants.dmg && !variants.base) { variants.base = variants.dmg; delete variants.dmg; }
  if (Object.keys(variants).length) byCode.get(code).push({ from, to, source: 0, variants });
}

// --- Jusqu'à quand les tables font-elles foi ? L'année où la plupart des tarifs ont une nouvelle période. ---
const starts = {};
for (const [, list] of byCode) for (const year of new Set(list.map((p) => p.from.slice(0, 4)))) starts[year] = (starts[year] || 0) + 1;
const knownYear = Object.keys(starts).filter((year) => starts[year] > byCode.size / 2).sort().at(-1);

for (const [index, { from, name }] of CIRCULARS.entries()) {
  if (from.slice(0, 4) <= knownYear) continue; // les tables ont rattrapé la circulaire
  const seen = new Set();
  for (const row of await circular(dir, name)) {
    const list = byCode.get(row.code);
    if (!list?.length) continue;
    const situation = /moins de 7 ans/i.test(row.section) ? 'moins7' : 'base';
    const known = list.findLast((p) => p.source === 0).variants;
    // Second tableau d'un même code : seulement celui des moins de 7 ans, s'il existe pour ce code.
    const target = seen.has(row.code) ? 'moins7' : situation;
    if (!(target in known)) throw new Error(`${name} p. ${row.page} : tarif inattendu pour ${row.code}`);
    seen.add(row.code);
    let period = list.find((p) => p.from === from);
    if (!period) { period = { from, to: `${from.slice(0, 4)}-12-31`, source: index + 1, variants: {} }; list.push(period); }
    if (period.variants[target]) throw new Error(`${name} : ${row.code} en double`);
    period.variants[target] = row.amounts.slice(0, 3);
  }
}

// --- Écriture ---
const label = (text) => text.replace(/^[*°^\s]+/, '').replace(/\s*#\(.*$/, '').replace(/\s+/g, ' ').trim();
const category = ({ nomen_sub_art: art, nomen_desc_fr: text }) => {
  if (/^(Visite|Majoration d.une visite)/i.test(text)) return 'VISITE';
  if (/^(2B|2A|37§)/.test(art) || /consultation/i.test(text.slice(0, 60))) return 'CONSULTATION';
  return /^(3|11|20)/.test(art) ? 'TECHNIQUE' : 'AUTRE';
};
const show = (variants) => `{ ${Object.entries(variants).map(([key, amounts]) => `${key}: [${amounts.map((a) => a ?? 'null').join(', ')}]`).join(', ')} }`;

const entries = [];
for (const [code, list] of [...byCode].sort()) {
  list.sort((a, b) => a.from.localeCompare(b.from));
  const merged = [];
  for (const period of list) {
    const last = merged.at(-1);
    if (last && last.source === period.source && show(last.variants) === show(period.variants)) last.to = period.to;
    else merged.push({ ...period });
  }
  const row = summary.get(code);
  // Un code à zéro depuis toujours ne se porte pas en compte.
  if (!merged.some((p) => Object.values(p.variants).some(([fee]) => fee > 0))) continue;
  for (const p of merged) if (p.to === '2999-12-31') p.to = `${knownYear}-12-31`;
  const suffix = row.nomen_sub_art === 'P1_NEWDEAL' ? ' (New Deal)' : '';
  entries.push(`  ${code}: {
    fr: ${JSON.stringify(label(row.nomen_desc_fr) + suffix)},
    nl: ${JSON.stringify(label(row.nomen_desc_nl) + suffix)},
    category: '${category(row)}',
    periods: [
${merged.map((p) => `      ['${p.from}', '${p.to}', ${p.source}, ${show(p.variants)}],`).join('\n')}
    ],
  },`);
}

writeFileSync(OUT, `/**
 * Tarifs officiels de l'INAMI pour les codes qu'un médecin généraliste peut attester.
 *
 * Fichier généré par scripts/tarifs/generer.mjs : ne pas le modifier à la main.
 *
 * Montants en centimes. Une période : [début, fin, source, tarifs]. Un tarif, selon la situation
 * du patient : [honoraire, part de la mutuelle avec régime préférentiel (BIM), sans ce régime].
 * La part du patient est la différence. \`null\` : l'INAMI ne publie pas ce cas.
 *
 * Situations : base ; dmg (dans le cadre du DMG) ; jeuneDmg (moins de 25 ans avec DMG) ; trajet
 * (trajet de soins) ; moins7 (moins de 7 ans) ; palliatif (AR du 16/02/2009). Visites : enfant et
 * enfantDmg (moins de 10 ans, sans et avec DMG) ; dixAns (10 à 24 ans avec DMG) ; sansDmg (10 à
 * 74 ans sans DMG) ; adulte (25 à 74 ans avec DMG, ou 75 ans et malade chronique sans DMG) ;
 * fragileDmg (75 ans ou malade chronique, avec DMG).
 */
export const SOURCES = [
  { title: 'INAMI, tables de référence NomenSoft', url: 'https://www.inami.fgov.be/fr/nomenclature/tableaux-de-reference' },
${CIRCULARS.map(({ from, name }) => `  { title: 'INAMI, tarifs des médecins au ${iso(from).replace(/-/g, '/')}', url: 'https://www.inami.fgov.be/SiteCollectionDocuments/${name}' },`).join('\n')}
];

/** Jour où les documents ont été relevés sur le site de l'INAMI. */
export const READ_ON = '${readOn}';

/** Dernier jour où tous les tarifs sont connus. Un code qui s'arrête avant n'existe plus. */
export const VALID_UNTIL = '${knownYear}-12-31';

export const TARIFFS = {
${entries.join('\n')}
};
`);

console.log(`${entries.length} codes, ${byCode.size - entries.length} écartés (aucun montant). Tables valables jusque fin ${knownYear}.`);
console.log(`Sans tarif ${Number(knownYear) + 1} : ${[...byCode].filter(([, l]) => l.length && !l.some((p) => p.source > 0)).length} codes`);
