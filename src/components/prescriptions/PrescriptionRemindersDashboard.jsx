import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Bell,
  CheckCircle,
  Trash2,
  Calendar,
  Pill,
  Loader2
} from 'lucide-react';
import { differenceInCalendarDays } from 'date-fns';
import { toast } from 'sonner';
import { formatDate, toDate } from './drugSafety';
import { getPatientFullName } from './prescriptionService';

const daysUntil = (value) => {
  const date = toDate(value);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

export default function PrescriptionRemindersDashboard() {
  const queryClient = useQueryClient();

  const { data: reminders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['allPrescriptionReminders'],
    // Actifs et traités chargés à part : au-delà de la limite, un tri commun
    // par date décroissante ferait disparaître les rappels en retard.
    queryFn: async () => {
      const [active, completed] = await Promise.all([
        base44.entities.PrescriptionReminder.filter({ status: 'active' }, 'reminder_date', 200),
        base44.entities.PrescriptionReminder.filter({ status: 'completed' }, '-reminder_date', 20)
      ]);
      return [...active, ...completed];
    }
  });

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
    onError: (error) => toast.error("Le rappel n'a pas été mis à jour", { description: error?.message })
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.PrescriptionReminder.delete(id),
    onSuccess: () => {
      refreshReminders();
      toast.success('Rappel supprimé');
    },
    onError: (error) => toast.error("Le rappel n'a pas été supprimé", { description: error?.message })
  });

  const getPatientName = (patientId) => {
    const patient = patientsMap[patientId];
    return patient ? getPatientFullName(patient) : 'Patient inconnu';
  };

  const getUrgencyBadge = (dateStr) => {
    const days = daysUntil(dateStr);
    if (days === null) return null;
    if (days < 0) return <Badge className="bg-red-500">En retard</Badge>;
    if (days === 0) return <Badge className="bg-orange-500">Aujourd'hui</Badge>;
    if (days === 1) return <Badge className="bg-yellow-500">Demain</Badge>;
    if (days <= 7) return <Badge variant="outline">Dans les 7 jours</Badge>;
    return null;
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
      {/* Rappels actifs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-orange-600" />
            Rappels actifs
            <Badge variant="secondary">{activeReminders.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {sortedActive.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Aucun rappel actif
            </p>
          ) : (
            <div className="space-y-3">
              {sortedActive.map((reminder) => (
                <div
                  key={reminder.id}
                  className={`p-4 border rounded-lg ${
                    (daysUntil(reminder.reminder_date) ?? 1) < 0
                      ? 'bg-red-50 border-red-200'
                      : daysUntil(reminder.reminder_date) === 0
                      ? 'bg-orange-50 border-orange-200'
                      : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                        <span className="font-semibold">{getPatientName(reminder.patient_id)}</span>
                        {getUrgencyBadge(reminder.reminder_date)}
                        <Badge variant="outline" className="text-xs">
                          {reminder.type === 'renewal' ? 'Renouvellement' : 'Prise médicament'}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <Pill className="w-4 h-4 text-blue-600" />
                        <span className="font-medium">{reminder.medication_name}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                        <Calendar className="w-4 h-4" />
                        {formatDate(reminder.reminder_date, 'EEEE d MMMM yyyy', 'Date inconnue')}
                        {reminder.reminder_time && ` à ${reminder.reminder_time}`}
                      </div>
                      {reminder.notes && (
                        <p className="text-sm text-muted-foreground mt-2">{reminder.notes}</p>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-green-600"
                        aria-label="Marquer comme traité"
                        title="Marquer comme traité"
                        disabled={completeMutation.isPending}
                        onClick={() => completeMutation.mutate(reminder.id)}
                      >
                        <CheckCircle className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-red-600"
                        aria-label="Supprimer le rappel"
                        title="Supprimer le rappel"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (window.confirm(`Supprimer le rappel « ${reminder.medication_name} » ?`)) deleteMutation.mutate(reminder.id);
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rappels traités */}
      {completedReminders.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-muted-foreground">
              <CheckCircle className="w-5 h-5" />
              Rappels traités
              <Badge variant="secondary">{completedReminders.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {completedReminders.slice(0, 5).map((reminder) => (
                <div
                  key={reminder.id}
                  className="p-3 bg-slate-50 rounded-lg flex items-center justify-between opacity-60"
                >
                  <div>
                    <p className="font-medium">{getPatientName(reminder.patient_id)}</p>
                    <p className="text-sm text-muted-foreground">
                      {reminder.medication_name} • {formatDate(reminder.reminder_date, 'dd/MM/yyyy', 'date inconnue')}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-green-600">
                    <CheckCircle className="w-3 h-3 mr-1" />
                    Traité
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}