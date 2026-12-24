import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { familyOf, relatedIds } from './family';

const LIMIT = 200;

/** La famille d'un patient, telle que la personne connectée a le droit de la voir. */
export function useFamily(patient) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['family', patient.id],
    queryFn: async () => {
      const links = await base44.entities.FamilyLink.filter({ $or: [{ patient_id: patient.id }, { related_patient_id: patient.id }] }, 'created_date', LIMIT);
      const ids = relatedIds(patient, links);
      const patients = ids.length ? await base44.entities.Patient.filter({ id: { $in: ids } }, 'created_date', LIMIT) : [];
      return { links, patients };
    },
  });
  const family = useMemo(() => (data ? familyOf(patient, data.links, data.patients) : []), [patient, data]);
  return { family, links: data?.links || [], isLoading, isError, refetch };
}
