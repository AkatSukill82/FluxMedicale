import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addMonths, format, parseISO } from 'date-fns';
import { Link } from 'react-router-dom';
import { BellRing, CalendarPlus, Check, Ellipsis, Phone, Plus, ShieldCheck, Syringe } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { doneWithUndo } from '@/lib/undo';
import { createPageUrl } from '@/utils';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import EmptyState from '../EmptyState';
import { LoadingRows } from '../Loading';
import NewRecallDialog from './NewRecallDialog';
import ScreeningDialog from './ScreeningDialog';

const PAGE = 50;
const today = () => format(new Date(), 'yyyy-MM-dd');
const frenchDate = (date) => date.split('-').reverse().join('/');

/** Échéance en clair. Un dépistage ou un vaccin de base, que l'app compare au calendrier, n'est jamais dit en retard. */
function Due({ item }) {
  if (!item.due) return <span className="text-sm text-muted-foreground">{item.isSeasonal ? 'Cette saison' : ['screening', 'base'].includes(item.kind) ? 'Jamais noté' : 'Sans date'}</span>;
  const isPast = item.due < today();
  const isLate = isPast && item.kind !== 'base';
  return (
    <span className={cn('tabular text-sm', isLate ? 'font-medium text-red-700' : 'text-muted-foreground')}>
      {isLate ? 'En retard, prévu le' : isPast ? 'Prévu le' : 'Pour le'} {frenchDate(item.due)}
    </span>
  );
}

