import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { ChevronsUpDown, Loader2 } from "lucide-react";
import { format } from 'date-fns';
import { isNurse } from '@/lib/staff';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { useI18n } from '../i18n/i18nContext';
import { matchesPatient } from '../patients/patientMatch';
import VideoLinkField, { lastVideoLink } from '../teleconsultation/VideoLinkField';
import { videoLink } from '@/lib/videoLink';
import {
  DUREE_PAR_DEFAUT, decrireConflits, dureeRdv, getPatientDisplayName, getRdvPatientName,
  heureEnMinutes, minutesEnHeure, trouverConflits
} from './agendaUtils';

const DUREES = [10, 15, 20, 30, 45, 60, 90];
const CARE = 'Soin infirmier';
const TYPES = ['Consultation', 'Contrôle', 'Vaccination', 'Bilan', CARE, 'Téléconsultation', 'Urgence'];
const VIDEO = 'Téléconsultation';
/** Au-delà, on affine la recherche plutôt que de faire défiler. */
const MAX_PATIENTS = 30;

/** Première plage libre du jour : à partir de maintenant aujourd'hui, de 9 h un autre jour. */
const premiereHeureLibre = (rdv, rendezVous, slots) => {
  const maintenant = heureEnMinutes(format(new Date(), 'HH:mm'));
  const debut = rdv.date === format(new Date(), 'yyyy-MM-dd') ? Math.min(Math.ceil(maintenant / 15) * 15, 23 * 60 + 45) : 9 * 60;
  for (let minutes = debut; minutes < 19 * 60; minutes += 15) {
    const heure = minutesEnHeure(minutes);
    const { rendezVous: pris, blocages } = trouverConflits({ ...rdv, heure_debut: heure, heure_fin: undefined }, rendezVous, slots);
    if (pris.length + blocages.length === 0) return heure;
  }
  return minutesEnHeure(debut);
};

