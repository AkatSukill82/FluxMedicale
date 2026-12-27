/**
 * Liste officielle des médicaments vendus en Belgique : SAM v2, la « source authentique des
 * médicaments » (AFMPS, INAMI, SPF Économie, CBIP).
 *
 *   npm run medicaments              écrit src/data/sam/ s'il y a une version plus récente
 *   npm run medicaments -- sam.zip   relit un fichier déjà téléchargé
 *
 * GitHub le lance chaque jour à 5h et à 10h (.github/workflows/liste-sam.yml). Le fichier de l'État
 * (65 Mo) est public : https://www.samportal.be/fr/sam/access. Demande `unzip` dans le PATH : Git Bash
 * et GitHub le fournissent. src/components/medications/samBase.js lit le résultat.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const SITE = 'https://www.vas.ehealth.fgov.be/websamcivics/samcivics/download';
const SCHEMA = 7;
const OUT = fileURLToPath(new URL('../../src/data/sam/medicaments.json', import.meta.url));
/** Conditions de remboursement du Chapitre IV, une langue par fichier : lues par src/components/chapterIV/conditions.js. */
const CHAPTER_IV = { fr: 'chapitre4.fr.json', nl: 'chapitre4.nl.json' };

const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
/** Version la plus ancienne des trois fichiers : s'ils ne vont plus ensemble, tout est refait. */
const oldest = Math.min(before?.version ?? 0, ...Object.values(CHAPTER_IV).map((name) => {
  const file = path.join(path.dirname(OUT), name);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).version : 0;
}));

