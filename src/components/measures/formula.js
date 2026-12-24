/**
 * Formules écrites par le médecin : « Poids / (Taille / 100)² ».
 *
 * Le texte est lu et calculé ici, sans jamais être exécuté comme du code. Une formule est
 * gardée avec l'identifiant de chaque mesure (« {weight} / ({height} / 100)² ») : renommer
 * une mesure ne la casse pas.
 */

/** Une lettre pour une lettre, sans accent ni majuscule : les positions dans le texte restent les mêmes. */
export const fold = (text) => [...String(text ?? '').normalize('NFC')].map((c) => {
  const plain = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return plain.length === 1 ? plain : c;
}).join('');

const FUNCTIONS = {
  racine: Math.sqrt,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  somme: (...values) => values.reduce((a, b) => a + b, 0),
  moyenne: (...values) => values.reduce((a, b) => a + b, 0) / values.length,
};
const MANY = ['min', 'max', 'somme', 'moyenne'];
/** Mots qui ont déjà un sens dans une formule : aucune mesure ne peut les porter. */
export const RESERVED = [...Object.keys(FUNCTIONS), 'x'];

const SIGNS = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '×': '*', '·': '*', '/': '/', '÷': '/', ':': '/', '^': '^' };
const isWord = (c) => !!c && /[\p{L}\p{Nd}]/u.test(c);

class Mistake extends Error {}

/** @param {{id: string, name: string}[]} [names]  mesures reconnues par leur nom ; les {identifiants} le sont toujours */
function tokenize(source, names = []) {
  const text = [...String(source ?? '').normalize('NFC')];
  const folded = [...fold(source)];
  const known = names.map(({ id, name }) => ({ id, name, letters: [...fold(name.trim())] })).filter((n) => n.letters.length)
    .sort((a, b) => b.letters.length - a.letters.length);
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '{') {
      const end = text.indexOf('}', i);
      if (end < 0) throw new Mistake('Il manque une accolade.');
      const id = text.slice(i + 1, end).join('');
      tokens.push({ type: 'measure', id, shown: names.find((n) => n.id === id)?.name || id });
      i = end + 1;
      continue;
    }
    const named = !isWord(text[i - 1]) && known.find(({ letters }) => letters.every((letter, k) => folded[i + k] === letter) && !isWord(text[i + letters.length]));
    if (named) {
      tokens.push({ type: 'measure', id: named.id, shown: named.name });
      i += named.letters.length;
      continue;
    }
    const number = /^\d+(?:[.,]\d+)?/.exec(text.slice(i).join(''))?.[0];
    if (number) {
      tokens.push({ type: 'number', value: Number(number.replace(',', '.')), shown: number });
      i += number.length;
      continue;
    }
    if (SIGNS[c]) { tokens.push({ type: 'sign', value: SIGNS[c], shown: c }); i += 1; continue; }
    if ('()²³√;'.includes(c)) { tokens.push({ type: c, shown: c }); i += 1; continue; }
    if (isWord(c)) {
      let end = i;
      while (isWord(text[end])) end += 1;
      const word = folded.slice(i, end).join('');
      if (word === 'x') tokens.push({ type: 'sign', value: '*', shown: '×' });
      else if (Object.hasOwn(FUNCTIONS, word)) tokens.push({ type: 'function', name: word, shown: word });
      else throw new Mistake(`« ${text.slice(i, end).join('')} » n'est pas une de vos mesures.`);
      i = end;
      continue;
    }
    throw new Mistake(`Le signe « ${c} » n'est pas compris.`);
  }
  return tokens;
}

