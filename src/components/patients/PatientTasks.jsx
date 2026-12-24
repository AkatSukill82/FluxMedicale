import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarPlus, Check, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { formatDate } from '../prescriptions/drugSafety';

const OPEN = ['PENDING', 'IN_PROGRESS'];

/** Tâches de suivi ouvertes pour ce patient, créées à la fin d'une consultation. Rien à faire : rien à l'écran. */
export default function PatientTasks({ patientId, currentUser }) {
  const queryClient = useQueryClient();
  const { data: tasks = [], isError } = useQuery({
    queryKey: ['follow-up-tasks', patientId],
    queryFn: () => base44.entities.FollowUpTask.filter({ patient_id: patientId }, 'due_date', 100),
    select: (all) => all.filter((task) => OPEN.includes(task.status)),
  });

  const complete = useMutation({
    mutationFn: (task) => base44.entities.FollowUpTask.update(task.id, {
      status: 'COMPLETED',
      completed_at: new Date().toISOString(),
      completed_by: currentUser?.email,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['follow-up-tasks'] });
      toast.success('Tâche terminée');
    },
    onError: () => toast.error("La tâche n'a pas pu être mise à jour"),
  });

  if (isError) return <p className="text-orange-900">Les tâches de suivi n&apos;ont pas pu être lues.</p>;
  if (tasks.length === 0) return null;
  const today = formatDate(new Date(), 'yyyy-MM-dd');

  return (
    <section className="space-y-3 rounded-2xl bg-yellow-50 p-4">
      <h3 className="flex items-center gap-2 font-bold"><ClipboardList className="h-6 w-6" /> À faire pour ce patient</h3>
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1 basis-56 break-words">
              <span className="block font-semibold">{task.title}</span>
              {task.due_date && (
                <span className={`block text-sm ${task.due_date < today ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>
                  {task.due_date < today ? 'En retard, prévu le' : 'Prévu le'} {formatDate(task.due_date)}
                </span>
              )}
              {task.description && <span className="block whitespace-pre-wrap text-sm">{task.description}</span>}
            </span>
            {task.task_type === 'SCHEDULE_APPOINTMENT' && (
              <Button asChild variant="outline">
                <Link to={createPageUrl(`Agenda?patient=${patientId}&date=${task.due_date > today ? task.due_date : today}`)}>
                  <CalendarPlus /> Prendre rendez-vous
                </Link>
              </Button>
            )}
            <Button variant="outline" onClick={() => complete.mutate(task)} disabled={complete.isPending}><Check /> Fait</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
