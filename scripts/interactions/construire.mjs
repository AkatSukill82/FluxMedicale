/**
 * Construit src/data/interactions/ à partir des documents officiels.
 *
 *   node scripts/interactions/construire.mjs <interactions.pdf> <index-classes.pdf> <index-substances.pdf> <article-57.xlsx>
 *
 * Sources (à télécharger d'abord, voir les adresses dans SOURCE et SOURCE_NOMS) :
 *   - ANSM, thésaurus des interactions médicamenteuses, et ses deux index ;
 *   - EMA, « Article 57 product data », pour les noms de marque belges.
 *
 * Le script s'arrête au moindre écart de lecture. Il affiche les comptes à comparer avec
 *   pdftotext -raw <interactions.pdf> - | grep -c '^+'
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { key, readClassIndex, readInteractions, readSubstanceIndex } from './thesaurus.mjs';
import { readSheet } from './xlsx.mjs';
import { createInteractionBase, norm, shape } from '../../src/components/prescriptions/interactionBase.js';
import * as R from './regles.mjs';

const SOURCE = {
  nom: 'Thésaurus des interactions médicamenteuses',
  editeur: 'ANSM',
  edition: '2023-09-15',
  url: 'https://ansm.sante.fr/documents/reference/thesaurus-des-interactions-medicamenteuses-1',
};
const SOURCE_NOMS = {
  nom: 'Article 57 product data',
  editeur: 'EMA',
  edition: '2026-12-09',
  url: 'https://www.ema.europa.eu/en/documents/other/article-57-product-data_en.xlsx',
};

const [pdfPath, classPath, substancePath, sheetPath] = process.argv.slice(2);
if (!sheetPath) {
  console.error('Quatre fichiers attendus : interactions.pdf, index-classes.pdf, index-substances.pdf, article-57.xlsx');
  process.exit(1);
}
const problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); };
const stop = () => {
  if (!problems.length) return;
  console.error(`Arrêt, ${problems.length} écart(s) :\n- ${problems.slice(0, 40).join('\n- ')}`);
  process.exit(1);
};

// ─── 1. Lecture et contrôle par le miroir ───
const { pages, heads, orphans, couples } = readInteractions(pdfPath);
check(orphans.length === 0, `textes sans couple : ${orphans.slice(0, 5)}`);

const LEVEL_CODES = { 'CI': '0', 'ASDEC': '1', 'PE': '2', 'APEC': '3', 'CONTRE-INDICATION': '0', 'Association DECONSEILLEE': '1', "Précaution d'emploi": '2', 'A prendre en compte': '3' };
const toCode = (level) => {
  const codes = level.split(' - ').map((l) => LEVEL_CODES[l]);
  check(codes.every(Boolean), `niveau inconnu : ${level}`);
  return codes.sort().join('');
};
for (const c of couples) {
  check(c.cells.length === 1, `${c.a} + ${c.b} : ${c.cells.length} cases différentes`);
  check(c.cells[0]?.risk || c.cells[0]?.action, `${c.a} + ${c.b} : sans texte`);
}
stop();

// Contrôle extérieur : pdftotext -layout interactions.pdf - | tr '\f' '\n' | grep -c '^ *+ ' donne 3218, soit deux de
// plus qu'ici : le chapeau « anticholinestérasiques » (p. 20) contient deux « + » dans son texte. Le premier a aussi sa
// ligne propre ; le second (deux anticholinestérasiques, à prendre en compte) est couvert au même niveau par « bradycardisants ».
//
// Chaque couple est imprimé deux fois, sous A puis sous B : les deux lectures doivent concorder.
const coupleKey = (a, b) => [key(a), key(b)].sort().join(' | ');
const unique = new Map();
let mirrored = 0;
let fuller = 0;
for (const c of couples) {
  const k = coupleKey(c.a, c.b);
  const [cell] = c.cells;
  const first = unique.get(k);
  if (!first) { unique.set(k, { ...c, ...cell, count: 1 }); continue; }
  first.count++;
  mirrored++;
  check(first.level === cell.level, `${k} : niveaux différents (p. ${first.page} et ${c.page})`);
  check(key(first.risk) === key(cell.risk), `${k} : risques différents (p. ${first.page} et ${c.page})`);
  if (key(first.action) !== key(cell.action)) {
    // Un texte imprimé d'un seul côté est gardé ; deux textes différents arrêtent tout.
    check(!first.action || !cell.action, `${k} : conduites différentes (p. ${first.page} et ${c.page})`);
    first.action ||= cell.action;
    fuller++;
  }
}
const alone = [...unique.values()].filter((c) => c.count === 1);
check(mirrored + unique.size === couples.length, 'compte du miroir');
stop();

// ─── 2. Protagonistes et substances ───
const splitList = (text) => {
  const start = text.indexOf('(');
  if (start < 0) return [];
  const out = [''];
  let depth = 0;
  for (const ch of text.slice(start + 1).replace(/\)\s*$/, '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) out.push(''); else out[out.length - 1] += ch;
  }
  return out.map((s) => s.trim()).filter((s) => s && s !== 'anpu');
};

const SUBSTANCES = [];
const idByKey = new Map();
const alias = new Map(R.DOUBLONS.flatMap(([kept, ...others]) => others.map((o) => [key(o), key(kept)])));
const add = (name) => {
  const k = alias.get(key(name)) ?? key(name);
  if (!idByKey.has(k)) { idByKey.set(k, SUBSTANCES.length); SUBSTANCES.push(name); }
  return idByKey.get(k);
};
R.DOUBLONS.forEach(([kept]) => add(kept));
const index = readSubstanceIndex(substancePath);
index.forEach((s) => add(s.name));
const indexed = SUBSTANCES.length;
Object.values(R.HORS_INDEX).flat().forEach(add);
const idOf = (name) => {
  const id = idByKey.get(alias.get(key(name)) ?? key(name));
  check(id !== undefined, `substance inconnue de l'index : ${name}`);
  return id;
};

const classes = new Map();
const written = new Map(index.map((s) => [key(s.name), s.name]));
for (const c of readClassIndex(classPath)) {
  // Dernier mot coupé dans l'index : « antiacides et ads ».
  const name = key(c.name).replace(/ANTIACIDES ET ADS$/, 'ANTIACIDES ET ADSORBANTS');
  written.set(name, c.name.replace(/antiacides et ads$/, 'antiacides et adsorbants'));
  classes.set(name, splitList(c.text).map(idOf));
}

const EXTENSIONS = {};
for (const [name, model, why] of R.EXTENSIONS) {
  const id = add(name);
  EXTENSIONS[id] = why;
  const modelId = idOf(model);
  for (const members of classes.values()) if (members.includes(modelId)) members.push(id);
}

/** Nom tel que l'écrit l'index (en minuscules) ; les titres du thésaurus sont tout en majuscules. */
const display = (name) => {
  const k = key(name);
  const rest = k.replace(/^AUTRES /, '');
  if (written.has(k)) return written.get(k);
  return written.has(rest) ? `autres ${written.get(rest)}` : name.toLowerCase();
};
const PROTAGONISTES = [];
const protagonistIds = new Map();
const protagonist = (name) => {
  const k = key(name);
  if (protagonistIds.has(k)) return protagonistIds.get(k);
  const open = Object.entries(R.OUVERTS).find(([n]) => key(n) === k);
  const outside = Object.entries(R.HORS_INDEX).find(([n]) => key(n) === k);
  const other = Object.entries(R.AUTRES).find(([n]) => key(n) === k);
  const sameClass = other ? key(other[1]) : k.replace(/^AUTRES /, '');
  let row;
  if (open) row = [display(name), [], 'ouvert', open[1]];
  else if (outside) row = [display(name), outside[1].map(idOf)];
  else {
    const own = idByKey.get(alias.get(sameClass) ?? sameClass);
    const members = new Set([...(classes.get(sameClass) ?? []), ...(own === undefined ? [] : [own])]);
    check(members.size > 0, `protagoniste sans substance : ${name}`);
    row = [display(name), [...members].sort((a, b) => a - b)];
    // « A + B » : l'interaction ne vaut que si les substances sont prises ensemble.
    if (/ \+ /.test(name)) row.push('ensemble');
  }
  protagonistIds.set(k, PROTAGONISTES.length);
  PROTAGONISTES.push(row);
  return PROTAGONISTES.length - 1;
};

