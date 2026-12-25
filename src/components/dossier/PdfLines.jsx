import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { plural } from '../import/importUi';
import { KINDS, toPatient } from '../import/parse/pdfRecord';

const SKIP = 'ignorer';
const CHOICES = [...Object.entries(KINDS), [SKIP, 'Ne pas reprendre']];
const GROUPS = {
  allergie: 'Allergies', chronique: 'Problèmes en cours', antecedent: 'Antécédents', operation: 'Opérations', famille: 'Antécédents familiaux', traitement: 'Traitement en cours', arrete: 'Anciens traitements',
  vaccin: 'Vaccins', labo: 'Laboratoire', mesure: 'Mesures', visite: 'Consultations', texte: 'Gardé en texte', [SKIP]: 'Pas repris',
};
/** Ces rubriques sont longues et sans danger : elles s'ouvrent à la demande. */
const CLOSED = ['texte', 'visite', 'labo', SKIP];
const STEP = 60;

const frenchDay = (value) => value?.slice(0, 10).split('-').reverse().join('/') || '';
const joined = (...parts) => parts.filter(Boolean).join(', ');

/** Ce qui sera écrit dans le dossier pour cette ligne : c'est cela que le médecin relit, pas la ligne brute. */
function describe(entry, today) {
  const made = toPatient({ identity: { numbers: [], family: '', given: '', full: '', birthDate: null, gender: 'unknown' }, entries: [entry] }, { today });
  const [history] = made.history;
  const [drug] = made.medications;
  const [vaccine] = made.vaccinations;
  const [visit] = made.consultations;
  const result = made.labs[0]?.results[0];
  if (made.allergies.length) return { title: made.allergies.map(({ title, notes }) => { const reaction = /^Réaction : (.+)$/m.exec(notes)?.[1]; return reaction ? `${title} (${reaction})` : title; }).join(', '), more: '' };
  if (history) return { title: history.title, more: joined(frenchDay(history.date_onset), history.icd10_code, history.notes.split('\n').slice(0, -1).join(', ')) };
  if (drug) return { title: drug.name, more: joined(drug.frequency || 'posologie non lue', drug.startDate && `depuis le ${frenchDay(drug.startDate)}`, drug.archived && 'arrêté') };
  if (vaccine) return { title: vaccine.vaccine_name, more: joined(frenchDay(vaccine.vaccination_date), vaccine.lot_number && `lot ${vaccine.lot_number}`) };
  if (result) return { title: `${result.name} : ${joined([result.value, result.unit].filter(Boolean).join(' '))}`, more: joined(result.reference_range && `normes ${result.reference_range}`, result.flag && result.flag !== 'normal' && 'hors normes') };
  if (visit) return { title: `${frenchDay(visit.date_consultation)} ${visit.motif}`, more: entry.text.split('\n').slice(1).join(' ').slice(0, 220) };
  if (made.vitals.length) return { title: entry.text.replace(/\t/g, ', '), more: '' };
  return { title: entry.text.replace(/\t/g, ', ').split('\n')[0], more: entry.kind === 'texte' || entry.kind === SKIP ? '' : 'Gardé en texte : il manque une date ou un nom lisible' };
}

function Line({ entry, today, onChange }) {
  const { title, more } = useMemo(() => describe(entry, today), [entry, today]);
  return (
    <li className="grid items-center gap-x-4 gap-y-2 border-t py-2.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_12.5rem]">
      <div className="min-w-0">
        <p className={cn('break-words', entry.kind !== 'texte' && 'font-medium')}>{title}</p>
        {more && <p className="break-words text-sm text-muted-foreground">{more}</p>}
      </div>
      <Select value={entry.kind} onValueChange={(kind) => onChange(entry.id, kind)}>
        <SelectTrigger aria-label={`Ranger « ${title.slice(0, 60)} »`} className="bg-background"><SelectValue /></SelectTrigger>
        <SelectContent>{CHOICES.map(([kind, label]) => <SelectItem key={kind} value={kind}>{label}</SelectItem>)}</SelectContent>
      </Select>
    </li>
  );
}

function Group({ kind, entries, today, onChange }) {
  const [isOpen, setIsOpen] = useState(!CLOSED.includes(kind));
  const [shown, setShown] = useState(STEP);
  return (
    <section className="rounded-3xl bg-secondary px-5 py-1">
      <h3>
        <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex min-h-12 w-full items-center gap-2 rounded-xl text-left font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {GROUPS[kind]} <span className="tabular font-normal text-muted-foreground">{entries.length}</span>
          <ChevronDown className={cn('ml-auto h-5 w-5 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
        </button>
      </h3>
      {isOpen && (
        <>
          <ul className="pb-2">{entries.slice(0, shown).map((entry) => <Line key={entry.id} entry={entry} today={today} onChange={onChange} />)}</ul>
          {entries.length > shown && <Button variant="ghost" className="mb-2" onClick={() => setShown(shown + STEP * 5)}>Voir la suite ({plural(entries.length - shown, 'ligne', 'lignes')})</Button>}
        </>
      )}
    </section>
  );
}

/** Lignes lues dans un PDF, rangées par rubrique. Le médecin relit, et corrige ce qui est mal rangé. */
export default function PdfLines({ entries, today, onChange }) {
  const groups = Object.keys(GROUPS).map((kind) => [kind, entries.filter((entry) => entry.kind === kind)]).filter(([, list]) => list.length);
  return <div className="space-y-3">{groups.map(([kind, list]) => <Group key={kind} kind={kind} entries={list} today={today} onChange={onChange} />)}</div>;
}
