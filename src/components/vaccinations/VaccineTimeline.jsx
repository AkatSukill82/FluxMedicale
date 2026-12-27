import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Check, CircleHelp, Clock, Syringe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { joinPhrases } from '@/i18n/translate';
import EncodeVaccineDialog from './EncodeVaccineDialog';
import { ADULTS, calendarOf, CALENDARS, READ_ON, vaccineTimeline } from './schedule';

const frenchDate = (day) => day.split('-').reverse().join('/');

const LOOK = {
  // Même aspect avant et après la date : l'app compare, elle ne dit pas qu'un soin manque.
  manque: { Icon: Syringe, color: 'text-blue-700' },
  proposer: { Icon: Syringe, color: 'text-blue-700' },
  verifier: { Icon: CircleHelp, color: 'text-orange-800' },
};

function StepText({ step }) {
  if (step.status === 'verifier') return <>À vérifier. {step.why}</>;
  if (step.doneAt) return <>Dernier encodé le {frenchDate(step.doneAt)}</>;
  return step.why ? <>{step.why}</> : <>Pas de date encodée ici. Prévu jusqu&apos;au {frenchDate(step.until)}</>;
}

function Age({ age, steps, onEncode }) {
  const done = steps.filter((s) => s.status === 'fait');
  const later = steps.filter((s) => s.status === 'avenir');
  return (
    <li className="grid gap-x-4 gap-y-1.5 px-5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <h4 className="font-semibold">{age}</h4>
      <ul className="min-w-0 space-y-1.5">
        {steps.filter((s) => LOOK[s.status]).map((step) => {
          const { Icon, color } = LOOK[step.status];
          return (
            <li key={step.id} className="flex items-center gap-2.5">
              <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', color)} />
              <span className="min-w-0 flex-1 break-words">
                <span className="font-medium">{step.name}</span>
                <span className={cn('block text-sm', color)}><StepText step={step} /></span>
              </span>
              {onEncode && <Button size="sm" variant="outline" onClick={() => onEncode(step)} aria-label={`Encoder : ${step.name}, ${age}`}>Encoder</Button>}
            </li>
          );
        })}
        {done.length > 0 && (
          <li className="flex items-start gap-2.5">
            <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-emerald-700" /><span className="sr-only">Fait</span>
            <span className="flex min-w-0 flex-wrap gap-x-4">
              {done.map((s) => <span key={s.id}>{s.name} <span className="tabular text-sm text-muted-foreground">{frenchDate(s.doneAt)}</span></span>)}
            </span>
          </li>
        )}
        {later.length > 0 && (
          <li className="flex items-start gap-2.5 text-muted-foreground">
            <Clock aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
            <span>{joinPhrases(later.map((s) => s.name), ', ')} <span className="text-sm">dès le {frenchDate(later[0].from)}</span></span>
          </li>
        )}
      </ul>
    </li>
  );
}

/** Vaccins de base du patient, âge par âge : le calendrier officiel à côté des dates encodées. */
export default function VaccineTimeline({ patient, vaccinations, canEncode }) {
  const [chosen, setChosen] = useState(null);
  const [showsAll, setShowsAll] = useState(false);
  const [encoding, setEncoding] = useState(null);
  const calendar = chosen || calendarOf(patient);
  const timeline = useMemo(() => vaccineTimeline(patient, vaccinations, { calendar }), [patient, vaccinations, calendar]);
  if (!timeline) return <p className="rounded-3xl bg-secondary px-5 py-4 text-muted-foreground">Sans date de naissance, les vaccins de base ne peuvent pas être montrés.</p>;

  const { isChild, steps } = timeline;
  const official = isChild ? CALENDARS[calendar] : ADULTS;
  const ages = [...new Set(steps.map((s) => s.age))].map((age) => ({ age, steps: steps.filter((s) => s.age === age) }));
  const isLater = (group) => group.steps.every((s) => s.status === 'avenir');
  const next = ages.find(isLater);
  const visible = showsAll || !isChild ? ages : ages.filter((group) => !isLater(group) || group === next);

  return (
    <section aria-label="Vaccins de base" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Vaccins de base selon l&apos;âge</h3>
        {isChild && (
          <Select value={calendar} onValueChange={setChosen}>
            <SelectTrigger aria-label="Calendrier" className="w-full sm:w-64"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(CALENDARS).map(([id, { name }]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>
      <ol className="divide-y rounded-3xl border bg-card">
        {visible.map((group) => <Age key={group.age} {...group} onEncode={canEncode ? setEncoding : undefined} />)}
      </ol>
      {visible.length < ages.length && <Button variant="ghost" size="sm" onClick={() => setShowsAll(true)}>Voir la suite</Button>}
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>
          Source : <a href={official.url} target="_blank" rel="noopener noreferrer" className="underline">{official.source}</a>, lu le {frenchDate(READ_ON)}.
          {' '}Un vaccin fait ailleurs n&apos;est pas toujours encodé ici.
        </p>
        <p>
          {isChild
            ? "Non calculé ici : une naissance avant 37 semaines, qui change les âges, et le schéma pour rattraper un retard. Suivez le calendrier officiel."
            : 'Non calculé ici : grossesse, maladie chronique, métier et voyage.'}
        </p>
        {format(new Date(), 'yyyy-MM-dd') >= official.review && <p role="status" className="font-medium text-orange-800">Ce calendrier a peut-être changé depuis : vérifiez la source.</p>}
      </div>
      {encoding && <EncodeVaccineDialog patient={patient} step={encoding} onClose={() => setEncoding(null)} />}
    </section>
  );
}