// ─── 3. Interactions ───
const expand = (list) => list && [...new Set(list.flatMap((n) => {
  if (!n.startsWith('@')) return [idOf(n)];
  const members = classes.get(key(n.slice(1)));
  check(members, `classe inconnue : ${n}`);
  return members ?? [];
}))];
const rules = new Map(R.NIVEAUX.map(([a, b, rule]) => [coupleKey(a, b), rule]));
const lowDose = new Map(R.ASPIRINE_FAIBLE_DOSE.map(([b, level]) => [coupleKey('ACIDE ACETYLSALICYLIQUE', b), level]));
const TEXTES = [];
const textIds = new Map();
const textId = (t) => {
  if (!textIds.has(t)) { textIds.set(t, TEXTES.length); TEXTES.push(t); }
  return textIds.get(t);
};
const INTERACTIONS = [...unique].map(([k, c]) => {
  const open = [c.a, c.b].some((n) => Object.keys(R.OUVERTS).some((o) => key(o) === key(n)));
  const [a, b] = open && Object.keys(R.OUVERTS).some((o) => key(o) === key(c.a)) ? [c.b, c.a] : [c.a, c.b];
  const rule = rules.get(k);
  rules.delete(k);
  const row = [protagonist(a), protagonist(b), c.page, rule ? toCode(rule.defaut) : toCode(c.level), textId(c.risk), textId(c.action)];
  if (rule) {
    const printed = toCode(c.level);
    const used = [rule.defaut, ...rule.cas.map((x) => x[2])].filter(Boolean).map(toCode).join('');
    // La règle ne peut qu'attribuer les niveaux imprimés ; les exceptions sont écrites dans regles.mjs.
    check([...used].every((l) => printed.includes(l) || [c.a, c.b].some((n) => R.NIVEAUX_LUS_DANS_LE_TEXTE.includes(n))), `niveau non imprimé : ${k}`);
    if (rule.cas.length) row.push(rule.cas.map(([x, y, level, withoutIv]) => [expand(x), y ? expand(y) : 0, level ? toCode(level) : null, ...(withoutIv ? [toCode(withoutIv)] : [])]));
  }
  if (lowDose.has(k)) { row[6] ??= 0; row[7] = toCode(lowDose.get(k)); lowDose.delete(k); }
  return row;
});
[...rules, ...lowDose].forEach(([k]) => check(false, `règle de niveau sans couple : ${k}`));
stop();

