import React, { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Clock, Plus, WifiOff } from 'lucide-react';
import { format } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { useI18n } from '../../i18n/i18nContext';
import CareGoalsPanel from '../../clinical/CareGoalsPanel';
import ConsultationWorkflow from '../../consultation/ConsultationWorkflow';
import GrowthChart from '../GrowthChart';
import TherapeuticGoalsPanel from '../../clinical/TherapeuticGoalsPanel';
import PediatricGrowthCharts from '../../clinical/PediatricGrowthCharts';
import PrescriptionRenewalPanel from '../../prescriptions/PrescriptionRenewalPanel';
import { differenceInYears } from 'date-fns';
import { useOfflineConsultations } from '../../offline/useOfflineData';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';

export default function ConsultationTab({ patient }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const [selectedConsultation, setSelectedConsultation] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canCreate = usePermissions(currentUser).hasPermission(PERMISSIONS.CREATE_CONSULTATIONS);

  const { data: consultations = [], isLoading, isError } = useOfflineConsultations(patient?.id);

  if (isLoading) {
    return <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div>;
  }
  
  if (selectedConsultation) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('consultation.details')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">{t('consultation.reason')}</p>
            <p className="font-medium">{selectedConsultation.motif || '-'}</p>
          </div>
          {selectedConsultation.anamnese && (
            <div>
              <p className="text-sm text-muted-foreground">{t('consultation.anamnesis')}</p>
              <p className="whitespace-pre-wrap">{selectedConsultation.anamnese}</p>
            </div>
          )}
          {selectedConsultation.examen_clinique && (
            <div>
              <p className="text-sm text-muted-foreground">{t('consultation.clinicalExam')}</p>
              <p className="whitespace-pre-wrap">{selectedConsultation.examen_clinique}</p>
            </div>
          )}
          {selectedConsultation.diagnostic && (
            <div>
              <p className="text-sm text-muted-foreground">{t('consultation.diagnostic')}</p>
              <p className="font-medium whitespace-pre-wrap">{selectedConsultation.diagnostic}</p>
            </div>
          )}
          {selectedConsultation.prescriptions && (
            <div>
              <p className="text-sm text-muted-foreground">{t('consultation.prescriptions')}</p>
              <p className="whitespace-pre-wrap">{selectedConsultation.prescriptions}</p>
            </div>
          )}
          <Button onClick={() => setSelectedConsultation(null)}>{t('patient.back')}</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Bouton Nouvelle Consultation en haut */}
      {canCreate && (
        <div className="flex justify-end">
          <Button onClick={() => setIsFormOpen(true)} size="lg" className="gap-2">
            <Plus className="w-5 h-5" />
            {t('consultation.new')}
          </Button>
        </div>
      )}

      {/* Courbes de croissance et constantes */}
      <GrowthChart patient={patient} />

      {/* Courbes pédiatriques OMS (si enfant) */}
      {patient.birthDate && differenceInYears(new Date(), new Date(patient.birthDate)) < 18 && (
        <PediatricGrowthCharts patient={patient} />
      )}

      {/* Traitements chroniques & Renouvellements */}
      <PrescriptionRenewalPanel patient={patient} />

      {/* Objectifs thérapeutiques */}
      <TherapeuticGoalsPanel patient={patient} />

      {/* Objectifs de soins */}
      <CareGoalsPanel patientId={patient.id} />

      {/* Modal de consultation */}
      <ConsultationWorkflow
        patient={patient}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
      />

      {/* Liste des consultations */}
      {isError ? (
        <p className="text-center text-red-600 py-8">Impossible de charger les consultations.</p>
      ) : consultations.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">{t('consultation.none')}</p>
      ) : (
        <div className="space-y-3">
          {consultations.map(consult => {
            const consultDate = consult.date_consultation ? new Date(consult.date_consultation) : null;
            const isValidDate = consultDate && !isNaN(consultDate.getTime());
            
            return (
              <Card key={consult.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => setSelectedConsultation(consult)}>
                <CardContent className="p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-primary">{consult.motif || t('consultation.general')}</p>
                        {consult.isOffline && (
                          <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">
                            <WifiOff className="w-3 h-3 mr-1" /> Local
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                        <Clock className="w-3 h-3" />
                        <span>
                          {isValidDate 
                            ? format(consultDate, 'd MMMM yyyy, HH:mm', { locale: dateLocale })
                            : t('consultation.dateUnavailable')
                          }
                        </span>
                      </div>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {consult.medecin_email ? `Dr. ${consult.medecin_email.split('@')[0]}` : t('consultation.unknownDoctor')}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}