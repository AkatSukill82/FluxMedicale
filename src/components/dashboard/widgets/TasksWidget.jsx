import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Circle, Loader2, ClipboardList } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { getPatientDisplayName, parseLocalDate } from '../../agenda/agendaUtils';

const PRIORITES = {
  URGENT: { label: 'Urgente', variant: 'destructive' },
  HIGH: { label: 'Haute', variant: 'destructive' },
  NORMAL: { label: 'Normale', variant: 'secondary' },
  LOW: { label: 'Basse', variant: 'outline' }
};

export default function TasksWidget() {
  const { data: tasks = [], isLoading } = useQuery({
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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="text-sm">Aucune tâche en cours</p>
      </div>
    );
  }

  const aujourdhui = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="space-y-2">
      {tasks.map(task => {
        const patientName = getPatientDisplayName(patients.find(p => p.id === task.patient_id)) || 'Patient inconnu';
        const echeance = parseLocalDate(task.due_date);
        // Une tâche à faire aujourd'hui n'est pas encore en retard.
        const isOverdue = !!echeance && format(echeance, 'yyyy-MM-dd') < aujourdhui;
        const priorite = PRIORITES[task.priority] || PRIORITES.NORMAL;

        return (
          <div
            key={task.id}
            className={`flex items-start gap-3 p-3 rounded-lg border ${
              isOverdue ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <Circle className={`w-4 h-4 mt-0.5 ${isOverdue ? 'text-red-600' : 'text-slate-400'}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-900">{task.title || task.description}</p>
              <p className="text-xs text-slate-600 mt-1">{patientName}</p>
              {echeance && (
                <p className={`text-xs mt-1 ${isOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>
                  {isOverdue ? 'En retard : ' : ''}
                  {format(echeance, 'dd MMM yyyy', { locale: fr })}
                </p>
              )}
            </div>
            <Badge variant={priorite.variant} className="text-xs">
              {priorite.label}
            </Badge>
          </div>
        );
      })}
    </div>
  );
}