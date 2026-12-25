import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { patientStatus } from './tarifs';

/**
 * Statut BIM et DMG connus pour ce patient.
 *
 * @returns {{ status: object, insured?: object, isReady: boolean }}  `insured` : dernière fiche Assurabilite ; prêt aussi quand la lecture échoue : le
 *   statut est alors inconnu, et l'écran le dit
 */
export function usePatientStatus(patient, { doctorInami, date } = {}) {
  const { user } = useAuth();
  const { data, isPending, isError } = useQuery({
    queryKey: ['billingRights', patient?.id],
    queryFn: async () => {
      // Ces fiches sont fermées au secrétariat : le serveur ne lui en donne que ce qui décide du prix.
      if (isSecretariat(user)) return callSecretariat('patient_status', { patient_id: patient.id });
      const [[insured], dmgs] = await Promise.all([
        base44.entities.Assurabilite.filter({ patient_id: patient.id }, '-last_checked_at', 1),
        base44.entities.DMG.filter({ patient_id: patient.id }),
      ]);
      return { insured, dmgs };
    },
    enabled: !!patient?.id && !!user,
  });
  const status = useMemo(() => patientStatus({ ...data, patient: { ...patient, ...data?.noted }, doctorInami, date }), [data, patient, doctorInami, date]);
  return { status, insured: data?.insured, isReady: !patient?.id || !isPending || isError };
}

/**
 * Retient dans la fiche ce que le médecin vient de cocher : il ne le refait pas à la
 * prochaine attestation.
 *
 * @returns {(changes: { preferential?: boolean, hasDmg?: boolean, hasGpDmg?: boolean }) => Promise<void>}
 */
export function useRememberStatus(patient) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return async ({ preferential, hasDmg, hasGpDmg }) => {
    const noted = {
      ...(preferential !== undefined && { bim: preferential, bim_note_le: format(new Date(), 'yyyy-MM-dd') }),
      ...(hasDmg !== undefined && { dmg_au_cabinet: hasDmg }),
      ...(hasGpDmg !== undefined && { dmg_generaliste: hasGpDmg }),
    };
    if (!patient?.id || Object.keys(noted).length === 0) return;
    try {
      if (isSecretariat(user)) await callSecretariat('note_status', { patient_id: patient.id, ...noted });
      else await base44.entities.Patient.update(patient.id, noted);
      queryClient.setQueryData(['billingRights', patient.id], (known) => ({ ...known, noted: { ...known?.noted, ...noted } }));
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
    } catch {
      toast.error("Ce choix n'a pas été retenu dans la fiche du patient", { description: 'Il compte quand même pour cette attestation.' });
    }
  };
}