/** Dernier fichier de l'État, ou `null` si la liste de l'app en vient déjà. */
async function downloadLatest() {
  const last = await fetch(`${SITE}/samv2-full-getLastVersion?xsd=${SCHEMA}`);
  const version = (await last.text()).trim();
  if (!last.ok || !/^\d+$/.test(version)) throw new Error(`Version SAM illisible : ${version.slice(0, 80)}`);
  if (Number(version) <= oldest) return null;
  const cookie = last.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'sam-')), `sam-${version}.zip`);
  console.log(`Version ${version}, téléchargement…`);
  const response = await fetch(`${SITE}/samv2-download?type=FULL&xsd=${SCHEMA}&version=${version}`, { headers: { cookie } });
  if (!response.ok) throw new Error(`Téléchargement : réponse ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
  return { file, version: Number(version) };
}

/**
 * Lit une table du fichier, fiche par fiche : la plus grande fait 577 Mo. SAM écrit une fiche entre
 * « { » et « }, { » au même retrait. Le nombre de fiches annoncé en tête est contrôlé à la fin.
 *
 * @returns {Promise<object>} l'en-tête du fichier
 */
async function eachRecord(zip, table, use) {
  const child = spawn('unzip', ['-p', zip, `${table}.json`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const head = [];
  let record = null;
  let count = 0;
  for await (const line of readline.createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (!record) {
      if (line.startsWith('  "data" : [')) record = ['{'];
      else head.push(line);
    } else if (line === '  }, {' || line === '  } ]') {
      use(JSON.parse(`${record.join('\n')}}`));
      count++;
      record = ['{'];
      if (line === '  } ]') break;
    } else record.push(line);
  }
  const { metadata } = JSON.parse(`${head.join('\n').replace(/,\s*$/, '')}}`);
  if (metadata.recordCount !== count) throw new Error(`${table} : ${count} fiches lues sur ${metadata.recordCount}`);
  return metadata;
}

const given = process.argv[2];
const source = given ? { file: given, version: before?.version ?? 0 } : await downloadLatest();
if (!source) {
  console.log(`Déjà à jour : version ${before.version}, liste du ${before.date}.`);
  process.exit(0);
}
const zip = source.file;
if (!existsSync(zip)) throw new Error(`Fichier introuvable : ${zip}`);

// ─── Ce qui est valable le jour du fichier ───
let today = '9999';
const isCurrent = ({ from = '', to = '9999' }) => from <= today && to > today;
const current = (periods) => (periods || []).find(isCurrent);
const table = async (name, key, read) => {
  const map = new Map();
  const { exportDate } = await eachRecord(zip, name, (record) => map.set(record[key], record));
  today = exportDate.slice(0, 10);
  return new Map([...map].map(([code, record]) => [code, read(record)]).filter(([, value]) => value));
};
const both = (text) => text && [text.fr || text.nl || '', text.nl || text.fr || ''];
const cents = (euros) => (Number.isFinite(euros) ? Math.round(euros * 100) : null);

const moieties = await table('vmp/virtualTherapeuticMoiety', 'code', (r) => both(current(r.data)?.name));
const substances = await table('reference/substance', 'code', (r) => both(r.name));
const forms = await table('reference/virtualForm', 'code', (r) => both(r.name));
const professions = await table('reference/professionalCode', 'professionalCv', (r) => both(r.qualification));
const qualifications = await table('chapteriv/qualificationList', 'qualificationList', (r) => [...new Set(r.professionalAuthorisations
  .map((one) => current(one.data)?.professionalCode).filter((code) => professions.has(code)))].sort());

const FORM = /requestFormId=(\d+)$/;
const term = (quantity, unit) => (quantity ? `${quantity}${unit}` : 0);
/** Un paragraphe : ses phrases dans l'ordre, avec les cases que le médecin coche et ce que l'INAMI y attache. */
const readParagraph = (r) => {
  const now = r.chapterName === 'IV' && current(r.data);
  const title = now && both(now.keyString);
  if (!title) return null;
  const verses = r.verses.map((verse) => [verse, current(verse.data)]).filter(([, text]) => text)
    .sort(([a], [b]) => a.verseSequence - b.verseSequence)
    .map(([{ verseSequence, addedDocuments }, v]) => ({
      text: both(v.text) || ['', ''],
      facts: [verseSequence, v.verseSequenceParent, v.checkBoxIndicator ? 1 : 0, v.minimumCheckNumber || 0, v.requestType || 0,
        term(v.agreementTerm, v.agreementTermUnit), term(v.minimumAgeAuthorized, v.minimumAgeAuthorizedUnit), term(v.maximumAgeAuthorized, v.maximumAgeAuthorizedUnit),
        v.sexRestricted || 0, qualifications.get(v.purchasingAdvisorQualificationList)?.length ? v.purchasingAdvisorQualificationList : 0],
      forms: addedDocuments.map((one) => current(one.data)).filter((one) => FORM.test(one?.addressUrl || ''))
        .map((one) => ({ id: Number(FORM.exec(one.addressUrl)[1]), name: both(one.appendixType) || ['', ''], annex: both(one.formType) || ['', ''] })),
    }));
  return { title, version: now.paragraphVersion, from: now.from, model: now.agreementType || 0, verses };
};
const paragraphs = await table('chapteriv/paragraph', 'paragraphName', readParagraph);
const companies = await table('company/company', 'actorNumber', (r) => current(r.data)?.denomination);
/** Groupes de médicaments équivalents ; `canSwitch` : le CBIP ne déconseille pas d'en changer. */
const groups = await table('vmp/virtualMedicinalProductGroup', 'code', (r) => {
  const now = current(r.data);
  return now && { canSwitch: !now.noSwitchReasonCode };
});
const generics = await table('vmp/virtualMedicinalProduct', 'code', (r) => {
  const now = current(r.data);
  if (!now) return null;
  const components = r.virtualMedicinalProductComponents.map((c) => ({
    form: current(c.data)?.virtualFormCode,
    ingredients: c.virtualIngredients.map((i) => current(i.data)).filter((i) => i?.type === 'ACTIVE_SUBSTANCE'),
  }));
  const [only] = components.length === 1 && components[0].ingredients.length === 1 ? components[0].ingredients : [];
  return {
    group: now.virtualMedicinalProductGroupCode,
    moiety: now.virtualTherapeuticMoietyCode,
    ingredients: components.flatMap((c) => c.ingredients.map((i) => i.substanceCode)),
    form: components[0]?.form,
    strength: only && only.strengthNumeratorMin === only.strengthNumeratorMax && only.strengthDenominatorUnit === '1' && only.strengthDenominatorQuantity === 1
      ? [String(only.strengthNumeratorMin), only.strengthNumeratorUnit] : null,
  };
});

/** Remboursements en pharmacie, par code CNK : chapitre, catégorie, parts du patient, paragraphes. */
const reimbursements = new Map();
await eachRecord(zip, 'reimbursement/reimbursementContext', (r) => {
  const now = r.codeType === 'CNK' && r.deliveryEnvironment === 'P' && current(r.data);
  if (!now) return;
  const [, chapter, paragraph] = r.legalReferencePath.split('-');
  const share = (regime) => cents(current(r.copayments.find((c) => c.regimeType === regime)?.data)?.feeAmount);
  const terms = [chapter, now.reimbursementCriterionCategory, share(1), share(2)];
  const list = reimbursements.get(r.code) || new Map();
  const known = list.get(terms.join()) || [...terms, []];
  if (chapter === 'IV' && paragraph) known[4] = [...known[4], paragraph].sort();
  reimbursements.set(r.code, list.set(terms.join(), known));
});

// ─── Médicaments vendus ───
/** Textes répétés, écrits une seule fois sous le code de SAM : d'un jour à l'autre, seules les lignes changées bougent. */
const lists = { substances: {}, forms: {}, companies: {}, impacts: {}, paragraphs: {} };
const keep = (list, code, text) => {
  if (!text) return 0;
  lists[list][code] = text;
  return code;
};
const substanceOf = (moiety, codes) => {
  if (moieties.has(moiety)) return keep('substances', `m${moiety}`, moieties.get(moiety));
  const known = [...new Set(codes)].filter((code) => substances.has(code));
  if (!known.length || known.length > 4) return 0;
  return keep('substances', known.join('+'), [0, 1].map((lang) => known.map((code) => substances.get(code)[lang]).join(' + ')));
};
/** Conséquence d'une rupture : SAM n'y met pas de code, ses premières lettres en tiennent lieu. */
const impactOf = (text) => text && keep('impacts', text[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 40), text);

const products = [];
const { exportDate } = await eachRecord(zip, 'amp/actualMedicinalProduct', (amp) => {
  const product = current(amp.famhpData);
  if (product?.status !== 'AUTHORIZED') return;
  const packs = [];
  let atc = '';
  for (const pack of amp.actualMedicinalProductPackages) {
    const facts = current(pack.famhpData);
    const sale = pack.commercializations.flatMap((c) => c.data).find(isCurrent);
    if (facts?.status !== 'AUTHORIZED' || !sale) continue;
    atc ||= facts.anatomicalTherapeuticChemicalClassificationCodes?.[0] || '';
    const shortage = pack.supplyProblems.flatMap((s) => s.data).find(isCurrent);
    for (const delivered of pack.deliveredMedicinalProductPackages) {
      if (delivered.codeType !== 'CNK' || delivered.deliveryEnvironment !== 'P' || !current(delivered.famhpData)) continue;
      const official = current(delivered.nihdiData);
      const terms = [...(reimbursements.get(delivered.code)?.values() || [])].sort((a, b) => (a.join() < b.join() ? -1 : 1));
      terms.forEach((term) => term[4].forEach((code) => keep('paragraphs', code, paragraphs.get(code)?.title)));
      packs.push([
        delivered.code,
        ...both(facts.prescriptionNameFamhp),
        facts.packDisplayValue || '',
        cents(official?.price ?? current(delivered.minecoData)?.price),
        pack.ctiExtended,
        Number(/amppid=(\d+)/.exec(current(pack.bcpiData)?.crmLink?.fr || '')?.[1]) || 0,
        /44/.test(facts.deliveryModusCode) ? 1 : 0,
        terms,
        shortage ? [shortage.from, shortage.expectedEndDate || '', impactOf(both(shortage.impact)) || 0] : 0,
        sale.to || '',
      ]);
    }
  }
  if (!packs.length) return;
  const generic = generics.get(amp.virtualMedicinalProductCode);
  const real = amp.actualMedicinalProductComponents
    .flatMap((c) => c.realActualIngredients.map((i) => current(i.data))).filter((i) => i?.type === 'ACTIVE_SUBSTANCE');
  products.push([
    substanceOf(generic?.moiety, generic?.ingredients || real.map((i) => i.substanceCode)),
    keep('forms', generic?.form, forms.get(generic?.form)),
    generic?.strength || 0,
    keep('companies', product.companyActorNumber, companies.get(product.companyActorNumber)),
    atc,
    groups.get(generic?.group)?.canSwitch ? generic.group : 0,
    packs.sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  ]);
});

// SAM donne parfois le même code CNK à deux fiches. Une boîte, un code : celle qui a un prix, puis un lien CBIP, puis pas de rupture.
const worth = (pack) => (pack[4] === null ? 0 : 4) + (pack[6] ? 2 : 0) + (pack[9] ? 0 : 1);
const best = new Map();
for (const pack of products.flatMap((product) => product[6])) {
  const other = best.get(pack[0]);
  if (!other || worth(pack) > worth(other) || (worth(pack) === worth(other) && pack[5] < other[5])) best.set(pack[0], pack);
}
products.forEach((product) => { product[6] = product[6].filter((pack) => best.get(pack[0]) === pack); });
const sold = products.filter((product) => product[6].length > 0);
const packCount = best.size;

const packsBefore = before?.products.reduce((sum, product) => sum + product[6].length, 0) ?? 0;
// Une liste coupée ferait disparaître des médicaments des écrans : mieux vaut garder celle d'hier.
if (packCount < Math.max(8000, packsBefore * 0.95)) throw new Error(`${packCount} boîtes, contre ${packsBefore} avant : rien n'est écrit.`);
sold.sort((a, b) => (a[6][0][0] < b[6][0][0] ? -1 : 1));