const LOCAL = R.LOCAL_CONCERNE.map(idOf);
const thesaurus = { SOURCE, SUBSTANCES, PROTAGONISTES, TEXTES, INTERACTIONS, EXTENSIONS, MINERAUX: R.MINERAUX.map(idOf), VOIES_LOCALES: LOCAL, ASPIRINE: idOf('acide acetylsalicylique') };

// ─── 4. Noms ───
const SYNONYMES = [
  ...Object.entries(R.SYNONYMES).flatMap(([name, others]) => others.map((o) => [norm(o), [idOf(name)]])),
  ...Object.entries(R.ASSOCIATIONS).map(([name, list]) => [name, list.map(idOf)]),
  ...Object.entries(R.DOUBLONS).flatMap(([, [kept, ...others]]) => others.map((o) => [norm(o), [idOf(kept)]])),
];
const shapes = new Map();
SUBSTANCES.forEach((name, id) => {
  check(!shapes.has(shape(name)), `noms confondus : ${name} et ${SUBSTANCES[shapes.get(shape(name))]}`);
  shapes.set(shape(name), id);
});
for (const [name, ids] of SYNONYMES) {
  const clash = shapes.get(shape(name));
  check(clash === undefined || ids.includes(clash), `synonyme déjà pris : ${name} → ${SUBSTANCES[clash]}`);
}

