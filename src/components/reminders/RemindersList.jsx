import React from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Bell,
  Calendar,
  Pill,
  FileText,
  Mail,
  Smartphone,
  MoreVertical,
  Send,
  Trash2,
  RefreshCw,
  User,
  Clock,
  XCircle,
  Syringe
} from 'lucide-react';
import { addDays, addMonths, addWeeks, format, isPast, isToday, isValid } from 'date-fns';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { emailPatient } from '@/lib/patientEmail';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { useEmailRefusals } from '../communication/useEmailRefusals';
import { intervalleRdv } from '../agenda/agendaUtils';

const TYPE_CONFIG = {
  rdv: { label: 'Rendez-vous', icon: Calendar, color: 'bg-blue-100 text-blue-800' },
  prescription: { label: 'Prescription', icon: Pill, color: 'bg-purple-100 text-purple-800' },
  resultat: { label: 'Résultat', icon: FileText, color: 'bg-orange-100 text-orange-800' },
  suivi: { label: 'Suivi', icon: Bell, color: 'bg-green-100 text-green-800' },
  vaccination: { label: 'Vaccination', icon: Syringe, color: 'bg-teal-100 text-teal-800' },
  custom: { label: 'Personnalisé', icon: Bell, color: 'bg-slate-100 text-slate-800' }
};

const formatDate = (value, motif) => {
  const date = new Date(value || NaN);
  return isValid(date) ? format(date, motif, { locale: dateLocale }) : 'Date invalide';
};

const RECURRENCES = {
  daily: { label: 'Quotidien', suivante: addDays },
  weekly: { label: 'Hebdomadaire', suivante: addWeeks },
  monthly: { label: 'Mensuel', suivante: addMonths }
};

// Prochaine échéance future d'un rappel récurrent, ou null s'il est unique.
const prochaineOccurrence = (reminder) => {
  const recurrence = RECURRENCES[reminder.recurrence];
  const origine = new Date(reminder.date_rappel || NaN);
  if (!recurrence || !isValid(origine)) return null;
  const maintenant = new Date();
  // Toujours calculé depuis l'origine : un mensuel du 31 ne dérive pas vers le 28.
  for (let n = 1; ; n++) {
    const date = recurrence.suivante(origine, n);
    if (date > maintenant) return date;
  }
};

/**
 * Rendez-vous annoncé par le rappel : celui de l'agenda, relu au moment de
 * l'envoi, car il a pu être déplacé ou annulé depuis la préparation.
 */
const rendezVousDuRappel = async (reminder) => {
  const candidats = await base44.entities.RendezVous.filter(reminder.related_entity_id
    ? { id: reminder.related_entity_id }
    : { patient_id: reminder.patient_id });
  const debut = candidats
    .filter(rdv => ['Planifié', 'Confirmé'].includes(rdv.statut || 'Planifié'))
    .map(rdv => intervalleRdv(rdv)?.debut)
    .filter(date => date && date > new Date())
    .sort((a, b) => a - b)[0];
  if (!debut) throw new Error("Aucun rendez-vous à venir n'est lié à ce rappel.");
  return debut;
};

/** Texte neutre correspondant au rappel : ni son titre ni son message ne partent. */
const contenuEmail = async (reminder) => {
  if (reminder.type === 'rdv') {
    const debut = await rendezVousDuRappel(reminder);
    return { kind: 'rendezvous', details: [`Date : ${format(debut, atTime('EEEE d MMMM yyyy'), { locale: dateLocale })}`] };
  }
  return { kind: reminder.type === 'resultat' ? 'document' : 'rappel', details: [] };
};

const CANAL_CONFIG = {
  email: { label: 'Email', icon: Mail },
  sms: { label: 'SMS', icon: Smartphone },
  both: { label: 'Email + SMS', icon: Bell }
};

