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
import { Input } from '@/components/ui/input';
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
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Mail,
  MessageSquare,
  Send,
  Loader2,
  Calendar,
  FileText,
  Pill,
  User,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { handleError } from '../utils/ErrorHandler';
import { parseLocalDate } from '../agenda/agendaUtils';

const formatDateRdv = (valeur, modele) => {
  const date = parseLocalDate(valeur);
  return date ? format(date, modele, { locale: fr }) : '';
};

// « Dr » est ajouté une seule fois, même si le nom du profil le contient déjà.
const signature = (nomComplet) => {
  const nom = (nomComplet || '').replace(/^(dr\.?|docteur)\s+/i, '').trim();
  return nom ? `Dr ${nom}` : 'Votre médecin';
};

// Templates de messages
const MESSAGE_TEMPLATES = {
  rappel_rdv: {
    email: {
      subject: 'Rappel de votre rendez-vous médical',
      content: `Bonjour {prenom},

Nous vous rappelons votre rendez-vous prévu le {date_rdv} à {heure_rdv}.

Adresse du cabinet : {adresse_cabinet}

En cas d'empêchement, merci de nous prévenir au moins 24h à l'avance.

Cordialement,
{nom_medecin}`
    },
    sms: {
      content: `Rappel: RDV le {date_rdv} à {heure_rdv}. En cas d'empêchement, prévenez-nous 24h avant. {nom_medecin}`
    }
  },
  resultat: {
    email: {
      subject: 'Vos résultats sont disponibles',
      content: `Bonjour {prenom},

Vos résultats d'examens sont maintenant disponibles.

Je vous invite à prendre rendez-vous pour en discuter ensemble si vous le souhaitez.

Cordialement,
{nom_medecin}`
    },
    sms: {
      content: `Bonjour {prenom}, vos résultats d'examens sont disponibles. N'hésitez pas à prendre RDV pour en discuter. {nom_medecin}`
    }
  },
  prescription: {
    email: {
      subject: 'Votre ordonnance est prête',
      content: `Bonjour {prenom},

Votre ordonnance est prête et peut être récupérée au cabinet ou envoyée directement à votre pharmacie.

N'hésitez pas à me contacter si vous avez des questions sur votre traitement.

Cordialement,
{nom_medecin}`
    },
    sms: {
      content: `Bonjour {prenom}, votre ordonnance est prête. Vous pouvez la récupérer au cabinet. {nom_medecin}`
    }
  },
  suivi: {
    email: {
      subject: 'Suivi médical',
      content: `Bonjour {prenom},

Je souhaite prendre de vos nouvelles suite à notre dernière consultation.

Comment vous sentez-vous ? Votre traitement se passe-t-il bien ?

N'hésitez pas à me recontacter ou à prendre rendez-vous si nécessaire.

Cordialement,
{nom_medecin}`
    },
    sms: {
      content: `Bonjour {prenom}, comment vous sentez-vous depuis notre dernière consultation ? N'hésitez pas à me recontacter. {nom_medecin}`
    }
  },
  personnalise: {
    email: { subject: '', content: '' },
    sms: { content: '' }
  }
};

const CATEGORY_OPTIONS = [
  { value: 'rappel_rdv', label: 'Rappel de rendez-vous', icon: Calendar },
  { value: 'resultat', label: 'Résultats disponibles', icon: FileText },
  { value: 'prescription', label: 'Ordonnance prête', icon: Pill },
  { value: 'suivi', label: 'Message de suivi', icon: User },
  { value: 'personnalise', label: 'Message personnalisé', icon: Sparkles },
];