const SALTS = new Set(`hydrochloride dihydrochloride chlorhydrate hydrobromide sodium potassium calcium magnesium zinc sulfate sulphate hydrogen hydrogensulfate
bisulfate maleate hydrogenmaleate mesilate mesylate dimesilate besilate besylate tosilate tosylate phosphate diphosphate acetate diacetate citrate tartrate
hydrogentartrate bitartrate succinate hydrogensuccinate fumarate hemifumarate hydrogenfumarate bromide methobromide butylbromide chloride iodide nitrate oxalate
hydrogenoxalate malate lactate gluconate pamoate embonate palmitate decanoate enantate valerate propionate dipropionate furoate pivalate stearate arginine lysine
lysinate erbumine tert butylamine olamine trometamol tromethamine meglumine medoxomil cilexetil axetil proxetil etexilate disoproxil alafenamide monohydrate
dihydrate trihydrate tetrahydrate pentahydrate hemihydrate sesquihydrate monohydrated hydrate hydrated anhydrous micronised micronized base monosodium disodium
trisodium dipotassium hemisulfate hemicalcium sel xinafoate bromhydrate camsilate edisilate esilate esylate ditosylate ditosilate hemitartrate pidolate aspartate
orotate benzoate salicylate undecanoate cipionate caproate hexanoate acetonide hexacetonide carbonate dl racemic l d s r and of for ph eur as powder form
concentrate granules coated pellets`.split(/\s+/));
const dciEn = new Map(Object.entries(R.DCI_EN).map(([en, name]) => [norm(en), idOf(name)]));
/** Nom de substance de l'EMA (anglais, avec ses sels) → substance du thésaurus, ou undefined. */
const matchSubstance = (english) => {
  const words = norm(english).split(' ');
  const bare = words.filter((w) => !SALTS.has(w));
  for (const list of [words, bare]) {
    const text = list.join(' ');
    if (dciEn.has(text)) return dciEn.get(text);
    const id = shapes.get(shape(text)) ?? shapes.get(shape(`acide ${text.replace(/ acid$/, '')}`));
    if (text && id !== undefined) return id;
  }
  return undefined;
};

const LOCAL_ROUTES = /^(Cutaneous|Ocular|Auricular|Dental|Intravitreal|Intracameral|Subconjunctival|Epilesional|Intraocular|Subretinal) Use$/;
const mineralIds = new Set(R.MINERAUX.map(idOf));
const macrogol = idOf('macrogol');
const stats = { lignes: 0, reliees: 0 };
const matched = new Set();
const unmatched = new Map();
const products = [];
for (const [name, substances, routes, country] of readSheet(readFileSync(sheetPath)).map((r) => r.map((c) => (c || '').replace(/\s+/g, ' ').trim()))) {
  if (!/^(Belgium|European Union)$/.test(country || '')) continue;
  stats.lignes++;
  const words = norm(name).split(' ');
  const parts = [...new Set(substances.replace(/Insulin, Human/gi, 'Insulin Human').replace(/\(D,L\)/gi, 'DL').split('|').flatMap((p) => p.split(/,(?!\d)/)).map((s) => s.trim()).filter(Boolean))];
  let ids = [];
  let partial = false;
  const special = Object.entries(R.PRODUITS).find(([p]) => `${words.join(' ')} `.startsWith(`${p} `));
  if (special) ids = special[1].map(idOf);
  else {
    const oral = /Oral/.test(routes);
    for (const s of parts) {
      const id = matchSubstance(s);
      if (id === undefined) { partial = true; unmatched.set(s, name); } else { ids.push(id); matched.add(s); }
    }
    ids = [...new Set(ids)];
    // Électrolyte d'un macrogol, d'une perfusion ou d'une nutrition : pas un apport qui interagit.
    if (!oral || parts.length > 3 || ids.includes(macrogol)) ids = ids.filter((id) => !mineralIds.has(id));
  }
  if (ids.length) stats.reliees++;
  const local = routes !== '' && routes.split(',').every((r) => LOCAL_ROUTES.test(r.trim()));
  products.push({ name, words, ids: ids.sort((a, b) => a - b), flags: (ids.length && partial ? 'p' : '') + (ids.length && local ? 'l' : '') });
}

/** Mots qui ne désignent pas une marque : jamais une clé à eux seuls. */
const GENERIC = new Set(`acide acidum acid co solution kit poudre vitamine gel creme sirop baby junior forte plus direct extra kids night day new le la les de du
mini max complex compound sterile water eau lait huile oil dry sodium potassium calcium magnesium zinc ijzer fer iron human humaan insuline insulin vaccin vaccine
allergie allergy rhume cough hoest toux pain douleur sinus comfort control instant fast rapid retard uno duo trio medical pharma teva sandoz mylan viatris eg
krka medica accord hikma fresenius baxter hospira pfizer bayer sanofi roche abbott novartis gsk apotex zentiva stada aurobindo ab eurogenerics braun kabi
croix witte weisses mann iso tri terra melt gyno upsa suppositoria sirupus apo baume balsam`.split(/\s+/));

