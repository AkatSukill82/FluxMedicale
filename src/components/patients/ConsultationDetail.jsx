import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, isToday } from 'date-fns';
import { FileText, MessageSquareText, Paperclip, Pencil, PenLine, Pill, Stethoscope, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { isSpecialist } from '../../data/specialites';
import { reportPage } from '../letters/reportLink';
import { openPatientFile, fileOf } from '../documents/fileAddress';
import { withoutLegends } from '../drawings/drawing';
import DrawingView from '../drawings/DrawingView';
import { toDate } from '../prescriptions/drugSafety';
import { ageText } from '../pregnancy/pregnancy';
import { useAgeOn } from '../pregnancy/PregnancySection';
import NoteText from './record/NoteText';
import { readDiagnosis } from './record/readNote';
import VisitMeasures from './record/VisitMeasures';

/** Une partie de la consultation : son dessin, son titre et son texte mis en forme. */
function Part({ icon: Icon, tile, title, children }) {
  return (
    <section className="min-w-0 rounded-xl bg-card p-4 xl:p-5">
      <h3 className="mb-3 flex items-center gap-2.5 font-semibold"><span aria-hidden="true" className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', tile)}><Icon className="h-4 w-4" /></span>{title}</h3>
      {children}
    </section>
  );
}

/** La conclusion d'abord : ce qu'un médecin cherche en rouvrant une visite. */
function Diagnosis({ text: written }) {
  const { text, codes } = readDiagnosis(written);
  const [first, ...others] = text.split('\n');
  return (
    <section className="flex items-start gap-3.5 rounded-xl bg-gradient-to-r from-purple-200 to-purple-100 p-4 xl:p-5">
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-card text-purple-700"><Target className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium text-purple-800">Diagnostic</h3>
        {first && <p translate="no" className={cn('break-words font-semibold', first.length <= 90 && 'text-xl')}>{first}</p>}
        {others.length > 0 && <div className="mt-2"><NoteText text={others.join('\n')} /></div>}
        {codes.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {codes.map(({ code, label, system }) => <li key={`${system}-${code}`} translate="no" className="rounded-full bg-card px-3 py-1 text-sm"><span className="font-semibold">{code}</span> {label} <span className="text-muted-foreground">({system})</span></li>)}
          </ul>
        )}
      </div>
    </section>
  );
}

/** L'auteur reprend un brouillon à tout moment, et complète une consultation terminée le jour même. */
function canResume(consultation, currentUser) {
  if (consultation.isOffline || !currentUser || consultation.medecin_email !== currentUser.email) return false;
  if (consultation.statut === 'Brouillon') return true;
  const date = toDate(consultation.date_consultation);
  return consultation.statut !== 'Verrouillee' && !!date && isToday(date);
}

/**
 * Une consultation passée, en entier, constantes et fichiers compris. Son titre reste au-dessus, dans l'historique.
 *
 * @param {(consultation: object) => void} [onResume]  absent si l'utilisateur ne peut pas consulter
 * @param {object[]} measures  toutes les mesures du patient (usePatientMeasures)
 * @param {(key: string) => void} onOpenMeasure
 */
export default function ConsultationDetail({ consultation, patient, patientId, currentUser, onResume, measures, onOpenMeasure }) {
  const { data: vitals = [], isError, isSuccess } = useQuery({
    queryKey: ['vitalSigns', patientId, 'consultation', consultation.id],
    queryFn: () => base44.entities.VitalSigns.filter({ consultation_id: consultation.id }, '-measured_at', 5),
  });
  const files = consultation.fichiers_joints || [];
  const drawings = consultation.dessins || [];
  // La légende est déjà sous chaque dessin.
  const examination = withoutLegends(consultation.examen_clinique, drawings);
  const visitedOn = toDate(consultation.date_consultation);
  const pregnancyAge = useAgeOn(patient, visitedOn && format(visitedOn, 'yyyy-MM-dd'));
  const canReport = isSpecialist(currentUser) && consultation.medecin_email === currentUser.email && consultation.statut !== 'Brouillon' && !consultation.isOffline;

  const canContinue = Boolean(onResume) && canResume(consultation, currentUser);
  const isEmpty = !consultation.anamnese && !consultation.examen_clinique && !consultation.diagnostic && !consultation.prescriptions && files.length === 0 && drawings.length === 0;

  const story = (consultation.anamnese || examination) && (
    <div className="min-w-0 space-y-3">
      {consultation.anamnese && <Part icon={MessageSquareText} tile="bg-purple-100 text-purple-700" title="Anamnèse"><NoteText text={consultation.anamnese} /></Part>}
      {examination && <Part icon={Stethoscope} tile="bg-sky-100 text-sky-700" title="Examen clinique"><NoteText text={examination} /></Part>}
    </div>
  );
  const plan = (consultation.prescriptions || files.length > 0) && (
    <div className="min-w-0 space-y-3">
      {consultation.prescriptions && <Part icon={Pill} tile="bg-green-100 text-green-700" title="Traitement et suivi"><NoteText text={consultation.prescriptions} /></Part>}
      {files.length > 0 && (
        <Part icon={Paperclip} tile="bg-yellow-100 text-yellow-700" title="Fichiers joints">
          <div className="flex flex-wrap gap-2">
            {files.map((address, index) => (
              <Button
                key={address}
                variant="outline"
                onClick={() => openPatientFile(fileOf(address), { patientId, resourceType: 'Consultation', resourceId: consultation.id })}
              >
                <Paperclip /> Fichier {index + 1}
              </Button>
            ))}
          </div>
        </Part>
      )}
    </div>
  );

  return (
    <div className="space-y-3 [container-type:inline-size]">
      {pregnancyAge && <p className="tabular w-fit rounded-full bg-purple-200 px-3 py-1 text-sm font-medium text-purple-950">{`Grossesse : ${ageText(pregnancyAge)} ce jour-là`}</p>}
      {consultation.diagnostic && <Diagnosis text={consultation.diagnostic} />}
      {isError && <p className="text-orange-900">Les constantes n&apos;ont pas pu être lues.</p>}
      {vitals.map((vital) => <VisitMeasures key={vital.id} vital={vital} rows={measures} onOpenMeasure={onOpenMeasure} />)}
      <div className={cn('grid gap-3 empty:hidden', story && plan && '[@container(min-width:46rem)]:grid-cols-2')}>{story}{plan}</div>
      {drawings.length > 0 && (
        <Part icon={PenLine} tile="bg-orange-100 text-orange-700" title={drawings.length > 1 ? 'Dessins' : 'Dessin'}>
          <div className={cn('grid gap-4', drawings.length > 1 && '[@container(min-width:46rem)]:grid-cols-2')}>
            {drawings.map((drawing) => <DrawingView key={drawing.id} drawing={drawing} />)}
          </div>
        </Part>
      )}
      {isEmpty && isSuccess && vitals.length === 0 && <p className="rounded-xl bg-card p-4 text-muted-foreground">Rien d&apos;autre n&apos;a été noté.</p>}
      {(canReport || canContinue) && (
        <div className="flex flex-wrap gap-2">
          {canContinue && (
            <Button size="sm" onClick={() => onResume(consultation)}>
              <Pencil /> {consultation.statut === 'Brouillon' ? 'Reprendre' : 'Compléter'}
            </Button>
          )}
          {canReport && <Button asChild size="sm" variant="outline"><Link to={createPageUrl(reportPage(patientId, consultation.id))}><FileText /> Écrire au médecin traitant</Link></Button>}
        </div>
      )}
    </div>
  );
}
