import React from 'react';
import { cn } from '@/lib/utils';

/** `narrow` : réglages et lecture. `normal` : listes et outils. `wide` : grands tableaux. */
const WIDTHS = { narrow: 'max-w-4xl', normal: 'max-w-6xl', wide: 'max-w-[110rem]' };

/** Cadre commun des pages : toujours au milieu, sur le même axe que la recherche du haut. */
export default function Page({ width = 'normal', className, children }) {
  return <div className={cn('mx-auto w-full px-4 pb-6 pt-2 lg:px-6', WIDTHS[width], className)}>{children}</div>;
}
