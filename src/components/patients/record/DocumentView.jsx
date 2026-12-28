import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Ellipsis, FileText, Link2, Loader2, Lock, PenLine, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordPatientAccess } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { hasFile } from '@/lib/privateFiles';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import AIDocumentAnalyzer from '../../documents/AIDocumentAnalyzer';
import { isLetter } from '../../documents/documentTypes';
import { fileOf, openPatientFile, useFileUrl } from '../../documents/fileAddress';
import PrivateImage from '../../documents/PrivateImage';
import { useI18n } from '../../i18n/i18nContext';
import { formatDate } from '../../prescriptions/drugSafety';
import ArchiveDialog from '../ArchiveDialog';
import { Sheet } from './Detail';
import NoteText from './NoteText';
import WrittenPage from './WrittenPage';

/** Une lettre se lit comme une page : une largeur de feuille, des marges et une ombre légère. */
const PAPER = 'mx-auto min-h-80 w-full max-w-3xl flex-1 overflow-x-auto break-words rounded-lg bg-card p-5 shadow-md xl:p-8 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-2 [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc';
const STATUS = { DRAFT: 'docs.status.draft', SIGNED: 'docs.status.signed', SENT: 'docs.status.sent', ACKNOWLEDGED: 'docs.status.acknowledged', ARCHIVED: 'docs.status.archived' };

function Preview({ file, title }) {
  const isPdf = file.file_type === 'application/pdf';
  const { data: url, isError } = useFileUrl(isPdf ? file : null);
  if (file.file_type?.startsWith('image/')) return <PrivateImage file={file} alt={title} className="max-w-full rounded-2xl" />;
  if (!isPdf) return <p className="text-muted-foreground">Aperçu non disponible pour ce type de fichier.</p>;
  if (isError) return <p className="text-orange-900">L&apos;aperçu n&apos;a pas pu être chargé.</p>;
  if (!url) return <Loader2 className="animate-spin" aria-label="Chargement de l'aperçu" />;
  return <iframe src={url} title={title} className="h-[70vh] w-full rounded-2xl border" />;
}

export const isAddedFile = (document) => Boolean(document.document_type || document.file_name);

