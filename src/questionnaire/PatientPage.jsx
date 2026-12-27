import React from 'react';
import Logo from '@/components/Logo';
import { LANGUAGES } from '@/i18n/language';
import { cn } from '@/lib/utils';

export const Problem = ({ children }) => (children
  ? <p role="alert" className="rounded-2xl bg-red-50 px-5 py-4 text-lg font-medium text-red-800">{children}</p> : null);

/** Cadre des pages du patient, sans connexion : le choix de la langue en haut, le contenu, et l'avertissement de démonstration. */
export default function PatientPage({ language, onLanguage, texts, children }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 pb-6 pt-4 [padding-bottom:max(1.5rem,env(safe-area-inset-bottom))] [padding-top:max(1rem,env(safe-area-inset-top))] sm:px-8">
      <header className="mb-7 flex items-center justify-between gap-3 sm:mb-10">
        <Logo className="h-11 w-11 shrink-0" />
        <div role="group" aria-label={texts.language} className="flex rounded-full bg-secondary p-1">
          {LANGUAGES.map(([id, name]) => (
            <button
              key={id} type="button" lang={id} aria-pressed={language === id} onClick={() => onLanguage(id)}
              className={cn('min-h-11 rounded-full px-3 font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 sm:text-lg', language === id && 'bg-card text-foreground shadow-md')}
            >{name}</button>
          ))}
        </div>
      </header>
      {children}
      <p className="mt-10 text-muted-foreground">{texts.demo}</p>
    </div>
  );
}
