import React from 'react';
import { format, isValid } from 'date-fns';
import { Archive, ExternalLink, FileText, FolderInput, Image as ImageIcon, Paperclip, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { hasFile } from '@/lib/privateFiles';
import { sanitizeMessage } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { fileOf, openPatientFile } from '../documents/fileAddress';
import { estMessageSortant } from '../ehealth/ehealthBoxUtils';
import { lookOfMessage, PRIORITIES, PRIORITY_TONES } from './messageLook';

const formatReception = (valeur) => {
  const date = new Date(valeur || NaN);
  return isValid(date) ? format(date, atTime('d MMMM yyyy'), { locale: dateLocale }) : 'Date inconnue';
};

/** Un message ouvert : de qui, pour quel patient, puis le texte et les fichiers, comme des feuilles sur un bureau de couleur. */
export default function MessageViewer({ message, patients, onAssignToPatient, onArchive, onReceive }) {
  const sortant = estMessageSortant(message);
  const look = lookOfMessage(message);
  // Un message en texte brut garde ses retours à la ligne ; un message HTML gère les siens.
  const texteBrut = !/<[a-z][^>]*>/i.test(message.content || '');
  const attachments = message.attachments || [];
  const assignedPatient = message.assigned_to_patient_id && patients.find((p) => p.id === message.assigned_to_patient_id);

  return (
    <article className={cn('min-w-0 rounded-3xl p-3 md:min-h-full md:p-4', look.desk)}>
      <header className="mb-4 flex items-start gap-3">
        <span aria-hidden="true" className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-lg', look.tile)}><look.icon className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span className={cn('font-semibold', look.ink)}>{look.label}</span>
            {PRIORITY_TONES[message.priority] && <Badge className={PRIORITY_TONES[message.priority]}>{PRIORITIES[message.priority]}</Badge>}
          </p>
          <h2 translate="no" className="break-words text-xl font-semibold leading-snug">{message.subject}</h2>
          <p className="tabular break-words text-sm text-muted-foreground"><span translate="no">{message.sender_name || message.sender}</span>, <span>{formatReception(message.received_date)}</span></p>
        </div>
        {onArchive && !sortant && message.status !== 'ARCHIVED' && (
          <Button size="icon" variant="ghost" className="shrink-0 hover:bg-card/70" onClick={onArchive} aria-label="Archiver le message" title="Archiver"><Archive /></Button>
        )}
      </header>

      <div className="space-y-3">
        {sortant && (
          <p className="rounded-xl bg-orange-100 px-4 py-3 text-orange-900">
            Message sortant enregistré localement : l&apos;envoi eHealthBox est simulé, le destinataire ne l&apos;a pas reçu.
          </p>
        )}

        {message.assigned_to_patient_id ? (
          <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-card px-4 py-2">
            <UserCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-green-700" />
            <span className="min-w-0 flex-1">{sortant ? 'Patient concerné' : 'Assigné à'} : <strong>{getPatientDisplayName(assignedPatient) || 'dossier introuvable'}</strong></span>
            {onAssignToPatient && !sortant && <Button size="sm" variant="ghost" onClick={onAssignToPatient}>Réassigner</Button>}
          </div>
        ) : onAssignToPatient && !sortant && (
          <Button onClick={onAssignToPatient}><UserCheck /> Assigner à un patient</Button>
        )}

        <div className="rounded-xl bg-card p-4 xl:p-5">
          {message.content ? (
            <div
              className={cn('prose max-w-[75ch] break-words text-foreground', texteBrut && 'whitespace-pre-wrap')}
              dangerouslySetInnerHTML={{ __html: sanitizeMessage(message.content) }}
            />
          ) : <p className="text-muted-foreground">Message sans contenu</p>}
        </div>

        {attachments.length > 0 && (
          <section className="rounded-xl bg-card p-4 xl:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 font-semibold"><Paperclip aria-hidden="true" className="h-4 w-4" /> Pièces jointes ({attachments.length})</h3>
              {onReceive && <Button onClick={onReceive}><FolderInput /> Ajouter au dossier</Button>}
            </div>
            <ul className="divide-y">
              {attachments.map((attachment, index) => {
                const file = fileOf(attachment.file_url);
                const Icon = attachment.content_type?.includes('image') ? ImageIcon : FileText;
                return (
                  <li key={index} className="flex items-center gap-3 py-2">
                    <Icon aria-hidden="true" className={cn('h-5 w-5 shrink-0', look.ink)} />
                    <span className="min-w-0 flex-1">
                      <span translate="no" className="block break-words font-medium">{attachment.filename}</span>
                      {attachment.is_dicom && <Badge className="bg-purple-100 text-purple-800">DICOM</Badge>}
                    </span>
                    <Button
                      variant="outline" aria-label={`Ouvrir ${attachment.filename}`} disabled={!hasFile(file)} title={hasFile(file) ? undefined : 'Fichier indisponible'}
                      onClick={() => openPatientFile(file, { patientId: message.assigned_to_patient_id, resourceType: 'EHealthBoxMessage', resourceId: message.id })}
                    ><ExternalLink /> Ouvrir</Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
