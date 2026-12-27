/**
 * Liste les phrases françaises de l'application qui n'ont pas encore de traduction.
 *
 *   npm run traductions            ce qui manque, fichier par fichier
 *   npm run traductions -- --json  la même liste, pour un script ou un agent
 *
 * Une traduction s'ajoute dans src/i18n/nl.json et en.json : `phrases` (français → autre langue, {0} {1} pour
 * les valeurs) ou `motifs` (textes composés par le serveur ou dans un document à imprimer). Les textes
 * des modèles de consultation vont dans nl.modeles.json et en.modeles.json, chargés seulement avec eux.
 * Ce qui ressemble à une phrase et ne s'affiche jamais va dans scripts/i18n/ignore.json.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync, traverse } from '@babel/core';
import * as t from '@babel/types';
import { LANGUAGES, QUESTIONNAIRES } from '../src/data/questionnaires.js';
import { childrenPhrase, sumPhrase, templatePhrase } from './i18n/phrases.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
/** Déjà dans les deux langues, ou sources officielles qui restent dans leur langue. */
const APART = /src\/(i18n|components\/i18n|data\/tarifs|data\/interactions|components\/ui)\/|insurerErrors\/officialCodes\.js|components\/import\/parse\/|lib\/VisualEditAgent|data\/(questionnaires|patientEmails)|shared\/patientEmail\.ts|questionnaire\/texts\.js|rendezvous\/(texts|calendar)\.js|messages\/texts\.js|medications\/treatmentSheet\.js/;
const SOURCES = ['src', 'base44/functions', 'base44/shared'];
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

const filesIn = (dir) => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const name = `${dir}/${entry.name}`;
  return entry.isDirectory() ? filesIn(name) : /\.(jsx?|ts)$/.test(entry.name) ? [name] : [];
});

