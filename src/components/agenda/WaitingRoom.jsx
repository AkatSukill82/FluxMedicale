import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Armchair } from 'lucide-react';
import { createPageUrl } from '@/utils';
import { describeStatus } from '../questionnaire/answers';
import { enAttente, getRdvPatientName, heureEnMinutes } from './agendaUtils';

const minutesNow = () => { const now = new Date(); return now.getHours() * 60 + now.getMinutes(); };

/** Patients arrivés, dans l'ordre d'arrivée. Rien ne s'affiche quand personne n'attend. */
export default function WaitingRoom({ rendezVous, patients, canConsult, questionnaires }) {
  const [now, setNow] = useState(minutesNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(minutesNow()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const waiting = rendezVous.filter((rdv) => enAttente(rdv)).sort((a, b) => a.arrive_a.localeCompare(b.arrive_a));
  if (waiting.length === 0) return null;

  return (
    <section aria-label="Salle d'attente" className="flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-secondary px-4 py-2 duration-200 animate-in fade-in">
      <p className="mr-1 flex items-center gap-2 font-medium"><Armchair className="h-5 w-5" /> En attente</p>
      <ul className="flex flex-wrap gap-2">
        {waiting.map((rdv) => {
          const minutes = Math.max(0, now - (heureEnMinutes(rdv.arrive_a) ?? now));
          const questionnaire = questionnaires[rdv.patient_id];
          const content = (
            <span className="py-1">
              {getRdvPatientName(rdv, patients)} <span className="tabular text-muted-foreground">{minutes < 1 ? 'à l’instant' : `${minutes} min`}</span>
              {questionnaire && <span className="text-sm text-muted-foreground">. {describeStatus(questionnaire)}</span>}
            </span>
          );
          const style = 'flex min-h-9 items-center gap-1.5 rounded-full bg-card px-3.5 [@media(pointer:coarse)]:min-h-11';
          return (
            <li key={rdv.id}>
              {rdv.patient_id ? (
                <Link
                  to={createPageUrl(`Patients?patient=${rdv.patient_id}${canConsult ? `&action=consultation&rdv=${rdv.id}` : ''}`)}
                  className={`${style} font-medium transition-colors hover:bg-blush focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >{content}</Link>
              ) : <span className={style}>{content}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
