import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';

/**
 * Vaccinations encodées dans FluxMed pour ce patient.
 *
 * Vaccinnet+ et e-vax ne sont pas connectés (voir integrationStatus.vaccinnet) :
 * aucune vaccination n'est inventée, seules les données locales sont lues.
 */
export const useVaccinations = (patientId) => useQuery({
  queryKey: ['vaccinations', patientId],
  queryFn: () => base44.entities.Vaccination.filter({ patient_id: patientId }, '-vaccination_date', WHOLE_RECORD),
  select: (all) => all.filter((vaccination) => !vaccination.deleted_at),
  enabled: !!patientId
});
