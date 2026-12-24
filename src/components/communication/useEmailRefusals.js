import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { emailRefusal } from '@/lib/patientEmail';

/**
 * Pour les listes : donne, patient par patient, la raison pour laquelle un
 * e-mail ne peut pas partir, ou null s'il peut partir. Dans le doute, il ne
 * part pas.
 */
export function useEmailRefusals(enabled = true) {
  const { data, isError } = useQuery({
    queryKey: ['patients', 'email-consents'],
    queryFn: async () => {
      const patients = await base44.entities.Patient.list('-created_date', 5000, 0, ['id', 'telecom', 'gdpr_consent', 'objections', 'processing_restricted']);
      return new Map(patients.map((patient) => [patient.id, emailRefusal(patient)]));
    },
    enabled,
    staleTime: 0,
  });

  return (patientId) => {
    if (isError) return "L'accord du patient n'a pas pu être vérifié.";
    if (!data) return "Vérification de l'accord du patient en cours.";
    return data.has(patientId) ? data.get(patientId) : "La fiche de ce patient n'est pas accessible.";
  };
}