const byCode = (list) => Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1)).map((entry) => entry.map((part) => JSON.stringify(part)).join(':'));
mkdirSync(path.dirname(OUT), { recursive: true });
// Une fiche par ligne : la prochaine liste ne change que les lignes concernées.
writeFileSync(OUT, `{"date":${JSON.stringify(exportDate.slice(0, 10))},"version":${source.version},
${Object.entries(lists).map(([name, list]) => `"${name}":{\n${byCode(list).join(',\n')}\n},\n`).join('')}"products":[
${sold.map((product) => JSON.stringify(product)).join(',\n')}
]}
`);

/** Les faits sans valeur en fin de liste ne sont pas écrits. */
const trimmed = (list) => list.slice(0, list.findLastIndex((one) => one !== 0) + 1);
const usedLists = new Set();
const written = Object.keys(lists.paragraphs).sort().map((code) => [code, paragraphs.get(code)]);
written.forEach(([, { verses }]) => verses.forEach(({ facts }) => facts[9] && usedLists.add(facts[9])));
Object.entries(CHAPTER_IV).forEach(([, file], lang) => {
  const line = ([code, { title, version, from, model, verses }]) => `${JSON.stringify(code)}:${JSON.stringify([
    title[lang], version, from, model,
    verses.map(({ text, facts }) => [text[lang].trim(), ...trimmed(facts)]),
    verses.flatMap(({ facts, forms: files }) => files.map(({ id, name, annex }) => [facts[0], id, name[lang], annex[lang]])),
  ])}`;
  const asLines = (entries) => entries.map(([code, value]) => `${JSON.stringify(code)}:${JSON.stringify(value)}`).join(',\n');
  const doctors = [...usedLists].sort().map((code) => [code, qualifications.get(code)]);
  const names = [...new Set(doctors.flatMap(([, codes]) => codes))].sort().map((code) => [code, professions.get(code)[lang].trim()]);
  writeFileSync(path.join(path.dirname(OUT), file), `{"date":${JSON.stringify(exportDate.slice(0, 10))},"version":${source.version},
"professions":{
${asLines(names)}
},
"doctors":{
${asLines(doctors)}
},
"paragraphs":{
${written.map(line).join(',\n')}
}}
`);
});
if (!given) rmSync(path.dirname(zip), { recursive: true });
console.log(`Liste du ${exportDate.slice(0, 10)}, version ${source.version} : ${sold.length} médicaments, ${packCount} boîtes.`);
