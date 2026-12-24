import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Mail,
  Send,
  Loader2,
  CheckCircle,
  AlertCircle,
  FileText
} from 'lucide-react';
import { toast } from 'sonner';
import { isSimulated } from '@/lib/integrationStatus';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { recordAudit } from '@/lib/auditLog';
import { handleError } from '../utils/ErrorHandler';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { construireMessageSortant, normaliserInami, nouvelIdSortant } from './ehealthBoxUtils';

export default function EHealthBoxSender({ 
  document, 
  patient, 
  onSent, 
  onClose 
}) {
  const [recipientNIHII, setRecipientNIHII] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [isSending, setIsSending] = useState(false);
  const [sendStatus, setSendStatus] = useState(null);
  const messageCree = useRef(null); // évite un second message si une étape suivante échoue
  const simulation = isSimulated('ehealthBox');
  const nihii = normaliserInami(recipientNIHII);

  const handleSendToEHealthBox = async () => {
    if (!nihii || !recipientName.trim()) {
      toast.error('Veuillez renseigner un numéro INAMI valide et le nom du destinataire');
      return;
    }

    setIsSending(true);
    setSendStatus(null);

    try {
      const user = await base44.auth.me();

      // 1. Créer le message eHealthBox
      if (!messageCree.current) {
        messageCree.current = await base44.entities.EHealthBoxMessage.create(construireMessageSortant({
          messageId: nouvelIdSortant(),
          user,
          patient,
          destinataire: { nihii, nom: recipientName.trim() },
          sujet: `Document médical - ${document.title}`,
          contenu: message,
          type: document.type === 'LETTER' ? 'REFERRAL' : 'OTHER',
          priorite: priority,
          piecesJointes: document.file_ref_pdf
            ? [{ filename: `${document.title}.pdf`, content_type: 'application/pdf', file_url: document.file_ref_pdf }]
            : []
        }));
        await recordAudit({
          user_email: user.email,
          action: 'EHEALTHBOX_SEND',
          target_entity: 'EHealthBoxMessage',
          target_id: messageCree.current.id,
          details: `Document « ${document.title} » pour ${recipientName.trim()} (INAMI ${nihii})${simulation ? ' - envoi simulé' : ''}`,
          timestamp: new Date().toISOString()
        });
      }

      // 2. Mettre à jour le document. Tant que l'envoi est simulé, il n'est pas marqué
      // « envoyé » : le destinataire n'a rien reçu.
      await base44.entities.Document.update(document.id, {
        recipient: { nihii, name: recipientName.trim() },
        ...(!simulation && { status: 'SENT', sent_via: 'EHEALTHBOX', sent_at: new Date().toISOString() })
      });

      // 3. Créer un événement timeline
      await base44.entities.TimelineEvent.create({
        patient_id: patient.id,
        event_type: 'DOCUMENT',
        event_date: new Date().toISOString(),
        title: simulation ? 'Envoi eHealthBox simulé (non transmis)' : 'Document envoyé via eHealthBox',
        description: `${document.title} - destinataire : ${recipientName.trim()} (INAMI ${nihii})`,
        source: 'FluxMed',
        source_id: document.id,
        provider: user.email
      });

      setSendStatus('success');
      if (simulation) toast.info('Enregistré localement (envoi simulé) : le destinataire n\'a rien reçu.');
      else toast.success('Document envoyé via eHealthBox');

      setTimeout(() => {
        // onSent signifie « document envoyé » pour l'appelant : pas en simulation.
        if (!simulation && onSent) onSent();
        if (onClose) onClose();
      }, 2000);

    } catch (error) {
      setSendStatus('error');
      handleError(error, "Le message n'a pas été envoyé");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-blue-600" />
          Envoi via eHealthBox
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Informations document */}
        <Alert>
          <FileText className="w-4 h-4" />
          <AlertDescription>
            <strong>Document :</strong> {document.title}
            <br />
            <strong>Patient :</strong> {getPatientDisplayName(patient) || 'Patient sans nom'}
          </AlertDescription>
        </Alert>

        <IntegrationStatusBanner service="ehealthBox" />

        {/* Formulaire destinataire */}
        <div className="space-y-4">
          <div>
            <Label htmlFor="ehbox-nihii">N° INAMI/NIHII du destinataire *</Label>
            <Input
              id="ehbox-nihii"
              value={recipientNIHII}
              onChange={(e) => setRecipientNIHII(e.target.value)}
              placeholder="1-12345-67-890"
              maxLength={14}
              className="font-mono"
              aria-invalid={!!recipientNIHII && !nihii}
            />
            <p className={`text-xs mt-1 ${recipientNIHII && !nihii ? 'text-red-600' : 'text-slate-500'}`}>
              11 chiffres pour un prestataire, 8 pour un établissement
            </p>
          </div>

          <div>
            <Label htmlFor="ehbox-nom">Nom du destinataire *</Label>
            <Input
              id="ehbox-nom"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="Dr. Dupont"
            />
          </div>

          <div>
            <Label htmlFor="ehbox-message">Message (optionnel)</Label>
            <Textarea
              id="ehbox-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Message d'accompagnement..."
              rows={3}
            />
          </div>

          <div>
            <Label>Priorité</Label>
            <div className="flex gap-2 mt-2">
              <Button
                variant={priority === 'NORMAL' ? 'default' : 'outline'}
                onClick={() => setPriority('NORMAL')}
                size="sm"
              >
                Normale
              </Button>
              <Button
                variant={priority === 'URGENT' ? 'default' : 'outline'}
                onClick={() => setPriority('URGENT')}
                size="sm"
              >
                Urgente
              </Button>
            </div>
          </div>
        </div>

        {/* Status */}
        {sendStatus === 'success' && (
          <Alert className={simulation ? 'border-orange-200 bg-orange-50' : 'border-green-200 bg-green-50'}>
            <CheckCircle className={`w-4 h-4 ${simulation ? 'text-orange-600' : 'text-green-600'}`} />
            <AlertDescription className={simulation ? 'text-orange-900' : 'text-green-800'}>
              {simulation
                ? 'Enregistré localement (envoi simulé). Transmettez le document par un autre moyen.'
                : 'Document envoyé via eHealthBox'}
            </AlertDescription>
          </Alert>
        )}

        {sendStatus === 'error' && (
          <Alert className="border-red-200 bg-red-50">
            <AlertCircle className="w-4 h-4 text-red-600" />
            <AlertDescription className="text-red-800">
              L'enregistrement a échoué. Réessayez.
            </AlertDescription>
          </Alert>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            onClick={handleSendToEHealthBox}
            disabled={isSending || sendStatus === 'success' || !nihii || !recipientName.trim()}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Enregistrement...
              </>
            ) : (
              <>
                <Send className="w-4 h-4 mr-2" />
                {simulation ? 'Enregistrer (envoi simulé)' : 'Envoyer via eHealthBox'}
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}