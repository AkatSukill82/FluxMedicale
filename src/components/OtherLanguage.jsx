import React from 'react';
import { LANG, setLanguage } from '@/i18n/language';
import { cn } from '@/lib/utils';

/** Un seul bouton : passer dans l'autre langue du pays, écrit dans cette langue. Avant la connexion et sur le site. */
export default function OtherLanguage({ short = false, className }) {
  const [code, name] = LANG === 'nl' ? ['fr', 'Français'] : ['nl', 'Nederlands'];
  return (
    <button
      type="button" lang={code} translate="no" aria-label={name} onClick={() => setLanguage(code)}
      className={cn('inline-flex min-h-11 items-center justify-center rounded-full px-3 text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      {short ? code.toUpperCase() : name}
    </button>
  );
}
