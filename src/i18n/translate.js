import { LANG } from './language.js';

/**
 * Traduit ce qui s'affiche, jamais ce qui s'enregistre.
 *
 * Le code et les données restent en français. Au moment de dessiner l'écran, une phrase
 * trouvée telle quelle dans le dictionnaire est remplacée ; tout le reste (noms, notes du
 * médecin, montants) passe sans changement. En français, rien de tout cela ne sert.
 *
 * Dictionnaire (nl.json, en.json) : `phrases` = français → autre langue, avec {0}, {1}… à la place des
 * valeurs ; `motifs` = phrases que le serveur ou un document compose, reconnues par leur forme.
 */
let phrases = null;
let motifs = [];
/** Phrases composées par `tpl`, et recherches déjà faites. */
const made = new Map();
const seen = new Map();
/** Noms propres qui sont aussi des mots du dictionnaire. Voir names.js. */
const own = new Set();
const LIMIT = 20000;

const keep = (map, key, value) => {
  if (map.size >= LIMIT) for (const old of [...map.keys()].slice(0, LIMIT / 2)) map.delete(old);
  map.set(key, value);
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function setDictionary(dictionary) {
  phrases = dictionary ? new Map(Object.entries(dictionary.phrases)) : null;
  motifs = Object.entries(dictionary?.motifs || {}).map(([french, text]) => ({
    start: french.split('{')[0],
    form: new RegExp(`^${french.split(/\{\d+\}/).map(escapeRegExp).join('([\\s\\S]*?)')}$`),
    text,
  }));
  made.clear();
  seen.clear();
  own.clear();
}

/** Ces textes restent tels quels, partout. Seuls ceux que le dictionnaire connaît comptent. */
export function keepAsWritten(texts) {
  if (!phrases) return;
  const before = own.size;
  for (const text of texts) {
    const name = typeof text === 'string' ? text.trim() : '';
    if (name && (phrases.has(name) || phrases.has(flip(name)))) own.add(name);
  }
  if (own.size > before) seen.clear();
}

export const isTranslating = () => phrases !== null;

/** Textes officiels ou chargés plus tard, dans la langue de l'interface : [[français, traduction], …]. */
export function addPhrases(pairs) {
  if (!phrases) return;
  for (const [french, text] of pairs) if (text && !phrases.has(french)) phrases.set(french, text);
  // Un texte déjà cherché sans succès a peut-être sa traduction maintenant.
  seen.clear();
}

const fill = (text, values) => text.replace(/\{(\d+)\}/g, (_, i) => values[i]);

/** Même phrase, première lettre dans l'autre casse : « Sans vaccin » en tête, « sans vaccin » au milieu. */
const flip = (text) => {
  const first = text.charAt(0);
  return (first === first.toLowerCase() ? first.toUpperCase() : first.toLowerCase()) + text.slice(1);
};

/** En anglais, ces mots gardent leur majuscule partout. */
const PROPER = /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|^(January|February|March|April|May|June|July|August|September|October|November|December|English|French|Dutch|German|Belgian|I)\b/;

/** « 's Middags » : la majuscule suit le « 's ». Un sigle (BIM) garde les siennes. */
function recase(text, isCapital) {
  if (LANG === 'en' && PROPER.test(text)) return text;
  const at = /^['’]s /.test(text) ? 3 : 0;
  if (/^\p{Lu}{2}/u.test(text.slice(at))) return text;
  const letter = text.charAt(at);
  return text.slice(0, at) + (isCapital ? letter.toUpperCase() : letter.toLowerCase()) + text.slice(at + 1);
}

/** Traduit, ou identique dans les deux langues (« MyCareNet »). */
const isKnown = (text) => phrases.has(text) || own.has(text) || tr(text) !== text;

function find(text) {
  if (own.has(text)) return text;
  const direct = phrases.get(text) ?? made.get(text);
  if (direct !== undefined) return direct;
  const other = flip(text);
  if (other !== text) {
    const found = phrases.get(other) ?? made.get(other);
    if (found !== undefined) return recase(found, text.charAt(0) !== text.charAt(0).toLowerCase());
  }
  // « 3 patients » : le nombre reste, le reste se traduit.
  const counted = /^(\d[\d\s.,\u202f\u00a0]*?)(\s+)(\D.*)$/s.exec(text);
  if (counted) {
    const [, number, , rest] = counted;
    const known = phrases.get(`{0} ${rest}`) ?? phrases.get(rest);
    if (known !== undefined) return known.includes('{0}') ? fill(known, [number]) : `${number} ${known}`;
  }
  for (const { start, form, text: translated } of motifs) {
    if (!text.startsWith(start)) continue;
    const match = form.exec(text);
    if (match) return fill(translated, match.slice(1).map(tr));
  }
  // « Nom : », suivi d'une valeur dans un autre élément.
  const label = /^(.*\S)\s*:$/s.exec(text);
  if (label && tr(label[1]) !== label[1]) return `${tr(label[1])}:`;
  if (text.includes(' · ')) return text.split(' · ').map(tr).join(' · ');
  // « Vaccins (partiel) », puis « Grippe, Tétanos » : chaque morceau est connu, sinon la phrase reste entière.
  const noted = /^([^()]+) (\([^()]+\))$/.exec(text);
  if (noted && noted.slice(1).every(isKnown)) return `${tr(noted[1])} ${tr(noted[2])}`;
  // « Modifier : Antécédents » de même. « Motif : toux sèche » reste entier : c'est peut-être une note.
  for (const [separator, written] of [[' : ', ': '], [', ', ', ']]) {
    const parts = text.split(separator);
    if (parts.length > 1 && parts.every((part) => isKnown(part) || !/\p{L}{3}/u.test(part))) return parts.map(tr).join(written);
  }
  return text;
}

/** Une phrase dans la langue de l'interface, ou telle quelle si elle n'est pas au dictionnaire. */
export function tr(text) {
  if (!phrases || typeof text !== 'string') return text;
  const known = seen.get(text);
  if (known !== undefined) return known;
  const core = text.trim();
  if (!core) return text;
  const found = find(core);
  const result = found === core ? text : text.replace(core, () => found);
  // Une phrase composée peut arriver plus tard : son absence n'est pas retenue.
  if (found !== core || !/\s/.test(core)) keep(seen, text, result);
  return result;
}

/**
 * Phrase à trous. Le compilateur l'appelle à la place d'un gabarit `…${valeur}…` dont la
 * phrase est au dictionnaire (scripts/i18n/plugin.mjs). Elle rend toujours le français, et
 * retient sa traduction pour l'affichage : une valeur enregistrée ne change jamais de langue.
 *
 * `shape` : pour chaque valeur, « a » valeur, « m » terminaison (« s » du pluriel).
 */
export function tpl(parts, values, shape) {
  let text = parts[0];
  for (let i = 0; i < values.length; i += 1) text += `${values[i]}${parts[i + 1]}`;
  if (phrases && !made.has(text.trim())) {
    const args = [];
    let key = parts[0];
    values.forEach((value, i) => {
      if (shape[i] === 'm') key += `${value}`;
      else { key += `{${args.length}}`; args.push(tr(`${value}`)); }
      key += parts[i + 1];
    });
    // « {0}, {1} » n'a rien à traduire, mais ses valeurs peut-être.
    const found = phrases.get(key.trim()) ?? (args.some((arg, i) => arg !== `${values[i]}`) ? key.trim() : undefined);
    if (found !== undefined) keep(made, text.trim(), fill(found, args));
  }
  return text;
}

/** Phrases reliées par un mot : `list.join(' ou ')`, retenu avec sa traduction. */
export function joinPhrases(list, separator) {
  const text = list.join(separator);
  if (phrases && list.length > 1) keep(made, text.trim(), list.map(tr).join(tr(separator)).trim());
  return text;
}

/**
 * Texte mêlé de valeurs ou d'éléments : « Bonjour <b>Marie</b>, … ». Les éléments gardent
 * leur place dans la phrase traduite, qui n'est pas toujours celle du français.
 *
 * `shape` : pour chaque enfant, « t » texte, « a » valeur ou élément, « m » terminaison,
 * « x » hors de la phrase (icône au début ou à la fin).
 */
function mix(children, shape) {
  const args = [];
  let key = '';
  const start = shape.search(/[^x]/);
  const end = shape.length - /x*$/.exec(shape)[0].length;
  children.slice(start, end).forEach((child, i) => {
    if (shape[start + i] === 'a') { key += `{${args.length}}`; args.push(child); }
    else key += typeof child === 'string' ? child : '';
  });
  const core = key.trim();
  const found = phrases.get(core);
  if (found === undefined) return null;
  const [before, after] = [key.slice(0, key.indexOf(core)), key.slice(key.indexOf(core) + core.length)];
  const phrase = `${before}${found}${after}`.split(/(\{\d+\})/).filter(Boolean)
    .map((part) => { const slot = /^\{(\d+)\}$/.exec(part); return slot ? tr(args[slot[1]]) : part; });
  return [...children.slice(0, start), ...phrase, ...children.slice(end)];
}

const TEXT_PROPS = ['placeholder', 'aria-label', 'alt', 'aria-description'];
/** Sur un composant, `title` peut être une donnée : il se traduit plus bas, quand il devient du texte. */
const HTML_PROPS = ['title', 'label'];
const RAW = new Set(['style', 'script', 'textarea']);

/** Reçoit les propriétés de chaque élément juste avant React. Voir jsx-runtime.js. */
export function localize(type, props) {
  const shape = props.__tr;
  if (shape !== undefined) delete props.__tr;
  if (!phrases || props.translate === 'no' || RAW.has(type)) return props;
  for (const name of TEXT_PROPS) if (typeof props[name] === 'string') props[name] = tr(props[name]);
  if (typeof type === 'string') for (const name of HTML_PROPS) if (typeof props[name] === 'string') props[name] = tr(props[name]);
  // Graphiques (Recharts) : noms des séries, repères des axes et titre de l'infobulle.
  if (props.dataKey !== undefined && typeof props.name === 'string') props.name = tr(props.name);
  const chart = typeof type === 'string' ? undefined : type.displayName;
  if (chart === 'XAxis' || chart === 'YAxis') props.tickFormatter ??= tr;
  if (chart === 'Tooltip' && props.children === undefined) props.labelFormatter ??= tr;
  const { children } = props;
  if (typeof children === 'string') {
    // Sans `value`, le navigateur enregistrerait le texte affiché.
    if (type === 'option' && props.value === undefined) props.value = children;
    props.children = tr(children);
  } else if (Array.isArray(children)) {
    props.children = (shape && mix(children, shape)) || (children.some((child) => typeof child === 'string') ? children.map(tr) : children);
  }
  return props;
}

/** Document HTML complet (reçu, attestation) : seuls ses textes changent. */
export function translateHtml(html) {
  if (!phrases || typeof html !== 'string') return html;
  const page = translatedPage(html);
  return page ? `<!DOCTYPE html>${page.documentElement.outerHTML}` : html;
}

/** Morceau de HTML que l'app écrit dans un dossier : une attestation à relire et à signer. */
export function translateFragment(html) {
  return phrases ? translatedPage(html).body.innerHTML : html;
}

function translatedPage(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  if (page.documentElement.getAttribute('translate') === 'no') return null;
  page.documentElement.lang = LANG;
  const texts = page.createTreeWalker(page.documentElement, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    if (!RAW.has(node.parentNode.localName) && !node.parentElement.closest('[translate="no"]')) {
      node.data = tr(node.data.replace(/\s+/g, ' '));
    }
  }
  return page;
}
