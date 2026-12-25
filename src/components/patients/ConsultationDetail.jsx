import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { isToday } from 'date-fns';
import { FileText, Paperclip, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { isSpecialist } from '../../data/specialites';
import { reportPage } from '../letters/reportLink';
import { openPatientFile, fileOf } from '../documents/fileAddress';
import { vitalLines } from '../measures/vitalLines';
import { toDate } from '../prescriptions/drugSafety';
import { tr } from '@/i18n/translate';
import { COLON } from '@/i18n/language';

function Field({ title, children }) {
  if (!children) return null;
  return (
    <section>
      <h4 className="text-sm font-semibold text-muted-foreground">{title}</h4>
      {/* Ce que le médecin a écrit ne se traduit pas. */}
      <div translate="no" className="whitespace-pre-wrap break-words">{children}</div>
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
 */
export default function ConsultationDetail({ consultation, patientId, currentUser, onResume }) {
  const { data: vitals = [], isError, isSuccess } = useQuery({
    queryKey: ['vitalSigns', patientId, 'consultation', consultation.id],
    queryFn: () => base44.entities.VitalSigns.filter({ consultation_id: consultation.id }, '-measured_at', 5),
  });
  const files = consultation.fichiers_joints || [];
  const canReport = isSpecialist(currentUser) && consultation.medecin_email === currentUser.email && consultation.statut !== 'Brouillon' && !consultation.isOffline;

  const canContinue = Boolean(onResume) && canResume(consultation, currentUser);
  const isEmpty = !consultation.anamnese && !consultation.examen_clinique && !consultation.diagnostic && !consultation.prescriptions && files.length === 0;

  return (
    <div className="space-y-3">
      <Field title="Anamnèse">{consultation.anamnese}</Field>
      {isError && <p className="text-orange-900">Les constantes n&apos;ont pas pu être lues.</p>}
      {vitals.map((vital) => (
        <Field key={vital.id} title="Constantes">
          <span className="flex flex-wrap gap-x-4">
            {vitalLines(vital).map(([label, value]) => <span key={label}>{`${tr(label)}${COLON}${value}`}</span>)}
          </span>
        </Field>
      ))}
      <Field title="Examen clinique">{consultation.examen_clinique}</Field>
      <Field title="Diagnostic">{consultation.diagnostic}</Field>
      <Field title="Traitement et suivi">{consultation.prescriptions}</Field>
      {files.length > 0 && (
        <Field title="Fichiers joints">
          <span className="flex flex-wrap gap-2 pt-1">
            {files.map((address, index) => (
              <Button
                key={address}
                variant="outline"
                onClick={() => openPatientFile(fileOf(address), { patientId, resourceType: 'Consultation', resourceId: consultation.id })}
              >
                <Paperclip /> Fichier {index + 1}
              </Button>
            ))}
          </span>
        </Field>
      )}
      {isEmpty && isSuccess && vitals.length === 0 && <p className="text-muted-foreground">Rien d&apos;autre n&apos;a été noté.</p>}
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
