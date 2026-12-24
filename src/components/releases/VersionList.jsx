import React, { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import EditableLine, { AddLine } from './EditableLine';
import { KINDS } from './releases';

const FIRST = 8;
const KIND_CHOICES = Object.entries(KINDS).map(([kind, { label }]) => [kind, label]);

/** Les versions, de la plus récente à la plus ancienne. */
export default function VersionList({ versions, ...editing }) {
  const [showAll, setShowAll] = useState(false);
  const { isEditing } = editing;
  const visible = versions.filter((version) => isEditing || !version.isHidden);

  return (
    <div>
      <ol className="divide-y">
        {(showAll ? visible : visible.slice(0, FIRST)).map(({ number, date, titleLine, items }) => (
          <li key={number} className="grid gap-x-6 gap-y-3 py-6 first:pt-0 md:grid-cols-[8.5rem_minmax(0,1fr)]">
            <div className={cn(isEditing && 'md:pt-1.5')}>
              <p className="tabular text-xl font-bold leading-7">{number}</p>
              <time dateTime={date} className="text-sm text-muted-foreground">{format(parseISO(date), 'd MMMM yyyy', { locale: dateLocale })}</time>
            </div>
            <div className="min-w-0 space-y-3">
              <h2 className="flex text-lg font-semibold leading-7">
                <EditableLine {...editing} line={titleLine} place={`titre:${number}`} />
              </h2>
              <ul className="space-y-2">
                {items.filter((line) => isEditing || !line.isHidden).map((line) => (
                  <li key={line.id} className={cn('flex gap-3', isEditing ? 'items-center' : 'items-start')}>
                    <span className={cn('w-[4.75rem] shrink-0 rounded-full py-0.5 text-center text-xs font-medium leading-5', KINDS[line.kind]?.className)}>
                      {KINDS[line.kind]?.label}
                    </span>
                    <EditableLine {...editing} line={line} place={`version:${number}`} className="min-w-0 max-w-[70ch]" />
                  </li>
                ))}
              </ul>
              {isEditing && <AddLine {...editing} place={`version:${number}`} kinds={KIND_CHOICES} />}
            </div>
          </li>
        ))}
      </ol>
      {!showAll && visible.length > FIRST && (
        <Button variant="secondary" onClick={() => setShowAll(true)}>Voir les versions plus anciennes</Button>
      )}
    </div>
  );
}
