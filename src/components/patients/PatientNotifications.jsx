import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Bell, Plus, Check, Calendar, AlertCircle } from 'lucide-react';
import { format, startOfDay } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { toast } from 'sonner';
import { useI18n } from '../i18n/i18nContext';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';

const EMPTY_FORM = { type: 'suivi', date_rappel: '', titre: '', message: '' };

export default function PatientNotifications({ patient }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const { data: reminders = [], isError } = useQuery({
    queryKey: ['reminders', patient.id],
    queryFn: () => base44.entities.PatientReminder.filter({ patient_id: patient.id }, '-date_rappel', 50)
  });

  const patientName = patient.name?.find(n => n.use === 'official') || patient.name?.[0] || {};
  const contact = (system) => patient.telecom?.find(c => c.system === system && c.value)?.value;

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const user = await base44.auth.me();
      return await base44.entities.PatientReminder.create({
        patient_id: patient.id,
        patient_name: [...(patientName.given || []), patientName.family].filter(Boolean).join(' '),
        type: data.type,
        // Rappel fixé à 9 h, heure locale
        date_rappel: new Date(`${data.date_rappel}T09:00:00`).toISOString(),
        titre: data.titre.trim(),
        message: data.message.trim(),
        statut: 'planifie',
        medecin_email: user.email,
        ...(contact('email') && { contact_email: contact('email') }),
        ...(contact('phone') && { contact_phone: contact('phone') })
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reminders'] });
      toast.success(t('reminders.created'));
      setShowForm(false);
      setFormData(EMPTY_FORM);
    },
    onError: (error) => toast.error(`Rappel non enregistré : ${error.message}`)
  });

  const completeMutation = useMutation({
    // Le schéma n'a pas de statut « fait » : « annule » clôt le rappel sans
    // prétendre qu'un message a été envoyé au patient.
    mutationFn: (id) => base44.entities.PatientReminder.update(id, { statut: 'annule' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reminders'] });
      toast.success(t('reminders.markedComplete'));
    },
    onError: (error) => toast.error(`Mise à jour impossible : ${error.message}`)
  });

  const typeLabels = {
    suivi: { label: t('reminders.followUp'), color: 'bg-blue-100 text-blue-800' },
    resultat: { label: t('reminders.labResults'), color: 'bg-purple-100 text-purple-800' },
    vaccination: { label: t('reminders.vaccination'), color: 'bg-green-100 text-green-800' },
    prescription: { label: t('reminders.medication'), color: 'bg-orange-100 text-orange-800' },
    rdv: { label: 'Rendez-vous', color: 'bg-cyan-100 text-cyan-800' },
    custom: { label: t('reminders.general'), color: 'bg-slate-100 text-slate-800' }
  };

  const pendingReminders = reminders.filter(r => (r.statut || 'planifie') === 'planifie' || r.statut === 'echec');
  const completedReminders = reminders.filter(r => r.statut === 'envoye' || r.statut === 'annule');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold flex items-center gap-2">
          <Bell className="w-5 h-5" />
          {t('reminders.title')}
        </h3>
        {canEdit && (
          <Button onClick={() => setShowForm(!showForm)} size="sm">
            <Plus className="w-4 h-4 mr-2" />
            {t('reminders.new')}
          </Button>
        )}
      </div>

      {showForm && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-6 space-y-4">
            <div>
              <Label>{t('reminders.type')}</Label>
              <Select value={formData.type} onValueChange={(v) => setFormData({...formData, type: v})}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="suivi">{t('reminders.followUp')}</SelectItem>
                  <SelectItem value="resultat">{t('reminders.labResults')}</SelectItem>
                  <SelectItem value="vaccination">{t('reminders.vaccination')}</SelectItem>
                  <SelectItem value="prescription">{t('reminders.medication')}</SelectItem>
                  <SelectItem value="custom">{t('reminders.general')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{t('reminders.dueDate')}</Label>
              <Input
                type="date"
                value={formData.date_rappel}
                onChange={(e) => setFormData({...formData, date_rappel: e.target.value})}
              />
            </div>
            <div>
              <Label>{t('reminders.titleField')}</Label>
              <Input
                value={formData.titre}
                onChange={(e) => setFormData({...formData, titre: e.target.value})}
                placeholder={t('reminders.titlePlaceholder')}
              />
            </div>
            <div>
              <Label>{t('reminders.description')}</Label>
              <Textarea
                value={formData.message}
                onChange={(e) => setFormData({...formData, message: e.target.value})}
                placeholder={t('reminders.descPlaceholder')}
              />
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => createMutation.mutate(formData)}
                disabled={!formData.titre.trim() || !formData.date_rappel || createMutation.isPending}
                className="flex-1"
              >
                {t('reminders.create')}
              </Button>
              <Button variant="outline" onClick={() => setShowForm(false)}>
                {t('actions.cancel')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rappels en attente */}
      {pendingReminders.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-slate-700">{t('reminders.pendingCount')} ({pendingReminders.length})</h4>
          {pendingReminders.map(reminder => {
            const typeInfo = typeLabels[reminder.type] || typeLabels.custom;
            const dueDate = reminder.date_rappel ? new Date(reminder.date_rappel) : null;
            const hasDueDate = dueDate && !isNaN(dueDate.getTime());
            const isOverdue = hasDueDate && dueDate < startOfDay(new Date());
            
            return (
              <Card key={reminder.id} className={isOverdue ? 'border-red-300 bg-red-50' : ''}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <Badge className={typeInfo.color}>{typeInfo.label}</Badge>
                        {isOverdue && (
                          <Badge variant="destructive" className="text-xs">
                            <AlertCircle className="w-3 h-3 mr-1" />
                            {t('reminders.overdue')}
                          </Badge>
                        )}
                      </div>
                      <p className="font-medium mb-1">{reminder.titre || typeInfo.label}</p>
                      {reminder.message && (
                        <p className="text-sm text-slate-600 mb-2">{reminder.message}</p>
                      )}
                      <p className="text-xs text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {hasDueDate ? format(dueDate, 'dd MMMM yyyy', { locale: dateLocale }) : 'Date non renseignée'}
                      </p>
                    </div>
                    {canEdit && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => completeMutation.mutate(reminder.id)}
                        disabled={completeMutation.isPending}
                        aria-label="Marquer comme fait"
                        title="Marquer comme fait"
                        className="text-green-600 hover:text-green-700"
                      >
                        <Check className="w-5 h-5" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Rappels complétés */}
      {completedReminders.length > 0 && (
        <details className="mt-4">
          <summary className="text-sm font-semibold text-slate-700 cursor-pointer">
            {t('reminders.completedCount')} ({completedReminders.length})
          </summary>
          <div className="space-y-2 mt-2">
            {completedReminders.slice(0, 5).map(reminder => {
              const typeInfo = typeLabels[reminder.type] || typeLabels.custom;
              return (
                <Card key={reminder.id} className="opacity-60">
                  <CardContent className="p-3">
                    <div className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-green-600" />
                      <span className="text-sm line-through">{reminder.titre || typeInfo.label}</span>
                      <Badge className={typeInfo.color + ' text-xs'}>{typeInfo.label}</Badge>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </details>
      )}

      {isError && (
        <p className="text-sm text-red-600 text-center py-4">Impossible de charger les rappels.</p>
      )}

      {!isError && reminders.length === 0 && !showForm && (
        <div className="text-center py-8 text-slate-500">
          <Bell className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>{t('reminders.noReminders')}</p>
        </div>
      )}
    </div>
  );
}