export default function SendMessageModal({
  isOpen,
  onClose,
  patient,
  patientName,
  patientEmail,
  patientPhone,
  defaultType = 'email',
  presetCategory = null
}) {
  const queryClient = useQueryClient();
  const [type, setType] = useState(defaultType);
  const [category, setCategory] = useState(presetCategory || 'personnalise');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [selectedRdvId, setSelectedRdvId] = useState('');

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
    enabled: isOpen && category === 'rappel_rdv'
  });

  // Charger les infos du médecin
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const selectedRdv = upcomingRdv.find(r => r.id === selectedRdvId);
  const dateRdv = formatDateRdv(selectedRdv?.date, 'EEEE d MMMM yyyy');
  const heureRdv = selectedRdv?.heure_debut || '';
  const prenom = patient.name?.[0]?.given?.[0] || patientName || '';
  const nomMedecin = signature(currentUser?.full_name);
  const adresseCabinet = currentUser?.adresse_cabinet || '';

  // Appliquer le template quand la catégorie change. Les dépendances sont des valeurs
  // simples : un rafraîchissement des données n'écrase pas le texte en cours de saisie.
  useEffect(() => {
    if (isOpen && category && MESSAGE_TEMPLATES[category]) {
      const template = MESSAGE_TEMPLATES[category][type] || MESSAGE_TEMPLATES[category].email;
      
      // Remplacer les variables
      let processedContent = template.content || '';
      let processedSubject = template.subject || '';
      
      // Sans adresse au profil, la ligne disparaît plutôt que d'afficher la variable.
      processedContent = adresseCabinet
        ? processedContent.replace(/{adresse_cabinet}/g, adresseCabinet)
        : processedContent.replace(/Adresse du cabinet : {adresse_cabinet}\n\n/g, '');
      
      processedContent = processedContent
        .replace(/{prenom}/g, prenom)
        .replace(/{nom_medecin}/g, nomMedecin);
      
      processedSubject = processedSubject
        .replace(/{prenom}/g, prenom)
        .replace(/{nom_medecin}/g, nomMedecin);
      
      // Si un RDV est sélectionné, remplacer les variables de RDV
      if (dateRdv) {
        processedContent = processedContent
          .replace(/{date_rdv}/g, dateRdv)
          .replace(/{heure_rdv}/g, heureRdv);
      }
      
      setContent(processedContent);
      if (type === 'email') {
        setSubject(processedSubject);
      }
    }
  }, [isOpen, category, type, dateRdv, heureRdv, prenom, nomMedecin, adresseCabinet]);

  // Reset quand le modal s'ouvre
  useEffect(() => {
    if (isOpen) {
      setType(defaultType);
      setCategory(presetCategory || 'personnalise');
      setSelectedRdvId('');
    }
  }, [isOpen, defaultType, presetCategory]);

  // Mutation pour envoyer le message
  const sendMutation = useMutation({
    mutationFn: async (messageData) => {
      // Créer l'enregistrement de communication
      const communication = await base44.entities.PatientCommunication.create({
        patient_id: patient.id,
        patient_name: patientName,
        type: messageData.type,
        category: messageData.category,
        subject: messageData.type === 'email' ? messageData.subject : undefined,
        content: messageData.content,
        recipient_email: messageData.type === 'email' ? patientEmail : undefined,
        recipient_phone: messageData.type === 'sms' ? patientPhone : undefined,
        status: 'pending',
        related_rdv_id: (messageData.category === 'rappel_rdv' && selectedRdvId) || undefined,
        medecin_email: currentUser?.email
      });

      // Envoyer l'email via l'intégration Core
      if (messageData.type === 'email' && patientEmail) {
        try {
          await base44.integrations.Core.SendEmail({
            to: patientEmail,
            subject: messageData.subject,
            body: messageData.content
          });
        } catch (error) {
          await base44.entities.PatientCommunication.update(communication.id, {
            status: 'failed',
            error_message: error.message || 'Erreur lors de l\'envoi'
          }).catch(() => {});
          throw error;
        }
        // Hors du bloc précédent : l'email est parti, un échec ici n'est pas un échec d'envoi.
        await base44.entities.PatientCommunication.update(communication.id, {
          status: 'sent',
          sent_at: new Date().toISOString()
        }).catch(() => toast.warning('Email envoyé, mais son statut n\'a pas pu être mis à jour.'));
      }
      // SMS : aucun service n'est raccordé, le message reste « pending ».

      return communication;
    },
    onSuccess: (_, messageData) => {
      if (messageData.type === 'email') toast.success('Email envoyé');
      else toast.warning('SMS enregistré mais non envoyé : aucun service SMS n\'est configuré.');
      onClose();
    },
    onError: (error) => handleError(error, 'Envoi du message'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['communications', patient.id] })
  });

  const handleSend = () => {
    if (!content.trim()) {
      toast.error('Le contenu du message est requis');
      return;
    }
    if (type === 'email' && !subject.trim()) {
      toast.error('Le sujet est requis pour un email');
      return;
    }
    if (/{[a-z_]+}/.test(`${content} ${type === 'email' ? subject : ''}`)) {
      toast.error(category === 'rappel_rdv' && !selectedRdv
        ? 'Sélectionnez le rendez-vous concerné, ou remplacez les champs entre accolades.'
        : 'Remplacez les champs entre accolades avant l\'envoi.');
      return;
    }

    sendMutation.mutate({
      type,
      category,
      subject,
      content
    });
  };

  const recipient = type === 'email' ? patientEmail : patientPhone;
  const hasRecipient = !!recipient;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {type === 'email' ? (
              <Mail className="w-5 h-5 text-blue-600" />
            ) : (
              <MessageSquare className="w-5 h-5 text-green-600" />
            )}
            Envoyer un message à {patientName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Type de message */}
          <Tabs value={type} onValueChange={setType}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="email" disabled={!patientEmail}>
                <Mail className="w-4 h-4 mr-2" />
                Email
              </TabsTrigger>
              <TabsTrigger value="sms" disabled={!patientPhone}>
                <MessageSquare className="w-4 h-4 mr-2" />
                SMS
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Alerte si pas de contact */}
          {!hasRecipient && (
            <Alert className="bg-yellow-50 border-yellow-200">
              <AlertTriangle className="w-4 h-4 text-yellow-600" />
              <AlertDescription className="text-yellow-800">
                {type === 'email' 
                  ? 'Aucune adresse email enregistrée pour ce patient'
                  : 'Aucun numéro de téléphone enregistré pour ce patient'}
              </AlertDescription>
            </Alert>
          )}

          {type === 'sms' && (
            <Alert className="bg-orange-50 border-orange-200">
              <AlertTriangle className="w-4 h-4 text-orange-600" />
              <AlertDescription className="text-orange-900">
                Aucun service SMS n'est configuré : le message sera enregistré dans l'historique, sans être envoyé.
              </AlertDescription>
            </Alert>
          )}

          {/* Destinataire */}
          <div>
            <Label className="text-sm text-muted-foreground">Destinataire</Label>
            <p className="font-medium">{recipient || 'Non renseigné'}</p>
          </div>

          {/* Catégorie */}
          <div className="space-y-2">
            <Label>Type de message</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <SelectItem key={opt.value} value={opt.value}>
                      <span className="flex items-center gap-2">
                        <Icon className="w-4 h-4" />
                        {opt.label}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {category === 'rappel_rdv' && upcomingRdv.length === 0 && (
            <p className="text-sm text-muted-foreground">Aucun rendez-vous à venir pour ce patient.</p>
          )}

          {/* Sélection RDV pour rappels */}
          {category === 'rappel_rdv' && upcomingRdv.length > 0 && (
            <div className="space-y-2">
              <Label>Rendez-vous concerné</Label>
              <Select value={selectedRdvId} onValueChange={setSelectedRdvId}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un RDV..." />
                </SelectTrigger>
                <SelectContent>
                  {upcomingRdv.map((rdv) => (
                    <SelectItem key={rdv.id} value={rdv.id}>
                      {formatDateRdv(rdv.date, 'dd/MM/yyyy')} à {rdv.heure_debut} - {rdv.type_consultation}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Sujet (email uniquement) */}
          {type === 'email' && (
            <div className="space-y-2">
              <Label htmlFor="com-sujet">Sujet</Label>
              <Input
                id="com-sujet"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Sujet de l'email..."
              />
            </div>
          )}

          {/* Contenu */}
          <div className="space-y-2">
            <Label htmlFor="com-message">Message</Label>
            <Textarea
              id="com-message"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Votre message..."
              rows={type === 'sms' ? 4 : 8}
              maxLength={type === 'sms' ? 160 : undefined}
            />
            {type === 'sms' && (
              <p className="text-xs text-muted-foreground text-right">
                {content.length}/160 caractères
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            onClick={handleSend}
            disabled={!hasRecipient || sendMutation.isPending || !content.trim()}
          >
            {sendMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Envoi...
              </>
            ) : (
              <>
                <Send className="w-4 h-4 mr-2" />
                {type === 'sms' ? 'Enregistrer sans envoyer' : 'Envoyer'}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}