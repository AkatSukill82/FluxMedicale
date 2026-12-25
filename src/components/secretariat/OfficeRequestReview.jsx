import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pill } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { plainError } from '@/lib/plainError';
import { atTime } from '@/i18n/dateLocale';
import { formatDate } from '../prescriptions/drugSafety';
import QuickPrescription from '../prescriptions/QuickPrescription';
import { getPatientFullName } from '../prescriptions/prescriptionService';
import { callSecretariat } from './secretariat';

/** Demande transmise par le secrétariat : le médecin prescrit ou refuse, et le secrétariat sait quoi répondre au patient. */
export default function OfficeRequestReview({ request, patient, onClose }) {
  const queryClient = useQueryClient();
  const [isPrescribing, setIsPrescribing] = useState(false);
  const [note, setNote] = useState('');
  const answer = useMutation({
    mutationFn: ({ prescription }) => callSecretariat('answer_renewal', { request_id: request.id, accepted: !!prescription, prescription_id: prescription?.id, note }),
    onSuccess: (_, { prescription }) => {
      toast.success('Le secrétariat est prévenu');
      if (!prescription) onClose();
    },
    onError: (error) => toast.error("La réponse n'est pas partie : la demande reste dans la liste", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['renewal-requests'] }),
  });

  if (isPrescribing) return <QuickPrescription patient={patient} onClose={onClose} onCreated={(prescription) => answer.mutate({ prescription })} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{patient ? getPatientFullName(patient) : 'Patient inconnu'}</DialogTitle>
          <DialogDescription>Transmis par {request.requested_by}, le {formatDate(request.requested_at, atTime('d MMMM'), '(date inconnue)')}</DialogDescription>
        </DialogHeader>
        <p className="whitespace-pre-wrap break-words rounded-2xl bg-secondary px-4 py-3 text-lg">{request.medications?.[0]?.nom_produit}</p>
        <div className="space-y-2">
          <Label htmlFor="reponse-secretariat">Mot pour le secrétariat (facultatif, rien de médical)</Label>
          <Textarea id="reponse-secretariat" rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Je dois d'abord le voir : prenez rendez-vous" />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="text-red-700" disabled={answer.isPending} onClick={() => answer.mutate({})}>Ne pas prescrire</Button>
          <Button disabled={!patient || answer.isPending} onClick={() => setIsPrescribing(true)}><Pill /> Prescrire</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