const WORD = /\p{L}{2,}/u;
const ACCENT = /[à-öø-ÿœÀ-ÖØ-ßŒ]/;
/** Propriétés dont la valeur s'affiche, même en un seul mot minuscule. */
const SHOWN = /^(label|title|text|description|name|nom|hint|help|empty|message|unit|short|plural|one|many|intro|detail|details|note|placeholder|aria-label|alt|sub|subtitle|subject|body|reason|what|action|advice|why|fix)$/i;
/** Propriétés qui ne s'affichent jamais. */
const HIDDEN = /^(className|class|id|key|type|variant|size|href|to|src|role|value|queryKey|purpose|prompt|system|instructions|path|route|icon|color|accept|autoComplete|inputMode|method|url|fill|stroke|d|viewBox|dataKey|entity|entity_name|target_entity|resource_type|access_action|mode|align|side|format|pattern|htmlFor|for|name_field|style|rel|target|action_type|event)$/;
const NOT_TEXT = [
  /^(https?:|mailto:|tel:|data:|blob:|\/|\.\/|\.\.\/|@\/|#|\.)/, /^[\w.+-]+@[\w.-]+$/, /^\w+\.(jsx?|ts|pdf|png|json|html|css|csv|xml|docx?|xlsx)$/i,
  /^[dMyHhmsSaE\s:./,'-]+$/, /^[A-Z][A-Za-z]+[A-Z]\w*$/, /^[A-Z0-9]+(_[A-Z0-9]+)+$/, /^\d*[a-z]{1,2}$/,
  /^(application|image|text|audio|video|font)\/[\w.+*-]+$/, /^&\w+;$/, /^(var|calc|url|rgba?|hsla?)\(/,
  /^[A-Z]\d{2}[A-Z]{0,2}\d{0,2}$/, /^\{\d+\}[:/]/, /^\S+\.(pdf|csv|json|xlsx|docx|txt|xml|jsx?|html)$/, /^[\w{}-]+$(?<=[_{}].*)(?<!\{\d\}s?)/, /^[^\s;]+(;[^\s;]*){3,}$/, /^[a-z-]+: ?[^;]+;[a-z-]+:/,
  /^(address|identity|flex|rotate|SUM|anti)\b.*[>()\]]/, /^[A-Z]{2}$/, /^[µ\dA-Za-z³]+\/[A-Zµ\da-z³]+$(?<!\p{Lu}\p{Ll}{3,}|semaine|jour)/u, /^\S+[?&]\w+=/, /^[a-z]+:\{/,
];
/** Classes de mise en forme : « flex gap-2 text-sm ». « rendez-vous » n'en est pas une. */
const CSS_WORD = /[:[]|^!?-?(bg|text|border|rounded|flex|grid|p[xytblr]?|m[xytblr]?|w|h|min|max|gap|items|justify|content|font|leading|tracking|overflow|whitespace|space|shadow|ring|inline|shrink|grow|basis|self|object|cursor|select|transition|duration|ease|opacity|z|top|left|right|bottom|inset|col|row|sr|tabular|animate|fill|stroke|break|list|divide|place|order|pointer|touch|line|underline|scroll|size|translate|scale|rotate|origin|outline|group|peer|align|table)-|^(flex|grid|hidden|block|relative|absolute|truncate|border|rounded|italic|underline|sticky|fixed|tabular|inline|carte|fiches|transition)$/;
const isCss = (s) => { const words = s.split(/\s+/); return /^[!a-z0-9\s:[\]\-/.%_()#,&>*=+'"]+$/.test(s) && words.filter((w) => CSS_WORD.test(w)).length >= words.length / 2; };

/** Ressemble à un texte affiché ? Dans le doute, oui : `ignore` retient les exceptions. */
function isText(text, { shown = false } = {}) {
  const s = text.trim();
  if (!WORD.test(s.replace(/\{\d+\}/g, ' ')) || NOT_TEXT.some((form) => form.test(s)) || isCss(s)) return false;
  if (/^[a-z][A-Za-z0-9_.-]*$/.test(s)) return shown && !/[_.]|[a-z][A-Z]/.test(s);
  return true;
}

export function collect() {
  const found = new Map();
  const add = (kind, text, file, line) => {
    const key = text.trim();
    if (!found.has(`${kind}:${key}`)) found.set(`${kind}:${key}`, { kind, text: key, file, line });
  };

  for (const file of SOURCES.flatMap(filesIn).filter((name) => !APART.test(name))) {
    const onServer = file.startsWith('base44');
    const ast = parseSync(readFileSync(path.join(root, file), 'utf8'), {
      filename: file, babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: file.endsWith('.ts') ? ['typescript'] : ['jsx'] },
    });
    const done = new WeakSet();

    const skipped = (p) => {
      if (p.parentPath.isImportDeclaration() || p.parentPath.isExportDeclaration() || p.parentPath.isTSLiteralType()) return true;
      const holder = p.findParent((up) => up.isObjectProperty() || up.isJSXAttribute() || up.isCallExpression() || up.isJSXExpressionContainer() || up.isStatement());
      if (p.parentPath.isObjectProperty() && p.key === 'key') return true;
      if (p.parentPath.isMemberExpression() && p.key === 'property') return true;
      if (holder?.isObjectProperty() && HIDDEN.test(holder.node.key.name || holder.node.key.value || '')) return holder.node.key.name !== 'value' || true;
      const attribute = p.findParent((up) => up.isJSXAttribute() || up.isJSXElement() || up.isStatement());
      if (attribute?.isJSXAttribute() && HIDDEN.test(attribute.node.name.name)) return true;
      const call = p.findParent((up) => up.isCallExpression() || up.isStatement() || up.isJSXElement());
      if (call?.isCallExpression()) {
        const callee = call.get('callee').toString();
        if (/^(console\.|cn$|cva$|clsx$|fetch$|require$|import$|t$|localStorage\.|sessionStorage\.|document\.(query|createElement|getElement)|window\.open|new RegExp|createPageUrl|useQuery)|\.(startsWith|endsWith|includes|split|join|replace|replaceAll|match|test|indexOf|getItem|setItem|removeItem|querySelector\w*|closest|addEventListener|removeEventListener|setAttribute|getAttribute|localeCompare|padStart|padEnd|invoke|get|has|set|setFont|setLineCap)$/.test(callee)) return true;
      }
      return false;
    };
    const shownHere = (p) => {
      const holder = p.findParent((up) => up.isObjectProperty() || up.isJSXAttribute() || up.isJSXElement() || up.isStatement());
      if (holder?.isJSXElement()) return true;
      const name = holder?.node.key?.name || holder?.node.key?.value || holder?.node.name?.name || '';
      if (SHOWN.test(name)) return true;
      const call = p.parentPath.isCallExpression() ? p.parentPath.get('callee').toString() : '';
      return /plural|toast/.test(call);
    };
    const line = (p) => p.node.loc?.start.line;

    const addPhrase = (p, phrase) => {
      if (!phrase) return;
      const html = phrase.parts && /<\/?[a-z][^>]*>/i.test(phrase.parts.join(''));
      for (const key of phrase.keys) {
        if (html) {
          // Document à imprimer : chaque texte entre deux balises est une phrase.
          for (const part of key.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').split(/<[^>]*>/)) {
            const text = part.replace(/\s+/g, ' ').trim();
            if (!isText(text, { shown: true })) continue;
            let n = 0;
            const own = text.replace(/\{\d+\}/g, () => `{${n++}}`);
            add(n ? 'motif' : 'phrase', own, file, line(p));
          }
        } else if (isText(key, { shown: true })) add(onServer && phrase.args ? 'motif' : 'phrase', key, file, line(p));
      }
    };

    traverse(ast, {
      'JSXElement|JSXFragment'(p) {
        const phrase = childrenPhrase(p.node);
        if (phrase) { addPhrase(p, phrase); return; }
      },
      'JSXText'(p) {
        const parent = p.parentPath;
        if (childrenPhrase(parent.node)) return;
        for (const child of t.react.buildChildren(parent.node)) if (t.isStringLiteral(child) && isText(child.value, { shown: true })) add('phrase', child.value, file, line(p));
      },
      BinaryExpression(p) {
        if (p.node.operator !== '+' || p.parentPath.isBinaryExpression({ operator: '+' }) || skipped(p)) return;
        const phrase = sumPhrase(p.node);
        if (!phrase) return;
        addPhrase(p, phrase);
        p.traverse({ StringLiteral: (q) => { if (q.findParent((up) => up.isBinaryExpression() || up.isConditionalExpression())) done.add(q.node); }, TemplateLiteral: (q) => { if (q.parentPath.isBinaryExpression()) done.add(q.node); } });
      },
      TemplateLiteral(p) {
        if (done.has(p.node) || p.parentPath.isTaggedTemplateExpression() || skipped(p)) return;
        const phrase = templatePhrase(p.node);
        const long = p.node.quasis.some((quasi) => quasi.value.raw.split('\n').length > 12) && !/<\/?[a-z]/i.test(p.node.quasis.map((q) => q.value.raw).join(''));
        if (!long) addPhrase(p, phrase);
      },
      StringLiteral(p) {
        if (done.has(p.node) || skipped(p)) return;
        if (isText(p.node.value, { shown: shownHere(p) })) add('phrase', p.node.value, file, line(p));
      },
    });
  }
  // Valeurs des listes de choix enregistrées en français (« Planifié », « Homme »…).
  for (const name of readdirSync(path.join(root, 'base44/entities'))) {
    const walk = (node, key) => {
      if (Array.isArray(node)) node.forEach((item) => { if (key === 'enum' && typeof item === 'string' && isText(item)) add('phrase', item, `base44/entities/${name}`, 0); else walk(item); });
      else if (node && typeof node === 'object') Object.entries(node).forEach(([k, v]) => k !== 'rls' && walk(v, k));
    };
    const text = readFileSync(path.join(root, 'base44/entities', name), 'utf8');
    walk(JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')));
  }
  // Le patient lit chaque questionnaire dans sa langue ; le cabinet, lui, lit ces titres dans la sienne.
  const forPractice = (text) => add('phrase', text, 'src/data/questionnaires.js', 0);
  LANGUAGES.forEach(({ label }) => forPractice(label));
  for (const { label, content, questions } of Object.values(QUESTIONNAIRES)) {
    [label, content, ...questions.flatMap((q) => [q.label, ...(q.choices || []).map((choice) => choice.label)])].forEach(forPractice);
  }
  // Les nouveautés : bien de les traduire, mais une version peut partir sans.
  for (const version of read('src/data/versions.json')) {
    const texts = [version.title, ...version.items.map((item) => item.text)];
    texts.forEach((text) => { if (!found.has(`phrase:${text}`)) found.set(`phrase:${text}`, { kind: 'note', text, file: 'src/data/versions.json', line: 0 }); });
  }
  return [...found.values()];
}

/** Phrases sans traduction, avec les langues qui manquent : `{ …phrase, languages: ['en'] }`. */
export function missing() {
  const dictionaries = ['nl', 'en'].map((language) => {
    const { phrases, motifs } = read(`src/i18n/${language}.json`);
    return { language, phrases: { ...phrases, ...read(`src/i18n/${language}.modeles.json`).phrases }, motifs };
  });
  const ignored = new Set(read('scripts/i18n/ignore.json'));
  return collect().filter(({ text }) => !ignored.has(text)).map((phrase) => ({
    ...phrase,
    languages: dictionaries.filter(({ phrases, motifs }) => !(phrase.text in phrases) && !(phrase.kind === 'motif' && phrase.text in motifs)).map(({ language }) => language),
  })).filter(({ languages }) => languages.length > 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = missing();
  if (process.argv.includes('--json')) console.log(JSON.stringify(list, null, 1));
  else {
    for (const [file, items] of Map.groupBy(list, (item) => item.file)) {
      console.log(`\n${file}`);
      items.forEach(({ line, text, languages }) => console.log(`  ${line}  ${languages.join(' ')}  ${text.slice(0, 160)}`));
    }
    console.log(list.length ? `\n${list.length} phrases sans traduction.` : 'Toutes les phrases sont traduites.');
  }
  process.exitCode = list.length ? 1 : 0;
}
