import React from 'react';
import { statusSuffix } from '@/lib/integrationStatus';
import EditableLine, { AddLine } from './EditableLine';

/** Ce que fait FluxMed, domaine par domaine. */
export default function ContentsList({ groups, ...editing }) {
  const { isEditing } = editing;
  return (
    <div className={isEditing ? 'space-y-8' : 'gap-x-10 md:columns-2'}>
      {groups.map(({ id, title, items }) => (
        <section key={id} className={isEditing ? undefined : 'mb-8 break-inside-avoid'}>
          <h2 className="mb-2 text-lg font-semibold">{title}</h2>
          <ul className="space-y-1.5">
            {items.filter((line) => isEditing || !line.isHidden).map((line) => (
              <li key={line.id} className="flex items-center">
                <EditableLine {...editing} line={line} place={`contenu:${id}`} suffix={statusSuffix(line.service)} className="min-w-0" />
              </li>
            ))}
          </ul>
          {isEditing && <div className="mt-3"><AddLine {...editing} place={`contenu:${id}`} /></div>}
        </section>
      ))}
    </div>
  );
}