/** La consultation dont vient un fichier : à choisir dans la liste, ou aucune. */
function LinkChooser({ visits, value, isPending, onChoose, onClose }) {
  return (
    <Sheet>
      <div className="mb-2 flex items-center justify-between gap-3"><h3 className="text-base font-semibold">De quelle consultation vient ce fichier ?</h3><Button variant="ghost" size="sm" onClick={onClose}>Fermer</Button></div>
      {visits.length === 0 ? <p className="text-muted-foreground">Aucune consultation pour ce patient</p> : (
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {visits.map(({ record, title, day }) => (
            <li key={record.id}>
              <button
                type="button" disabled={isPending} aria-pressed={record.id === value} onClick={() => onChoose(record.id)}
                className={cn('flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', record.id === value && 'bg-accent ring-1 ring-inset ring-blush')}
              >
                <span className="tabular shrink-0 text-sm text-muted-foreground">{formatDate(day)}</span>{title ? <span translate="no" className="min-w-0 break-words">{title}</span> : <span>Consultation</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {value && <Button variant="outline" size="sm" className="mt-3" disabled={isPending} onClick={() => onChoose(null)}>Retirer le lien</Button>}
    </Sheet>
  );
}

/**
 * Un document du dossier : écrit dans l'app, ou reçu en fichier.
 *
 * @param {object[]} visits  consultations du patient, pour y lier un fichier
 * @param {(document: object) => void} [onEdit]  ouvre l'éditeur : modifier, signer, envoyer
 * @param {(id: string) => void} onOpen  ouvre une autre fiche
 */
export default function DocumentView({ document, patient, title, visits, currentUser, canEdit, onEdit, onOpen }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState(null); // 'link' ou 'analysis'
  const [isArchiving, setIsArchiving] = useState(false);
  const isAdded = isAddedFile(document);
  const file = document.file_uri || document.file_url ? document : fileOf(document.file_ref_pdf);
  const resourceType = isAdded ? 'PatientDocument' : 'Document';
  const trace = { patientId: patient.id, resourceType, resourceId: document.id };

  useEffect(() => {
    recordPatientAccess({ patientId: patient.id, action: 'VIEW', resourceType, resourceId: document.id });
  }, [document.id, patient.id, resourceType]);

  const link = useMutation({
    mutationFn: (id) => base44.entities.PatientDocument.update(document.id, { consultation_id: id }),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
      toast.success(id ? 'Document lié à la consultation' : 'Liaison retirée');
      setPanel(null);
    },
    onError: (error) => toast.error("La liaison n'a pas été enregistrée", { description: plainError(error) }),
  });
  const archive = useMutation({
    mutationFn: (fields) => base44.entities.PatientDocument.update(document.id, fields),
    onSuccess: () => {
      recordPatientAccess({ ...trace, action: 'ARCHIVE' });
      setIsArchiving(false);
      queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
      toast.success('Document archivé');
    },
    onError: (error) => toast.error("Le document n'a pas été archivé", { description: plainError(error) }),
  });

  const { signature } = document;
  const summary = document.ai_analysis?.summary;
  const visit = visits.find(({ record }) => record.id === document.consultation_id);
  const canWrite = !isAdded && !isLetter(document) && Boolean(onEdit);
  const canAnalyse = canEdit && !isAdded && !summary && Boolean(document.content_html);
  const canFile = canEdit && isAdded;
  const chips = [
    !isAdded && STATUS[document.status] && <Badge key="status" variant="outline" className="bg-card">{t(STATUS[document.status])}</Badge>,
    signature?.signed && <Badge key="signed" className="bg-green-100 text-green-800"><BadgeCheck className="mr-1 h-4 w-4" />{signature.qes_compliant ? t('docs.qualifiedSignature') : t('docs.signedDocument')}{signature.timestamp && ` ${formatDate(signature.timestamp)}`}</Badge>,
    document.is_confidential && <Badge key="secret" className="bg-red-100 text-red-800"><Lock className="mr-1 h-4 w-4" />Confidentiel</Badge>,
    ...(document.tags || []).filter((tag) => tag !== 'lettre').map((tag) => <Badge key={`tag-${tag}`} variant="outline" className="bg-card" translate="no">{tag}</Badge>),
  ].filter(Boolean);

  return (
    <div className={cn('flex flex-col gap-4', document.type === 'LETTER' && 'flex-1')}>
      {(chips.length > 0 || document.sent_via || visit) && (
        <div className="-mt-1 flex flex-wrap items-center gap-1.5">
          {chips}
          {document.sent_via && <span className="text-sm text-muted-foreground">{t('docs.sending')} : <span translate="no">{document.sent_via}</span></span>}
          {visit && <Button size="sm" variant="ghost" className="h-8 bg-card" onClick={() => onOpen(visit.id)}><Link2 /> {`Consultation du ${formatDate(visit.day)}`}</Button>}
        </div>
      )}
      {panel === 'link' && <LinkChooser visits={visits} value={document.consultation_id} isPending={link.isPending} onChoose={(id) => link.mutate(id)} onClose={() => setPanel(null)} />}
      {panel === 'analysis' && <AIDocumentAnalyzer document={document} patient={patient} onAnalysisComplete={() => queryClient.invalidateQueries({ queryKey: ['documents', patient.id] })} onClose={() => setPanel(null)} />}
      {summary && <Sheet><p className="mb-1 flex items-center gap-2 text-sm font-semibold text-purple-700"><Sparkles className="h-4 w-4" />{t('docs.aiSummary')}</p><p translate="no" className="whitespace-pre-line break-words">{summary}</p></Sheet>}
      {document.description && <Sheet><NoteText text={document.description} /></Sheet>}
      {document.content_html && document.type !== 'LETTER' && <WrittenPage document={document} />}
      {document.content_html && document.type === 'LETTER' && (
        <div translate="no" className={cn('papier', PAPER)} dangerouslySetInnerHTML={{ __html: sanitizeRichText(document.content_html) }} />
      )}
      {isAdded && hasFile(document) && <Preview file={document} title={title} />}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {isLetter(document) && <Button asChild size="sm" variant="outline"><Link to={createPageUrl(`Lettres?document=${document.id}&patient=${patient.id}`)}><FileText /> Ouvrir la lettre</Link></Button>}
        {canWrite && <Button size="sm" variant="outline" onClick={() => onEdit(document)}><PenLine /> {canEdit && document.status === 'DRAFT' ? 'Modifier, signer ou imprimer' : 'Imprimer ou envoyer'}</Button>}
        {hasFile(file) && <Button size="sm" variant="outline" onClick={() => openPatientFile(file, { ...trace, ...(isAdded && { action: 'EXPORT' }) })}><FileText /> {isAdded ? 'Ouvrir le fichier' : 'Ouvrir le PDF'}</Button>}
        {(canAnalyse || canFile) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="bg-card" aria-label="Autres actions du document"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {canAnalyse && <DropdownMenuItem onSelect={() => setPanel('analysis')}>{t('docs.analyzeAI')}</DropdownMenuItem>}
              {canFile && <DropdownMenuItem onSelect={() => setPanel('link')}>Lier à une consultation</DropdownMenuItem>}
              {canFile && <DropdownMenuItem onSelect={() => setIsArchiving(true)}>Archiver</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {canFile && <ArchiveDialog title={isArchiving && title} userEmail={currentUser?.email} isPending={archive.isPending} onConfirm={(fields) => archive.mutate(fields)} onClose={() => setIsArchiving(false)} />}
    </div>
  );
}
