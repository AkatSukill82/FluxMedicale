import React from 'react';
import { format, isValid } from 'date-fns';
import { atTime, dateLocale } from '@/i18n/dateLocale';

/** Textes écrits avant les messages avec le patient. Ils ne sont jamais partis : ils restent à lire dans le dossier. */
export default function PatientMessagesPanel({ messages }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Ces textes sont gardés dans le dossier. Ils n&apos;ont pas été envoyés au patient. Pour lui écrire, ouvrez « Messages » dans son dossier.</p>
      <ul className="divide-y rounded-2xl border bg-card">
        {messages.map((message) => {
          const date = new Date(message.created_date);
          return (
            <li key={message.id} className="space-y-1 px-5 py-4">
              <h3 translate="no" className="font-semibold">{message.subject || <span translate="yes">Sans sujet</span>}</h3>
              <p className="text-sm text-muted-foreground"><span translate="no">{[message.patient_name, message.sender_name].filter(Boolean).join(', ')}</span>{isValid(date) && <span className="tabular">, {format(date, atTime('d MMM yyyy'), { locale: dateLocale })}</span>}</p>
              <p translate="no" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
