import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { getPatientDisplayName, parseLocalDate } from '../../agenda/agendaUtils';
import WidgetCard from '../WidgetCard';
import { ClipboardList } from 'lucide-react';

const URGENTES = ['URGENT', 'HIGH'];

export default function TasksWidget() {
  const { data: tasks = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['follow-up-tasks'],
    queryFn: async () => {
      const listes = await Promise.all(['PENDING', 'IN_PROGRESS'].map(status =>
        base44.entities.FollowUpTask.filter({ status }, 'due_date', 50)
      ));
      // Échéance la plus proche d'abord, tâches sans échéance à la fin.
      return listes.flat()
        .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
        .slice(0, 8);
    }
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients'],
    queryFn: () => base44.entities.Patient.list()
  });

  const aujourdhui = format(new Date(), 'yyyy-MM-dd');

  return (
    <WidgetCard
      title="Tâches de suivi"
      icon={ClipboardList}
      tone="vert"
      aside={tasks.length || null}
      isLoading={isLoading}
      isError={isError}
      onRetry={refetch}
      empty={tasks.length === 0 && 'Aucune tâche de suivi en cours.'}
    >
      <ul className="space-y-2">
        {tasks.map((task) => {
          const patient = patients.find((p) => p.id === task.patient_id);
          const echeance = parseLocalDate(task.due_date);
          // Une tâche à faire aujourd'hui n'est pas encore en retard.
          const isOverdue = !!echeance && format(echeance, 'yyyy-MM-dd') < aujourdhui;
          return (
            <li key={task.id}>
              <Link
                to={createPageUrl(`Patients?patient=${task.patient_id}&tab=suivi`)}
                className="flex items-start gap-3 rounded-xl bg-white/80 px-4 py-3 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-base font-bold">{task.title || task.description}</span>
                  <span className="block break-words text-sm text-muted-foreground">
                    {getPatientDisplayName(patient) || 'Patient inconnu'}
                    {URGENTES.includes(task.priority) && ', priorité haute'}
                  </span>
                </span>
                {echeance && (
                  <span className={cn('shrink-0 text-right text-sm', isOverdue ? 'font-semibold text-red-700' : 'text-muted-foreground')}>
                    {isOverdue && <span className="block">En retard</span>}
                    {format(echeance, 'd MMM', { locale: fr })}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </WidgetCard>
  );
}
