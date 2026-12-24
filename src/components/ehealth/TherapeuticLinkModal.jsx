import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordAudit } from '@/lib/auditLog';
import { isSpecialist } from '../../data/specialites';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { handleError } from '../utils/ErrorHandler';
import { normaliserInami } from './ehealthBoxUtils';

/**
 * Durée du lien : un an pour le généraliste qui gère le DMG, quinze mois pour tout autre médecin.
 * https://www.ehealth.fgov.be/fr/page/clarification-sur-le-fonctionnement-des-relations-therapeutiques
 */
const monthsFor = (doctor, patient) => (patient?.dmg_au_cabinet && !isSpecialist(doctor) ? 12 : 15);

/** Le médecin note qu'il soigne ce patient. Rien n'est transmis à eHealth. */
export default function TherapeuticLinkModal({ patient, isOpen, onClose, onSuccess }) {
  const queryClient = useQueryClient();
  const [number, setNumber] = useState('');
  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });

  const known = currentUser?.numero_inami || '';
  useEffect(() => {
    if (isOpen) setNumber(known);
  }, [isOpen, known]);

  const months = monthsFor(currentUser, patient);
  const link = useMutation({
    mutationFn: async () => {
      const expires = addMonths(new Date(), months);
      await base44.entities.Patient.update(patient.id, {
        therapeutic_link: {
          active: true,
          medecin_email: currentUser.email,
          medecin_nihii: normaliserInami(number),
          created_at: new Date().toISOString(),
          expires_at: expires.toISOString(),
          method: 'manual',
        },
      });
      await recordAudit({
        user_email: currentUser.email,
        action: 'CREATE_THERAPEUTIC_LINK',
        target_entity: 'Patient',
        target_id: patient.id,
        details: `Lien thérapeutique encodé à la main, valable jusqu'au ${format(expires, 'dd/MM/yyyy')}`,
        timestamp: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['patientHubStatus', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['allPatients'] });
      toast.success(`Lien thérapeutique noté dans le dossier pour ${months} mois`);
      onClose();
      // Après la fermeture, pour que le parent relise la fiche.
      setTimeout(() => onSuccess?.(), 100);
    },
    onError: (error) => handleError(error, "Le lien thérapeutique n'a pas été créé"),
  });
  const submit = (event) => {
    event.preventDefault();
    if (!normaliserInami(number)) toast.error('Le numéro INAMI compte 11 chiffres.');
    else link.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Lien thérapeutique</DialogTitle>
            <DialogDescription>
              Il dit que vous soignez {getPatientDisplayName(patient) || 'ce patient'}. Il vaut {months} mois.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="lien-inami">Votre numéro INAMI</Label>
            <Input id="lien-inami" className="tabular" inputMode="numeric" autoComplete="off" placeholder="1-23456-78-901" value={number} onChange={(e) => setNumber(e.target.value)} />
          </div>
          <p className="text-sm text-muted-foreground">
            Il est noté dans le dossier. Rien n&apos;est encore transmis à eHealth : cette liaison est simulée.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={link.isPending || !currentUser}>{link.isPending ? 'Enregistrement…' : 'Je soigne ce patient'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
