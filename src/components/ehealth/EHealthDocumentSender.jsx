import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Send,
  FileText,
  CheckCircle,
  AlertTriangle,
  Loader2,
  User,
  ChevronsUpDown,
  Check,
  Mail
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { cn } from '@/lib/utils';
import { recordAudit } from '@/lib/auditLog';
import { acceptOf, checkFile, LETTERS } from '@/lib/fileCheck';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { isSimulated } from '@/lib/integrationStatus';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { handleError } from '../utils/ErrorHandler';
import { construireMessageSortant, estMessageSortant, nouvelIdSortant } from './ehealthBoxUtils';

// Correspondance avec les types prévus par EHealthBoxMessage ; le reste devient OTHER.
const TYPES_MESSAGE = {
  resultat: 'LAB_RESULT',
  lettre_sortie: 'DISCHARGE_REPORT',
  demande_avis: 'REFERRAL'
};
const PRIORITES_MESSAGE = { normal: 'NORMAL', urgent: 'HIGH', tres_urgent: 'URGENT' };

const DOCUMENT_TYPES = [
  { value: 'rapport', label: 'Rapport médical', category: 'clinical' },
  { value: 'prescription', label: 'Prescription', category: 'prescription' },
  { value: 'lettre_sortie', label: 'Lettre de sortie', category: 'clinical' },
  { value: 'resultat', label: 'Résultat d\'examen', category: 'lab' },
  { value: 'certificat', label: 'Certificat médical', category: 'admin' },
  { value: 'demande_avis', label: 'Demande d\'avis', category: 'referral' },
  { value: 'compte_rendu', label: 'Compte-rendu opératoire', category: 'clinical' },
  { value: 'autre', label: 'Autre document', category: 'other' }
];

const URGENCY_LEVELS = [
  { value: 'normal', label: 'Normal' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'tres_urgent', label: 'Très urgent' }
];

