/**
 * Liste officielle des codes d'erreur des mutuelles (INAMI) → officialCodes.js
 *
 * À chaque mise à jour de l'INAMI :
 *   1. Télécharger le fichier « liste des codes erreur » (xlsx) depuis
 *      https://www.inami.fgov.be/fr/professionnels/info-pour-tous/facturer-electroniquement
 *      (https://www.inami.fgov.be/SiteCollectionDocuments/liste_codes_erreur_lijst.xlsx)
 *   2. node scripts/insurer-errors/build.mjs chemin/vers/liste_codes_erreur_lijst.xlsx
 *   3. node --test tests/unit/insurerErrors.test.js
 *      Les tests signalent un code expliqué à la main qui aurait disparu ou été supprimé.
 *      Lire aussi « libellés changés » ci-dessous : une explication peut être à revoir.
 *
 * Aucune dépendance : un xlsx est un zip de fichiers XML, lu ici avec node:zlib.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const OUTPUT = fileURLToPath(new URL('../../src/components/facturation/insurerErrors/officialCodes.js', import.meta.url));

const input = process.argv[2];
if (!input) {
  console.error('Usage : node scripts/insurer-errors/build.mjs liste_codes_erreur_lijst.xlsx');
  process.exit(1);
}

/** Lit un fichier du zip grâce au répertoire central, situé à la fin. */
function openZip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Ce fichier n\'est pas un xlsx.');
  const entries = new Map();
  let at = buffer.readUInt32LE(end + 16);
  for (let i = buffer.readUInt16LE(end + 10); i > 0; i -= 1) {
    const nameLength = buffer.readUInt16LE(at + 28);
    entries.set(buffer.toString('utf8', at + 46, at + 46 + nameLength), {
      method: buffer.readUInt16LE(at + 10), size: buffer.readUInt32LE(at + 20), offset: buffer.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return (name) => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} manque dans le fichier.`);
    const start = entry.offset + 30 + buffer.readUInt16LE(entry.offset + 26) + buffer.readUInt16LE(entry.offset + 28);
    const data = buffer.subarray(start, start + entry.size);
    return (entry.method === 0 ? data : inflateRawSync(data)).toString('utf8');
  };
}

const decode = (text) => text
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

const read = openZip(readFileSync(input));
const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, item]) => decode(
  [...item.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''),
));
// La liste est la première feuille du classeur.
const rows = [...read('xl/worksheets/sheet1.xml').matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) => {
  const cells = {};
  for (const [, column, attributes, content] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const value = content?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
    if (value !== undefined) cells[column] = clean(/t="s"/.test(attributes) ? strings[Number(value)] : decode(value));
  }
  return cells;
});

const heading = rows.map((row) => Object.values(row).join(' ')).find((text) => /MAJ \d+/.test(text)) || '';
const update = heading.match(/MAJ (\d+)/)?.[1];
const published = heading.match(/(\d{2})-(\d{2})-(\d{4})/)?.slice(1).join('/');
if (!update || !published) throw new Error('Numéro ou date de mise à jour introuvable en tête de la feuille.');

const codes = new Map();
for (const row of rows) {
  const code = (row.D || '').toUpperCase();
  if (!/^\d{4}[0-9A-Z]{2}$/.test(code)) continue;
  if (!/^[BFRSE]$/.test(row.C || '')) throw new Error(`${code} : nature « ${row.C} » inconnue.`);
  if (!row.F || !row.E) throw new Error(`${code} : libellé manquant.`);
  // Types de modification 3 et 4 : code supprimé, ou supprimé et remplacé.
  const removed = row.B === '3' || row.B === '4';
  const known = codes.get(code);
  // Un code peut garder une ancienne ligne supprimée à côté de la ligne en vigueur.
  if (known && !known.removed && removed) continue;
  if (known && known.removed === removed) throw new Error(`${code} : deux lignes de même statut.`);
  codes.set(code, {
    nature: row.C, removed, fr: row.F, nl: row.E, note: row.M || '', replacedBy: [row.H, row.J, row.L].filter(Boolean).join(' '),
  });
}
if (codes.size < 1500) throw new Error(`Seulement ${codes.size} codes lus : la mise en page du fichier a changé.`);

if (existsSync(OUTPUT)) {
  const before = new Map((await import(new URL('../../src/components/facturation/insurerErrors/officialCodes.js', import.meta.url))).default
    .split('\n').filter(Boolean).map((line) => [line.split('\t')[0], line.split('\t')[2]]));
  const changed = [...codes].filter(([code, { fr }]) => before.has(code) && before.get(code) !== fr).map(([code]) => code);
  const added = [...codes.keys()].filter((code) => !before.has(code));
  console.log(`Nouveaux codes : ${added.join(' ') || 'aucun'}\nLibellés changés : ${changed.join(' ') || 'aucun'}`);
}

const escape = (text) => text.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${');
const lines = [...codes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, { nature, removed, fr, nl, note, replacedBy }]) => (
  [code, nature + (removed ? '-' : ''), fr, nl, note, replacedBy].join('\t').trimEnd()
));
writeFileSync(OUTPUT, `// Fichier produit par scripts/insurer-errors/build.mjs : ne pas modifier à la main.
// Une ligne par code : code, nature (« - » = supprimé), libellé français, libellé néerlandais, remarque, remplaçants.
export const SOURCE = {
  update: ${update},
  published: '${published}',
  url: 'https://www.inami.fgov.be/fr/professionnels/info-pour-tous/facturer-electroniquement',
};

export default \`
${escape(lines.join('\n'))}
\`;
`);
console.log(`${codes.size} codes, dont ${[...codes.values()].filter((c) => c.removed).length} supprimés. Mise à jour ${update} du ${published}.`);
