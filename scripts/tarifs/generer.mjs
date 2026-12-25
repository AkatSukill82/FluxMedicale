/**
 * Écrit les tarifs des médecins à partir des documents de l'INAMI (voir sources.mjs) :
 * src/data/tarifs/officiel.js pour le généraliste, specialistes.js pour tous les autres, et la copie
 * compacte du serveur (voir serveur.mjs).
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
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/data/tarifs');

/** Circulaires publiées avant que les tables soient à jour. */
const circulars = (...parts) => parts.map((part) => ({ from: '2027-01-01', name: `tarif_medecins_partie${part}_20270101.pdf` }));
/**
 * Consultations et visites : un code revient dans plusieurs tableaux (sans DMG, avec DMG, trajet de
 * soins…). La circulaire d'avant a les mêmes tableaux dans le même ordre, et ses montants sont dans
 * les tables : elle dit à quelle situation correspond chaque ligne.
 */
const VISITS = { ...circulars('01')[0], like: { date: '2026-09-01', name: 'tarif_medecins_partie01_20260901.pdf' } };

/** Médecin (3011), titulaire du diplôme (3003) et médecin généraliste, dans la table des qualifications. */
const GP = new Set(['3003', '3011', '3049', '3050', '3135', '3150', '3162', '3250', '3350']);
/** Réservés par la table à d'autres médecins, mais assez souvent cherchés pour en donner le bon prix. */
const EXTRA = ['475075', '471251', '471273', '350055', '353194', '353231', '149612', '149634', '149656', '400374', '109012'];
/** Payés sans que le médecin les atteste, propres à l'hôpital, ou calculés selon une autre prestation. */
const EXCLUDED = /^(P1_GEN_TRANSP|P1_REIS|P1_WEEFSELS|P2_DIALYSE|P2_DAGHOP|25§3|26§1|26§1ter)$/;
/** Pour les autres médecins, en plus : dentisterie, laboratoires, anatomie pathologique, forfaits et conventions. */
const NOT_IN_PRACTICE = /^(5§|24|32§|33|18§2\/B[a-e]|25§1|P|26§1)/;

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
/** Seulement chez les autres médecins : envoyé par le généraliste, et tarifs d'enfants. */
const SPECIALIST_SITUATIONS = { ...SITUATIONS, CAT077: 'envoi', CAT012: 'moins6mois', CAT064: 'moins5' };
const COLUMN = { '01': 'fee', '02': 'both', '03': 'bim', '04': 'std', '05': 'ownBoth', 13: 'ownBim', 14: 'ownStd' };

const iso = (date) => date.split('-').reverse().join('-');
const table = await nomensoft(dir);
const feeCodes = new Map(table('NOMEN_FEECODES_EXT', () => true).map((row) => [row.fee_code, row]));

/** Compétences de médecin de la table des qualifications : 3002 → CARDIO. */
const competences = new Map(table('NOMEN_ATTRIB_DET', (v) => /QUAL-MED\.PREST_/.test(v[1]) && !/PHARMA|PHARBIO|STAGE|DENTISTE/.test(v[1]))
  .map((row) => [row.attrib_det_id, row.attrib_det.replace(/.*PREST_/, '')]));
/** Qui peut attester chaque code : code → compétences (numéros de la table). */
const allowed = new Map();
table('NOMEN_ATTRIB_CODE_LIM', (v) => {
  if (v[1] === '3' && v[3] === '30000' && v[7] === '31-12-2999' && competences.has(v[4])) allowed.set(v[0], [...(allowed.get(v[0]) || []), v[4]]);
  return false;
});
const isForGp = (code) => EXTRA.includes(code) || allowed.get(code)?.some((id) => GP.has(id));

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