export default function RemindersList({ reminders, onRefresh, showActions = false, showRetry = false }) {
  const queryClient = useQueryClient();
  const { config } = useCabinetFeatures();
  const refusalFor = useEmailRefusals(showActions && reminders.length > 0);

  // Mutation pour envoyer un rappel
  const sendMutation = useMutation({
    mutationFn: async (reminder) => {
      // Aucun service SMS n'est raccordé : ne rien marquer « envoyé » qui ne l'a pas été.
      if (reminder.canal === 'sms') {
        throw new Error("Aucun service SMS n'est configuré.");
      }

      try {
        const [patient] = await base44.entities.Patient.filter({ id: reminder.patient_id });
        if (!patient) throw new Error("La fiche du patient n'est pas accessible.");
        await emailPatient({
          patient,
          ...(await contenuEmail(reminder)),
          cabinet: config?.cabinet_name,
          phone: config?.contact?.phone
        });
      } catch (error) {
        await base44.entities.PatientReminder.update(reminder.id, {
          statut: 'echec',
          erreur_envoi: plainError(error)
        }).catch(() => {});
        throw error;
      }

      await base44.entities.PatientReminder.update(reminder.id, {
        statut: 'envoye',
        date_envoi: new Date().toISOString(),
        erreur_envoi: ''
      }).catch(() => {
        throw new Error("L'e-mail est parti mais le statut n'a pas pu être enregistré. Ne le renvoyez pas.");
      });

      // Rappel récurrent : planifier l'occurrence suivante.
      const suivante = prochaineOccurrence(reminder);
      if (suivante) {
        const { id, created_date, updated_date, created_by, created_by_id, is_sample, date_envoi, erreur_envoi, ...reste } = reminder;
        await base44.entities.PatientReminder.create({
          ...reste,
          statut: 'planifie',
          date_rappel: suivante.toISOString()
        }).catch(() => toast.warning("Rappel envoyé, mais l'occurrence suivante n'a pas pu être planifiée."));
      }
      return { smsIgnore: reminder.canal === 'both' };
    },
    onSuccess: ({ smsIgnore }) => {
      toast.success(smsIgnore
        ? "E-mail envoyé (SMS non envoyé : aucun service SMS n'est configuré)"
        : 'Rappel envoyé par e-mail');
    },
    onError: (error) => {
      toast.error("L'envoi du rappel n'est pas terminé", { description: plainError(error) });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['patientReminders'] });
      onRefresh?.();
    }
  });

  const signalerErreur = (titre) => (error) => toast.error(titre, { description: plainError(error) });

  const cancelMutation = useMutation({
    mutationFn: (id) => base44.entities.PatientReminder.update(id, { statut: 'annule' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patientReminders'] });
      toast.success('Rappel annulé');
      onRefresh?.();
    },
    onError: signalerErreur("Le rappel n'a pas été annulé")
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.PatientReminder.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patientReminders'] });
      toast.success('Rappel supprimé');
      onRefresh?.();
    },
    onError: signalerErreur("Le rappel n'a pas été supprimé")
  });

  const retryMutation = useMutation({
    mutationFn: (id) => base44.entities.PatientReminder.update(id, { 
      statut: 'planifie',
      erreur_envoi: ''
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patientReminders'] });
      toast.success('Rappel remis en attente : envoyez-le depuis l\'onglet « En attente »');
      onRefresh?.();
    },
    onError: signalerErreur("Le rappel n'a pas été remis en attente")
  });

  if (reminders.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          <Bell className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>Aucun rappel dans cette catégorie</p>
        </CardContent>
      </Card>
    );
  }

  // Trier par date
  const sortedReminders = [...reminders].sort((a, b) => 
    new Date(a.date_rappel) - new Date(b.date_rappel)
  );

  return (
    <div className="space-y-3">
      {sortedReminders.map((reminder) => {
        const typeConfig = TYPE_CONFIG[reminder.type] || TYPE_CONFIG.custom;
        const TypeIcon = typeConfig.icon;
        const canalConfig = CANAL_CONFIG[reminder.canal] || CANAL_CONFIG.email;
        const CanalIcon = canalConfig.icon;
        const isOverdue = isPast(new Date(reminder.date_rappel)) && reminder.statut === 'planifie';
        const isForToday = isToday(new Date(reminder.date_rappel));
        const refusal = showActions
          ? (reminder.canal === 'sms' ? "Aucun service SMS n'est configuré." : refusalFor(reminder.patient_id))
          : null;

        return (
          <Card
            key={reminder.id}
            className={`${isOverdue ? 'border-red-300 bg-red-50/50' : isForToday ? 'border-orange-300 bg-orange-50/50' : ''}`}
          >
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  {/* Patient et type */}
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-blue-600" />
                      <span className="font-semibold">{reminder.patient_name || 'Patient'}</span>
                    </div>
                    <Badge className={typeConfig.color}>
                      <TypeIcon className="w-3 h-3 mr-1" />
                      {typeConfig.label}
                    </Badge>
                    <Badge variant="outline">
                      <CanalIcon className="w-3 h-3 mr-1" />
                      {canalConfig.label}
                    </Badge>
                    {RECURRENCES[reminder.recurrence] && (
                      <Badge variant="outline">
                        <RefreshCw className="w-3 h-3 mr-1" />
                        {RECURRENCES[reminder.recurrence].label}
                      </Badge>
                    )}
                    {isOverdue && (
                      <Badge className="bg-red-500">En retard</Badge>
                    )}
                    {isForToday && !isOverdue && (
                      <Badge className="bg-orange-500">Aujourd'hui</Badge>
                    )}
                  </div>

                  {/* Titre et message */}
                  {reminder.titre && (
                    <p className="font-medium text-sm">{reminder.titre}</p>
                  )}
                  {reminder.message && (
                    <p className="text-sm text-muted-foreground line-clamp-2">{reminder.message}</p>
                  )}

                  {/* Date et contact */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="w-4 h-4" />
                      {formatDate(reminder.date_rappel, atTime('EEEE d MMMM yyyy'))}
                    </span>
                    {reminder.contact_email && (
                      <span className="flex items-center gap-1">
                        <Mail className="w-3 h-3" />
                        {reminder.contact_email}
                      </span>
                    )}
                  </div>

                  {/* Erreur */}
                  {reminder.erreur_envoi && (
                    <p className="text-sm text-red-600 mt-2">
                      Non envoyé : {reminder.erreur_envoi}
                    </p>
                  )}

                  {showActions && (
                    <div className="mt-3 space-y-2">
                      <Button
                        onClick={() => sendMutation.mutate(reminder)}
                        disabled={Boolean(refusal) || sendMutation.isPending}
                      >
                        <Send />
                        Envoyer l'e-mail
                      </Button>
                      {refusal && <p className="text-sm text-amber-800">{refusal}</p>}
                    </div>
                  )}

                  {/* Date d'envoi */}
                  {reminder.date_envoi && (
                    <p className="text-xs text-green-600 mt-1">
                      Envoyé le {formatDate(reminder.date_envoi, atTime('dd/MM/yyyy'))}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Actions du rappel">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">

                    {showRetry && (
                      <DropdownMenuItem onClick={() => retryMutation.mutate(reminder.id)}>
                        <RefreshCw className="w-4 h-4 mr-2 text-blue-600" />
                        Réessayer
                      </DropdownMenuItem>
                    )}
                    {showActions && (
                      <DropdownMenuItem onClick={() => cancelMutation.mutate(reminder.id)}>
                        <XCircle className="w-4 h-4 mr-2 text-orange-600" />
                        Annuler
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem 
                      onClick={async () => {
                        if (await ask({ title: 'Supprimer définitivement ce rappel ?', confirm: 'Supprimer', danger: true })) deleteMutation.mutate(reminder.id);
                      }}
                      className="text-red-600"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Supprimer
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}