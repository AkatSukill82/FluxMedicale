import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Cadre commun des pages : il remplit l'écran, quelle que soit sa taille.
 *
 * @param {boolean} [isNarrow]  une seule petite tâche à suivre, au milieu
 */
export default function Page({ isNarrow = false, className, children }) {
  return <div className={cn('mx-auto w-full px-4 pb-6 pt-2 lg:px-6', isNarrow && 'max-w-4xl', className)}>{children}</div>;
}
