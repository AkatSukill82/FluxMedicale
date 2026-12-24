import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Mail, MessageSquare, Send, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { emailAppointmentReminder, emailOf, emailPatient, emailRefusal } from '@/lib/patientEmail';
import { detailLines, LANGUAGES, languageOf, slotOf } from '@/lib/patientEmailText';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { handleError } from '../utils/ErrorHandler';
import { parseLocalDate } from '../agenda/agendaUtils';

const formatDateRdv = (valeur, modele) => {
  const date = parseLocalDate(valeur);
  return date ? format(date, modele, { locale: dateLocale }) : '';
};

/** E-mails possibles : le texte est fixe et ne dit rien de la santé du patient. */
const EMAILS = {
  rappel_rendezvous: {
    label: 'Rappel de rendez-vous',
    category: 'rappel_rdv',
    summary: "L'e-mail donne la date et l'heure du rendez-vous, sans le motif.",
  },
  document: {
    label: 'Un document est prêt',
    category: 'administratif',
    summary: "L'e-mail dit qu'un document attend le patient au cabinet, sans dire lequel.",
  },
  renouvellement: {
    label: 'Réponse à une demande',
    category: 'prescription',
    summary: "L'e-mail dit que le médecin a répondu et invite à appeler le cabinet.",
  },
  rappel: {
    label: 'Reprendre rendez-vous',
    category: 'suivi',
    summary: "L'e-mail invite le patient à appeler le cabinet pour fixer un rendez-vous.",
  },
};