function RecallItem({ item, patient, onScreening }) {
  const queryClient = useQueryClient();
  const refresh = () => ['recalls', 'follow-up-tasks'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  const update = useMutation({
    mutationFn: ({ data }) => base44.entities.FollowUpTask.update(item.id, data),
    onSuccess: (_, { data, message }) => {
      refresh();
      const { task } = item;
      const before = Object.fromEntries(Object.keys(data).map((key) => [key, task[key] ?? null]));
      doneWithUndo(message, async () => { await base44.entities.FollowUpTask.update(task.id, before); refresh(); });
    },
    onError: (error) => toast.error("Le rappel n'a pas changé", { description: plainError(error) }),
  });
  const complete = async () => {
    const user = await base44.auth.me();
    update.mutate({ message: 'Rappel terminé', data: { status: 'COMPLETED', completed_at: new Date().toISOString(), completed_by: user.email } });
  };
  const postpone = (months) => {
    const from = item.due > today() ? parseISO(item.due) : new Date();
    const date = format(addMonths(from, months), 'yyyy-MM-dd');
    update.mutate({ message: `Reporté au ${frenchDate(date)}`, data: { due_date: date } });
  };

  return (
    <li className="flex items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block break-words">{item.title}</span>
        {item.age && <span className="text-sm text-muted-foreground">{item.age} · </span>}
        <Due item={item} />
      </span>
      {item.kind === 'task' && (
        <>
          <Button size="sm" variant="outline" onClick={complete} disabled={update.isPending} aria-label={`Fait : ${item.title}`}><Check /> Fait</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Autres choix : ${item.title}`}><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => postpone(1)}>Reporter d&apos;un mois</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => postpone(6)}>Reporter de six mois</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => update.mutate({ message: 'Rappel retiré', data: { status: 'CANCELLED' } })}>Retirer</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      {['vaccine', 'base'].includes(item.kind) && (
        <Button asChild size="sm" variant="outline"><Link to={createPageUrl(`Patients?patient=${patient.id}&tab=vaccinations`)}>Vaccins</Link></Button>
      )}
      {item.kind === 'screening' && <Button size="sm" variant="outline" onClick={() => onScreening({ patient, program: item.program })} aria-label={`Noter : ${item.title}`}>Noter</Button>}
    </li>
  );
}

/** Tous les patients à rappeler, une ligne chacun avec ce qu'il y a à faire. */
export default function RecallList({ recalls }) {
  const { followUps, screenings, base, readBase, isBaseRead, isBaseError, refetchBase, patients, hasColleagues, showsPractice, showPractice, isLoading, isError, refetch } = recalls;
  const [view, setView] = useState('followUps');
  const [limit, setLimit] = useState(PAGE);
  const [screening, setScreening] = useState(null);
  const [isAdding, setIsAdding] = useState(false);
  const groups = { followUps, screenings, base }[view];

  if (isLoading) return <LoadingRows hasTile={false} label="Chargement des rappels" className="rounded-3xl border p-3" />;
  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
        <p>Les rappels n&apos;ont pas pu être chargés.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 duration-200 animate-in fade-in">
      <div className="flex flex-wrap items-center gap-2">
        {[['followUps', 'Suivi et vaccins', followUps.length], ['base', 'Vaccins de base', isBaseRead ? base.length : ''], ['screenings', 'Dépistages', screenings.length]].map(([key, label, count]) => (
          <Button key={key} variant={view === key ? 'default' : 'secondary'} aria-pressed={view === key} onClick={() => { setView(key); setLimit(PAGE); if (key === 'base') readBase(); }}>
            {label} <span className="tabular opacity-70">{count}</span>
          </Button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {hasColleagues && (
            <Button variant="outline" onClick={() => { showPractice(!showsPractice); setLimit(PAGE); }}>
              {showsPractice ? 'Mes patients' : 'Tout le cabinet'}
            </Button>
          )}
          <Button variant="outline" onClick={() => setIsAdding(true)}><Plus /> Rappel</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {view === 'followUps'
          ? `En retard ou à faire dans le mois${hasColleagues ? (showsPractice ? ', pour tout le cabinet' : ', pour vos patients') : ''}.`
          : view === 'base'
            ? "D'après l'âge et les vaccins encodés ici. Enfants : calendrier de leur communauté. Adultes : tétanos, diphtérie et coqueluche tous les 10 ans dès 25 ans, grippe dès 65 ans. Un vaccin fait ailleurs se trouve dans e-vax ou Vaccinnet+. Vous décidez."
            : 'Patients dans l\'âge des programmes belges : sein de 50 à 69 ans, côlon de 50 à 74 ans, col de l\'utérus de 25 à 64 ans. Pour un risque accru, suivez le calendrier du spécialiste.'}
      </p>

      {view === 'base' && !isBaseRead ? (
        isBaseError ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
            <p>Les vaccinations n&apos;ont pas pu être chargées.</p>
            <Button variant="outline" onClick={() => refetchBase()}>Réessayer</Button>
          </div>
        ) : <LoadingRows hasTile={false} label="Chargement des vaccins" className="rounded-3xl border p-3" />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={{ followUps: BellRing, base: Syringe, screenings: ShieldCheck }[view]} tone="menthe"
          title={{ followUps: 'Personne à rappeler ce mois-ci.', base: 'Aucun vaccin de base à proposer.', screenings: 'Aucun dépistage à proposer.' }[view]}
        />
      ) : (
        <ul className="divide-y rounded-3xl border bg-card [container-type:inline-size]">
          {groups.slice(0, limit).map(({ patient, items }) => {
            const phone = patient.telecom?.find((c) => c.system === 'phone')?.value;
            return (
              <li key={patient.id} className="grid gap-x-6 gap-y-3 px-5 py-4 [@container(min-width:46rem)]:grid-cols-[14rem_minmax(0,1fr)_auto] [@container(min-width:46rem)]:items-center">
                <div className="min-w-0">
                  <Link to={createPageUrl(`Patients?patient=${patient.id}`)} className="rounded font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {getPatientDisplayName(patient) || 'Patient sans nom'}
                  </Link>
                  {phone
                    ? <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="tabular relative flex w-fit items-center gap-1.5 text-sm text-muted-foreground after:absolute after:-inset-x-2 after:-bottom-4 after:-top-0.5 after:content-[''] hover:underline"><Phone className="h-3.5 w-3.5" /> {phone}</a>
                    : <p className="text-sm text-muted-foreground">Pas de téléphone</p>}
                </div>
                <ul className="space-y-2">{items.map((item) => <RecallItem key={item.id} item={item} patient={patient} onScreening={setScreening} />)}</ul>
                <Button asChild variant="secondary" className="max-md:w-full">
                  <Link to={createPageUrl(`Agenda?patient=${patient.id}&date=${today()}`)}><CalendarPlus /> Rendez-vous</Link>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {groups.length > limit && (
        <div className="text-center"><Button variant="outline" onClick={() => setLimit(limit + PAGE)}>Afficher plus</Button></div>
      )}

      {screening && <ScreeningDialog {...screening} onClose={() => setScreening(null)} />}
      {isAdding && <NewRecallDialog patients={patients} onClose={() => setIsAdding(false)} />}
    </div>
  );
}
