import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Pill,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Brain,
  Eye,
  Loader2,
  FileText
} from 'lucide-react';
import { toast } from 'sonner';
import { checkPrescriptionSafety, confirmPrescriptionSafety, excludeSameDrugs, formatDate } from './drugSafety';
import { usePatientSafetyData } from './usePatientSafetyData';
import { getPatientFullName } from './prescriptionService';
import { useCanPrescribe } from './useCanPrescribe';
import { isMissingPrescription, isRenewalPending, renewalsQuery } from './useMedicationRequests';
import RealTimeInteractionAlert from './RealTimeInteractionAlert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import AutomatedRenewalWorkflow from '@/components/prescriptions/AutomatedRenewalWorkflow';

const PRIORITY_ORDER = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
const PRIORITY_BADGES = {
  URGENT: { label: 'Urgent', color: 'border-transparent bg-red-600 text-white' },
  HIGH: { label: 'Priorité haute', color: 'border-transparent bg-red-100 text-red-800' },
  LOW: { label: 'Priorité basse', color: 'border-transparent bg-white text-slate-700' }
};
const RISK_LABELS = { CRITICAL: 'critique', HIGH: 'élevé', MEDIUM: 'moyen', LOW: 'faible' };
const RECOMMENDATION_LABELS = {
  AUTO_APPROVE: 'Approbation possible',
  PHYSICIAN_REVIEW: 'À examiner par le médecin',
  REQUIRE_CONSULTATION: 'Consultation nécessaire',
  DENY: 'Refus conseillé'
};

// Contrôle local des interactions et allergies, indépendant de l'analyse IA
function RenewalSafetyCheck({ request, patient, onReady }) {
  const prescribed = useMemo(() => request.medications || [], [request]);
  const { allergies, currentMeds, isError, isLoading, dataUnavailable } =
    usePatientSafetyData(patient || { id: request.patient_id });
  // Le médicament à renouveler figure dans le traitement en cours : ce n'est pas un doublon
  const otherMeds = useMemo(() => excludeSameDrugs(currentMeds, prescribed), [currentMeds, prescribed]);
  const safety = useMemo(
    () => checkPrescriptionSafety({ prescribed, current: otherMeds, allergies }),
    [prescribed, otherMeds, allergies]
  );

  useEffect(() => {
    onReady({ safety, dataUnavailable });
  }, [safety, dataUnavailable, onReady]);

  return (
    <RealTimeInteractionAlert
      prescribedDrugs={prescribed}
      patientCurrentMeds={otherMeds}
      patientAllergies={allergies}
      isLoading={isLoading}
      isError={isError}
    />
  );
}

