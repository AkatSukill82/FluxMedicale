import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const nameOf = (doctor) => doctor?.full_name || doctor?.email || '';

/**
 * Au nom de qui ce médecin atteste : le sien, ou celui de son maître de stage, qui l'y autorise (Paramètres › Cabinet).
 *
 * @returns {{ doctor?: object, supervisor?: object, isError: boolean, choose: (id: string) => void }}
 *   `doctor` : absent tant que le maître de stage n'est pas lu, pour ne pas proposer un autre nom entre-temps
 */
export function useBilledAs(user) {
  const isTrainee = user?.maitre_stage_lien === 'oui' && !!user.maitre_stage_id;
  const [chosenId, setChosenId] = useState(null);
  const { data: supervisor, isError, isSuccess } = useQuery({
    queryKey: ['supervisor', user?.id, user?.maitre_stage_id],
    queryFn: async () => (await base44.functions.invoke('cabinet', { action: 'supervisor' })).data.supervisor,
    enabled: isTrainee,
    staleTime: 60_000,
  });
  const doctor = !isTrainee || chosenId === user.id || isError || (isSuccess && !supervisor) ? user : supervisor;
  return { doctor, supervisor: (isTrainee && supervisor) || undefined, isError: isTrainee && isError, choose: setChosenId };
}

/** Champs d'une facture faite au nom du maître de stage ; vide pour un médecin qui atteste en son nom. Le serveur les relit à l'envoi. */
export const billedFields = (user, doctor) => (!doctor || doctor.id === user.id ? {} : {
  medecin_id: doctor.id,
  stagiaire_id: user.id, stagiaire_email: user.email, stagiaire_nom: nameOf(user), stagiaire_nihii: user.numero_inami || '',
  maitre_stage_email: doctor.email, maitre_stage_nom: nameOf(doctor), maitre_stage_nihii: doctor.numero_inami || '',
});

/** Le choix, montré au seul médecin assistant. `onChange` reçoit le médecin choisi. */
export function BilledAs({ user, billedAs, disabled = false, onChange }) {
  const { doctor, supervisor, isError, choose } = billedAs;
  if (isError) return <p role="alert" className="rounded-2xl bg-orange-50 px-4 py-3 text-orange-900">Votre maître de stage n&apos;a pas pu être lu : cette attestation serait à votre nom. Rechargez la page.</p>;
  if (!supervisor) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor="attestation-au-nom-de" className="text-base">Au nom de</Label>
      <Select value={doctor.id} disabled={disabled} onValueChange={(id) => { choose(id); onChange?.(id === user.id ? user : supervisor); }}>
        <SelectTrigger id="attestation-au-nom-de" className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={supervisor.id}>{`Dr ${nameOf(supervisor)}, maître de stage`}</SelectItem>
          <SelectItem value={user.id}>{`Dr ${nameOf(user)}, en mon nom`}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
