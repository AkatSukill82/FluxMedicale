import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarPlus, Check, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';
import { doneWithUndo } from '@/lib/undo';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { formatDate } from '../prescriptions/drugSafety';
import { dueScreenings, dueVaccines, OPEN_TASKS } from '../recalls/recalls';
import ScreeningDialog from '../recalls/ScreeningDialog';
import { useVaccinations } from '../vaccinations/useVaccinations';

/**
 * Ce qu'il y a à faire pour ce patient : tâches de suivi, vaccins à compléter et dépistages.
 * Rien à faire : rien à l'écran.
 */
export default function PatientTasks({ patient, currentUser }) {
  const patientId = patient.id;
  const [screening, setScreening] = useState(null);
  const queryClient = useQueryClient();
  const { data: tasks = [], isError } = useQuery({
    queryKey: ['follow-up-tasks', patientId],
    queryFn: () => base44.entities.FollowUpTask.filter({ patient_id: patientId }, 'due_date', WHOLE_RECORD),
    select: (all) => all.filter((task) => OPEN_TASKS.includes(task.status)),
  });

  const { data: screenings } = useQuery({
    queryKey: ['screenings', patientId],
    queryFn: () => base44.entities.Screening.filter({ patient_id: patientId }, '-done_at', WHOLE_RECORD),
  });
  const { data: vaccinations = [] } = useVaccinations(patientId);
  const vaccines = dueVaccines(vaccinations);
  // Tant que les dépistages ne sont pas lus, on ne propose rien : il a peut-être été fait.
  const toScreen = screenings ? dueScreenings(patient, screenings) : [];

  const refresh = () => ['follow-up-tasks', 'recalls'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  const complete = useMutation({
    mutationFn: (task) => base44.entities.FollowUpTask.update(task.id, {
      status: 'COMPLETED',
      completed_at: new Date().toISOString(),
      completed_by: currentUser?.email,
    }),
    onSuccess: (_, task) => {
      refresh();
      doneWithUndo('Tâche terminée', async () => {
        await base44.entities.FollowUpTask.update(task.id, { status: task.status, completed_at: null, completed_by: null });
        refresh();
      });
    },
    onError: () => toast.error("La tâche n'a pas pu être mise à jour"),
  });

  if (isError) return <p className="text-orange-900">Les tâches de suivi n&apos;ont pas pu être lues.</p>;
  if (tasks.length + vaccines.length + toScreen.length === 0) return null;
  const today = formatDate(new Date(), 'yyyy-MM-dd');

  return (
    <section className="space-y-2.5 rounded-xl bg-yellow-100 p-3 text-sm">
      <h3 className="flex items-center gap-2.5 text-base font-semibold">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-card text-yellow-700"><ClipboardList className="h-4 w-4" /></span> À faire
      </h3>
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="min-w-0 flex-1 basis-40 break-words">
              <span className="block font-semibold">{task.title}</span>
              {task.due_date && (
                <span className={`block ${task.due_date < today ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>
                  {task.due_date < today ? 'En retard, prévu le' : 'Prévu le'} {formatDate(task.due_date)}
                </span>
              )}
              {task.description && <span className="block whitespace-pre-wrap">{task.description}</span>}
            </span>
            {task.task_type === 'SCHEDULE_APPOINTMENT' && (
              <Button asChild size="sm" variant="outline">
                <Link to={createPageUrl(`Agenda?patient=${patientId}&date=${task.due_date > today ? task.due_date : today}`)}>
                  <CalendarPlus /> Prendre rendez-vous
                </Link>
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => complete.mutate(task)} disabled={complete.isPending}><Check /> Fait</Button>
          </li>
        ))}
        {vaccines.map((vaccine) => (
          <li key={vaccine.id}>
            <span className="block font-semibold">{vaccine.title}</span>
            <span className={`block ${vaccine.due < today ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>Dose suivante prévue le {formatDate(vaccine.due)}</span>
          </li>
        ))}
        {toScreen.map(({ program, title, last, due }) => (
          <li key={program} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="min-w-0 flex-1 basis-40">
              <span className="block font-semibold">Dépistage à proposer : {title.replace(/^C/, 'c')}</span>
              <span className="block text-muted-foreground">{last ? `Dernier le ${formatDate(last)}, suivant prévu le ${formatDate(due)}` : 'Aucun dépistage noté au dossier'}</span>
            </span>
            <Button size="sm" variant="outline" onClick={() => setScreening(program)}>Noter</Button>
          </li>
        ))}
      </ul>
      {screening && <ScreeningDialog patient={patient} program={screening} onClose={() => setScreening(null)} />}
    </section>
  );
}