export default function AppointmentForm({
  appointment, patients, selectedSlot, onSave, onCancel,
  praticiens = [], praticienParDefaut = '', rendezVous = [], slots = []
}) {
  const { t } = useI18n();
  const estSoignant = (email) => praticiens.some((p) => p.email === email && isNurse(p));
  const [formData, setFormData] = useState({
    patient_id: '',
    date: '',
    heure_debut: '',
    duree_estimee: DUREE_PAR_DEFAUT,
    type_consultation: estSoignant(praticienParDefaut) ? CARE : 'Consultation',
    motif: '',
    statut: 'Planifié',
    medecin_assigne: praticienParDefaut || (praticiens.length === 1 ? praticiens[0].email : ''),
    lien_video: '',
  });
  const [isSaving, setIsSaving] = useState(false);
  const [openPatientSelector, setOpenPatientSelector] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');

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
        lien_video: appointment.lien_video || '',
      });
    } else if (selectedSlot) {
      setFormData(prev => {
        const next = {
          ...prev,
          date: selectedSlot.date || format(new Date(), 'yyyy-MM-dd'),
          patient_id: selectedSlot.patientId || prev.patient_id
        };
        return { ...next, heure_debut: selectedSlot.time || premiereHeureLibre(next, rendezVous, slots) };
      });
    }
  // L'heure est proposée à l'ouverture : elle ne change pas sous les doigts si l'agenda se met à jour.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointment, selectedSlot]);

  // Ses heures appartiennent à l'autre agenda : ici, seulement le patient et le motif.
  const estExterne = !!appointment?.agenda_lien_id;
  // Réservation en ligne : le patient est décrit par son nom, sans dossier lié.
  const sansDossier = !!appointment && !appointment.patient_id && !!(appointment.patient_nom || appointment.patient_prenom);
  const debutMinutes = heureEnMinutes(formData.heure_debut);
  const finMinutes = debutMinutes === null ? null : debutMinutes + Number(formData.duree_estimee);
  const depasseMinuit = finMinutes !== null && finMinutes >= 24 * 60;

  const conflits = !estExterne && decrireConflits(
    trouverConflits({ ...formData, heure_fin: undefined, id: appointment?.id }, rendezVous, slots),
    patients
  );

  /** Chez l'infirmière, un rendez-vous est un soin ; chez le médecin, une consultation. Un type choisi exprès reste. */
  const choisirPraticien = (medecin_assigne) => setFormData(({ type_consultation: type, ...rest }) => ({
    ...rest, medecin_assigne, type_consultation: estSoignant(medecin_assigne) ? (type === 'Consultation' ? CARE : type) : type === CARE ? 'Consultation' : type,
  }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if ((!formData.patient_id && !sansDossier && !estExterne) || !formData.date || !formData.heure_debut) {
      toast.error(t('toast.error.requiredFields'));
      return;
    }
    if (depasseMinuit) {
      toast.error('Le rendez-vous doit se terminer avant minuit.');
      return;
    }
    if (formData.type_consultation === VIDEO && formData.lien_video.trim() && !videoLink(formData.lien_video)) {
      toast.error('Corrigez le lien de la vidéo, ou effacez-le.');
      return;
    }
    if (conflits && !await ask({
      title: 'Enregistrer ce rendez-vous quand même ?',
      text: `Il chevauche : ${conflits}.`,
      confirm: 'Enregistrer quand même',
    })) return;

    const { patient_id, type_consultation, motif } = formData;
    const lien_video = type_consultation === VIDEO ? videoLink(formData.lien_video) : '';
    const data = estExterne ? { patient_id, type_consultation, motif, lien_video } : { ...formData, lien_video, heure_fin: minutesEnHeure(finMinutes) };
    if (!data.patient_id) delete data.patient_id;
    if (!data.medecin_assigne || data.medecin_assigne === appointment?.medecin_assigne) delete data.medecin_assigne;
    // Un autre patient n'a pas reçu le rappel envoyé au premier.
    if (appointment?.rappel_pour && data.patient_id !== appointment.patient_id) Object.assign(data, { rappel_pour: '', rappel_envoye: false });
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

  const foundPatients = openPatientSelector ? patients.filter((p) => matchesPatient(p, patientSearch)).slice(0, MAX_PATIENTS) : [];

  const dureesProposees = DUREES.includes(formData.duree_estimee)
    ? DUREES
    : [...DUREES, formData.duree_estimee].sort((a, b) => a - b);

  // Conserve la valeur actuelle même si le praticien n'est pas dans la liste accessible.
  const praticiensProposes = formData.medecin_assigne && !praticiens.some(p => p.email === formData.medecin_assigne)
    ? [...praticiens, { email: formData.medecin_assigne, full_name: formData.medecin_assigne }]
    : praticiens;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <Label>{t('common.patient')}</Label>
        <Popover open={openPatientSelector} onOpenChange={setOpenPatientSelector}>
          <PopoverTrigger asChild>
            <Button
              variant="outline" role="combobox" aria-expanded={openPatientSelector}
              className={cn('w-full justify-between rounded-lg border-input font-normal', !formData.patient_id && !sansDossier && 'text-muted-foreground')}
            >
              <span className="truncate">{nomPatientChoisi()}</span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
            <Command shouldFilter={false}>
              <CommandInput placeholder="Nom du patient" value={patientSearch} onValueChange={setPatientSearch} />
              <CommandEmpty>{t('dashboard.noResults')}</CommandEmpty>
              <CommandGroup className="max-h-60 overflow-y-auto">
                {foundPatients.map((patient) => (
                  <CommandItem
                    key={patient.id} value={patient.id}
                    onSelect={() => {
                      setFormData(prev => ({ ...prev, patient_id: patient.id }));
                      setOpenPatientSelector(false);
                    }}
                  >
                    {getPatientDisplayName(patient) || 'Patient sans nom'}
                    {patient.birthDate && (
                      <span className="tabular ml-auto text-sm text-muted-foreground">{patient.birthDate.split('-').reverse().join('/')}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {estExterne ? <p className="text-sm text-muted-foreground">La date et l&apos;heure se changent dans l&apos;autre agenda.</p> : (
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
      )}
      {conflits && (
        <p role="alert" className="rounded-xl bg-orange-100 px-4 py-2.5 text-sm text-orange-950">Chevauche : {conflits}</p>
      )}

      <div role="group" aria-label={t('agenda.type')} className="flex flex-wrap gap-1.5">
        {TYPES.filter((type) => type !== CARE || formData.type_consultation === CARE || praticiens.some(isNurse)).map((type) => (
          <button
            key={type} type="button" aria-pressed={formData.type_consultation === type}
            onClick={() => setFormData({ ...formData, type_consultation: type, ...(type === VIDEO && { lien_video: formData.lien_video || lastVideoLink(rendezVous, formData.medecin_assigne) }) })}
            className={cn(
              'min-h-8 rounded-full bg-secondary px-3.5 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11',
              formData.type_consultation === type && 'bg-blush font-medium hover:bg-blush',
            )}
          >{type}</button>
        ))}
      </div>

      {formData.type_consultation === VIDEO && <VideoLinkField id="rdv-video" value={formData.lien_video} onChange={(lien_video) => setFormData({ ...formData, lien_video })} />}

      <div>
        <Label htmlFor="rdv-motif">{t('agenda.reason')} (facultatif)</Label>
        <Input id="rdv-motif" value={formData.motif} onChange={(e) => setFormData({...formData, motif: e.target.value})} />
      </div>

      {!estExterne && (appointment || praticiensProposes.length !== 1) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {praticiensProposes.length !== 1 && (
            <div>
              <Label>Avec</Label>
              {praticiensProposes.length > 0 ? (
                <Select disabled={!!appointment && !appointment.cabinet_id} value={formData.medecin_assigne || undefined} onValueChange={choisirPraticien}>
                  <SelectTrigger aria-label="Avec"><SelectValue placeholder="Choisir un praticien" /></SelectTrigger>
                  <SelectContent>
                    {praticiensProposes.map(p => (
                      <SelectItem key={p.email} value={p.email}>{p.full_name || p.email}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type="email" aria-label="Avec" value={formData.medecin_assigne || ''} placeholder="E-mail du praticien"
                  onChange={(e) => setFormData({...formData, medecin_assigne: e.target.value})}
                />
              )}
            </div>
          )}
          {appointment && (
            <div>
              <Label>Statut</Label>
              <Select value={formData.statut} onValueChange={(value) => setFormData({...formData, statut: value})}>
                <SelectTrigger aria-label="Statut"><SelectValue /></SelectTrigger>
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
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>{t('actions.cancel')}</Button>
        <Button type="submit" disabled={isSaving}>{isSaving && <Loader2 className="animate-spin" />} {t('actions.save')}</Button>
      </div>
    </form>
  );
}
