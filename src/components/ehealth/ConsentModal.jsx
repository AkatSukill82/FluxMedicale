import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { setConsent } from '../gdpr/patientConsents';
import { handleError } from '../utils/ErrorHandler';
import { getPatientDisplayName } from '../agenda/agendaUtils';

/** Accord du patient pour le partage de son dossier par les réseaux de santé. */
export default function ConsentModal({ patient, isOpen, onClose, onSuccess }) {
  const queryClient = useQueryClient();
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (isOpen) setAgreed(false);
  }, [isOpen]);

  const save = useMutation({
    mutationFn: () => setConsent({ patient, key: 'hub_access_consent', granted: true }),
    onSuccess: (logged) => {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patientHubStatus', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['allPatients'] });
      toast.success('Accord enregistré dans le dossier');
      if (!logged) toast.warning("Ce choix n'a pas pu être inscrit au journal");
      onClose();
      // Appeler onSuccess après la fermeture pour que le parent puisse refetch
      setTimeout(() => onSuccess?.(), 100);
    },
    onError: (error) => handleError(error, "L'accord n'a pas été enregistré")
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-green-600" />
            Partage par les réseaux de santé
          </DialogTitle>
          <DialogDescription>
            Demandez son accord à {getPatientDisplayName(patient) || 'ce patient'}. Un refus ne change rien à ses soins.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Label htmlFor="hub-access" className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl bg-muted p-4 leading-snug">
            <Checkbox id="hub-access" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
            Le patient accepte que son dossier soit échangé avec ses autres soignants par les réseaux de santé
            (RSW, Vitalink, CoZo, Abrumet).
          </Label>
          <p className="text-sm text-muted-foreground">
            L'accord reste dans le dossier de FluxMed : il n'est pas transmis à la plateforme eHealth. Il se retire à
            tout moment dans la fiche administrative du patient, partie Consentements.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => save.mutate()} disabled={!agreed || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />}
            Enregistrer l'accord
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
