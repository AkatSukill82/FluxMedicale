import React, { useEffect } from 'react';
import { ChevronDown, ChevronUp, FileText, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { recordPatientAccess } from '@/lib/auditLog';
import { hasFile } from '@/lib/privateFiles';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { atTime } from '@/i18n/dateLocale';
import { createPageUrl } from '@/utils';
import { usePractice } from '../../cabinet/usePractice';
import { FILE_TYPES, isLetter, WRITTEN_TYPES } from '../../documents/documentTypes';
import { fileOf, openPatientFile, useFileUrl } from '../../documents/fileAddress';
import PrivateImage from '../../documents/PrivateImage';
import { useI18n } from '../../i18n/i18nContext';
import LabReport from '../../lab/LabReport';
import { formatDate, getDrugName } from '../../prescriptions/drugSafety';
import PrescriptionPDFGenerator from '../../prescriptions/PrescriptionPDFGenerator';
import { getDoctorLabel, NOT_SENT_MESSAGE } from '../../prescriptions/prescriptionService';
import ConsultationDetail from '../ConsultationDetail';
import { kindOf } from './entries';
import { LookIcon, LOOKS } from './look';

/** La feuille blanche où se lit une fiche, posée sur le fond de sa couleur. */
export const Sheet = ({ className, children }) => <div className={cn('min-w-0 rounded-xl bg-card p-4 xl:p-5', className)}>{children}</div>;

function Prescription({ prescription, patient }) {
  const drugs = prescription.medicaments || [];
  return (
    <Sheet className="space-y-4">
      <ul className="divide-y [container-type:inline-size]">
        {drugs.map((drug, index) => (
          <li key={`${getDrugName(drug)}-${index}`} translate="no" className="grid gap-x-6 py-2.5 first:pt-0 [@container(min-width:36rem)]:grid-cols-2">
            <span className="min-w-0 break-words font-semibold">{getDrugName(drug)}</span>
            <span className="min-w-0 break-words text-muted-foreground">{[drug.posologie, drug.duree_traitement, drug.instructions].filter(Boolean).join(', ')}</span>
          </li>
        ))}
      </ul>
      <PrescriptionPDFGenerator prescription={prescription} patient={patient} />
      <p className="text-sm text-muted-foreground">{prescription.recip_e_rid ? `RID Recip-e : ${prescription.recip_e_rid}` : NOT_SENT_MESSAGE}</p>
    </Sheet>
  );
}

/** Un document se lit comme une page : une largeur de feuille, des marges et une ombre légère. */
const PAPER = 'mx-auto min-h-80 w-full max-w-3xl flex-1 overflow-x-auto break-words rounded-lg bg-card p-5 shadow-md xl:p-8 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-2 [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc';

function Preview({ file, title }) {
  const isPdf = file.file_type === 'application/pdf';
  const { data: url, isError } = useFileUrl(isPdf ? file : null);
  if (file.file_type?.startsWith('image/')) return <PrivateImage file={file} alt={title} className="max-w-full rounded-2xl" />;
  if (!isPdf) return <p className="text-muted-foreground">Aperçu non disponible pour ce type de fichier.</p>;
  if (isError) return <p className="text-orange-900">L&apos;aperçu n&apos;a pas pu être chargé.</p>;
  if (!url) return <Loader2 className="animate-spin" aria-label="Chargement de l'aperçu" />;
  return <iframe src={url} title={title} className="h-[70vh] w-full rounded-2xl border" />;
}

const isAddedFile = (document) => Boolean(document.document_type || document.file_name);

function Document({ document, patient, title }) {
  const isAdded = isAddedFile(document);
  const file = document.file_uri || document.file_url ? document : fileOf(document.file_ref_pdf);
  const resourceType = isAdded ? 'PatientDocument' : 'Document';
  useEffect(() => {
    recordPatientAccess({ patientId: patient.id, action: 'VIEW', resourceType, resourceId: document.id });
  }, [document.id, patient.id, resourceType]);
  return (
    <div className="flex flex-1 flex-col gap-4">
      {document.description && <Sheet><p translate="no" className="whitespace-pre-wrap break-words">{document.description}</p></Sheet>}
      {document.content_html && (
        <div translate="no" className={PAPER} dangerouslySetInnerHTML={{ __html: sanitizeRichText(document.content_html) }} />
      )}
      {isAdded && hasFile(document) && <Preview file={document} title={title} />}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {isLetter(document) && <Button asChild size="sm" variant="outline"><Link to={createPageUrl(`Lettres?document=${document.id}&patient=${patient.id}`)}><FileText /> Ouvrir la lettre</Link></Button>}
        {hasFile(file) && <Button size="sm" variant="outline" onClick={() => openPatientFile(file, { patientId: patient.id, resourceType, resourceId: document.id })}><FileText /> {isAdded ? 'Ouvrir le fichier' : 'Ouvrir le PDF'}</Button>}
      </div>
    </div>
  );
}

/** En-tête commun de ce qui se lit à droite : genre, titre, date et auteur. */
export function DetailHeader({ look, label, type, note, title, isWritten = false, children }) {
  return (
    <header className="mb-4 flex items-start gap-3">
      <LookIcon look={look} className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground"><span className={cn('font-semibold', LOOKS[look].ink)}>{label}</span>{type && <span>{type}</span>}</p>
        <h2 translate={isWritten ? 'no' : undefined} className="break-words text-xl font-semibold leading-snug">{title}</h2>
        {note && <p className="tabular break-words text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </header>
  );
}

/** Ce qui a été fait le même jour : l'ordonnance d'une visite, son certificat. */
function SameDay({ entries, onOpen }) {
  const { t } = useI18n();
  if (entries.length === 0) return null;
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">Le même jour</h3>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-2">
        {entries.map(({ id, kind, title }) => (
          <li key={id}>
            <button type="button" onClick={() => onOpen(id)} className="flex h-full w-full items-center gap-3 rounded-xl bg-card p-2.5 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <LookIcon look={kind} />
              <span className="min-w-0">
                <span className="block text-sm text-muted-foreground">{kindOf(kind).label}</span>
                <span translate="no" className="line-clamp-2 break-words font-semibold leading-snug">{title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Une fiche du dossier, en entier, à droite de la liste.
 *
 * @param {{ onNewer?: () => void, onOlder?: () => void }} steps  passer à la fiche voisine
 * @param {object[]} sameDay  les autres fiches de ce jour-là
 * @param {(id: string) => void} onOpen
 */
export default function RecordDetail({ entry, patient, series, currentUser, canEdit, onResume, onEditLab, steps, sameDay, onOpen }) {
  const { t } = useI18n();
  const { nameOf } = usePractice();
  const { kind, record } = entry;
  const isTimed = kind === 'consultation';
  const date = formatDate(isTimed ? record.date_consultation : entry.day, isTimed ? atTime('d MMMM yyyy') : 'd MMMM yyyy', t('consultation.dateUnavailable'));
  const resume = onResume && (async (consultation) => {
    // La liste peut dater : partir de la version du dossier, complétée peut-être ailleurs.
    const [current] = await base44.entities.Consultation.filter({ id: consultation.id }).catch(() => []);
    onResume(current || consultation);
  });

  return (
    <article className="flex flex-col md:min-h-full">
      <DetailHeader
        look={kind} label={kindOf(kind).label} note={entry.author ? `${date}, ${getDoctorLabel(entry.author, currentUser, nameOf)}` : date}
        type={kind === 'document' && (isAddedFile(record) ? FILE_TYPES[record.document_type] || FILE_TYPES.autre : t(WRITTEN_TYPES[record.type] || WRITTEN_TYPES.REPORT))}
        isWritten={Boolean(entry.title) && kind !== 'ordonnance'}
        title={kind === 'ordonnance' ? t('patient.kind.ordonnance') : entry.title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}
      >
        <span className="flex shrink-0 gap-1.5">
          <Button variant="ghost" size="icon" className="bg-card" aria-label="Plus récent" disabled={!steps.onNewer} onClick={steps.onNewer}><ChevronUp /></Button>
          <Button variant="ghost" size="icon" className="bg-card" aria-label="Plus ancien" disabled={!steps.onOlder} onClick={steps.onOlder}><ChevronDown /></Button>
        </span>
      </DetailHeader>
      {kind === 'consultation' && <Sheet><ConsultationDetail consultation={record} patientId={patient.id} currentUser={currentUser} onResume={resume} /></Sheet>}
      {kind === 'labo' && <Sheet><LabReport report={record} series={series} currentUser={currentUser} canEdit={canEdit} onEdit={onEditLab} /></Sheet>}
      {kind === 'ordonnance' && <Prescription prescription={record} patient={patient} />}
      {kind === 'document' && <Document document={record} patient={patient} title={entry.title} />}
      <SameDay entries={sameDay} onOpen={onOpen} />
    </article>
  );
}
