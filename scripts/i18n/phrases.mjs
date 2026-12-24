/**
 * Repère les phrases du code : celles à traduire (scripts/traductions.mjs) et celles à préparer
 * à la compilation (plugin.mjs). Les deux partagent ce fichier, une phrase a donc toujours la
 * même forme dans le dictionnaire et dans l'application.
 */
import * as t from '@babel/types';

const LETTER = /\p{L}/u;
const MAX_VARIANTS = 12;

/** Valeurs possibles d'un morceau de phrase écrit dans le code (`n > 1 ? 's' : ''`), sinon null. */
function endings(node, touches) {
  if (t.isStringLiteral(node)) return [node.value];
  if (t.isConditionalExpression(node)) {
    const [yes, no] = [endings(node.consequent), endings(node.alternate)];
    return yes && no && [...new Set([...yes, ...no])];
  }
  if (t.isLogicalExpression(node, { operator: '&&' }) && t.isStringLiteral(node.right)) return ['', node.right.value];
  // `patient${s}`, avec `const s = n > 1 ? 's' : ''`.
  if (touches && t.isIdentifier(node) && node.name.length <= 2) return ['', 's'];
  return null;
}

/** Combine textes et valeurs. `pieces` : textes, ou nœuds. Renvoie { shape, keys } ; keys est vide sans vraie phrase. */
function combine(pieces) {
  const text = (i) => (typeof pieces[i] === 'string' ? pieces[i] : '');
  let keys = [''];
  let args = 0;
  const shape = pieces.map((piece, i) => {
    if (typeof piece === 'string') { keys = keys.map((key) => key + piece); return 't'; }
    const touches = LETTER.test(text(i - 1).at(-1) || '') || LETTER.test(text(i + 1)[0] || '');
    const values = endings(piece, touches);
    if (values && keys.length * values.length <= MAX_VARIANTS) {
      keys = keys.flatMap((key) => values.map((value) => key + value));
      return 'm';
    }
    keys = keys.map((key) => `${key}{${args}}`);
    args += 1;
    return 'a';
  }).join('');
  return { shape, args, keys: keys.map((key) => key.trim()).filter((key) => LETTER.test(key.replace(/\{\d+\}/g, ''))) };
}

/** `Bonjour ${nom}` */
export function templatePhrase({ quasis, expressions }) {
  if (quasis.some((quasi) => quasi.value.cooked == null)) return null;
  const pieces = quasis.flatMap((quasi, i) => (i < expressions.length ? [quasi.value.cooked, expressions[i]] : [quasi.value.cooked]));
  const { shape, keys, args } = combine(pieces);
  return { parts: quasis.map((quasi) => quasi.value.cooked), values: expressions, shape: shape.replace(/t/g, ''), keys, args };
}

/** 'Bonjour ' + nom + ' !' : la même chose, écrite avec des `+`. Null si ce n'est pas une phrase. */
export function sumPhrase(node) {
  const flat = [];
  const visit = (part) => {
    if (t.isBinaryExpression(part, { operator: '+' })) { visit(part.left); visit(part.right); }
    else flat.push(part);
  };
  visit(node);
  if (!flat.some((part) => t.isStringLiteral(part) || t.isTemplateLiteral(part))) return null;
  const parts = [''];
  const values = [];
  const addText = (text) => { parts[parts.length - 1] += text; };
  for (const part of flat) {
    if (t.isStringLiteral(part)) addText(part.value);
    else if (t.isTemplateLiteral(part)) part.quasis.forEach((quasi, i) => {
      addText(quasi.value.cooked);
      if (i < part.expressions.length) { values.push(part.expressions[i]); parts.push(''); }
    });
    else { values.push(part); parts.push(''); }
  }
  const pieces = parts.flatMap((part, i) => (i < values.length ? [part, values[i]] : [part]));
  const { shape, keys, args } = combine(pieces);
  return { parts, values, shape: shape.replace(/t/g, ''), keys, args };
}

/** Un élément, ou une condition qui n'affiche qu'un élément. */
const isElement = (node) => t.isJSXElement(node) || t.isJSXFragment(node)
  || (t.isLogicalExpression(node) && isElement(node.right))
  || (t.isConditionalExpression(node) && [node.consequent, node.alternate].every((part) => isElement(part) || t.isNullLiteral(part)));

/** Enfants d'un élément JSX où du texte côtoie des valeurs ou d'autres éléments. */
export function childrenPhrase(node) {
  const children = t.react.buildChildren(node);
  if (children.length < 2 || children.some((child) => t.isJSXSpreadChild(child))) return null;
  const pieces = children.map((child) => (t.isStringLiteral(child) ? child.value : child));
  if (!pieces.some((piece) => typeof piece === 'string' && LETTER.test(piece))) return null;
  // Une icône ou un bouton aux extrémités ne fait pas partie de la phrase.
  const outside = (piece) => (typeof piece === 'string' ? !piece.trim() : isElement(piece));
  let start = 0;
  let end = pieces.length;
  while (outside(pieces[start])) start += 1;
  while (outside(pieces[end - 1])) end -= 1;
  const phrase = combine(pieces.slice(start, end));
  return { ...phrase, shape: 'x'.repeat(start) + phrase.shape + 'x'.repeat(pieces.length - end) };
}
