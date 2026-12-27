import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { OBJECTIONS } from '@/lib/patientChoices';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { callPatientChat } from '../patientChat/usePatientChat';
import { REQUEST_TYPES, today } from './rightsRequests';

/** Demandes dont l'acceptation s'inscrit dans la fiche du patient. */
const changesPatient = (request) => ['LIMITATION', 'OPPOSITION'].includes(request.request_type);

const applyToPatient = async (request, subject, user) => {
  const [patient] = await base44.entities.Patient.filter({ id: request.patient_id });
  if (!patient) throw new Error("Le dossier du patient n'est pas accessible");
  if (request.request_type === 'LIMITATION') {
    await base44.entities.Patient.update(patient.id, { processing_restricted: true });
    return;
  }
  const objections = patient.objections || [];
  // Déjà inscrite si une première tentative a échoué juste après.
  if (objections.some((o) => o.subject === subject)) return;
  await base44.entities.Patient.update(patient.id, {
    objections: [...objections, { subject, date: today(), recorded_by: user.email }],
  });
  // L'opposition bloque déjà la page. Fermée, elle ne rouvrira pas toute seule si l'opposition est retirée un jour.
  if (subject === OBJECTIONS.messages) await callPatientChat({ action: 'close', patient_id: patient.id }).catch((error) => console.error('Messages du patient :', error));
};

/**
 * Réponse à une demande du patient. Rien ne s'enregistre tant que l'identité du
 * demandeur n'est pas vérifiée et la réponse écrite.
 */
export default function AnswerRequestDialog({ request, onClose }) {
  const queryClient = useQueryClient();
  const [identityChecked, setIdentityChecked] = useState(request.identity_checked === true);
  const [answer, setAnswer] = useState(request.answer || '');
  const [subject, setSubject] = useState('');
  const type = REQUEST_TYPES[request.request_type] || { label: request.request_type };
  const needsSubject = request.request_type === 'OPPOSITION';

  const save = useMutation({
    mutationFn: async (status) => {
      const user = await base44.auth.me();
      if (status === 'REPONDUE' && changesPatient(request)) await applyToPatient(request, subject, user);
      await base44.entities.PatientRightsRequest.update(request.id, {
        status,
        identity_checked: true,
        answered_at: today(),
        answer: answer.trim(),
      });
      await recordAudit({
        action: status === 'REPONDUE' ? 'DEMANDE_PATIENT_REPONDUE' : 'DEMANDE_PATIENT_REFUSEE',
        target_entity: 'PatientRightsRequest',
        target_id: request.id,
        patient_id: request.patient_id,
        access_action: 'UPDATE',
        resource_type: 'Demande du patient',
        details: JSON.stringify({ type: request.request_type }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patientRightsRequests'] });
      queryClient.invalidateQueries({ queryKey: ['patient', request.patient_id] });
      toast.success('Réponse enregistrée');
      onClose();
    },
    onError: (error) => {
      console.error('Réponse à une demande du patient :', error);
      toast.error("La réponse n'a pas été enregistrée", {
        description: changesPatient(request)
          ? 'Seul un médecin qui suit ce patient peut inscrire une limitation ou une opposition dans la fiche.'
          : "Seuls l'administrateur et le médecin chargé de la demande peuvent y répondre.",
      });
    },
  });

  const ready = identityChecked && answer.trim() && !save.isPending;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Répondre à la demande</DialogTitle>
          <DialogDescription>{type.label}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {type.hint && <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">{type.hint}</p>}

          <Label htmlFor="identity-checked" className="flex min-h-11 cursor-pointer items-center gap-3">
            <Checkbox
              id="identity-checked"
              checked={identityChecked}
              onCheckedChange={(checked) => setIdentityChecked(checked === true)}
            />
            J'ai vérifié l'identité du demandeur
          </Label>

          {needsSubject && (
            <div className="space-y-2">
              <Label htmlFor="objection-subject">Usage auquel le patient s'oppose</Label>
              <Select value={subject || undefined} onValueChange={setSubject}>
                <SelectTrigger id="objection-subject"><SelectValue placeholder="Choisir l'usage" /></SelectTrigger>
                <SelectContent>
                  {Object.values(OBJECTIONS).map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">FluxMed bloquera cet usage dès que vous acceptez.</p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="request-answer">{type.answerLabel || 'Réponse donnée, ou motif du refus'}</Label>
            <Textarea
              id="request-answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              rows={4}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => save.mutate('REFUSEE')} disabled={!ready}>
            Refuser la demande
          </Button>
          <Button onClick={() => save.mutate('REPONDUE')} disabled={!ready || (needsSubject && !subject)}>
            {save.isPending && <Loader2 className="animate-spin" />}
            Accepter et clôturer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
