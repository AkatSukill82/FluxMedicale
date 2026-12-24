import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  RefreshCw, 
  Clock, 
  AlertTriangle, 
  CheckCircle, 
  Pill, 
  Calendar,

  Loader2,
  Bell,
  FileText
} from 'lucide-react';
import { format, differenceInCalendarDays, addMonths } from 'date-fns';
import { toast } from 'sonner';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import { invalidatePrescriptionQueries, usePatientSafetyData } from './usePatientSafetyData';
import { confirmPrescriptionSafety, excludeSameDrugs, formatDate, toDate } from './drugSafety';
import { NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';

const FREQUENCIES = {
  monthly: { label: 'Mensuel', months: 1 },
  bimonthly: { label: 'Bimestriel', months: 2 },
  quarterly: { label: 'Trimestriel', months: 3 },
  biannual: { label: 'Semestriel', months: 6 },
  annual: { label: 'Annuel', months: 12 }
};

const daysUntilRenewal = (prescription) => {
  const date = toDate(prescription.next_renewal_date);
  return date ? differenceInCalendarDays(date, new Date()) : null;
};

export default function PrescriptionRenewalPanel({ patient }) {
  const queryClient = useQueryClient();
  const [renewingId, setRenewingId] = useState(null);

  const { data: prescriptions = [], isLoading, isPending, refetch } = useQuery({
    queryKey: ['patientPrescriptions', patient.id],
    queryFn: () => base44.entities.Prescription.filter(
      { patient_id: patient.id },
      '-date_prescription'
    )
  });

  // Filtrer les prescriptions récurrentes actives
  const recurringPrescriptions = prescriptions.filter(p => 
    p.is_recurring && 
    p.tracking_status === 'ACTIVE' &&
    p.statut_recip_e !== 'Annulé' &&
    !p.archived
  );

  const { allergies, currentMeds, checkSafety, dataUnavailable, isError: isSafetyError, isLoading: isSafetyLoading } =
    usePatientSafetyData(patient);

  // Prescriptions à renouveler dans les 14 jours, ou dont l'échéance est dépassée
  const needsRenewal = recurringPrescriptions
    .filter(p => {
      const days = daysUntilRenewal(p);
      return days !== null && days <= 14;
    })
    .sort((a, b) => daysUntilRenewal(a) - daysUntilRenewal(b));

  // Prescriptions en retard
  const overdueRenewals = needsRenewal.filter(p => daysUntilRenewal(p) < 0);

  const renewMutation = useMutation({
    mutationFn: async (prescription) => {
      const currentUser = await base44.auth.me();
      const months = FREQUENCIES[prescription.recurring_frequency]?.months || 1;
      const rootId = prescription.parent_prescription_id || prescription.id;
      const renewalCount = (prescription.renewal_count || 0) + 1;

      // Un essai précédent a pu créer la suivante sans clôturer celle-ci : ne pas en créer une deuxième
      const existing = (await base44.entities.Prescription.filter({ parent_prescription_id: rootId }))
        .find(p => (p.renewal_count || 0) === renewalCount && p.statut_recip_e !== 'Annulé');

      // Créer une nouvelle prescription basée sur l'ancienne
      const newPrescription = existing || await savePrescription({
        patient,
        currentUser,
        medicaments: prescription.medicaments || [],
        is_recurring: true,
        recurring_frequency: prescription.recurring_frequency,
        chronic_condition: prescription.chronic_condition,
        parent_prescription_id: rootId,
        renewal_count: renewalCount,
        max_renewals: prescription.max_renewals,
        next_renewal_date: format(addMonths(new Date(), months), 'yyyy-MM-dd'),
        recurring_end_date: prescription.recurring_end_date
      });

      // Clôturer l'ancienne prescription
      await base44.entities.Prescription.update(prescription.id, { tracking_status: 'COMPLETED' });

      return newPrescription;
    },
    onSuccess: () => {
      toast.success('Ordonnance renouvelée', { description: NOT_SENT_MESSAGE });
    },
    onError: (error) => {
      toast.error("Le renouvellement n'a pas abouti", {
        description: error?.response?.data?.error || error?.message
      });
    },
    onSettled: () => {
      invalidatePrescriptionQueries(queryClient);
      setRenewingId(null);
    }
  });

  const handleRenew = (prescription) => {
    if (renewMutation.isPending) return;
    // Vérifier si max renewals atteint
    if (prescription.max_renewals && (prescription.renewal_count || 0) >= prescription.max_renewals) {
      toast.error('Nombre maximum de renouvellements atteint');
      return;
    }
    const endDate = toDate(prescription.recurring_end_date);
    if (endDate && differenceInCalendarDays(endDate, new Date()) < 0) {
      toast.error('La période de renouvellement est terminée', {
        description: 'Réévaluez le traitement et créez une nouvelle ordonnance.'
      });
      return;
    }
    const days = daysUntilRenewal(prescription);
    if (days !== null && days > 14
      && !window.confirm(`Le prochain renouvellement est prévu dans ${days} jours. Renouveler dès maintenant ?`)) return;
    const safety = checkSafety(prescription.medicaments || [], prescription.id);
    if (!confirmPrescriptionSafety(safety, { dataUnavailable })) return;
    setRenewingId(prescription.id);
    renewMutation.mutate(prescription);
  };

  const getRenewalStatus = (prescription) => {
    const nextDate = toDate(prescription.next_renewal_date);
    if (!nextDate) return null;
    const daysUntil = daysUntilRenewal(prescription);

    if (daysUntil < 0) {
      return { status: 'overdue', label: `En retard de ${Math.abs(daysUntil)} jour${daysUntil < -1 ? 's' : ''}`, color: 'bg-red-100 text-red-800' };
    } else if (daysUntil === 0) {
      return { status: 'urgent', label: "Aujourd'hui", color: 'bg-orange-100 text-orange-800' };
    } else if (daysUntil <= 7) {
      return { status: 'urgent', label: `Dans ${daysUntil} jours`, color: 'bg-orange-100 text-orange-800' };
    } else if (daysUntil <= 14) {
      return { status: 'soon', label: `Dans ${daysUntil} jours`, color: 'bg-yellow-100 text-yellow-800' };
    }
    return { status: 'ok', label: format(nextDate, 'dd/MM/yyyy'), color: 'bg-green-100 text-green-800' };
  };

  // Collecter tous les médicaments des prescriptions actives pour vérifier les interactions
  const allActiveMedications = recurringPrescriptions.flatMap(p => p.medicaments || []);

  const completedPrescriptions = prescriptions.filter(p => p.tracking_status === 'COMPLETED' || p.archived).slice(0, 10);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-5 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  // En erreur, ou en pause sans connexion : dans les deux cas, rien n'a été lu.
  if (isPending) {
    return (
      <Card>
        <CardContent className="p-5 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 mx-auto text-red-500" />
          <p>Les ordonnances du patient n'ont pas pu être chargées.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-purple-600" />
            Traitements chroniques & Renouvellements
          </CardTitle>
          <div className="flex gap-2">
            {needsRenewal.length > 0 && (
              <Badge className="bg-orange-100 text-orange-800 gap-1">
                <Bell className="w-3 h-3" />
                {needsRenewal.length} à renouveler
              </Badge>
            )}
            {overdueRenewals.length > 0 && (
              <Badge className="bg-red-100 text-red-800 gap-1">
                <AlertTriangle className="w-3 h-3" />
                {overdueRenewals.length} en retard
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Alertes interactions pour tous les médicaments chroniques */}
        {allActiveMedications.length > 0 && (
          <RealTimeInteractionAlert
            prescribedDrugs={allActiveMedications}
            patientCurrentMeds={excludeSameDrugs(currentMeds, allActiveMedications)}
            patientAllergies={allergies}
            isLoading={isSafetyLoading}
            isError={isSafetyError}
          />
        )}

        <Tabs defaultValue="to-renew">
          <TabsList>
            <TabsTrigger value="to-renew" className="gap-1">
              <Clock className="w-3 h-3" />
              À renouveler ({needsRenewal.length})
            </TabsTrigger>
            <TabsTrigger value="active" className="gap-1">
              <CheckCircle className="w-3 h-3" />
              Actifs ({recurringPrescriptions.length})
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1">
              <FileText className="w-3 h-3" />
              Historique
            </TabsTrigger>
          </TabsList>

          <TabsContent value="to-renew" className="space-y-3 mt-4">
            {needsRenewal.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-500" />
                <p>Aucun renouvellement à prévoir dans les 14 prochains jours</p>
              </div>
            ) : (
              needsRenewal.map(prescription => {
                const status = getRenewalStatus(prescription);
                return (
                  <Card key={prescription.id} className={`border-l-4 ${status?.status === 'overdue' ? 'border-l-red-500' : 'border-l-orange-500'}`}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge className={status?.color}>
                              {status?.label}
                            </Badge>
                            {prescription.chronic_condition && (
                              <Badge variant="outline">{prescription.chronic_condition}</Badge>
                            )}
                          </div>
                          <div className="space-y-1">
                            {prescription.medicaments?.map((med, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-sm">
                                <Pill className="w-3 h-3 text-blue-600" />
                                <span className="font-medium">{med.nom_produit}</span>
                                <span className="text-muted-foreground">- {med.posologie}</span>
                              </div>
                            ))}
                          </div>
                          <div className="text-xs text-muted-foreground mt-2">
                            Renouvellement {prescription.renewal_count || 0}/{prescription.max_renewals || '∞'}
                          </div>
                        </div>
                        <Button 
                          size="sm"
                          onClick={() => handleRenew(prescription)}
                          disabled={renewMutation.isPending}
                          className="gap-1"
                        >
                          {renewingId === prescription.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4" />
                          )}
                          Renouveler
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="active" className="space-y-3 mt-4">
            {recurringPrescriptions.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Pill className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Aucun traitement chronique actif</p>
              </div>
            ) : (
              recurringPrescriptions.map(prescription => {
                const status = getRenewalStatus(prescription);
                return (
                  <Card key={prescription.id}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                            <Badge variant="outline" className="bg-purple-50 gap-1">
                              <RefreshCw className="w-3 h-3" />
                              {FREQUENCIES[prescription.recurring_frequency]?.label || 'Récurrente'}
                            </Badge>
                            {prescription.chronic_condition && (
                              <Badge variant="secondary">{prescription.chronic_condition}</Badge>
                            )}
                            {status && (
                              <Badge className={status.color}>
                                <Calendar className="w-3 h-3 mr-1" />
                                {status.label}
                              </Badge>
                            )}
                          </div>
                          <div className="space-y-1">
                            {prescription.medicaments?.map((med, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-sm">
                                <Pill className="w-3 h-3 text-blue-600" />
                                <span className="font-medium">{med.nom_produit}</span>
                                <span className="text-muted-foreground">- {med.posologie}</span>
                              </div>
                            ))}
                          </div>
                          <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2">
                            <span>Depuis: {formatDate(prescription.date_prescription, 'dd/MM/yyyy', 'date inconnue')}</span>
                            <span>Renouvellements: {prescription.renewal_count || 0}/{prescription.max_renewals || '∞'}</span>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2">
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => handleRenew(prescription)}
                            disabled={renewMutation.isPending}
                            className="gap-1"
                          >
                            {renewingId === prescription.id
                              ? <Loader2 className="w-3 h-3 animate-spin" />
                              : <RefreshCw className="w-3 h-3" />}
                            Renouveler
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-3 mt-4">
            {completedPrescriptions.length === 0 && (
              <p className="text-center py-8 text-muted-foreground">Aucune ordonnance terminée</p>
            )}
            {completedPrescriptions.map(prescription => (
              <Card key={prescription.id} className="opacity-75">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">
                        {prescription.medicaments?.map(m => m.nom_produit).join(', ')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatDate(prescription.date_prescription, 'dd/MM/yyyy', 'Date inconnue')}
                        {prescription.chronic_condition && ` • ${prescription.chronic_condition}`}
                      </div>
                    </div>
                    <Badge variant="outline">Terminée</Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}