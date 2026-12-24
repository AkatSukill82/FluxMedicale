/**
 * Documents officiels de l'INAMI dont viennent les tarifs, et leur lecture.
 *
 *  - Tables de référence NomenSoft (TXT.zip) : tous les codes, tous les montants, avec leurs
 *    dates. https://www.inami.fgov.be/fr/nomenclature/tableaux-de-reference
 *  - Circulaires tarifaires (PDF) : publiées avant les tables quand l'année change.
 *    https://www.inami.fgov.be/fr/themes/soins-de-sante-cout-et-remboursement/les-prestations-de-sante-que-vous-rembourse-votre-mutualite/prestations-de-soins-individuelles/honoraires-prix-et-remboursements
 *
 * Demande `unzip` et `pdftotext` (xpdf) dans le PATH : Git Bash les fournit.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = 'https://www.inami.fgov.be/SiteCollectionDocuments';
const TABLES = ['NOMEN_CODE_FEE_LIM_HIST', 'NOMEN_FEECODES_EXT', 'NOMEN_SUMMARY_LIM', 'NOMEN_ATTRIB_CODE_LIM', 'NOMEN_ATTRIB_DET'];

const latin1 = (file) => new TextDecoder('windows-1252').decode(readFileSync(file));

/** Télécharge un document s'il n'est pas déjà dans le dossier de travail. */
export async function download(dir, name) {
  const file = path.join(dir, name);
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const response = await fetch(`${BASE}/${name}`);
  if (!response.ok) throw new Error(`${name} : réponse ${response.status}`);
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

/** Tables NomenSoft, en lignes d'objets. `keep` filtre à la lecture : certaines font 180 Mo. */
export async function nomensoft(dir) {
  const zip = await download(dir, 'TXT.zip');
  if (!TABLES.every((t) => existsSync(path.join(dir, 'TXT', `${t}.TXT`)))) {
    execFileSync('unzip', ['-q', '-o', zip, ...TABLES.map((t) => `TXT/${t}.TXT`), '-d', dir]);
  }
  return (table, keep) => {
    const [header, ...lines] = latin1(path.join(dir, 'TXT', `${table}.TXT`)).split(/\r?\n/);
    const fields = header.split('|');
    const rows = [];
    for (const line of lines) {
      const values = line.split('|');
      if (values.length < fields.length || !keep(values)) continue;
      rows.push(Object.fromEntries(fields.map((field, i) => [field, values[i]])));
    }
    return rows;
  };
}

export const cents = (text) => Math.round(Number.parseFloat(text.replace(/\./g, '').replace(',', '.')) * 100);
/** Lettre-clé, valeur et coefficient, selon les trois mises en page rencontrées depuis 2025. */
const KEY_LETTER = [/^[A-Z]+\s+[\d.]+,\d{6}\s+[\d.,]+\s+/, /^[A-Z]+\s+[\d.,]+\s+[\d.]+,\d{6}\s+/, /^=\s*[A-Z]+\s+[\d.,]+\s+/];
const AMOUNT = /^\d{1,3}(\.\d{3})*,\d{2}$/;

/**
 * Lignes d'une circulaire tarifaire : { code, page, line, section, amounts }. Les montants sont
 * en centimes, dans l'ordre du document : honoraire, mutuelle BIM, mutuelle sans BIM (absent des
 * tableaux réservés aux patients BIM), puis parfois les deux mêmes pour un patient hospitalisé.
 */
export async function circular(dir, name) {
  const pdf = await download(dir, name);
  const pages = new TextDecoder('windows-1252')
    .decode(execFileSync('pdftotext', ['-table', pdf, '-'], { maxBuffer: 1 << 28 })).split('\f');
  const rows = [];
  const unread = [];
  let section = '';
  let isTrainee = false; // la fin du document : tarifs des médecins en formation
  pages.forEach((page, p) => page.split(/\r?\n/).forEach((text, l) => {
    isTrainee ||= rows.length > 0 && /^\s*(A\.)?VII\.1\..*en formation/.test(text);
    if (isTrainee) return;
    // Code ambulatoire, puis code hospitalisé ; un renvoi de bas de page peut suivre les montants.
    const [, code, rest = ''] = text.trim().replace(/\s+\d{1,2}\.$/, '')
      .match(/^(?:[A-Z]\s*=\s*[\d.,]+\s+)?(\d{6})\s+(?:\d{6}\s+)?(.*)$/) || [];
    // Le coefficient s'écrit parfois comme un montant (« 5,53 ») : il faut l'ôter avant de lire.
    const key = KEY_LETTER.find((layout) => layout.test(rest));
    const tokens = (key ? rest.replace(key, '') : rest).split(/\s+/);
    const amounts = [];
    while (tokens.length && AMOUNT.test(tokens.at(-1))) amounts.unshift(cents(tokens.pop()));
    if (code && amounts.length >= 2) rows.push({ code, page: p + 1, line: l + 1, section, amounts });
    else if (code) unread.push(`p. ${p + 1} : ${text.trim().replace(/\s+/g, ' ')}`);
    else if (/\p{L}{4}/u.test(text)) section = text.trim().replace(/\s+/g, ' ');
  }));
  rows.unread = unread;
  return rows;
}
