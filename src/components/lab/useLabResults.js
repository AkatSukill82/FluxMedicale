import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildSeries } from './labData';

/** Rapports de laboratoire d'un patient, du plus récent au plus ancien, et évolution par analyse. */
export function useLabResults(patientId) {
  const query = useQuery({
    queryKey: ['labResults', patientId],
    queryFn: () => base44.entities.LabResult.filter({ patient_id: patientId }, '-sample_date', 500),
    enabled: !!patientId,
  });
  const reports = useMemo(() => (query.data || []).filter((r) => r.status !== 'archived'), [query.data]);
  const series = useMemo(() => buildSeries(reports), [reports]);
  return { ...query, reports, series };
}
