import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { rulesOf } from './trajectories';

/** Trajets de soins notés pour ce patient, le plus récent d'abord. */
export const useTrajectories = (patientId) => useQuery({
  queryKey: ['careTrajectories', patientId],
  queryFn: () => base44.entities.CareTrajectory.filter({ patient_id: patientId }, '-start_date', 50),
  select: (all) => all.filter((trajectory) => !trajectory.deleted_at && rulesOf(trajectory.kind)),
  enabled: !!patientId,
});
