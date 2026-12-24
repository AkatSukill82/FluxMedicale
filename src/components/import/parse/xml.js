/**
 * Lecteur XML des reprises de dossiers.
 *
 * Il lit le fichier par morceaux et rend un dossier à la fois : un export de plusieurs
 * milliers de patients ne tient jamais en entier en mémoire. Il refuse tout DOCTYPE, donc
 * toute entité déclarée ou externe, et limite profondeur, balises et taille d'un dossier.
 *
 * Un élément lu : { name, attrs, parts }, où `parts` garde l'ordre des textes et des éléments.
 */
export class ImportError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

export const XML_LIMITS = {
  depth: 64,
  tag: 64 * 1024,
  attributes: 64,
  // Par dossier : éléments, puis caractères de texte (pièces jointes comprises)
  nodes: 1_000_000,
  text: 256 * 1024 * 1024,
};

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const MARKUP = ['<!--', '<![CDATA['];
const NAME = /^[^\s/>=<&'"]+/;

const malformed = (detail) => new ImportError(`Le fichier est abîmé ou incomplet (${detail}).`, 'malformed');
const tooBig = (detail) => new ImportError(`Le fichier dépasse les limites de sécurité (${detail}).`, 'limit');

function decode(raw) {
  if (!raw.includes('&')) return raw;
  return raw.replace(/&([^;&\s]{0,12});?/g, (match, name) => {
    if (!match.endsWith(';')) throw malformed('caractère & isolé');
    if (name[0] === '#') {
      const code = /^#x[0-9a-f]+$/i.test(name) ? parseInt(name.slice(2), 16) : /^#\d+$/.test(name) ? Number(name.slice(1)) : NaN;
      const allowed = code === 9 || code === 10 || code === 13 || (code >= 32 && code < 0xd800) || (code > 0xdfff && code <= 0x10ffff);
      if (!allowed) throw malformed('caractère interdit');
      return String.fromCodePoint(code);
    }
    if (!Object.hasOwn(ENTITIES, name)) throw malformed(`entité inconnue « ${name} »`);
    return ENTITIES[name];
  });
}

const localName = (name) => name.slice(name.indexOf(':') + 1);

function parseAttributes(source, limit) {
  const attrs = Object.create(null);
  let rest = source.trimStart();
  let count = 0;
  while (rest) {
    const name = rest.match(NAME)?.[0];
    const value = name && rest.slice(name.length).match(/^\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/);
    if (!value) throw malformed('attribut illisible');
    if (++count > limit) throw tooBig("trop d'attributs");
    if (name in attrs) throw malformed('attribut répété');
    attrs[name] = decode(value[1] ?? value[2]);
    rest = rest.slice(name.length + value[0].length).trimStart();
  }
  return attrs;
}

/** Position du « > » qui ferme la balise, hors guillemets ; -1 s'il n'est pas encore arrivé. */
function tagEnd(text, from) {
  let quote = 0;
  for (let i = from; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (quote) { if (c === quote) quote = 0; }
    else if (c === 34 || c === 39) quote = c;
    else if (c === 62) return i;
  }
  return -1;
}

/**
 * @param records   noms des éléments rendus un par un à `onRecord`
 * @param onRecord  reçoit chaque élément complet et le nom de son parent ; le lecteur l'oublie aussitôt
 * @returns { feed(morceau), end(), root } : `root` est le nom de la racine, sans préfixe
 */
export function createXmlReader({ records, onRecord, limits = {} }) {
  const max = { ...XML_LIMITS, ...limits };
  const wanted = new Set(records);
  const stack = []; // { raw, node|null, record }
  let rest = '';
  let mode = 'content';
  let root = null;
  let closed = false;
  let nodes = 0;
  let size = 0;
  let pending = []; // texte brut, décodé d'un coup : une entité peut être coupée entre deux morceaux

  const top = () => stack[stack.length - 1];

  const addText = (text) => {
    const { node } = top();
    const last = node.parts.length - 1;
    if (typeof node.parts[last] === 'string') node.parts[last] += text;
    else node.parts.push(text);
  };
  const flush = () => {
    if (!pending.length) return;
    const raw = pending.join('');
    pending = [];
    // Retours à la ligne entre deux balises : mise en page du fichier, pas du contenu
    if (/^\s*$/.test(raw) && (raw.includes('\n') || !raw)) return;
    addText(decode(raw));
  };
  const text = (raw) => {
    if (!raw) return;
    if (!stack.length) {
      if (raw.replace(/^\uFEFF/, '').trim()) throw malformed('texte hors du document');
      return;
    }
    if (!top().node) return;
    size += raw.length;
    if (size > max.text) throw tooBig('dossier trop volumineux');
    pending.push(raw);
  };

  const close = () => {
    const { node, record } = stack.pop();
    if (record) {
      nodes = 0;
      size = 0;
      onRecord(node, stack.length ? localName(top().raw) : null);
    }
    if (!stack.length) closed = true;
  };
  const openTag = (body) => {
    if (closed) throw malformed('plusieurs racines');
    const selfClosing = body.endsWith('/');
    const inner = selfClosing ? body.slice(0, -1) : body;
    const raw = inner.match(NAME)?.[0];
    if (!raw) throw malformed('balise illisible');
    if (stack.length >= max.depth) throw tooBig('trop de niveaux');
    flush();
    const name = localName(raw);
    root ??= name;
    const parent = top()?.node;
    const record = !parent && wanted.has(name);
    let node = null;
    if (parent || record) {
      if (++nodes > max.nodes) throw tooBig("trop d'éléments");
      node = { name, attrs: parseAttributes(inner.slice(raw.length), max.attributes), parts: [] };
      parent?.parts.push(node);
    }
    stack.push({ raw, node, record });
    if (selfClosing) close();
  };
  const closeTag = (raw) => {
    if (!stack.length || top().raw !== raw.trimEnd()) throw malformed('balises croisées');
    flush();
    close();
  };

  function feed(chunk) {
    // Pas « rest + chunk » : V8 en ferait une chaîne composée, des dizaines de fois plus lente à parcourir
    const buffer = rest ? [rest, chunk].join('') : chunk;
    let at = 0;
    rest = '';
    while (at < buffer.length) {
      if (mode !== 'content') {
        const mark = { comment: '-->', cdata: ']]>', pi: '?>' }[mode];
        const end = buffer.indexOf(mark, at);
        const until = end < 0 ? Math.max(at, buffer.length - mark.length + 1) : end;
        if (mode === 'cdata') {
          size += until - at;
          if (size > max.text) throw tooBig('dossier trop volumineux');
          if (top()?.node && until > at) addText(buffer.slice(at, until));
        }
        if (end < 0) { rest = buffer.slice(until); return; }
        at = end + mark.length;
        mode = 'content';
        continue;
      }
      const open = buffer.indexOf('<', at);
      if (open < 0) { text(buffer.slice(at)); return; }
      text(buffer.slice(at, open));
      const mark = buffer.charCodeAt(open + 1); // NaN si le morceau s'arrête sur « < »
      if (mark === 33) { // <!
        const head = buffer.slice(open, open + 9);
        if (head.startsWith('<!--')) { mode = 'comment'; at = open + 4; continue; }
        if (head === '<![CDATA[') {
          if (!stack.length) throw malformed('texte hors du document');
          flush();
          mode = 'cdata';
          at = open + 9;
          continue;
        }
        if (MARKUP.some((m) => m.startsWith(head))) { rest = buffer.slice(open); return; }
        throw new ImportError('Ce fichier contient une déclaration DOCTYPE. Elle est refusée par sécurité : aucun export KMEHR normal n\'en contient.', 'doctype');
      }
      if (mark === 63) { mode = 'pi'; at = open + 2; continue; }
      const end = tagEnd(buffer, open + 1);
      if (end < 0) {
        if (buffer.length - open > max.tag) throw tooBig('balise trop longue');
        rest = buffer.slice(open);
        return;
      }
      if (end - open > max.tag) throw tooBig('balise trop longue');
      if (mark === 47) closeTag(buffer.slice(open + 2, end));
      else openTag(buffer.slice(open + 1, end));
      at = end + 1;
    }
  }

  return {
    feed,
    end() {
      if (rest.trim() || mode !== 'content' || stack.length || !closed) throw malformed("la fin du fichier manque");
    },
    get root() { return root; },
  };
}

// Lecture d'un élément

export const elements = (node) => (node?.parts || []).filter((part) => typeof part !== 'string');
export const kids = (node, name) => elements(node).filter((child) => child.name === name);
export const kid = (node, ...path) => path.reduce((current, name) => current && kids(current, name)[0], node);

/** Texte propre à l'élément, sans celui de ses enfants. */
export const textOf = (node) => (node?.parts || []).filter((part) => typeof part === 'string').join('').trim();

/** Texte complet, enfants compris : utile aux textes mis en page. */
export function deepText(node) {
  const read = (part) => {
    if (typeof part === 'string') return part;
    const inner = part.parts.map(read).join('');
    return /^(br|p|div|li|tr|h\d|table|paragraph)$/i.test(part.name) ? `${inner}\n` : inner;
  };
  return read({ name: '', parts: node?.parts || [] }).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
