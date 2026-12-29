import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { atTime } from '@/i18n/dateLocale';
import { usePractice } from '../../cabinet/usePractice';
import { FILE_TYPES, WRITTEN_TYPES } from '../../documents/documentTypes';
import { useI18n } from '../../i18n/i18nContext';
import LabReport from '../../lab/LabReport';
import { CareBody } from '../../nursing/CareText';
import { formatDate } from '../../prescriptions/drugSafety';
import { getDoctorLabel } from '../../prescriptions/prescriptionService';
import ConsultationDetail from '../ConsultationDetail';
import { DetailHeader, Sheet } from './Detail';
import DocumentView, { isAddedFile } from './DocumentView';
import { kindOf } from './entries';
import { LookIcon } from './look';
import PrescriptionView from './PrescriptionView';

const drugsTitle = (drugs = []) => `${drugs.length} médicament${drugs.length > 1 ? 's' : ''}`;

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
 * @param {object[]} visits  consultations du patient
 * @param {(document: object) => void} [onEditDocument]
 * @param {object[]} measures  mesures du patient, pour situer celles de la consultation
 * @param {(key: string) => void} onOpenMeasure
 */
export default function RecordDetail({ entry, patient, series, currentUser, canEdit, onResume, onEditLab, onEditDocument, steps, sameDay, visits, onOpen, measures, onOpenMeasure }) {
  const { t } = useI18n();
  const { nameOf } = usePractice();
  const { kind, record } = entry;
  const isTimed = ['consultation', 'soin'].includes(kind);
  const date = formatDate(isTimed ? record.date_consultation || record.fait_le : entry.day, isTimed ? atTime('d MMMM yyyy') : 'd MMMM yyyy', t('consultation.dateUnavailable'));
  const author = kind === 'soin' ? record.infirmier_nom : entry.author && getDoctorLabel(entry.author, currentUser, nameOf);
  const resume = onResume && (async (consultation) => {
    // La liste peut dater : partir de la version du dossier, complétée peut-être ailleurs.
    const [current] = await base44.entities.Consultation.filter({ id: consultation.id }).catch(() => []);
    onResume(current || consultation);
  });

  return (
    <article className="flex flex-col duration-200 animate-in fade-in slide-in-from-bottom-2 md:min-h-full">
      <DetailHeader
        look={kind} label={kindOf(kind).label} note={!author ? date : kind !== 'consultation' ? `${date}, ${author}` : record.encode_par ? `${date}, ${author}. Créée par ${record.encode_par}` : `${date}, créée par ${author}`}
        type={kind === 'document' && (isAddedFile(record) ? FILE_TYPES[record.document_type] || FILE_TYPES.autre : t(WRITTEN_TYPES[record.type] || WRITTEN_TYPES.REPORT))}
        isWritten={Boolean(entry.title) && kind !== 'ordonnance'}
        title={kind === 'ordonnance' ? drugsTitle(record.medicaments) : entry.title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}
      >
        <span className="flex shrink-0 gap-1.5">
          <Button variant="ghost" size="icon" className="bg-card" aria-label="Plus récent" disabled={!steps.onNewer} onClick={steps.onNewer}><ChevronUp /></Button>
          <Button variant="ghost" size="icon" className="bg-card" aria-label="Plus ancien" disabled={!steps.onOlder} onClick={steps.onOlder}><ChevronDown /></Button>
        </span>
      </DetailHeader>
      {kind === 'consultation' && <ConsultationDetail consultation={record} patient={patient} patientId={patient.id} currentUser={currentUser} onResume={resume} measures={measures} onOpenMeasure={onOpenMeasure} />}
      {kind === 'labo' && <Sheet><LabReport report={record} series={series} currentUser={currentUser} canEdit={canEdit} onEdit={onEditLab} /></Sheet>}
      {kind === 'soin' && <Sheet><CareBody care={record} /></Sheet>}
      {kind === 'ordonnance' && <PrescriptionView prescription={record} patient={patient} />}
      {kind === 'document' && <DocumentView document={record} patient={patient} title={entry.title} visits={visits} currentUser={currentUser} canEdit={canEdit} onEdit={onEditDocument} onOpen={onOpen} />}
      <SameDay entries={sameDay} onOpen={onOpen} />
    </article>
  );
}
