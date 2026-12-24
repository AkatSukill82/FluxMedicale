import { createElement as reactCreateElement } from 'react';
import { localize } from './translate';

export { Fragment } from 'react';
/** Le compilateur l'emploie quand `key` suit un `{...étalement}`. */
export const createElement = (type, props, ...children) => reactCreateElement(
  type,
  localize(type, { ...props, ...(children.length && { children: children.length > 1 ? children : children[0] }) })
);
