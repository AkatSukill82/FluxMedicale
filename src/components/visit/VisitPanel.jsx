import React, { useState } from 'react';
import { ArrowRight, ClipboardCheck, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { COLON } from '@/i18n/language';
import { cn } from '@/lib/utils';
import { formatCents } from '@/lib/money';
import { flagLabel, shownValue } from '../lab/labData';
import { kindOf } from '../patients/record/entries';
import { LookIcon } from '../patients/record/look';
import { formatDate } from '../prescriptions/drugSafety';
import AnswerList from '../questionnaire/AnswerList';
import { chosenFor } from './prepareVisit';
import { usePreparedVisit } from './useVisits';

function Part({ look, title, hint, children }) {
  return (
    <section className="min-w-0 rounded-xl bg-card p-4 duration-200 animate-in fade-in">
      <h3 className="flex items-center gap-2.5 text-base font-semibold leading-tight"><LookIcon look={look} />{title}</h3>
      {hint && <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

const Line = ({ label, note, isLate, isWritten }) => (
  <span className="min-w-0 flex-1">
    <span translate={isWritten ? 'no' : undefined} className="block break-words font-medium leading-snug">{label}</span>
    {note && <span className={cn('block text-sm', isLate ? 'font-medium text-orange-800' : 'text-muted-foreground')}>{note}</span>}
  </span>
);

function Tick({ id, ticked, onTick, ...line }) {
  return (
    <li>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-secondary">
        <Checkbox checked={ticked.has(id)} onCheckedChange={(isOn) => onTick(id, isOn === true)} />
        <Line {...line} />
      </label>
    </li>
  );
}

/** « 2 médicaments » */
const describeChosen = (count) => (count ? `${count} médicament${count > 1 ? 's' : ''}` : '');

/**
 * Visite préparée, à droite du dossier : ce qui a changé, ce qui finit et ce qu'on ne trouve pas. Le médecin coche ce
 * qu'il renouvelle ; la consultation s'ouvre avec l'ordonnance déjà remplie, à relire. Rien n'est coché d'avance, et un
 * contrôle absent reste une information : l'app ne prescrit pas.
 *
 * @param {(entryId: string) => void} onOpen
 * @param {(chosen: { medications: object[] }) => void} [onStart]  absent : lecture seule
 * @param {boolean} isWriting  une consultation est ouverte : les coches s'y ajoutent
 */
export default function VisitPanel({ patient, onOpen, onStart, isWriting }) {
  const { visit, isLoading, isError, refetch } = usePreparedVisit(patient);
  const [ticked, setTicked] = useState(() => new Set());

  if (isError) return <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 text-orange-900">La visite n&apos;a pas pu être préparée. <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>;
  if (isLoading || !visit) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" aria-label="Préparation de la visite" /></div>;

  const tick = (id, isOn) => { const next = new Set(ticked); next[isOn ? 'add' : 'delete'](id); setTicked(next); };
  const chosen = chosenFor(visit, ticked);
  const summary = describeChosen(chosen.medications.length);
  const labControls = visit.controls.filter(({ type }) => type === 'lab');
  const otherControls = visit.controls.filter(({ type }) => type !== 'lab');
  const { news, answers, renewals, reminders, due, isDmgMissing, unread } = visit;
  const isQuiet = !news.length && !answers && !renewals.length && !visit.controls.length && !reminders.length && !due && !isDmgMissing;

  return (
    <div className="flex min-h-full flex-col gap-3 [container-type:inline-size]">
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><ClipboardCheck className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold leading-snug">Visite préparée</h2>
          <p className="text-sm text-muted-foreground">{visit.since ? `Dernière consultation le ${formatDate(visit.since)}` : 'Première consultation dans FluxMed'}</p>
        </div>
      </header>

      {unread.length > 0 && <p role="alert" className="rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-900">Pas lu{COLON}{unread.map((name, i) => <React.Fragment key={name}>{i > 0 && ', '}<span>{name}</span></React.Fragment>)}. La liste n&apos;est pas complète.</p>}
      {isQuiet && <p className="rounded-xl bg-card p-6 text-center text-muted-foreground">{unread.length ? 'Rien trouvé dans ce qui a été lu.' : 'Rien en attente pour ce patient.'}</p>}

      <div className="-mb-3 gap-x-3 [@container(min-width:44rem)]:columns-2 [&>section]:mb-3 [&>section]:break-inside-avoid">
        {news.length > 0 && (
          <Part look="consultation" title={visit.since ? 'Nouveau depuis' : 'À lire'}>
            <ul className="-mx-2">
              {news.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onOpen(item.id)} className="flex min-h-11 w-full items-start gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <LookIcon look={item.kind} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span translate="no" className="line-clamp-2 min-w-0 break-words font-medium leading-snug">{item.title || <span translate="yes">{kindOf(item.kind).label}</span>}</span>
                        {item.day && <span className="tabular shrink-0 text-sm text-muted-foreground">{formatDate(item.day, 'd MMM')}</span>}
                      </span>
                      {item.abnormal.length > 0 && (
                        <span className="block text-sm">
                          {item.abnormal.slice(0, 4).map((result, i) => (
                            <span key={`${result.name}-${i}`} className="mr-3 inline-block"><span translate="no">{result.name}</span> <b translate="no" className="tabular text-red-700">{[shownValue(result), result.unit].filter(Boolean).join(' ')}</b> <span className="lowercase text-red-700">{flagLabel(result.flag)}</span></span>
                          ))}
                          {item.abnormal.length > 4 && <span className="text-muted-foreground">et {item.abnormal.length - 4} de plus</span>}
                        </span>
                      )}
                      {item.isUnread && <Badge variant="outline" className="mt-1">À lire</Badge>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {news.length > 8 && <p className="mt-1 text-sm text-muted-foreground">{`Et ${news.length - 8} de plus dans le dossier.`}</p>}
          </Part>
        )}
        {answers && <Part look="note" title="Le patient a écrit" hint="Réponses déclarées par le patient, à vérifier"><AnswerList questionnaire={answers} /></Part>}
        {renewals.length > 0 && (
          <Part look="ordonnance" title="Traitement à renouveler" hint={onStart ? 'Cochez ce que vous renouvelez.' : undefined}>
            <ul className="-mx-2">
              {renewals.map(({ medicine, until, isSoon }) => {
                const isLate = isSoon && until < formatDate(new Date(), 'yyyy-MM-dd');
                const line = { label: medicine.product_name, isWritten: true, isLate, note: !until ? 'Durée non notée' : isLate ? `Fini le ${formatDate(until)}` : `Jusqu'au ${formatDate(until)}` };
                return onStart ? <Tick key={medicine.product_name} id={`drug:${medicine.product_name}`} ticked={ticked} onTick={tick} {...line} />
                  : <li key={medicine.product_name} className="flex px-2 py-1.5"><Line {...line} /></li>;
              })}
            </ul>
          </Part>
        )}
        {visit.controls.length > 0 && (
          <Part look="labo" title="Contrôles pas trouvés" hint="D'après les baromètres officiels. Un contrôle fait ailleurs n'est pas toujours dans le dossier.">
            {labControls.length > 0 && (
              <ul className="-mx-2">
                {labControls.map(({ label, when, illness }) => <li key={label} className="flex px-2 py-1.5"><Line label={label} note={<><span>{illness}</span>, <span>{when}</span></>} /></li>)}
              </ul>
            )}
            {otherControls.length > 0 && (
              <div className={cn(labControls.length > 0 && 'mt-2 border-t pt-2.5')}>
                <p className="text-sm text-muted-foreground">Pendant la visite</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">{otherControls.map(({ label }) => <li key={label} className="rounded-full bg-secondary px-3 py-1 text-sm font-medium">{label}</li>)}</ul>
              </div>
            )}
          </Part>
        )}
        {reminders.length > 0 && (
          <Part look="vaccin" title="Rappels">
            <ul className="space-y-2">
              {reminders.map(({ kind, id, title, due: day, isLate }) => (
                <li key={`${kind}-${id}`} className="flex"><Line label={title} isWritten={kind === 'task'} isLate={isLate} note={day ? `${isLate ? 'Prévu le' : 'Pour le'} ${formatDate(day)}` : kind === 'screening' ? 'Dépistage pas trouvé dans le dossier' : undefined} /></li>
              ))}
            </ul>
          </Part>
        )}
        {(due > 0 || isDmgMissing) && (
          <Part look="facture" title="Administratif">
            <ul className="space-y-2">
              {due > 0 && <li className="flex"><Line label={`${formatCents(due)} à payer par le patient`} note="Vos attestations pas encore réglées" /></li>}
              {isDmgMissing && <li className="flex"><Line label="Pas de DMG noté" note="À proposer si vous êtes son généraliste" /></li>}
            </ul>
          </Part>
        )}
      </div>

      {onStart && (
        <div className="sticky bottom-0 z-10 mt-auto">
          <Button size="lg" className="h-auto min-h-12 w-full whitespace-normal py-2 shadow-lg" disabled={isWriting && !summary} onClick={() => onStart(chosen)}>
            <span>{isWriting ? 'Ajouter à la consultation' : 'Commencer la consultation'}</span>{summary && <span className="font-normal opacity-90">{summary}</span>} <ArrowRight />
          </Button>
        </div>
      )}
    </div>
  );
}

/** En haut du dossier : ouvre la visite préparée et dit combien de points attendent. */
export function VisitCard({ patient, isOpen, onOpen, className }) {
  const { visit } = usePreparedVisit(patient);
  return (
    <button
      type="button" aria-current={isOpen ? 'true' : undefined} onClick={onOpen}
      className={cn('flex min-h-14 w-full shrink-0 items-center gap-3 rounded-xl bg-blush-soft p-2 pr-3 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isOpen && 'ring-2 ring-primary', className)}
    >
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"><ClipboardCheck className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">Visite préparée</span>
        <span className="block text-sm text-muted-foreground">{!visit ? 'Tout ce qui attend, en un coup d\'œil' : visit.count === 0 ? 'Rien en attente' : visit.count === 1 ? '1 point à voir' : `${visit.count} points à voir`}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