function parse(tokens) {
  if (!tokens.length) throw new Mistake('Écrivez la formule.');
  let at = 0;
  const next = () => tokens[at];
  const isSign = (...values) => next()?.type === 'sign' && values.includes(next().value);
  const close = () => {
    if (next()?.type !== ')') throw new Mistake('Il manque une parenthèse.');
    at += 1;
  };

  function sum() {
    let left = product();
    while (isSign('+', '-')) { const op = tokens[at++].value; left = { op, left, right: product() }; }
    return left;
  }
  function product() {
    let left = signed();
    while (isSign('*', '/')) { const op = tokens[at++].value; left = { op, left, right: signed() }; }
    return left;
  }
  function signed() {
    if (isSign('-')) { at += 1; return { op: 'neg', left: signed() }; }
    if (isSign('+')) { at += 1; return signed(); }
    return power();
  }
  function power() {
    let base = atom();
    while (next()?.type === '²' || next()?.type === '³') base = { op: '^', left: base, right: { value: tokens[at++].type === '²' ? 2 : 3 } };
    if (isSign('^')) { at += 1; return { op: '^', left: base, right: signed() }; }
    return base;
  }
  function atom() {
    const token = tokens[at++];
    if (!token) throw new Mistake("La formule s'arrête trop tôt.");
    if (token.type === 'number') return { value: token.value };
    if (token.type === 'measure') return { measure: token.id };
    if (token.type === '√') return { call: 'racine', args: [atom()] };
    if (token.type === '(') { const inside = sum(); close(); return inside; }
    if (token.type === 'function') {
      if (next()?.type !== '(') throw new Mistake(`Écrivez « ${token.name}(…) », avec des parenthèses.`);
      at += 1;
      const args = [sum()];
      while (next()?.type === ';') { at += 1; args.push(sum()); }
      if (args.length > 1 && !MANY.includes(token.name)) throw new Mistake(`« ${token.name} » n'accepte qu'une valeur.`);
      close();
      return { call: token.name, args };
    }
    if (token.type === ')') throw new Mistake('Il y a une parenthèse de trop, ou rien entre les parenthèses.');
    throw new Mistake(`Il manque quelque chose avant « ${token.shown} ».`);
  }

  const tree = sum();
  const rest = next();
  if (rest?.type === ')') throw new Mistake('Il y a une parenthèse de trop.');
  if (rest?.type === ';') throw new Mistake('Le « ; » sépare des valeurs dans une fonction, comme « moyenne(a ; b) ». Pour une décimale, écrivez une virgule.');
  if (rest) throw new Mistake(`Il manque un signe (+ − × ÷) avant « ${rest.shown} ».`);
  return tree;
}

const measuresIn = (node, found = new Set()) => {
  if (node?.measure) found.add(node.measure);
  [node?.left, node?.right, ...(node?.args || [])].filter(Boolean).forEach((child) => measuresIn(child, found));
  return found;
};

/**
 * Lit une formule écrite avec le nom des mesures.
 *
 * @returns {{ stored: string, uses: string[] } | { mistake: string }}
 */
export function readFormula(text, names) {
  try {
    const tokens = tokenize(text, names);
    const uses = [...measuresIn(parse(tokens))];
    if (!uses.length) return { mistake: 'Utilisez au moins une mesure dans la formule.' };
    return { stored: tokens.map((t) => (t.type === 'measure' ? `{${t.id}}` : t.type === 'sign' ? ` ${{ '*': '×', '/': '÷', '-': '−' }[t.value] || t.value} ` : t.type === ';' ? ' ; ' : t.shown)).join('').replace(/\s+/g, ' ').trim(), uses };
  } catch (error) {
    if (error instanceof Mistake) return { mistake: error.message };
    throw error;
  }
}

/** Formule gardée → texte lisible. `nameOf` donne le nom d'une mesure, ou rien si elle a été supprimée. */
export const showFormula = (stored, nameOf) => String(stored || '').replace(/\{([^}]*)\}/g, (_, id) => nameOf(id) || 'mesure supprimée');

export function formulaUses(stored) {
  try { return [...measuresIn(parse(tokenize(stored)))]; } catch { return []; }
}

/** Résultat, ou null s'il manque une valeur ou si le calcul est impossible (division par zéro…). */
export function calculate(stored, valueOf) {
  let tree;
  try { tree = parse(tokenize(stored)); } catch { return null; }
  const run = (node) => {
    if (node.value !== undefined) return node.value;
    if (node.measure) {
      const value = valueOf(node.measure);
      return Number.isFinite(value) ? value : NaN;
    }
    if (node.call) return FUNCTIONS[node.call](...node.args.map(run));
    const left = run(node.left);
    if (node.op === 'neg') return -left;
    const right = run(node.right);
    return { '+': left + right, '-': left - right, '*': left * right, '/': left / right, '^': left ** right }[node.op];
  };
  const result = run(tree);
  return Number.isFinite(result) ? result : null;
}