export default function SendMessageModal({
  isOpen,
  onClose,
  patient,
  patientName,
  patientPhone,
  defaultType = 'email',
  presetKind = null
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState(defaultType);
  const [kind, setKind] = useState(presetKind || 'rappel');
  const [note, setNote] = useState('');
  const [selectedRdvId, setSelectedRdvId] = useState('');
  const { config } = useCabinetFeatures();
  const refusal = emailRefusal(patient);
  const isReminder = kind === 'rappel_rendezvous';
  const langue = languageOf(patient);

  // Charger les RDV à venir pour les rappels
  const { data: upcomingRdv = [] } = useQuery({
    queryKey: ['upcomingRdv', patient.id],
    queryFn: async () => {
      const rdvs = await base44.entities.RendezVous.filter({ patient_id: patient.id });
      const aujourdhui = format(new Date(), 'yyyy-MM-dd');
      return rdvs
        .filter(r => r.date >= aujourdhui && ['Planifié', 'Confirmé'].includes(r.statut || 'Planifié'))
        .sort((a, b) => `${a.date}${a.heure_debut}`.localeCompare(`${b.date}${b.heure_debut}`));
    },
    enabled: isOpen && isReminder
  });

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const selectedRdv = upcomingRdv.find(r => r.id === selectedRdvId);

  // Reset quand le modal s'ouvre
  useEffect(() => {
    if (isOpen) {
      setType(defaultType);
      setKind(presetKind || 'rappel');
      setSelectedRdvId('');
      setNote('');
    }
  }, [isOpen, defaultType, presetKind]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      const base = { patient_id: patient.id, patient_name: patientName, status: 'pending', medecin_email: currentUser?.email };

      if (type === 'sms') {
        // Aucun service SMS n'est raccordé : le message reste « pending ».
        return base44.entities.PatientCommunication.create({
          ...base,
          type: 'sms',
          category: 'personnalise',
          content: note.trim(),
          recipient_phone: patientPhone
        });
      }

      const communication = await base44.entities.PatientCommunication.create({
        ...base,
        type: 'email',
        category: EMAILS[kind].category,
        subject: EMAILS[kind].label,
        content: [EMAILS[kind].summary, ...(isReminder ? detailLines({ slot: slotOf(selectedRdv) }) : [])].join('\n'),
        recipient_email: emailOf(patient),
        ...(isReminder && { related_rdv_id: selectedRdv.id })
      });

      try {
        const mail = { patient, cabinet: config?.cabinet_name, phone: config?.contact?.phone || currentUser?.telephone_cabinet };
        if (isReminder) await emailAppointmentReminder({ ...mail, rdv: selectedRdv });
        else await emailPatient({ ...mail, kind });
      } catch (error) {
        await base44.entities.PatientCommunication.update(communication.id, {
          status: 'failed',
          error_message: plainError(error)
        }).catch(() => {});
        throw error;
      }
      // Hors du bloc précédent : l'e-mail est parti, un échec ici n'est pas un échec d'envoi.
      await base44.entities.PatientCommunication.update(communication.id, {
        status: 'sent',
        sent_at: new Date().toISOString()
      }).catch(() => toast.warning('E-mail envoyé, mais son statut n\'a pas pu être mis à jour.'));
      return communication;
    },
    onSuccess: () => {
      if (type === 'email') toast.success('E-mail envoyé');
      else toast.warning('SMS enregistré mais non envoyé : aucun service SMS n\'est configuré.');
      onClose();
    },
    onError: (error) => handleError(error, "Le message n'a pas été envoyé"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['communications', patient.id] })
  });

  const ready = type === 'email'
    ? !refusal && (!isReminder || Boolean(selectedRdv))
    : Boolean(patientPhone && note.trim());

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {type === 'email' ? (
              <Mail className="h-6 w-6 text-blue-600" />
            ) : (
              <MessageSquare className="h-6 w-6 text-green-600" />
            )}
            Message à {patientName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <Tabs value={type} onValueChange={setType}>
            <TabsList>
              <TabsTrigger value="email"><Mail className="h-5 w-5" /> E-mail</TabsTrigger>
              <TabsTrigger value="sms"><MessageSquare className="h-5 w-5" /> SMS</TabsTrigger>
            </TabsList>
          </Tabs>

          {type === 'email' ? (
            <>
              {refusal ? (
                <p role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{refusal}</p>
              ) : (
                <p className="text-sm">
                  Destinataire : <strong className="break-all">{emailOf(patient)}</strong>
                  {langue !== 'fr' && <span className="block text-muted-foreground">{`Langue de l'e-mail : ${LANGUAGES.find(([code]) => code === langue)[1].toLowerCase()}.`}</span>}
                </p>
              )}

              <div className="space-y-2">
                <Label htmlFor="com-kind">Objet du message</Label>
                <Select value={kind} onValueChange={setKind}>
                  <SelectTrigger id="com-kind"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(EMAILS).map(([key, { label }]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isReminder && upcomingRdv.length === 0 && (
                <p className="text-sm text-muted-foreground">Aucun rendez-vous à venir pour ce patient.</p>
              )}
              {isReminder && upcomingRdv.length > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="com-rdv">Rendez-vous concerné</Label>
                  <Select value={selectedRdvId} onValueChange={setSelectedRdvId}>
                    <SelectTrigger id="com-rdv"><SelectValue placeholder="Choisir un rendez-vous" /></SelectTrigger>
                    <SelectContent>
                      {upcomingRdv.map((rdv) => (
                        <SelectItem key={rdv.id} value={rdv.id}>
                          {formatDateRdv(rdv.date, 'dd/MM/yyyy')} à {rdv.heure_debut}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <p className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
                {EMAILS[kind].summary} Le texte est fixe : un e-mail circule en clair et peut s'afficher sur un
                téléphone verrouillé. Pour toute autre information, appelez le patient.
              </p>
            </>
          ) : (
            <>
              <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                Aucun service SMS n'est configuré : le message sera gardé dans l'historique, sans être envoyé.
              </p>
              <p className="text-sm">Numéro : <strong>{patientPhone || 'non renseigné'}</strong></p>
              <div className="space-y-2">
                <Label htmlFor="com-message">Message</Label>
                <Textarea
                  id="com-message"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={4}
                  maxLength={160}
                />
                <p className="text-right text-sm text-muted-foreground">{note.length}/160 caractères</p>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => sendMutation.mutate()} disabled={!ready || sendMutation.isPending}>
            {sendMutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {type === 'sms' ? 'Enregistrer sans envoyer' : 'Envoyer l\'e-mail'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
