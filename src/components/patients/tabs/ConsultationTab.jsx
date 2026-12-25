import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronRight, Loader2, WifiOff } from 'lucide-react';
import { format } from 'date-fns';
import { useI18n } from '../../i18n/i18nContext';
import ConsultationDetail from '../ConsultationDetail';
import MedicalSummary from '../MedicalSummary';
import PatientTasks from '../PatientTasks';
import QuestionnaireList from '../../questionnaire/QuestionnaireList';
import { usePractice } from '../../cabinet/usePractice';
import { getDoctorLabel } from '../../prescriptions/prescriptionService';
import { useOfflineConsultations } from '../../offline/useOfflineData';
import { base44 } from '@/api/base44Client';
import { dateLocale } from '@/i18n/dateLocale';

const RECENT = 6;

/**
 * Ce qu'on relit avant d'examiner : consultations passées à gauche, antécédents et traitement à droite.
 *
 * @param {object} safetyData  allergies et traitement en cours (usePatientSafetyData)
 * @param {object} currentUser
 * @param {() => void} onOpenHistory  ouvre les antécédents et le traitement pour les modifier
 * @param {() => void} onOpenLab  ouvre le laboratoire
 * @param {(medications: object[]) => void} [onRenew]  renouvelle le traitement de fond
 * @param {(consultation: object) => void} [onResume]  absent si l'utilisateur ne peut pas consulter
 */
export default function ConsultationTab({ patient, safetyData, currentUser, onOpenHistory, onOpenLab, onRenew, onResume }) {
  const { t } = useI18n();
  const { nameOf } = usePractice();
  const [selectedConsultation, setSelectedConsultation] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const { data: consultations = [], isLoading, isError } = useOfflineConsultations(patient?.id);
  const visible = showAll ? consultations : consultations.slice(0, RECENT);

  if (selectedConsultation) {
    return (
      <ConsultationDetail
        consultation={selectedConsultation}
        patientId={patient.id}
        currentUser={currentUser}
        onBack={() => setSelectedConsultation(null)}
        onResume={onResume && (async (consultation) => {
          // La liste peut dater : partir de la version du dossier, complétée peut-être ailleurs.
          const [current] = await base44.entities.Consultation.filter({ id: consultation.id }).catch(() => []);
          setSelectedConsultation(null);
          onResume(current || consultation);
        })}
      />
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_16rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4 md:col-start-2 md:row-start-1">
        <MedicalSummary patientId={patient.id} safetyData={safetyData} onOpen={onOpenHistory} onOpenLab={onOpenLab} onRenew={onRenew} />
      </div>

      <section className="min-w-0 space-y-2.5 md:col-start-1 md:row-start-1">
        <PatientTasks patient={patient} currentUser={currentUser} />
        <h2 className="text-lg font-semibold">Consultations précédentes</h2>
        {isLoading ? (
          <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div>
        ) : isError ? (
          <p className="text-red-600 py-4">Impossible de charger les consultations.</p>
        ) : consultations.length === 0 ? (
          <p className="text-muted-foreground py-4">{t('consultation.none')}</p>
        ) : visible.map(consult => {
          const consultDate = consult.date_consultation ? new Date(consult.date_consultation) : null;
          const isValidDate = consultDate && !isNaN(consultDate.getTime());
          return (
            <Card key={consult.id}>
              <button
                type="button"
                onClick={() => setSelectedConsultation(consult)}
                className="flex w-full items-center gap-3 rounded-[inherit] px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    <span translate="no">{consult.motif || t('consultation.general')}</span>
                    {consult.statut === 'Brouillon' && <Badge variant="outline">Brouillon</Badge>}
                    {consult.isOffline && (
                      <Badge variant="outline" className="text-amber-700 border-amber-300">
                        <WifiOff className="w-4 h-4 mr-1" /> Enregistrée sur cet appareil
                      </Badge>
                    )}
                  </span>
                  {consult.diagnostic && <span translate="no" className="block break-words">{consult.diagnostic}</span>}
                  <span className="block text-sm text-muted-foreground">
                    {isValidDate
                      ? format(consultDate, 'd MMMM yyyy, HH:mm', { locale: dateLocale })
                      : t('consultation.dateUnavailable')}, {getDoctorLabel(consult.medecin_email, currentUser, nameOf)}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            </Card>
          );
        })}
        {!showAll && consultations.length > RECENT && (
          <Button variant="outline" onClick={() => setShowAll(true)}>
            Voir les {consultations.length} consultations
          </Button>
        )}
        <QuestionnaireList patientId={patient.id} />
      </section>

    </div>
  );
}
