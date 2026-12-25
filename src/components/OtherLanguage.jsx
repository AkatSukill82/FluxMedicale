import React from 'react';
import { LANG, LANGUAGES, setLanguage } from '@/i18n/language';
import { cn } from '@/lib/utils';

/** Les autres langues, chacune écrite dans la sienne. Avant la connexion et sur le site. */
export default function OtherLanguage({ short = false, className }) {
  return LANGUAGES.filter(([code]) => code !== LANG).map(([code, name]) => (
    <button
      key={code} type="button" lang={code} translate="no" aria-label={name} onClick={() => setLanguage(code)}
      className={cn('inline-flex min-h-11 items-center justify-center rounded-full px-3 text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      {short ? code.toUpperCase() : name}
    </button>
  ));
}
