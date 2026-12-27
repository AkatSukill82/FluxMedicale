import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { createPageUrl } from '@/utils';
import { cn } from '@/lib/utils';
import { getRdvPatientName } from '../agenda/agendaUtils';
import { useDayVisits } from './useVisits';

const SHOWN = 8;
const many = (count, one, several) => (count > 1 ? `${count} ${several}` : `1 ${one}`);

/** Ce qui attend ce patient, en quelques mots. */
function pointsOf({ news, answers, renewals, controls, reminders }) {
  const labs = news.filter((item) => item.isUnread).length;
  const drugs = renewals.filter((r) => r.isSoon).length;
  const toDo = controls.length + reminders.length;
  return [
    labs && [many(labs, 'labo à lire', 'labos à lire'), 'bg-sky-100 text-sky-900'],
    answers && ['Questionnaire reçu', 'bg-yellow-100 text-yellow-900'],
    drugs && [many(drugs, 'médicament à renouveler', 'médicaments à renouveler'), 'bg-green-100 text-green-900'],
    toDo && [many(toDo, 'point à voir', 'points à voir'), 'bg-purple-100 text-purple-900'],
  ].filter(Boolean);
}

/** À l'accueil : les patients du jour, chacun avec ce qui l'attend. Sans rendez-vous, rien ne s'affiche. */
export default function TodayVisits({ doctorEmail }) {
  const { visits, isError } = useDayVisits(doctorEmail);
  if (isError) return <p className="text-sm text-muted-foreground">Les visites du jour n&apos;ont pas pu être préparées. Elles restent dans l&apos;agenda.</p>;
  if (!visits.length) return null;
  return (
    <section aria-labelledby="visites-du-jour" className="rounded-3xl bg-secondary p-2.5 duration-200 animate-in fade-in">
      <h2 id="visites-du-jour" className="flex items-baseline justify-between gap-3 px-3 pb-2 pt-1 text-lg font-semibold">
        Visites préparées <span className="text-sm font-normal text-muted-foreground">{many(visits.length, 'patient aujourd\'hui', 'patients aujourd\'hui')}</span>
      </h2>
      <ul className="space-y-1">
        {visits.slice(0, SHOWN).map(({ appointment, patient, visit }) => {
          const points = pointsOf(visit);
          return (
            <li key={appointment.id}>
              <Link
                to={createPageUrl(`Patients?patient=${patient.id}`)}
                className="grid min-h-14 grid-cols-[3.25rem_minmax(0,1fr)_1.25rem] items-center gap-x-3 rounded-xl bg-card px-3 py-2 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="tabular font-semibold">{appointment.heure_debut}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 basis-40">
                    <span translate="no" className="block truncate font-semibold leading-snug">{getRdvPatientName(appointment, [patient])}</span>
                    {appointment.motif && <span translate="no" className="block truncate text-sm text-muted-foreground">{appointment.motif}</span>}
                  </span>
                  {(appointment.arrive_a || points.length > 0) && (
                    <span className="flex flex-wrap gap-1">
                      {[appointment.arrive_a && ['En salle d\'attente', 'bg-primary text-primary-foreground'], ...points].filter(Boolean).map(([text, tone]) => <span key={text} className={cn('rounded-full px-2.5 py-0.5 text-sm', tone)}>{text}</span>)}
                    </span>
                  )}
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
      {visits.length > SHOWN && <Link to={createPageUrl('Agenda')} className="mt-1 block rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-card">Voir tous les rendez-vous</Link>}
    </section>
  );
}
