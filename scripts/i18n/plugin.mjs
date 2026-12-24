/**
 * Greffon Babel : marque les phrases à trous dont la traduction existe, pour que
 * src/i18n/translate.js puisse les retrouver au moment de l'affichage. Le texte
 * français, lui, ne change pas. Sans ce greffon, l'application reste en français.
 */
import { readFileSync } from 'node:fs';
import { childrenPhrase, sumPhrase, templatePhrase } from './phrases.mjs';

const { phrases } = JSON.parse(readFileSync(new URL('../../src/i18n/nl.json', import.meta.url), 'utf8'));
const isKnown = (phrase) => !!phrase && phrase.keys.some((key) => key in phrases);

export default function markPhrases({ types: t }) {
  const helper = (path, state, name = 'tpl', from = '@/i18n/translate') => {
    state.added ??= {};
    if (!state.added[name]) {
      const program = path.scope.getProgramParent().path;
      state.added[name] = program.scope.generateUidIdentifier(name);
      program.unshiftContainer('body', t.importDeclaration([t.importSpecifier(state.added[name], t.identifier(name))], t.stringLiteral(from)));
    }
    return t.cloneNode(state.added[name]);
  };
  const replace = (path, state, phrase) => {
    if (!isKnown(phrase) || !phrase.values.length) return;
    path.replaceWith(t.callExpression(helper(path, state), [
      t.arrayExpression(phrase.parts.map((part) => t.stringLiteral(part))),
      t.arrayExpression(phrase.values),
      t.stringLiteral(phrase.shape),
    ]));
  };
  const ownFile = (state) => /[\\/]src[\\/]i18n[\\/]/.test(state.filename || '');

  return {
    name: 'fluxmed-phrases',
    visitor: {
      TemplateLiteral(path, state) {
        if (ownFile(state) || path.parentPath.isTaggedTemplateExpression()) return;
        replace(path, state, templatePhrase(path.node));
      },
      BinaryExpression: {
        exit(path, state) {
          if (ownFile(state) || path.node.operator !== '+' || path.parentPath.isBinaryExpression({ operator: '+' })) return;
          replace(path, state, sumPhrase(path.node));
        },
      },
      'JSXElement|JSXFragment'(path, state) {
        if (ownFile(state)) return;
        const phrase = childrenPhrase(path.node);
        // Une phrase d'un seul morceau se retrouve telle quelle.
        if (!isKnown(phrase) || phrase.shape.replace(/x/g, '').length < 2) return;
        if (path.isJSXFragment()) {
          // <>…</> ne prend pas d'attribut : il devient <Fragment>, que Babel repasse ici.
          const name = t.jsxIdentifier(helper(path, state, 'Fragment', 'react').name);
          path.replaceWith(t.jsxElement(t.jsxOpeningElement(name, []), t.jsxClosingElement(t.cloneNode(name)), path.node.children));
          return;
        }
        path.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier('__tr'), t.stringLiteral(phrase.shape)));
      },
    },
  };
}
