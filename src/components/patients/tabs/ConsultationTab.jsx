import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronRight, Loader2, Plus, WifiOff } from 'lucide-react';
import { format } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { useI18n } from '../../i18n/i18nContext';
import CareGoalsPanel from '../../clinical/CareGoalsPanel';
import ConsultationWorkflow from '../../consultation/ConsultationWorkflow';
import ConsultationDetail from '../ConsultationDetail';
import MedicalSummary from '../MedicalSummary';
import PatientTasks from '../PatientTasks';
import GrowthChart from '../GrowthChart';
import TherapeuticGoalsPanel from '../../clinical/TherapeuticGoalsPanel';
import PediatricGrowthCharts from '../../clinical/PediatricGrowthCharts';
import PrescriptionRenewalPanel from '../../prescriptions/PrescriptionRenewalPanel';
import { getDoctorLabel } from '../../prescriptions/prescriptionService';
import { differenceInYears } from 'date-fns';
import { useOfflineConsultations } from '../../offline/useOfflineData';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';

const RECENT = 5;

/**
 * @param {object} safetyData  allergies et traitement en cours (usePatientSafetyData)
 * @param {(tab: string) => void} onOpenTab  ouvre une autre rubrique du dossier
 * @param {boolean} autoStart  ouvre aussitôt une nouvelle consultation (lien de l'agenda)
 */
export default function ConsultationTab({ patient, safetyData, onOpenTab, autoStart = false, onAutoStarted }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const [selectedConsultation, setSelectedConsultation] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [resumed, setResumed] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canCreate = usePermissions(currentUser).hasPermission(PERMISSIONS.CREATE_CONSULTATIONS);

  // Les droits arrivent après le premier affichage : l'ouverture attend de les connaître.
  useEffect(() => {
    if (!autoStart || !canCreate) return;
    setIsFormOpen(true);
    onAutoStarted?.();
  }, [autoStart, canCreate, onAutoStarted]);

  const { data: consultations = [], isLoading, isError } = useOfflineConsultations(patient?.id);
  const visible = showAll ? consultations : consultations.slice(0, RECENT);

  if (selectedConsultation) {
    return (
      <ConsultationDetail
        consultation={selectedConsultation}
        patientId={patient.id}
        currentUser={currentUser}
        onBack={() => setSelectedConsultation(null)}
        onResume={canCreate ? async (consultation) => {
          // La liste peut dater : partir de la version du dossier, complétée peut-être ailleurs.
          const [current] = await base44.entities.Consultation.filter({ id: consultation.id }).catch(() => []);
          setSelectedConsultation(null);
          setResumed(current || consultation);
          setIsFormOpen(true);
        } : undefined}
      />
    );
  }

  return (
    <div className="space-y-6">
      {canCreate && (
        <Button onClick={() => setIsFormOpen(true)} size="lg" className="w-full sm:w-auto">
          <Plus /> {t('consultation.new')}
        </Button>
      )}

      <PatientTasks patientId={patient.id} currentUser={currentUser} />
      <MedicalSummary patientId={patient.id} safetyData={safetyData} onOpen={() => onOpenTab('antecedents')} />

      {/* L'historique d'abord : c'est ce qu'on relit avant d'examiner. */}
      <section className="space-y-3">
        <h3 className="text-xl font-bold">Consultations précédentes</h3>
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
                className="flex w-full items-center gap-3 rounded-[inherit] p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {consult.motif || t('consultation.general')}
                    {consult.statut === 'Brouillon' && <Badge variant="outline">Brouillon</Badge>}
                    {consult.isOffline && (
                      <Badge variant="outline" className="text-amber-700 border-amber-300">
                        <WifiOff className="w-4 h-4 mr-1" /> Enregistrée sur cet appareil
                      </Badge>
                    )}
                  </span>
                  {consult.diagnostic && <span className="block break-words">{consult.diagnostic}</span>}
                  <span className="block text-sm text-muted-foreground">
                    {isValidDate
                      ? format(consultDate, 'd MMMM yyyy, HH:mm', { locale: dateLocale })
                      : t('consultation.dateUnavailable')}, {getDoctorLabel(consult.medecin_email, currentUser)}
                  </span>
                </span>
                <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground" />
              </button>
            </Card>
          );
        })}
        {!showAll && consultations.length > RECENT && (
          <Button variant="outline" onClick={() => setShowAll(true)}>
            Voir les {consultations.length} consultations
          </Button>
        )}
      </section>

      <PrescriptionRenewalPanel patient={patient} />
      <TherapeuticGoalsPanel patient={patient} />
      <CareGoalsPanel patientId={patient.id} />

      {patient.birthDate && differenceInYears(new Date(), new Date(patient.birthDate)) < 18 && (
        <PediatricGrowthCharts patient={patient} />
      )}
      <GrowthChart patient={patient} />

      <ConsultationWorkflow
        patient={patient}
        isOpen={isFormOpen}
        resume={resumed}
        onClose={() => {
          setIsFormOpen(false);
          setResumed(null);
        }}
      />
    </div>
  );
}