// Arbre des mots : on ne garde que le préfixe le plus court qui suffit à connaître la composition.
const root = { next: new Map(), products: [] };
for (const p of products) {
  let node = root;
  for (const w of p.words.slice(0, 6)) {
    if (!node.next.has(w)) node.next.set(w, { next: new Map(), products: [] });
    node = node.next.get(w);
    node.products.push(p);
  }
}
const composition = (p) => `${p.ids.join(',')}|${p.flags}`;
/** Composition du produit qui porte exactement ce nom, sinon la plus petite, si toutes les autres la contiennent. */
const common = (list, label) => {
  const kindsOf = (l) => [...new Map(l.map((p) => [composition(p), p])).values()];
  // « Algostase » seul est un produit précis, « Algostase Mono » en est un autre.
  const exact = kindsOf(list.filter((p) => p.words.join(' ') === label));
  if (exact.length === 1) return exact[0];
  const kinds = kindsOf(list);
  return kinds.filter((k) => kinds.every((other) => k.ids.every((id) => other.ids.includes(id))))
    .sort((a, b) => a.flags.includes('l') - b.flags.includes('l') || b.flags.length - a.flags.length)[0];
};
const byName = createInteractionBase({ thesaurus, noms: { SYNONYMES, MARQUES: [] } });
const dciWords = new Set([...matched, ...unmatched.keys(), ...SUBSTANCES, ...SALTS].flatMap((s) => norm(s).split(' ')).filter((w) => w.length > 4 || SALTS.has(w)).map((w) => shape(w)));
const MARQUES = [];
const suspicious = [];
const walk = (node, prefix, inherited) => {
  for (const [word, child] of node.next) {
    const name = [...prefix, word];
    const label = name.join(' ');
    // Un nom fait de DCI est lu comme tel : « abacavir » ne doit pas valoir « abacavir + lamivudine ».
    const usable = label.length > 2 && !name.every((w) => GENERIC.has(w) || /^\d|^.$/.test(w)) && !name.every((w) => dciWords.has(shape(w)));
    let current = inherited;
    const kind = usable && common(child.products, label);
    if (kind) {
      const value = composition(kind);
      if (value !== (inherited ?? '|')) {
        // Nom déjà lu correctement par sa DCI : inutile de le garder, sauf s'il corrige un nom plus court.
        const read = byName.identify(label);
        const same = !read.partial && [...read.ids].sort((a, b) => a - b).join(',') === kind.ids.join(',') && kind.flags === '' && inherited === undefined;
        if (!same) MARQUES.push(kind.flags ? [label, kind.ids, kind.flags] : [label, kind.ids]);
      }
      current = value;
    }
    walk(child, name, current);
  }
};
walk(root, [], undefined);
// « Muco Rhinathiol » n'est pas « Rhinathiol » : un nom qui en contient un autre a sa propre ligne.
const known = new Map(MARQUES.map((m) => [m[0], m]));
for (const p of products) {
  const inner = p.words.slice(1, 4).find((w, i) => w.length > 4 && known.has(w) && !known.get(w)[1].every((id) => p.ids.includes(id)) && !known.has(p.words.slice(0, i + 2).join(' ')));
  if (!inner) continue;
  const label = p.words.slice(0, p.words.indexOf(inner) + 1).join(' ');
  known.set(label, p.flags ? [label, p.ids, p.flags] : [label, p.ids]);
  MARQUES.push(known.get(label));
}
MARQUES.sort((a, b) => (a[0] < b[0] ? -1 : 1));

// Chaque produit relu par le moteur de l'application doit retrouver sa composition.
const noms = { SOURCE: SOURCE_NOMS, SYNONYMES, MARQUES };
const base = createInteractionBase({ thesaurus, noms });
const missing = [];
const ambiguous = new Set();
const kindsByName = new Map();
for (const p of products) kindsByName.set(p.words.join(' '), new Set([...(kindsByName.get(p.words.join(' ')) ?? []), p.ids.join()]));
for (const p of products) {
  const read = base.identify(p.name);
  const lost = p.ids.filter((id) => !read.ids.has(id)).map((id) => SUBSTANCES[id]);
  if (lost.length && (kindsByName.get(p.words.join(' ')).size > 1 || /^\d/.test(p.name) || p.words.every((w) => GENERIC.has(w) || w.length === 1))) ambiguous.add(`${p.name} (${lost})`);
  else if (lost.length) missing.push(`${p.name} : ${lost}`);
  const more = [...read.ids].filter((id) => !p.ids.includes(id));
  if (more.length) suspicious.push(`${p.name} [${p.ids.map((id) => SUBSTANCES[id])}] lit aussi ${more.map((id) => SUBSTANCES[id])}`);
}
missing.forEach((m) => check(false, `marque mal relue : ${m}`));