export default function EHealthDocumentSender({ patient }) {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState(null);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  const [formData, setFormData] = useState({
    document_type: '',
    subject: '',
    message: '',
    urgency: 'normal'
  });
  const [isAgreed, setIsAgreed] = useState(false);
  const simulation = isSimulated('ehealthBox');

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Charger les médecins externes
  const { data: externalDoctors = [] } = useQuery({
    queryKey: ['externalDoctors'],
    queryFn: () => base44.entities.ExternalDoctor.list()
  });

  // Historique des envois
  const { data: sentDocuments = [] } = useQuery({
    queryKey: ['ehealthSentDocuments', patient?.id],
    queryFn: async () => {
      const messages = await base44.entities.EHealthBoxMessage.filter(
        { assigned_to_patient_id: patient.id }, '-received_date'
      );
      return messages.filter(estMessageSortant);
    },
    enabled: !!patient?.id
  });

  const nomDestinataire = (nihii) => {
    const medecin = externalDoctors.find(d => d.nihii === nihii);
    return medecin ? `${medecin.prenom} ${medecin.nom}` : `INAMI ${nihii}`;
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      await checkFile(file, { types: LETTERS });
      setUploadedFile({
        name: file.name,
        uri: await uploadPrivateFile(file),
        type: file.type,
        size: file.size
      });
      toast.success('Fichier ajouté');
    } catch (error) {
      handleError(error, "La pièce jointe n'a pas été ajoutée");
    }
    setIsUploading(false);
  };

  const sendMutation = useMutation({
    mutationFn: async () => {
      // Enregistrement local uniquement : le connecteur eHealthBox n'est pas câblé.
      const message = await base44.entities.EHealthBoxMessage.create(construireMessageSortant({
        messageId: nouvelIdSortant(),
        user: currentUser,
        patient,
        destinataire: {
          nihii: selectedRecipient.nihii,
          nom: `${selectedRecipient.prenom} ${selectedRecipient.nom}`
        },
        sujet: formData.subject.trim(),
        contenu: formData.message,
        type: TYPES_MESSAGE[formData.document_type] || 'OTHER',
        priorite: PRIORITES_MESSAGE[formData.urgency],
        piecesJointes: uploadedFile
          // Le schéma n'a qu'un champ d'adresse : il porte l'identifiant privé du fichier
          ? [{ filename: uploadedFile.name, content_type: uploadedFile.type, file_url: uploadedFile.uri }]
          : []
      }));

      // Log audit
      await recordAudit({
        user_email: currentUser?.email,
        action: 'EHEALTHBOX_SEND',
        target_entity: 'EHealthBoxMessage',
        target_id: message.id,
        patient_id: patient?.id,
        access_action: 'EXPORT',
        resource_type: 'EHealthBoxMessage',
        resource_id: message.id,
        details: `Message eHealthBox${simulation ? ' (envoi simulé)' : ''} - Type : ${formData.document_type || 'non précisé'}, destinataire : ${selectedRecipient.nom} (INAMI ${selectedRecipient.nihii})`,
        timestamp: new Date().toISOString()
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ehealthSentDocuments'] });
      if (simulation) toast.info('Enregistré localement (envoi simulé) : le destinataire n\'a rien reçu.');
      else toast.success('Document envoyé via eHealthBox');
      resetForm();
    },
    onError: (error) => handleError(error, "Le message n'a pas été envoyé")
  });

  const resetForm = () => {
    setFormData({
      document_type: '',
      subject: '',
      message: '',
      urgency: 'normal'
    });
    setRecipientSearch('');
    setSelectedRecipient(null);
    setUploadedFile(null);
    setIsAgreed(false);
    setShowModal(false);
  };

  const filteredDoctors = externalDoctors.filter(d => 
    !recipientSearch || 
    `${d.prenom} ${d.nom}`.toLowerCase().includes(recipientSearch.toLowerCase()) ||
    d.nihii?.includes(recipientSearch)
  );

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="w-5 h-5 text-cyan-600" />
              Envoi eHealthBox
            </CardTitle>
            <Button size="sm" onClick={() => setShowModal(true)}>
              <Send className="w-4 h-4 mr-2" />
              Envoyer
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4">
            <IntegrationStatusBanner service="ehealthBox" />
          </div>

          {/* Historique des envois */}
          {sentDocuments.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">{simulation ? 'Derniers envois enregistrés' : 'Derniers envois'}</p>
              {sentDocuments.slice(0, 5).map((doc) => (
                <div key={doc.id} className="p-2 bg-slate-50 rounded-lg text-sm flex items-center justify-between">
                  <div>
                    <p className="font-medium">{doc.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      À : {nomDestinataire(doc.recipient)} • {doc.received_date && format(new Date(doc.received_date), 'dd/MM/yyyy', { locale: dateLocale })}
                    </p>
                  </div>
                  <Badge variant="outline" className={simulation ? 'text-orange-700' : 'text-green-600'}>
                    {!simulation && <CheckCircle className="w-3 h-3 mr-1" />}
                    {simulation ? 'Simulé, non transmis' : 'Envoyé'}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-muted-foreground text-sm py-4">
              Aucun envoi enregistré pour ce patient
            </p>
          )}
        </CardContent>
      </Card>

      {/* Modal d'envoi */}
      <Dialog open={showModal} onOpenChange={(open) => !open && resetForm()}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-5 h-5 text-cyan-600" />
              Envoyer via eHealthBox
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {simulation && (
              <Alert className="bg-amber-50 border-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <AlertDescription className="text-amber-900 text-xs">
                  Envoi simulé : le message est enregistré dans l'application, le destinataire ne le reçoit pas.
                </AlertDescription>
              </Alert>
            )}

            {/* Destinataire */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <User className="w-4 h-4" />
                Destinataire
              </Label>
              <Popover open={recipientOpen} onOpenChange={setRecipientOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between"
                  >
                    {selectedRecipient ? 
                      `${selectedRecipient.prenom} ${selectedRecipient.nom} (${selectedRecipient.specialite || 'Médecin'})` : 
                      "Sélectionner un destinataire..."
                    }
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput 
                      placeholder="Rechercher par nom ou NIHII..." 
                      value={recipientSearch}
                      onValueChange={setRecipientSearch}
                    />
                    <CommandList>
                      <CommandEmpty>Aucun médecin trouvé</CommandEmpty>
                      <CommandGroup>
                        {filteredDoctors.map((doc) => (
                          <CommandItem
                            key={doc.id}
                            value={`${doc.prenom} ${doc.nom} ${doc.nihii} ${doc.id}`}
                            onSelect={() => {
                              setSelectedRecipient(doc);
                              setRecipientOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedRecipient?.id === doc.id ? "opacity-100" : "opacity-0"
                              )}
                            />
                            <div>
                              <p>{doc.prenom} {doc.nom}</p>
                              <p className="text-xs text-muted-foreground">
                                {doc.specialite ? `${doc.specialite} • ` : ''}INAMI : {doc.nihii}
                              </p>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Type de document */}
            <div className="space-y-2">
              <Label>Type de document</Label>
              <Select 
                value={formData.document_type} 
                onValueChange={(v) => setFormData({ ...formData, document_type: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner..." />
                </SelectTrigger>
                <SelectContent>
                  {DOCUMENT_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Urgence */}
            <div className="space-y-2">
              <Label>Urgence</Label>
              <Select 
                value={formData.urgency} 
                onValueChange={(v) => setFormData({ ...formData, urgency: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {URGENCY_LEVELS.map((level) => (
                    <SelectItem key={level.value} value={level.value}>
                      {level.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Sujet */}
            <div className="space-y-2">
              <Label htmlFor="ehdoc-sujet">Sujet</Label>
              <Input
                id="ehdoc-sujet"
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                placeholder="Objet du message"
              />
            </div>

            {/* Message */}
            <div className="space-y-2">
              <Label htmlFor="ehdoc-message">Message</Label>
              <Textarea
                id="ehdoc-message"
                value={formData.message}
                onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                placeholder="Contenu du message..."
                rows={4}
              />
            </div>

            {/* Pièce jointe */}
            <div className="space-y-2">
              <Label>Pièce jointe</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="file"
                  onChange={handleFileUpload}
                  disabled={isUploading}
                  accept={acceptOf(LETTERS)}
                />
                {isUploading && <Loader2 className="w-4 h-4 animate-spin" />}
              </div>
              {uploadedFile && (
                <Badge variant="outline" className="mt-1">
                  <FileText className="w-3 h-3 mr-1" />
                  {uploadedFile.name}
                </Badge>
              )}
            </div>

            <Label className="flex min-h-11 cursor-pointer items-center gap-3 font-normal leading-snug">
              <Checkbox checked={isAgreed} onCheckedChange={(value) => setIsAgreed(value === true)} />
              <span>Le patient est d&apos;accord avec cet envoi</span>
            </Label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={resetForm}>Annuler</Button>
            <Button 
              onClick={() => sendMutation.mutate()} 
              disabled={sendMutation.isPending || isUploading || !currentUser || !selectedRecipient || !formData.subject.trim() || !isAgreed || !(uploadedFile || formData.message.trim())}
            >
              {sendMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Send className="w-4 h-4 mr-2" />
              )}
              {simulation ? 'Enregistrer (envoi simulé)' : 'Envoyer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}