export default function PrescriptionRenewals() {
  const canPrescribe = useCanPrescribe();
  const queryClient = useQueryClient();
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  const [showWorkflowDialog, setShowWorkflowDialog] = useState(false);
  const [physicianNotes, setPhysicianNotes] = useState('');

  const safetyRef = useRef({ safety: null, dataUnavailable: true });
  const handleSafetyReady = useCallback((result) => { safetyRef.current = result; }, []);

  const { data: renewalRequests = [], isLoading, isError, refetch } = useQuery(renewalsQuery);

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.PrescriptionRenewalRequest.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['renewal-requests'] });
    },
    onError: (error) => {
      toast.error("Échec de la mise à jour de la demande: " + error.message);
    }
  });

  const getPatientName = (patientId) => {
    const patient = patients.find(p => p.id === patientId);
    return patient ? getPatientFullName(patient) : 'Patient inconnu';
  };

  const getRiskColor = (risk) => {
    const colors = {
      CRITICAL: 'bg-red-600 text-white',
      HIGH: 'bg-red-100 text-red-800',
      MEDIUM: 'bg-amber-100 text-amber-900',
      LOW: 'bg-green-100 text-green-800'
    };
    // Un risque non évalué ne doit pas s'afficher en vert.
    return colors[risk] || 'bg-slate-100 text-slate-700';
  };

  const handleReview = (request) => {
    safetyRef.current = { safety: null, dataUnavailable: true };
    setSelectedRequest(request);
    setPhysicianNotes('');
    setShowReviewDialog(true);
  };

  // Renvoie false si l'enregistrement a échoué (l'erreur est affichée par la mutation)
  const saveDecision = async (decision, extra = {}) => {
    try {
      const currentUser = await base44.auth.me();
      await approveMutation.mutateAsync({
        id: selectedRequest.id,
        data: {
          status: decision,
          physician_decision: {
            decision,
            reviewed_by: currentUser.email,
            reviewed_at: new Date().toISOString(),
            notes: physicianNotes.trim()
          },
          ...extra
        }
      });
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  const handleApprove = async () => {
    const medications = selectedRequest.medications || [];
    if (medications.length === 0 || medications.some(m => !m.nom_produit || !m.posologie_actuelle)) {
      toast.error('Renouvellement impossible : médicament ou posologie manquant dans la demande', {
        description: 'Créez une ordonnance complète depuis le dossier du patient.'
      });
      return;
    }
    const { safety, dataUnavailable } = safetyRef.current;
    if (!confirmPrescriptionSafety(safety || checkPrescriptionSafety({ prescribed: medications }), { dataUnavailable })) return;
    if (!(await saveDecision('APPROVED'))) return;
    toast.success("Demande approuvée : créez maintenant l'ordonnance");
    setShowReviewDialog(false);
    setShowWorkflowDialog(true);
  };

  const handleDeny = async () => {
    if (!physicianNotes.trim()) {
      toast.error('Indiquez le motif du refus dans les notes');
      return;
    }
    if (!(await saveDecision('DENIED', { denial_reason: physicianNotes.trim() }))) return;
    toast.success('Renouvellement refusé');
    setShowReviewDialog(false);
  };

  // Les plus urgentes d'abord, puis la plus ancienne
  const pendingRequests = renewalRequests.filter(isRenewalPending).sort((a, b) =>
    (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2)
    || String(a.requested_at || '').localeCompare(String(b.requested_at || '')));
  const missingPrescriptions = renewalRequests.filter(isMissingPrescription);
  const processedRequests = renewalRequests
    .filter(r => ['APPROVED', 'DENIED', 'MODIFIED'].includes(r.status) && !isMissingPrescription(r));

  return (
    <div className="space-y-6">
      {isLoading ? (
        <p role="status" className="flex items-center justify-center gap-3 py-12"><Loader2 className="h-6 w-6 animate-spin" /> Chargement…</p>
      ) : isError ? (
        <div role="alert" className="space-y-3 rounded-3xl bg-orange-100 px-6 py-10 text-center">
          <p>Les demandes de renouvellement n&apos;ont pas pu être chargées.</p>
          <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : (
        <>
          {/* Approuvées mais pas terminées : le patient n'a pas encore son ordonnance */}
          {missingPrescriptions.length > 0 && (
            <section className="rounded-3xl bg-red-100 p-5">
              <h2 className="flex items-center gap-3 text-xl font-extrabold text-red-800">
                <AlertTriangle className="h-6 w-6 shrink-0" /> Ordonnances encore à créer
              </h2>
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {missingPrescriptions.map((request) => (
                  <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4">
                    <div className="min-w-0">
                      <p className="break-words text-lg font-bold">{getPatientName(request.patient_id)}</p>
                      <p className="break-words text-sm text-muted-foreground">
                        {(request.medications || []).map((m) => m.nom_produit).filter(Boolean).join(', ') || 'Médicament non précisé'}
                      </p>
                    </div>
                    {canPrescribe && (
                      <Button
                        onClick={() => {
                          setSelectedRequest(request);
                          setShowWorkflowDialog(true);
                        }}
                      >
                        <FileText /> Créer l&apos;ordonnance
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {pendingRequests.length === 0 ? (
            <p className="flex flex-col items-center gap-3 rounded-3xl bg-green-100 px-6 py-12 text-center text-lg font-bold text-green-900">
              <CheckCircle className="h-12 w-12" /> Aucun renouvellement en attente
            </p>
          ) : (
            <ul className="grid items-start gap-4 md:grid-cols-2">
              {pendingRequests.map((request) => {
                const priority = PRIORITY_BADGES[request.priority];
                const ai = request.ai_analysis;
                return (
                  <li key={request.id} className="flex flex-col gap-4 rounded-3xl bg-orange-100 p-4 lg:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="break-words text-xl font-extrabold">{getPatientName(request.patient_id)}</h2>
                        <p className="text-sm text-orange-900">
                          Demandé le {formatDate(request.requested_at, "d MMMM 'à' HH:mm", '(date inconnue)')}
                        </p>
                      </div>
                      {priority && <Badge className={priority.color}>{priority.label}</Badge>}
                    </div>

                    <ul className="space-y-2">
                      {(request.medications || []).map((med, idx) => (
                        <li key={idx} className="flex gap-3 rounded-xl bg-white p-4">
                          <Pill className="h-7 w-7 shrink-0 text-orange-600" />
                          <div className="min-w-0">
                            <p className="break-words text-lg font-extrabold leading-snug">{med.nom_produit || 'Médicament non précisé'}</p>
                            <p className="break-words">{med.posologie_actuelle || 'Posologie non précisée'}</p>
                            {(med.duree_demandee || med.stock_restant) && (
                              <p className="break-words text-sm text-muted-foreground">
                                {[med.duree_demandee && `Durée demandée : ${med.duree_demandee}`, med.stock_restant && `Stock restant : ${med.stock_restant}`].filter(Boolean).join(', ')}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>

                    {ai && (
                      <div className="space-y-3 rounded-xl bg-white/60 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Brain className="h-6 w-6 text-primary" />
                          <span className="font-bold">Avis de l&apos;IA : {RECOMMENDATION_LABELS[ai.ai_recommendation] || 'aucun'}</span>
                          <Badge className={`border-transparent ${getRiskColor(ai.risk_level)}`}>
                            Risque {RISK_LABELS[ai.risk_level] || 'non évalué'}
                          </Badge>
                          {Number.isFinite(ai.confidence_level) && (
                            <span className="text-sm text-muted-foreground">Confiance {Math.round(ai.confidence_level > 1 ? ai.confidence_level : ai.confidence_level * 100)} %</span>
                          )}
                        </div>

                        {ai.red_flags?.length > 0 && (
                          <div className="rounded-lg bg-red-100 p-3 text-red-800">
                            <p className="font-bold">Alertes critiques</p>
                            <ul className="list-inside list-disc text-sm">
                              {ai.red_flags.map((flag, idx) => <li key={idx}>{flag}</li>)}
                            </ul>
                          </div>
                        )}

                        {ai.drug_interactions?.length > 0 && (
                          <div className="space-y-2">
                            <p className="font-bold text-orange-900">Interactions signalées</p>
                            {ai.drug_interactions.map((interaction, idx) => (
                              <div key={idx} className="text-sm">
                                <p className="font-semibold">{(interaction.drugs_involved || []).join(' + ')}</p>
                                <p>{interaction.description}</p>
                                {interaction.recommendation && <p><strong>Conseil :</strong> {interaction.recommendation}</p>}
                              </div>
                            ))}
                          </div>
                        )}

                        {ai.alternatives_suggested?.length > 0 && (
                          <div className="space-y-2">
                            <p className="font-bold">Alternatives proposées</p>
                            {ai.alternatives_suggested.map((alt, idx) => (
                              <p key={idx} className="text-sm"><strong>{alt.medication}</strong>{alt.reason && ` : ${alt.reason}`}</p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <Button
                      size="lg"
                      onClick={() => handleReview(request)}
                      disabled={!canPrescribe}
                      title={canPrescribe ? undefined : 'Réservé aux prescripteurs'}
                      className="w-full"
                    >
                      <Eye /> Examiner et décider
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* Dialog de révision */}
      <Dialog open={showReviewDialog} onOpenChange={setShowReviewDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Révision de la demande de renouvellement</DialogTitle>
            <DialogDescription>
              {selectedRequest && getPatientName(selectedRequest.patient_id)}
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-4 py-4">
              {/* Brouillon d'ordonnance */}
              <div>
                <h4 className="font-semibold mb-2 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  Ordonnance proposée
                </h4>
                <Card>
                  <CardContent className="p-4">
                    {(selectedRequest.medications || []).map((med, idx) => (
                      <div key={idx} className="mb-2 last:mb-0">
                        <p className="font-medium">{med.nom_produit}</p>
                        <p className="text-sm text-muted-foreground">{med.posologie_actuelle || 'Posologie non précisée'}</p>
                        <p className="text-xs text-muted-foreground">Durée: {med.duree_demandee || 'non précisée'}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              <RenewalSafetyCheck
                key={selectedRequest.id}
                request={selectedRequest}
                patient={patients.find(p => p.id === selectedRequest.patient_id)}
                onReady={handleSafetyReady}
              />

              {/* Notes du médecin */}
              <div>
                <label htmlFor="renewal-notes" className="text-sm font-medium mb-2 block">
                  Notes (motif obligatoire en cas de refus)
                </label>
                <Textarea
                  id="renewal-notes"
                  value={physicianNotes}
                  onChange={(e) => setPhysicianNotes(e.target.value)}
                  placeholder="Notes ou motif du refus…"
                  rows={4}
                />
              </div>

              {/* Disclaimer */}
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <p className="text-xs text-amber-800">
                  <strong>Rappel:</strong> Bien que l'IA fournisse une analyse détaillée, la décision finale et la responsabilité médicale vous appartiennent en tant que médecin prescripteur.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowReviewDialog(false)}>
              Annuler
            </Button>
            <Button variant="destructive" onClick={handleDeny} disabled={approveMutation.isPending}>
              <XCircle className="w-4 h-4 mr-2" />
              Refuser
            </Button>
            <Button onClick={handleApprove} disabled={approveMutation.isPending} className="bg-green-600 hover:bg-green-700">
              {approveMutation.isPending
                ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                : <CheckCircle className="w-4 h-4 mr-2" />}
              Approuver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Automated Workflow Dialog */}
      <Dialog open={showWorkflowDialog} onOpenChange={setShowWorkflowDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Créer l'ordonnance renouvelée</DialogTitle>
            <DialogDescription>
              {selectedRequest && getPatientName(selectedRequest.patient_id)}
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <AutomatedRenewalWorkflow
              key={selectedRequest.id}
              renewalRequest={selectedRequest}
              onClose={() => setShowWorkflowDialog(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Historique */}
      {processedRequests.length > 0 && (
        <section className="rounded-3xl bg-secondary p-5">
          <h2 className="text-xl font-extrabold">Déjà traitées</h2>
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {processedRequests.slice(0, 10).map((request) => (
              <li key={request.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words font-bold">{getPatientName(request.patient_id)}</p>
                  <p className="text-sm text-muted-foreground">{formatDate(request.requested_at, 'd MMMM yyyy', 'Date inconnue')}</p>
                </div>
                <Badge className={request.status === 'DENIED' ? 'border-transparent bg-red-100 text-red-800' : 'border-transparent bg-green-100 text-green-800'}>
                  {request.status === 'DENIED' ? 'Refusé' : 'Approuvé'}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
