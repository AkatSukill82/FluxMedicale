import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ask } from '@/components/ask';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import {
  CheckCircle,
  Trash2,
  Calendar,
  Pill,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { formatDate } from './drugSafety';
import { getPatientFullName } from './prescriptionService';
import { daysUntilReminder, remindersQuery } from './useMedicationRequests';

export default function PrescriptionRemindersDashboard() {
  const queryClient = useQueryClient();

  const { data: reminders = [], isLoading, isError, refetch } = useQuery(remindersQuery);

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const refreshReminders = () => {
    queryClient.invalidateQueries({ queryKey: ['allPrescriptionReminders'] });
    queryClient.invalidateQueries({ queryKey: ['prescriptionReminders'] });
  };

  const patientsMap = patients.reduce((acc, p) => {
    acc[p.id] = p;
    return acc;
  }, {});

  const completeMutation = useMutation({
    mutationFn: (id) => base44.entities.PrescriptionReminder.update(id, { status: 'completed' }),
    onSuccess: () => {
      refreshReminders();
      toast.success('Rappel marqué comme traité');
    },
    onError: (error) => toast.error("Le rappel n'a pas été mis à jour", { description: plainError(error) })
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.PrescriptionReminder.delete(id),
    onSuccess: () => {
      refreshReminders();
      toast.success('Rappel supprimé');
    },
    onError: (error) => toast.error("Le rappel n'a pas été supprimé", { description: plainError(error) })
  });

  const getPatientName = (patientId) => {
    const patient = patientsMap[patientId];
    return patient ? getPatientFullName(patient) : 'Patient inconnu';
  };

  const getUrgencyBadge = (days) => {
    if (days === null) return null;
    if (days < 0) return <Badge className="border-transparent bg-red-600 text-white">En retard de {-days} j</Badge>;
    if (days === 0) return <Badge className="border-transparent bg-orange-200 text-orange-950">Aujourd&apos;hui</Badge>;
    if (days === 1) return <Badge className="border-transparent bg-white text-amber-900">Demain</Badge>;
    return <Badge className="border-transparent bg-white text-amber-900">Dans {days} j</Badge>;
  };

  // Séparer les rappels
  const activeReminders = reminders.filter(r => r.status === 'active');
  const completedReminders = reminders.filter(r => r.status === 'completed');

  // Trier par urgence
  const sortedActive = [...activeReminders].sort((a, b) =>
    String(a.reminder_date || '').localeCompare(String(b.reminder_date || '')));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="text-center py-12 space-y-3">
        <p>Les rappels n'ont pas pu être chargés.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {sortedActive.length === 0 ? (
        <p className="flex flex-col items-center gap-3 rounded-3xl bg-green-100 px-6 py-12 text-center text-lg font-bold text-green-900">
          <CheckCircle className="h-12 w-12" /> Aucun rappel actif
        </p>
      ) : (
        <ul className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedActive.map((reminder) => {
            const days = daysUntilReminder(reminder);
            return (
              <li key={reminder.id} className={cn('flex flex-col gap-4 rounded-3xl bg-amber-100 p-4 lg:p-5', days !== null && days < 0 && 'bg-red-100')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words text-xl font-extrabold">{getPatientName(reminder.patient_id)}</h2>
                  {getUrgencyBadge(days)}
                </div>
                <div className="flex flex-1 gap-3 rounded-xl bg-white p-4">
                  <Pill className="h-7 w-7 shrink-0 text-amber-700" />
                  <div className="min-w-0">
                    <p className="break-words text-lg font-extrabold leading-snug">{reminder.medication_name}</p>
                    <p>{reminder.type === 'renewal' ? 'Renouvellement' : 'Prise du médicament'}</p>
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Calendar className="h-5 w-5 shrink-0" />
                      {formatDate(reminder.reminder_date, 'EEEE d MMMM yyyy', 'Date inconnue')}
                      {reminder.reminder_time && ` à ${reminder.reminder_time}`}
                    </p>
                    {reminder.notes && <p className="mt-2 break-words text-sm">{reminder.notes}</p>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="lg"
                    className="flex-1 bg-green-600 hover:bg-green-700"
                    disabled={completeMutation.isPending}
                    onClick={() => completeMutation.mutate(reminder.id)}
                  >
                    <CheckCircle /> Marquer comme traité
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-12 w-12 border-transparent text-red-700"
                    aria-label="Supprimer le rappel"
                    title="Supprimer le rappel"
                    disabled={deleteMutation.isPending}
                    onClick={async () => {
                      if (await ask({ title: `Supprimer le rappel « ${reminder.medication_name} » ?`, confirm: 'Supprimer', danger: true })) deleteMutation.mutate(reminder.id);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {completedReminders.length > 0 && (
        <section className="rounded-3xl bg-secondary p-5">
          <h2 className="text-xl font-extrabold">Déjà traités</h2>
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {completedReminders.slice(0, 10).map((reminder) => (
              <li key={reminder.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words font-bold">{getPatientName(reminder.patient_id)}</p>
                  <p className="break-words text-sm text-muted-foreground">
                    {reminder.medication_name}, {formatDate(reminder.reminder_date, 'dd/MM/yyyy', 'date inconnue')}
                  </p>
                </div>
                <Badge className="border-transparent bg-green-100 text-green-800">Traité</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}