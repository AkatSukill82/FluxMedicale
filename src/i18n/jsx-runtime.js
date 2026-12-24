import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { localize } from './translate';

/** Entrée du compilateur JSX (`jsxImportSource` de vite.config.js) : React, plus la langue de l'interface. */
export { Fragment };
export const jsx = (type, props, key) => reactJsx(type, localize(type, props), key);
export const jsxs = (type, props, key) => reactJsxs(type, localize(type, props), key);
