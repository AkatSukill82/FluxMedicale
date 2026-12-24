import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { frenchDay } from './parse/values.js';
import { LOCALE } from '@/i18n/language';

export const plural = (count, one, many) => `${count.toLocaleString(LOCALE)} ${count > 1 ? many : one}`;

export function Notice({ tone = 'info', icon: Icon = Info, children }) {
  return (
    <div role={tone === 'alert' ? 'alert' : undefined} className={cn('flex gap-3 rounded-2xl px-4 py-3 text-sm', tone === 'alert' ? 'bg-blush-soft' : 'bg-secondary')}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export const PatientLink = ({ id, children }) => (
  <Link to={createPageUrl(`Patients?patient=${id}`)} target="_blank" rel="noopener" className="font-medium underline underline-offset-4">{children}</Link>
);

export const personText = ({ family, given, birthDate, birthText }) => {
  const name = [family, given].filter(Boolean).join(' ') || 'Sans nom';
  const birth = frenchDay(birthDate) || birthText;
  return birth ? `${name}, ${birth}` : name;
};

/** Longue liste montrée par paquets : des milliers de lignes figeraient l'écran. */
export function LongList({ items, step = 20, children }) {
  const [shown, setShown] = useState(step);
  return (
    <>
      <ul className="space-y-2">{items.slice(0, shown).map(children)}</ul>
      {items.length > shown && (
        <Button type="button" variant="ghost" onClick={() => setShown(shown + step * 5)}>
          Voir la suite ({(items.length - shown).toLocaleString(LOCALE)})
        </Button>
      )}
    </>
  );
}
