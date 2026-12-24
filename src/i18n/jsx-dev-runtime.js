import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import { localize } from './translate';

export { Fragment };
export const jsxDEV = (type, props, ...rest) => reactJsxDEV(type, localize(type, props), ...rest);
