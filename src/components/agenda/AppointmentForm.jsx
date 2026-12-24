import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { Check, ChevronsUpDown, Loader2, Save, X } from "lucide-react";
import { format } from 'date-fns';
import { cn } from "@/lib/utils";
import { toast } from 'sonner';
import { useI18n } from '../i18n/i18nContext';
import {
  DUREE_PAR_DEFAUT, decrireConflits, dureeRdv, getPatientDisplayName, getRdvPatientName,
  heureEnMinutes, minutesEnHeure, trouverConflits
} from './agendaUtils';

const DUREES = [10, 15, 20, 30, 45, 60, 90];

// Prochain quart d'heure, sans déborder sur le lendemain.
const heureParDefaut = () => {
  const maintenant = heureEnMinutes(format(new Date(), 'HH:mm'));
  return minutesEnHeure(Math.min(Math.ceil(maintenant / 15) * 15, 23 * 60 + 45));
};

export default function AppointmentForm({
  appointment, patients, selectedSlot, onSave, onCancel,
  praticiens = [], praticienParDefaut = '', rendezVous = [], slots = []
}) {
  const { t } = useI18n();
  const [formData, setFormData] = useState({
    patient_id: '',
    date: '',
    heure_debut: '',
    duree_estimee: DUREE_PAR_DEFAUT,
    type_consultation: 'Consultation',
    motif: '',
    statut: 'Planifié',
    medecin_assigne: praticienParDefaut,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [openPatientSelector, setOpenPatientSelector] = useState(false);

  useEffect(() => {
    if (appointment) {
      setFormData({
        patient_id: appointment.patient_id || '',
        date: appointment.date || '',
        heure_debut: appointment.heure_debut?.slice(0, 5) || '',
        duree_estimee: dureeRdv(appointment),
        type_consultation: appointment.type_consultation || 'Consultation',
        motif: appointment.motif || '',
        statut: appointment.statut || 'Planifié',
        medecin_assigne: appointment.medecin_assigne || '',
      });
    } else if (selectedSlot) {
      setFormData(prev => ({
        ...prev,
        date: selectedSlot.date || format(new Date(), 'yyyy-MM-dd'),
        heure_debut: selectedSlot.time || heureParDefaut(),
        patient_id: selectedSlot.patientId || prev.patient_id
      }));
    }
  }, [appointment, selectedSlot]);

  // Réservation en ligne : le patient est décrit par son nom, sans dossier lié.
  const sansDossier = !!appointment && !appointment.patient_id && !!(appointment.patient_nom || appointment.patient_prenom);
  const debutMinutes = heureEnMinutes(formData.heure_debut);
  const finMinutes = debutMinutes === null ? null : debutMinutes + Number(formData.duree_estimee);
  const depasseMinuit = finMinutes !== null && finMinutes >= 24 * 60;

  const conflits = decrireConflits(
    trouverConflits({ ...formData, heure_fin: undefined, id: appointment?.id }, rendezVous, slots),
    patients
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if ((!formData.patient_id && !sansDossier) || !formData.date || !formData.heure_debut) {
      toast.error(t('toast.error.requiredFields'));
      return;
    }
    if (depasseMinuit) {
      toast.error('Le rendez-vous doit se terminer avant minuit.');
      return;
    }
    if (conflits && !confirm(`Ce rendez-vous chevauche : ${conflits}.\nL'enregistrer quand même ?`)) return;

    const data = { ...formData, heure_fin: minutesEnHeure(finMinutes) };
    if (!data.patient_id) delete data.patient_id;
    if (!data.medecin_assigne) delete data.medecin_assigne;
    setIsSaving(true);
    try {
      await onSave(data);
    } finally {
      setIsSaving(false);
    }
  };

  const nomPatientChoisi = () => {
    const patient = patients.find(p => p.id === formData.patient_id);
    if (patient) return getPatientDisplayName(patient) || 'Patient sans nom';
    if (sansDossier) return `${getRdvPatientName(appointment)} (sans dossier lié)`;
    return t('agenda.selectPatient');
  };

  const dureesProposees = DUREES.includes(formData.duree_estimee)
    ? DUREES
    : [...DUREES, formData.duree_estimee].sort((a, b) => a - b);

  // Conserve la valeur actuelle même si le praticien n'est pas dans la liste accessible.
  const praticiensProposes = formData.medecin_assigne && !praticiens.some(p => p.email === formData.medecin_assigne)
    ? [...praticiens, { email: formData.medecin_assigne, full_name: formData.medecin_assigne }]
    : praticiens;

  return (
    <Card className="shadow-none">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{appointment ? t('agenda.editAppointment') : t('agenda.newAppointment')}</CardTitle>
        <Button variant="ghost" size="icon" onClick={onCancel} aria-label="Fermer">
          <X className="w-5 h-5" />
        </Button>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>{t('common.patient')}</Label>
            <Popover open={openPatientSelector} onOpenChange={setOpenPatientSelector}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={openPatientSelector}
                  className="w-full justify-between"
                >
                  <span className="truncate">{nomPatientChoisi()}</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                  <CommandInput placeholder={t('actions.search') + "..."} />
                  <CommandEmpty>{t('dashboard.noResults')}</CommandEmpty>
                  <CommandGroup className="max-h-60 overflow-y-auto">
                    {patients.map((patient) => {
                      const fullName = getPatientDisplayName(patient) || 'Patient sans nom';
                      return (
                        <CommandItem
                          key={patient.id}
                          value={`${fullName} ${patient.id}`}
                          onSelect={() => {
                            setFormData(prev => ({ ...prev, patient_id: patient.id }));
                            setOpenPatientSelector(false);
                          }}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              formData.patient_id === patient.id ? "opacity-100" : "opacity-0"
                            )}
                          />
                          {fullName}
                          {patient.birthDate && (
                            <span className="ml-auto text-xs text-muted-foreground">
                              {patient.birthDate.split('-').reverse().join('/')}
                            </span>
                          )}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1.1fr_1fr] max-sm:[&>:first-child]:col-span-2">
            <div>
              <Label htmlFor="rdv-date">{t('common.date')}</Label>
              <Input id="rdv-date" type="date" value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} />
            </div>
            <div>
              <Label htmlFor="rdv-heure">{t('common.time')}</Label>
              <Input id="rdv-heure" type="time" value={formData.heure_debut} onChange={(e) => setFormData({...formData, heure_debut: e.target.value})} />
            </div>
            <div>
              <Label>Durée</Label>
              <Select value={String(formData.duree_estimee)} onValueChange={(value) => setFormData({...formData, duree_estimee: Number(value)})}>
                <SelectTrigger aria-label="Durée"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {dureesProposees.map(duree => (
                    <SelectItem key={duree} value={String(duree)}>{duree} min</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {conflits && (
            <p role="alert" className="text-sm rounded-md border border-orange-300 bg-orange-50 text-orange-900 p-2">
              Chevauchement avec : {conflits}
            </p>
          )}
          <div>
            <Label>{t('agenda.type')}</Label>
            <Select value={formData.type_consultation} onValueChange={(value) => setFormData({...formData, type_consultation: value})}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Consultation">Consultation</SelectItem>
                <SelectItem value="Contrôle">Contrôle</SelectItem>
                <SelectItem value="Urgence">Urgence</SelectItem>
                <SelectItem value="Téléconsultation">Téléconsultation</SelectItem>
                <SelectItem value="Vaccination">Vaccination</SelectItem>
                <SelectItem value="Bilan">Bilan</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Statut</Label>
              <Select value={formData.statut} onValueChange={(value) => setFormData({...formData, statut: value})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Planifié">Planifié</SelectItem>
                  <SelectItem value="Confirmé">Confirmé</SelectItem>
                  <SelectItem value="En cours">En cours</SelectItem>
                  <SelectItem value="Terminé">Terminé</SelectItem>
                  <SelectItem value="Annulé">Annulé</SelectItem>
                  <SelectItem value="Report">Reporté</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Praticien assigné</Label>
              {praticiensProposes.length > 0 ? (
                <Select value={formData.medecin_assigne || undefined} onValueChange={(value) => setFormData({...formData, medecin_assigne: value})}>
                  <SelectTrigger><SelectValue placeholder="Choisir un praticien" /></SelectTrigger>
                  <SelectContent>
                    {praticiensProposes.map(p => (
                      <SelectItem key={p.email} value={p.email}>{p.full_name || p.email}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type="email"
                  value={formData.medecin_assigne || ''}
                  onChange={(e) => setFormData({...formData, medecin_assigne: e.target.value})}
                  placeholder="Email du praticien"
                />
              )}
            </div>
          </div>
          <div>
            <Label>{t('agenda.reason')}</Label>
            <Textarea value={formData.motif} onChange={(e) => setFormData({...formData, motif: e.target.value})} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={onCancel}>{t('actions.cancel')}</Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              {t('actions.save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}