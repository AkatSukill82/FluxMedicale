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

function Prescription({ prescription, patient }) {
  const drugs = prescription.medicaments || [];
  return (
    <div className="space-y-4">
      <ul className="divide-y">
        {drugs.map((drug, index) => (
          <li key={`${getDrugName(drug)}-${index}`} translate="no" className="py-2 first:pt-0">
            <span className="block break-words font-semibold">{getDrugName(drug)}</span>
            <span className="block break-words text-muted-foreground">{[drug.posologie, drug.duree_traitement, drug.instructions].filter(Boolean).join(', ')}</span>
          </li>
        ))}
      </ul>
      <PrescriptionPDFGenerator prescription={prescription} patient={patient} />
      <p className="text-sm text-muted-foreground">{prescription.recip_e_rid ? `RID Recip-e : ${prescription.recip_e_rid}` : NOT_SENT_MESSAGE}</p>
    </div>
  );
}

const SHEET = 'overflow-x-auto break-words rounded-2xl border p-4 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-2 [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc';

function Preview({ file, title }) {
  const isPdf = file.file_type === 'application/pdf';
  const { data: url, isError } = useFileUrl(isPdf ? file : null);
  if (file.file_type?.startsWith('image/')) return <PrivateImage file={file} alt={title} className="max-w-full rounded-2xl" />;
  if (!isPdf) return <p className="text-muted-foreground">Aperçu non disponible pour ce type de fichier.</p>;
  if (isError) return <p className="text-orange-900">L&apos;aperçu n&apos;a pas pu être chargé.</p>;
  if (!url) return <Loader2 className="animate-spin" aria-label="Chargement de l'aperçu" />;
  return <iframe src={url} title={title} className="h-[70vh] w-full rounded-2xl border" />;
}

function Document({ document, patient, title }) {
  const { t } = useI18n();
  const isAdded = Boolean(document.document_type || document.file_name);
  const file = document.file_uri || document.file_url ? document : fileOf(document.file_ref_pdf);
  const resourceType = isAdded ? 'PatientDocument' : 'Document';
  useEffect(() => {
    recordPatientAccess({ patientId: patient.id, action: 'VIEW', resourceType, resourceId: document.id });
  }, [document.id, patient.id, resourceType]);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{isAdded ? FILE_TYPES[document.document_type] || FILE_TYPES.autre : t(WRITTEN_TYPES[document.type] || WRITTEN_TYPES.REPORT)}</p>
      {document.description && <p translate="no" className="whitespace-pre-wrap break-words">{document.description}</p>}
      {document.content_html && (
        <div translate="no" className={SHEET} dangerouslySetInnerHTML={{ __html: sanitizeRichText(document.content_html) }} />
      )}
      {isAdded && hasFile(document) && <Preview file={document} title={title} />}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {isLetter(document) && <Button asChild size="sm" variant="outline"><Link to={createPageUrl(`Lettres?document=${document.id}&patient=${patient.id}`)}><FileText /> Ouvrir la lettre</Link></Button>}
        {hasFile(file) && <Button size="sm" variant="outline" onClick={() => openPatientFile(file, { patientId: patient.id, resourceType, resourceId: document.id })}><FileText /> {isAdded ? 'Ouvrir le fichier' : 'Ouvrir le PDF'}</Button>}
      </div>
    </div>
  );
}

/** En-tête commun de ce qui se lit à droite : genre, date, auteur, titre. */
export function DetailHeader({ label, dot, note, title, isWritten = false, children }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
          <span className={cn('rounded-full px-2.5 py-0.5 font-medium text-white', dot)}>{label}</span>
          {note && <span className="tabular min-w-0 break-words">{note}</span>}
        </p>
        <h2 translate={isWritten ? 'no' : undefined} className="mt-1 break-words text-xl font-semibold leading-snug">{title}</h2>
      </div>
      {children}
    </header>
  );
}

/**
 * Une fiche du dossier, en entier, à droite de la liste.
 *
 * @param {{ onNewer?: () => void, onOlder?: () => void }} steps  passer à la fiche voisine
 */
export default function RecordDetail({ entry, patient, series, currentUser, canEdit, onResume, onEditLab, steps }) {
  const { t } = useI18n();
  const { nameOf } = usePractice();
  const { kind, record } = entry;
  const { label, dot } = kindOf(kind);
  const isTimed = kind === 'consultation';
  const date = formatDate(isTimed ? record.date_consultation : entry.day, isTimed ? atTime('d MMMM yyyy') : 'd MMMM yyyy', t('consultation.dateUnavailable'));
  const resume = onResume && (async (consultation) => {
    // La liste peut dater : partir de la version du dossier, complétée peut-être ailleurs.
    const [current] = await base44.entities.Consultation.filter({ id: consultation.id }).catch(() => []);
    onResume(current || consultation);
  });

  return (
    <article>
      <DetailHeader
        label={label} dot={dot} note={entry.author ? `${date}, ${getDoctorLabel(entry.author, currentUser, nameOf)}` : date}
        isWritten={Boolean(entry.title) && kind !== 'ordonnance'}
        title={kind === 'ordonnance' ? t('patient.kind.ordonnance') : entry.title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}
      >
        <span className="flex shrink-0 gap-1.5">
          <Button variant="secondary" size="icon" aria-label="Plus récent" disabled={!steps.onNewer} onClick={steps.onNewer}><ChevronUp /></Button>
          <Button variant="secondary" size="icon" aria-label="Plus ancien" disabled={!steps.onOlder} onClick={steps.onOlder}><ChevronDown /></Button>
        </span>
      </DetailHeader>
      {kind === 'consultation' && <ConsultationDetail consultation={record} patientId={patient.id} currentUser={currentUser} onResume={resume} />}
      {kind === 'labo' && <LabReport report={record} series={series} currentUser={currentUser} canEdit={canEdit} onEdit={onEditLab} />}
      {kind === 'ordonnance' && <Prescription prescription={record} patient={patient} />}
      {kind === 'document' && <Document document={record} patient={patient} title={entry.title} />}
    </article>
  );
}
