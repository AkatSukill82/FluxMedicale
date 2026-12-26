import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { tr } from '@/i18n/translate';
import { matchesPatient } from '../patients/patientMatch';

export const frenchDay = (value) => value?.slice(0, 10).split('-').reverse().join('/') || '';
export const personText = ({ identity }) => [[...identity.given, identity.family].filter(Boolean).join(' '), identity.birthDate && tr(`né(e) le ${frenchDay(identity.birthDate)}`)].filter(Boolean).join(', ');
const recordText = (record) => [getPatientDisplayName(record) || 'Patient sans nom', record.birthDate && tr(`né(e) le ${frenchDay(record.birthDate)}`)].filter(Boolean).join(', ');

/** Le dossier où ranger ce qui est reçu. */
export default function Destination({ patient, records, choice, onChoose }) {
  const [text, setText] = useState('');
  const canCreate = Boolean(patient.identity.family && patient.identity.birthDate);
  const found = text.trim().length > 1 ? records.filter((record) => matchesPatient(record, text)).slice(0, 5) : [];
  const chosen = choice?.record;
  return (
    <section className="space-y-3 rounded-3xl bg-secondary px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 break-words">
          <span className="block text-sm text-muted-foreground">{chosen ? 'Sera ajouté au dossier de' : choice?.isNew ? 'Un nouveau dossier sera créé pour' : 'Aucun dossier trouvé pour'}</span>
          <span className="text-lg font-semibold">{chosen ? recordText(chosen) : personText(patient) || 'ce fichier'}</span>
        </p>
        {!choice && canCreate && <Button variant="outline" onClick={() => onChoose({ isNew: true })}>Créer le dossier</Button>}
        {choice && !choice.isFixed && <Button variant="ghost" onClick={() => onChoose(null)}>Changer</Button>}
      </div>
      {!choice && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Chercher son dossier" aria-label="Chercher le dossier du patient" className="h-11 rounded-full bg-background pl-12" />
          </div>
          {found.length > 0 && <ul className="space-y-1">{found.map((record) => <li key={record.id}><Button variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={() => onChoose({ record })}>{recordText(record)}</Button></li>)}</ul>}
        </div>
      )}
    </section>
  );
}