const label = (text) => text.replace(/^[*°^\s]+/, '').replace(/\s*#\(.*$/, '').replace(/\s+/g, ' ').trim();
const show = (variants) => `{ ${Object.entries(variants).map(([key, amounts]) => `${key}: [${amounts.map((a) => a ?? 'null').join(', ')}]`).join(', ')} }`;

/** Lignes numérotées : la troisième fois que 101032 apparaît est « 101032#3 ». */
const numbered = (rows) => {
  const times = new Map();
  return rows.map((row) => {
    times.set(row.code, (times.get(row.code) || 0) + 1);
    return { ...row, key: `${row.code}#${times.get(row.code)}` };
  });
};

/** Situation de chaque ligne d'une circulaire dont les montants sont déjà dans les tables. */
async function situationsIn({ date, name }, byCode) {
  const found = new Map();
  const perCode = Map.groupBy(numbered(await circular(dir, name)).filter(({ code }) => byCode.get(code)?.length), ({ code }) => code);
  for (const [code, rows] of perCode) {
    const { variants } = byCode.get(code).findLast((p) => p.source === 0 && p.from <= date);
    const fits = rows.map((row) => ({
      key: row.key,
      // Deux montants seulement : un tableau réservé aux patients BIM.
      names: Object.keys(variants).filter((situation) => (row.amounts.length === 2) === (variants[situation][2] === null) && [0, 1, 2].every((i) => row.amounts[i] === undefined || row.amounts[i] === variants[situation][i])),
    }));
    // Deux situations au même montant : la ligne qui n'en a qu'une se place d'abord.
    const taken = new Set();
    for (const { key, names } of fits.sort((a, b) => a.names.length - b.names.length)) {
      const free = names.filter((situation) => !taken.has(situation));
      const last = fits.filter((f) => f.names.join() === names.join()).at(-1).key === key;
      const mine = last ? free : free.slice(0, 1);
      mine.forEach((situation) => taken.add(situation));
      found.set(key, mine);
    }
  }
  return found;
}

/**
 * Tarifs d'un ensemble de codes, depuis une date.
 *
 * @param {(row: object) => boolean} keep       lignes de NOMEN_SUMMARY_LIM à retenir
 * @param {string} since                        les tarifs arrêtés avant ne servent plus
 * @param {object} situations                   groupes tarifaires lus
 * @param {{from: string, name: string}[]} published  circulaires plus récentes que les tables
 */
async function collect({ keep, since, situations, published }) {
  const summary = new Map(table('NOMEN_SUMMARY_LIM', () => true)
    .filter((row) => row.ambhos_pat_cat !== '2' && iso(row.dend) >= since && !EXCLUDED.test(row.nomen_sub_art)
      && !/capitation/i.test(row.nomen_desc_fr) && keep(row))
    .map((row) => [row.nomen_code, row]));

  // --- Montants des tables, par code et par période ---
  const periods = new Map();
  for (const row of table('NOMEN_CODE_FEE_LIM_HIST', (v) => summary.has(v[0]) && iso(v[2]) >= since)) {
    const { fee_code_cat: cat, fee_code_grp: grp } = feeCodes.get(row.fee_code);
    const situation = situations[grp];
    const column = COLUMN[cat];
    // Le tarif de référence (2) n'est pas un honoraire à attester.
    if (!situation || !column || row.fee_code === '2') continue;
    const key = `${row.nomen_code}|${iso(row.dbegin_fee)}|${iso(row.dend_fee)}`;
    if (!periods.has(key)) periods.set(key, {});
    const variants = periods.get(key);
    variants[situation] ??= {};
    if (column in variants[situation]) throw new Error(`Deux montants pour ${key} ${situation} ${column}`);
    variants[situation][column] = cents(row.fee);
  }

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

  const doubtful = [];
  for (const [index, { from, name, like }] of published.entries()) {
    if (from.slice(0, 4) <= knownYear) continue; // les tables ont rattrapé la circulaire
    const seen = new Set();
    const situationsOf = like && await situationsIn(like, byCode);
    for (const row of numbered(await circular(dir, name))) {
      const list = byCode.get(row.code);
      if (!list?.length) continue;
      if (like) {
        const { variants } = list.findLast((p) => p.source === 0);
        const amounts = row.amounts.slice(0, 3);
        for (const target of situationsOf.get(row.key) || []) {
          const before = variants[target];
          // Ce qui était entièrement remboursé doit le rester : sinon, les tableaux ont changé d'ordre.
          const isSameTable = before && isPlausible(amounts, before) && [1, 2].every((i) => before[i] === null || amounts[i] === undefined || (before[0] === before[i]) === (amounts[0] === amounts[i]));
          if (!isSameTable || (before[2] !== null && amounts[2] === undefined)) { doubtful.push(`${name} p. ${row.page} : ${row.key} ${target} ${amounts}`); continue; }
          let period = list.find((p) => p.from === from);
          if (!period) { period = { from, to: `${from.slice(0, 4)}-12-31`, source: index + 1, variants: {} }; list.push(period); }
          if (period.variants[target]) throw new Error(`${name} : ${row.key} en double`);
          period.variants[target] = before[2] === null ? [amounts[0], amounts[1], null] : amounts;
        }
        continue;
      }
      const situation = /moins de 7 ans/i.test(row.section) ? 'moins7' : 'base';
      const known = list.findLast((p) => p.source === 0).variants;
      // Second tableau d'un même code : celui des plus jeunes, s'il existe pour ce code.
      const target = seen.has(row.code) ? ['moins6mois', 'moins5'].find((name) => known[name]) || 'moins7' : situation;
      const amounts = row.amounts.slice(0, 3);
      if (!(target in known) || !isPlausible(amounts, known[target])) { doubtful.push(`${name} p. ${row.page} : ${row.code} ${target} ${amounts}`); continue; }
      seen.add(row.code);
      let period = list.find((p) => p.from === from);
      if (!period) { period = { from, to: `${from.slice(0, 4)}-12-31`, source: index + 1, variants: {} }; list.push(period); }
      if (period.variants[target]) throw new Error(`${name} : ${row.code} en double`);
      period.variants[target] = amounts;
    }
  }
  // Un tableau lu à moitié ne vaut rien : mieux vaut dire que le tarif de l'année n'est pas connu.
  for (const [code, list] of byCode) {
    const last = list.findLast((p) => p.source === 0);
    byCode.set(code, list.filter((p) => p.source === 0 || Object.keys(last.variants).every((name) => p.variants[name])));
  }

  const kept = [];
  for (const [code, list] of [...byCode].sort()) {
    list.sort((a, b) => a.from.localeCompare(b.from));
    const merged = [];
    for (const period of list) {
      const last = merged.at(-1);
      if (last && last.source === period.source && show(last.variants) === show(period.variants)) last.to = period.to;
      else merged.push({ ...period });
    }
    // Un code à zéro depuis toujours ne se porte pas en compte.
    if (!merged.some((p) => Object.values(p.variants).some(([fee]) => fee > 0))) continue;
    for (const p of merged) if (p.to === '2999-12-31') p.to = `${knownYear}-12-31`;
    kept.push({ code, row: summary.get(code), periods: merged });
  }
  console.log(`${kept.length} codes, ${byCode.size - kept.length} écartés (aucun montant). Tables valables jusque fin ${knownYear}.`);
  console.log(`Sans tarif ${Number(knownYear) + 1} : ${kept.filter(({ periods: l }) => !l.some((p) => p.source > 0)).length} codes`);
  if (doubtful.length) console.log(`Lignes de circulaires laissées de côté : ${doubtful.length}\n${doubtful.slice(0, 40).join('\n')}`);
  return { kept, knownYear };
}

/** D'une année à l'autre, un tarif bouge peu et garde ses colonnes : sinon, la ligne du PDF est mal lue. */
const isPlausible = (next, before) => next.every((amount, i) => (before[i] === null ? i === 2 : amount >= before[i] * 0.85 && amount <= before[i] * 1.2 + 100))
  && next[1] <= next[0] && (next[2] === undefined || next[2] <= next[1]);

const sourceLines = (list) => list.map(({ from, name }) => `  { title: 'INAMI, tarifs des médecins au ${iso(from).replace(/-/g, '/')}', url: 'https://www.inami.fgov.be/SiteCollectionDocuments/${name}' },`).join('\n');
const periodLines = (periods, indent) => periods.map((p) => `${indent}['${p.from}', '${p.to}', ${p.source}, ${show(p.variants)}],`).join('\n');

// --- Le médecin généraliste -----------------------------------------------------

const category = ({ nomen_sub_art: art, nomen_desc_fr: text }) => {
  if (/^(Visite|Majoration d.une visite)/i.test(text)) return 'VISITE';
  if (/^(2B|2A|37§)/.test(art) || /consultation/i.test(text.slice(0, 60))) return 'CONSULTATION';
  return /^(3|11|20)/.test(art) ? 'TECHNIQUE' : 'AUTRE';
};
const GP_CIRCULARS = [...circulars('07', '11'), VISITS];
const gp = await collect({
  keep: (row) => isForGp(row.nomen_code),
  since: '2025-01-01', // les factures plus anciennes ne sont plus à faire : le délai est de deux ans
  situations: SITUATIONS,
  published: GP_CIRCULARS,
});
writeFileSync(path.join(OUT, 'officiel.js'), `/**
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
${sourceLines(GP_CIRCULARS)}
];

/** Jour où les documents ont été relevés sur le site de l'INAMI. */
export const READ_ON = '${readOn}';

/** Dernier jour où tous les tarifs sont connus. Un code qui s'arrête avant n'existe plus. */
export const VALID_UNTIL = '${gp.knownYear}-12-31';

export const TARIFFS = {
${gp.kept.map(({ code, row, periods }) => {
  const suffix = row.nomen_sub_art === 'P1_NEWDEAL' ? ' (New Deal)' : '';
  return `  ${code}: {
    fr: ${JSON.stringify(label(row.nomen_desc_fr) + suffix)},
    nl: ${JSON.stringify(label(row.nomen_desc_nl) + suffix)},
    category: '${category(row)}',
    periods: [
${periodLines(periods, '      ')}
    ],
  },`;
}).join('\n')}
};
`);

// --- Tous les autres médecins ---------------------------------------------------

const OTHER_CIRCULARS = [...circulars('02', '07', '08', '09', '10', '11'), VISITS];
const others = await collect({
  keep: (row) => !isForGp(row.nomen_code) && allowed.has(row.nomen_code) && !NOT_IN_PRACTICE.test(row.nomen_sub_art),
  since: '2026-01-01',
  situations: SPECIALIST_SITUATIONS,
  published: OTHER_CIRCULARS,
});
if (others.knownYear !== gp.knownYear) throw new Error(`Tables valables jusque fin ${gp.knownYear} ou ${others.knownYear} ?`);
const groups = new Map();
const groupOf = (code) => {
  const key = [...new Set(allowed.get(code).map((id) => competences.get(id)))].sort().join(' ');
  if (!groups.has(key)) groups.set(key, groups.size);
  return groups.get(key);
};
const specialistCategory = (row) => (/^(2C)/.test(row.nomen_sub_art) ? 'VISITE' : /^(2|37§)/.test(row.nomen_sub_art) ? 'CONSULTATION' : 'TECHNIQUE');
// Codes du fichier du généraliste : qui d'autre peut les attester ? Rien d'écrit : le généraliste seul.
const shared = gp.kept.map(({ code }) => {
  const names = [...new Set((allowed.get(code) || []).map((id) => competences.get(id)))].filter((name) => !['GENPRACT', 'GENMED'].includes(name)).sort();
  return names.length ? `  ${code}: '${names.includes('MEDECIN') ? 'MEDECIN' : names.join(' ')}',` : null;
}).filter(Boolean);
const lines = others.kept.map(({ code, row, periods }) => `  ${code}: [${JSON.stringify(label(row.nomen_desc_fr))}, ${JSON.stringify(label(row.nomen_desc_nl))}, '${specialistCategory(row)}', ${groupOf(code)}, [${periodLines(periods, '').replace(/\n/g, ' ').replace(/,$/, '')}]],`);

writeFileSync(path.join(OUT, 'specialistes.js'), `/**
 * Tarifs officiels de l'INAMI pour les actes ambulatoires réservés aux médecins spécialistes.
 * Chargé à la demande (src/components/facturation/specialistRates.js) : il est volumineux.
 *
 * Fichier généré par scripts/tarifs/generer.mjs : ne pas le modifier à la main.
 *
 * Un code : [libellé français, néerlandais, catégorie, qui peut l'attester (GROUPS), périodes]. Une
 * période s'écrit comme dans officiel.js, avec trois situations de plus : envoi (le patient est
 * envoyé par son généraliste), moins6mois et moins5 (âge).
 *
 * Laissés de côté : dentisterie, laboratoires, anatomie pathologique, forfaits de l'hôpital et conventions.
 */
export const SOURCES = [
  { title: 'INAMI, tables de référence NomenSoft', url: 'https://www.inami.fgov.be/fr/nomenclature/tableaux-de-reference' },
${sourceLines(OTHER_CIRCULARS)}
];

/** Compétences de l'INAMI, telles que les nomme la table des qualifications. */
export const GROUPS = [
${[...groups.keys()].map((key) => `  '${key}',`).join('\n')}
];

/** Codes d'officiel.js qui ne sont pas réservés au généraliste. MEDECIN : ouvert à tout médecin. */
export const SHARED = {
${shared.join('\n')}
};

export const TARIFFS = {
${lines.join('\n')}
};
`);

// Chargé seulement ici : il lit les deux fichiers qui viennent d'être écrits.
const { writeServerRates } = await import('./serveur.mjs');
writeServerRates();
