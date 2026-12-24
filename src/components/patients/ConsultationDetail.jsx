import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { isToday } from 'date-fns';
import { ArrowLeft, FileText, Paperclip, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { createPageUrl } from '@/utils';
import { isSpecialist } from '../../data/specialites';
import { reportPage } from '../letters/reportLink';
import { openPatientFile, fileOf } from '../documents/fileAddress';
import { vitalLines } from '../measures/vitalLines';
import { formatDate, toDate } from '../prescriptions/drugSafety';
import { usePractice } from '../cabinet/usePractice';
import { getDoctorLabel } from '../prescriptions/prescriptionService';
import { atTime } from '@/i18n/dateLocale';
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
 * Une consultation passée, en entier : qui, quand, constantes et fichiers compris.
 *
 * @param {(consultation: object) => void} [onResume]  absent si l'utilisateur ne peut pas consulter
 */
export default function ConsultationDetail({ consultation, patientId, currentUser, onBack, onResume }) {
  const { nameOf } = usePractice();
  const { data: vitals = [], isError } = useQuery({
    queryKey: ['vitalSigns', patientId, 'consultation', consultation.id],
    queryFn: () => base44.entities.VitalSigns.filter({ consultation_id: consultation.id }, '-measured_at', 5),
  });
  const files = consultation.fichiers_joints || [];
  const canReport = isSpecialist(currentUser) && consultation.medecin_email === currentUser.email && consultation.statut !== 'Brouillon' && !consultation.isOffline;

  return (
    <Card>
      <CardContent className="space-y-5 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={onBack}><ArrowLeft /> Retour</Button>
          <div className="min-w-0 flex-1 basis-60">
            <h3 translate={consultation.motif ? 'no' : undefined} className="text-xl font-bold">{consultation.motif || 'Consultation'}</h3>
            <p className="text-muted-foreground">
              {formatDate(consultation.date_consultation, atTime('d MMMM yyyy'), 'Date inconnue')}, {getDoctorLabel(consultation.medecin_email, currentUser, nameOf)}
              {consultation.statut === 'Brouillon' && ', brouillon à compléter'}
            </p>
          </div>
          {canReport && <Button asChild variant="outline"><Link to={createPageUrl(reportPage(patientId, consultation.id))}><FileText /> Écrire au médecin traitant</Link></Button>}
          {onResume && canResume(consultation, currentUser) && (
            <Button onClick={() => onResume(consultation)}>
              <Pencil /> {consultation.statut === 'Brouillon' ? 'Reprendre' : 'Compléter'}
            </Button>
          )}
        </div>
        <Field title="Anamnèse">{consultation.anamnese}</Field>
        {isError && <p className="text-orange-900">Les constantes n&apos;ont pas pu être lues.</p>}
        {vitals.map((vital) => (
          <Field key={vital.id} title="Constantes">
            {vitalLines(vital).map(([label, value]) => `${tr(label)}${COLON}${value}`).join('\n')}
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
      </CardContent>
    </Card>
  );
}
