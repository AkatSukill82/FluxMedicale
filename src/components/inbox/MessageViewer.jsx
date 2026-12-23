import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  User, 
  Calendar, 
  Paperclip, 
  Download, 
  Eye,
  FileText,
  Image as ImageIcon,
  UserCheck,
  Archive
} from 'lucide-react';
import { format, isValid } from 'date-fns';
import { fr } from 'date-fns/locale';
import { sanitizeMessage } from '@/lib/sanitizeHtml';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { estMessageSortant } from '../ehealth/ehealthBoxUtils';

const TYPES = {
  LAB_RESULT: 'Résultat labo',
  RADIOLOGY: 'Imagerie',
  DISCHARGE_REPORT: 'Rapport de sortie',
  REFERRAL: 'Courrier',
  OTHER: 'Autre'
};
const PRIORITES = { URGENT: 'Urgent', HIGH: 'Important', NORMAL: 'Normal', LOW: 'Faible' };

// Les messages viennent de l'extérieur : seuls les liens http(s) sont ouvrables.
const lienSur = (url) => (/^https?:\/\//i.test(url || '') ? url : null);

const formatReception = (valeur) => {
  const date = new Date(valeur || NaN);
  return isValid(date) ? format(date, 'dd MMMM yyyy à HH:mm', { locale: fr }) : 'Date inconnue';
};

export default function MessageViewer({ message, patients, onAssignToPatient, onArchive }) {
  const sortant = estMessageSortant(message);
  // Un message en texte brut garde ses retours à la ligne ; un message HTML gère les siens.
  const texteBrut = !/<[a-z][^>]*>/i.test(message.content || '');
  const [viewingAttachment, setViewingAttachment] = useState(null);

  const assignedPatient = message.assigned_to_patient_id 
    ? patients.find(p => p.id === message.assigned_to_patient_id)
    : null;

  const getAttachmentIcon = (contentType) => {
    if (contentType?.includes('image')) return <ImageIcon className="w-4 h-4" />;
    if (contentType?.includes('pdf')) return <FileText className="w-4 h-4" />;
    return <FileText className="w-4 h-4" />;
  };

  return (
    <div className="space-y-4">
      {/* En-tête du message */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap justify-between items-start gap-3">
            <div>
              <CardTitle className="text-xl mb-2">{message.subject}</CardTitle>
              <div className="flex items-center gap-4 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4" />
                  <span>{message.sender_name || message.sender}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{formatReception(message.received_date)}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge className={message.priority === 'URGENT' ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-800'}>
                {PRIORITES[message.priority] || PRIORITES.NORMAL}
              </Badge>
              <Badge variant="outline">
                {TYPES[message.message_type] || TYPES.OTHER}
              </Badge>
              {onArchive && !sortant && message.status !== 'ARCHIVED' && (
                <Button size="sm" variant="ghost" onClick={onArchive} aria-label="Archiver le message" title="Archiver">
                  <Archive className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {sortant && (
            <p className="mb-4 p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm text-orange-900">
              Message sortant enregistré localement : l'envoi eHealthBox est simulé, le destinataire ne l'a pas reçu.
            </p>
          )}

          {/* Patient assigné */}
          {message.assigned_to_patient_id ? (
            <div className="flex items-center gap-2 mb-4 p-3 bg-green-50 border border-green-200 rounded-lg">
              <UserCheck className="w-5 h-5 text-green-600" />
              <span className="text-green-900">
                {sortant ? 'Patient concerné' : 'Assigné à'} : <strong>{getPatientDisplayName(assignedPatient) || 'dossier introuvable'}</strong>
              </span>
              {onAssignToPatient && !sortant && (
                <Button size="sm" variant="ghost" className="ml-auto" onClick={onAssignToPatient}>
                  Réassigner
                </Button>
              )}
            </div>
          ) : onAssignToPatient && !sortant && (
            <div className="mb-4">
              <Button onClick={onAssignToPatient} className="bg-blue-600 hover:bg-blue-700">
                <UserCheck className="w-4 h-4 mr-2" />
                Assigner à un patient
              </Button>
            </div>
          )}

          {/* Contenu du message */}
          <div className="prose prose-sm max-w-none bg-slate-50 p-4 rounded-lg">
            {message.content
              ? <div
                  className={texteBrut ? 'whitespace-pre-wrap' : undefined}
                  dangerouslySetInnerHTML={{ __html: sanitizeMessage(message.content) }}
                />
              : <p className="text-slate-500 italic">Message sans contenu</p>}
          </div>

          {/* Pièces jointes */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-6">
              <h4 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
                <Paperclip className="w-4 h-4" />
                Pièces jointes ({message.attachments.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {message.attachments.map((attachment, index) => (
                  <div key={index} className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-lg">
                    <div className="flex items-center gap-3">
                      {getAttachmentIcon(attachment.content_type)}
                      <div>
                        <p className="font-medium text-slate-900">{attachment.filename}</p>
                        <p className="text-xs text-slate-500">{attachment.content_type}</p>
                        {attachment.is_dicom && (
                          <Badge className="bg-purple-100 text-purple-800 mt-1" size="sm">
                            DICOM
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Prévisualiser ${attachment.filename}`}
                        disabled={!lienSur(attachment.file_url)}
                        title={lienSur(attachment.file_url) ? undefined : 'Fichier indisponible'}
                        onClick={() => setViewingAttachment(attachment)}
                      >
                        <Eye className="w-3 h-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Télécharger ${attachment.filename}`}
                        disabled={!lienSur(attachment.file_url)}
                        title={lienSur(attachment.file_url) ? undefined : 'Fichier indisponible'}
                        onClick={() => window.open(lienSur(attachment.file_url), '_blank', 'noopener,noreferrer')}
                      >
                        <Download className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Prévisualisation d'attachement */}
      {viewingAttachment && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap justify-between items-center gap-3">
              <CardTitle>Prévisualisation - {viewingAttachment.filename}</CardTitle>
              <Button variant="outline" onClick={() => setViewingAttachment(null)}>
                Fermer
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {viewingAttachment.content_type?.includes('pdf') ? (
              <iframe
                src={viewingAttachment.file_url}
                className="w-full h-96 border rounded"
                title={viewingAttachment.filename}
              />
            ) : viewingAttachment.content_type?.includes('image') ? (
              <img
                src={viewingAttachment.file_url}
                alt={viewingAttachment.filename}
                className="max-w-full h-auto rounded"
              />
            ) : (
              <div className="text-center p-8 text-slate-500">
                <FileText className="w-12 h-12 mx-auto mb-2" />
                <p>Prévisualisation non disponible pour ce type de fichier</p>
                <Button className="mt-4" onClick={() => window.open(lienSur(viewingAttachment.file_url), '_blank', 'noopener,noreferrer')}>
                  <Download className="w-4 h-4 mr-2" />
                  Télécharger
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}