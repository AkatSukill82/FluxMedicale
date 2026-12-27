import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Video,
  Mail,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { format, addMinutes, addHours, isValid } from 'date-fns';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { emailPatient, emailRefusal } from '@/lib/patientEmail';
import { neutralLink, slotOf } from '@/lib/patientEmailText';
import { videoLink } from '@/lib/videoLink';
import VideoLinkField, { lastVideoLink } from './VideoLinkField';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { handleError } from '../utils/ErrorHandler';
import { decrireConflits, getPatientDisplayName, trouverConflits } from '../agenda/agendaUtils';
import { tellGoogle } from '../agenda/googleAgenda';

// Prochaine heure pleine ; la date suit quand on passe minuit.
const prochaineHeure = () => {
  const date = addHours(new Date(), 1);
  date.setMinutes(0, 0, 0);
  return date;
};

export default function TeleconsultationScheduler({ isOpen, onClose, preSelectedPatient = null, preSelectedDate = null }) {
  const queryClient = useQueryClient();
  const { config } = useCabinetFeatures();
  const [formData, setFormData] = useState({
    patient_id: preSelectedPatient?.id || '',
    date: preSelectedDate || format(prochaineHeure(), 'yyyy-MM-dd'),
    time: format(prochaineHeure(), 'HH:mm'),
    duration: 30,
    motif: '',
    send_email: true
  });
  const doctor = queryClient.getQueryData(['currentUser'])?.email;
  const [video, setVideo] = useState(() => lastVideoLink(queryClient.getQueryData(['agendaData', 'online'])?.rendezVous || [], doctor));
  const [createdSession, setCreatedSession] = useState(null);

  const { data: patients = [] } = useQuery({
    queryKey: ['patientsForTeleconsult'],
    queryFn: () => base44.entities.Patient.list('-created_date')
  });

  const createSessionMutation = useMutation({
    mutationFn: async (data) => {
      const currentUser = await base44.auth.me();
      
      const scheduledStart = new Date(`${data.date}T${data.time}`);
      const scheduledEnd = addMinutes(scheduledStart, data.duration);

      const rendezVous = await base44.entities.RendezVous.create({
        patient_id: data.patient_id,
        date: data.date,
        heure_debut: data.time,
        heure_fin: format(scheduledEnd, 'HH:mm'),
        duree_estimee: data.duration,
        type_consultation: 'Téléconsultation',
        motif: data.motif || 'Téléconsultation',
        statut: 'Planifié',
        lien_video: videoLink(video),
        medecin_assigne: currentUser.email
      });

      // Confirmer au patient. Un échec d'envoi n'annule pas la planification.
      // Une adresse qui dit la spécialité (« dr-x-psychiatre ») ne va pas dans un e-mail, que d'autres peuvent lire.
      const mailedLink = neutralLink(videoLink(video));
      let emailStatut = 'non_demande';
      const patient = patients.find(p => p.id === data.patient_id);
      if (data.send_email && !emailRefusal(patient)) {
        emailStatut = await emailPatient({
          patient,
          kind: 'rendezvous',
          details: { slot: slotOf(rendezVous), isRemote: true, video: mailedLink },
          cabinet: config?.cabinet_name,
          phone: config?.contact?.phone || currentUser.telephone_cabinet
        }).then(() => 'envoye', () => 'echec');
      }

      tellGoogle(rendezVous.id);
      return { session: { scheduled_start: scheduledStart, lien_video: videoLink(video), isMailed: emailStatut === 'envoye' && !!mailedLink, emailStatut }, emailStatut };
    },
    onSuccess: ({ session, emailStatut }) => {
      queryClient.invalidateQueries({ queryKey: ['agendaData'] });
      setCreatedSession(session);
      toast.success(emailStatut === 'envoye'
        ? 'Téléconsultation planifiée, confirmation envoyée au patient'
        : 'Téléconsultation planifiée');
      if (emailStatut === 'non_demande') toast.warning("Le patient n'a pas été prévenu : appelez-le.");
      if (emailStatut === 'echec') toast.warning("L'e-mail de confirmation n'a pas pu être envoyé : prévenez le patient.");
    },
    onError: (error) => handleError(error, "La téléconsultation n'a pas été planifiée")
  });

  const selectedPatient = patients.find(p => p.id === formData.patient_id);
  const patientName = getPatientDisplayName(selectedPatient);
  const refusal = selectedPatient ? emailRefusal(selectedPatient) : null;

  const handlePlanifier = async () => {
    const debut = new Date(`${formData.date}T${formData.time}`);
    if (!isValid(debut)) {
      toast.error('Indiquez une date et une heure valides.');
      return;
    }
    if (debut < new Date()) {
      toast.error('La date et l\'heure choisies sont déjà passées.');
      return;
    }
    if (format(addMinutes(debut, formData.duration), 'yyyy-MM-dd') !== formData.date) {
      toast.error('La téléconsultation doit se terminer avant minuit.');
      return;
    }
    if (video.trim() && !videoLink(video)) {
      toast.error('Corrigez le lien de la vidéo, ou effacez-le.');
      return;
    }
    const agenda = queryClient.getQueryData(['agendaData', 'online']);
    const utilisateur = queryClient.getQueryData(['currentUser']);
    const conflits = decrireConflits(
      trouverConflits({
        date: formData.date,
        heure_debut: formData.time,
        duree_estimee: formData.duration,
        medecin_assigne: utilisateur?.email
      }, agenda?.rendezVous, agenda?.slots),
      patients
    );
    if (conflits && !await ask({
      title: 'Planifier cette téléconsultation quand même ?',
      text: `Elle chevauche : ${conflits}.`,
      confirm: 'Planifier quand même',
    })) return;
    createSessionMutation.mutate(formData);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Video className="w-5 h-5 text-blue-600" />
            Planifier une téléconsultation
          </DialogTitle>
        </DialogHeader>

        {!createdSession ? (
          <div className="space-y-4">
            {/* Sélection patient */}
            <div className="space-y-2">
              <Label>Patient</Label>
              <Select
                value={formData.patient_id}
                onValueChange={(v) => setFormData({ ...formData, patient_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un patient" />
                </SelectTrigger>
                <SelectContent>
                  {patients.map(p => {
                    const fullName = getPatientDisplayName(p) || 'Patient sans nom';
                    return (
                      <SelectItem key={p.id} value={p.id}>{fullName}</SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Date et heure */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  min={format(new Date(), 'yyyy-MM-dd')}
                />
              </div>
              <div className="space-y-2">
                <Label>Heure</Label>
                <Input
                  type="time"
                  value={formData.time}
                  onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                />
              </div>
            </div>

            {/* Durée */}
            <div className="space-y-2">
              <Label>Durée</Label>
              <Select
                value={formData.duration.toString()}
                onValueChange={(v) => setFormData({ ...formData, duration: parseInt(v) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Motif */}
            <div className="space-y-2">
              <Label>Motif (optionnel)</Label>
              <Textarea
                value={formData.motif}
                onChange={(e) => setFormData({ ...formData, motif: e.target.value })}
                placeholder="Suivi, renouvellement ordonnance..."
                rows={2}
              />
            </div>

            <VideoLinkField id="teleconsult-video" value={video} onChange={setVideo} />

            {/* Options d'envoi */}
            <Card className="bg-slate-50">
              <CardContent className="p-4 space-y-3">
                <p className="text-sm font-medium">Notifications</p>
                <Label htmlFor="teleconsult-email" className="flex min-h-11 cursor-pointer items-center gap-3">
                  <Checkbox
                    id="teleconsult-email"
                    checked={formData.send_email && !refusal}
                    disabled={Boolean(refusal)}
                    onCheckedChange={(checked) => setFormData({ ...formData, send_email: checked === true })}
                  />
                  <Mail className="h-5 w-5 shrink-0 text-slate-500" />
                  Envoyer la date, l'heure et le lien par e-mail
                </Label>
                {refusal && <p className="text-sm text-amber-800">{refusal}</p>}
              </CardContent>
            </Card>

            <Button 
              className="w-full" 
              onClick={handlePlanifier}
              disabled={!formData.patient_id || createSessionMutation.isPending}
            >
              {createSessionMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Video className="w-4 h-4 mr-2" />
              )}
              Planifier la téléconsultation
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center py-4">
              <div className="w-16 h-16 shrink-0 mx-auto bg-green-100 rounded-full flex items-center justify-center mb-3">
                <Video className="w-8 h-8 text-green-600" />
              </div>
              <h3 className="font-semibold text-lg">Téléconsultation planifiée</h3>
              <p className="text-muted-foreground">
                {format(createdSession.scheduled_start, atTime('EEEE dd MMMM yyyy'), { locale: dateLocale })}
              </p>
            </div>

            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">Patient:</span>
                  <span className="font-medium">{patientName}</span>
                </div>
                <p className="text-sm">{!createdSession.lien_video
                  ? "Aucun lien vidéo n'est noté : donnez-le vous-même au patient."
                  : createdSession.isMailed ? "Le lien vidéo est dans l'e-mail du patient. Vous l'ouvrez depuis l'agenda." : "Le patient n'a pas reçu le lien par e-mail : donnez-le-lui. Vous ouvrez la vidéo depuis l'agenda."}</p>
              </CardContent>
            </Card>

            <Button className="w-full" onClick={onClose}>
              Fermer
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}