// ─── 5. Écriture ───
const lines = (list) => `[\n${list.map((row) => JSON.stringify(row)).join(',\n')},\n]`;
const header = (s) => `// Généré par scripts/interactions/construire.mjs : ne pas modifier à la main.\n// Source : ${s.editeur}, ${s.nom}, édition du ${s.edition}. ${s.url}\n`;
const out = fileURLToPath(new URL('../../src/data/interactions/', import.meta.url));
mkdirSync(out, { recursive: true });
const files = {
  'thesaurus.js': `${header(SOURCE)}// Textes officiels, non réécrits. Niveaux : 0 contre-indication, 1 association déconseillée, 2 précaution d'emploi, 3 à prendre en compte.
export const SOURCE = ${JSON.stringify(SOURCE)};
export const SUBSTANCES = ${JSON.stringify(SUBSTANCES)};
/** Substances ajoutées pour la Belgique : classes d'une substance voisine, à relire par un médecin. */
export const EXTENSIONS = ${JSON.stringify(EXTENSIONS)};
export const MINERAUX = ${JSON.stringify(thesaurus.MINERAUX)};
/** Substances dont les formes locales sont aussi concernées (thésaurus, page 2). */
export const VOIES_LOCALES = ${JSON.stringify(LOCAL)};
export const ASPIRINE = ${thesaurus.ASPIRINE};
/** [nom, substances, mode] ; « ensemble » : toutes requises ; « ouvert » : sans liste, avec un libellé. */
export const PROTAGONISTES = ${lines(PROTAGONISTES)};
export const TEXTES = ${lines(TEXTES)};
/** [protagoniste, protagoniste, page du PDF, niveau, risque, conduite, cas particuliers, niveau avec une faible dose d'aspirine] */
export const INTERACTIONS = ${lines(INTERACTIONS)};
`,
  'noms.js': `${header(SOURCE_NOMS)}export const SOURCE = ${JSON.stringify(SOURCE_NOMS)};
/** Autres écritures d'une substance. */
export const SYNONYMES = ${lines(SYNONYMES)};
/** [début du nom commercial, substances, p = composition en partie seulement, l = voie locale] */
export const MARQUES = ${lines(MARQUES)};
`,
};
if (process.env.DETAIL) {
  writeFileSync(process.env.DETAIL, JSON.stringify({ suspicious, missing, MARQUES: MARQUES.map(([n, ids, f]) => `${n} → ${ids.map((i) => SUBSTANCES[i]).join(' + ')} ${f ?? ''}`), unmatched: [...unmatched], unique: [...unique.values()] }));
}
stop();
for (const [name, text] of Object.entries(files)) writeFileSync(out + name, text);

console.log(`Thésaurus : ${pages} pages, ${heads.length} protagonistes en tête, ${couples.length} lignes « + »`);
console.log(`Couples uniques : ${unique.size}, dont ${mirrored} relus à l'identique sous leur second nom (${fuller} avec une conduite imprimée d'un seul côté)`);
console.log(`Sans second passage (${alone.length}) :\n  ${alone.map((c) => `p. ${c.page} ${c.a} + ${c.b}`).join('\n  ')}`);
console.log(`Classes : ${classes.size} ; substances : ${indexed} à l'index, ${SUBSTANCES.length} avec les ajouts`);
console.log(`Cas particuliers de niveau : ${R.NIVEAUX.length} ; niveaux composés gardés « selon le cas » : ${INTERACTIONS.filter((r) => r[3].length > 1 && !r[6]).length}`);
console.log(`Produits belges et européens : ${stats.lignes}, dont ${stats.reliees} reliés à une substance du thésaurus ; ${MARQUES.length} noms gardés`);
console.log(`Noms trop courts ou communs à plusieurs compositions, substance non lue (${ambiguous.size}) : ${[...ambiguous].join(' ; ')}`);
for (const [name, text] of Object.entries(files)) console.log(`${name} : ${Buffer.byteLength(text)} octets`);
