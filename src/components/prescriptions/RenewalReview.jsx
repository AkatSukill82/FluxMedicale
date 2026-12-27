import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { checkPrescriptionSafety, excludeSameDrugs, formatDate } from './drugSafety';
import { confirmPrescriptionSafety, usePatientSafetyData } from './usePatientSafetyData';
import { getPatientFullName } from './prescriptionService';
import { isMissingPrescription } from './useMedicationRequests';
import PackNotice from '../medications/PackNotice';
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
import { plainError } from '@/lib/plainError';
import { atTime } from '@/i18n/dateLocale';

// Contrôle local des interactions et allergies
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

/**
 * Décision sur une demande de renouvellement : accepter crée l'ordonnance, refuser demande un motif.
 * Une demande déjà acceptée mais sans ordonnance reprend à la création.
 */
export default function RenewalReview({ request, patient, onClose }) {
  const queryClient = useQueryClient();
  const [isCreating, setIsCreating] = useState(() => isMissingPrescription(request));
  const [physicianNotes, setPhysicianNotes] = useState('');
  const medications = request.medications || [];
  const patientName = patient ? getPatientFullName(patient) : 'Patient inconnu';

  const safetyRef = useRef({ safety: null, dataUnavailable: true });
  const handleSafetyReady = useCallback((result) => { safetyRef.current = result; }, []);

  const saveMutation = useMutation({
    mutationFn: (data) => base44.entities.PrescriptionRenewalRequest.update(request.id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['renewal-requests'] }),
    onError: (error) => toast.error("La décision n'a pas été enregistrée", { description: plainError(error) }),
  });

  // Renvoie false si l'enregistrement a échoué (l'erreur est affichée par la mutation)
  const saveDecision = async (decision, extra = {}) => {
    try {
      const currentUser = await base44.auth.me();
      await saveMutation.mutateAsync({
        status: decision,
        physician_decision: {
          decision,
          reviewed_by: currentUser.email,
          reviewed_at: new Date().toISOString(),
          notes: physicianNotes.trim()
        },
        ...extra
      });
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  };

  const handleApprove = async () => {
    if (medications.length === 0 || medications.some(m => !m.nom_produit || !m.posologie_actuelle)) {
      toast.error('Renouvellement impossible : médicament ou posologie manquant dans la demande', {
        description: 'Créez une ordonnance complète depuis le dossier du patient.'
      });
      return;
    }
    const { safety, dataUnavailable } = safetyRef.current;
    if (!await confirmPrescriptionSafety(safety || checkPrescriptionSafety({ prescribed: medications }), { dataUnavailable })) return;
    if (!(await saveDecision('APPROVED'))) return;
    setIsCreating(true);
  };

  const handleDeny = async () => {
    if (!physicianNotes.trim()) {
      toast.error('Indiquez le motif du refus dans les notes');
      return;
    }
    if (!(await saveDecision('DENIED', { denial_reason: physicianNotes.trim() }))) return;
    toast.success('Renouvellement refusé');
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isCreating ? 'Ordonnance renouvelée' : 'Renouveler ce traitement ?'}</DialogTitle>
          <DialogDescription>
            {patientName}{request.requested_at && `, demandé le ${formatDate(request.requested_at, atTime('d MMMM'), '(date inconnue)')}`}
          </DialogDescription>
        </DialogHeader>

        {isCreating ? <AutomatedRenewalWorkflow renewalRequest={request} patient={patient} autoStart={!isMissingPrescription(request)} onClose={onClose} /> : (
          <>
            <ul className="divide-y rounded-2xl border">
              {medications.map((med, index) => (
                <li key={index} className="px-4 py-2.5">
                  <p className="break-words font-semibold">{med.nom_produit || 'Médicament non précisé'}</p>
                  <p className="break-words text-sm text-muted-foreground">
                    {[
                      med.posologie_actuelle || 'Posologie non précisée',
                      med.duree_demandee && `durée demandée : ${med.duree_demandee}`,
                      med.stock_restant && `stock restant : ${med.stock_restant}`,
                    ].filter(Boolean).join(', ')}
                  </p>
                  <PackNotice medication={med} />
                </li>
              ))}
            </ul>

            <RenewalSafetyCheck request={request} patient={patient} onReady={handleSafetyReady} />

            <div>
              <Label htmlFor="renewal-notes">Note (obligatoire pour refuser)</Label>
              <Textarea id="renewal-notes" rows={3} value={physicianNotes} onChange={(e) => setPhysicianNotes(e.target.value)} />
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" className="text-red-700" onClick={handleDeny} disabled={saveMutation.isPending}>Refuser</Button>
              <Button onClick={handleApprove} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <Loader2 className="animate-spin" /> : <Check />} Accepter et créer l&apos;ordonnance
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
