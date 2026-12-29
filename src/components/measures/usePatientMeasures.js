import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';
import { measureSeries, rowsOf } from './measureSeries';

/** Tout ce qui a été mesuré chez ce patient, en consultation ou à part : une ligne par mesure. */
export function usePatientMeasures(patientId) {
  const query = useQuery({
    queryKey: ['measures', patientId],
    queryFn: async () => {
      const [vitals, growth] = await Promise.all([
        base44.entities.VitalSigns.filter({ patient_id: patientId }, '-measured_at', WHOLE_RECORD),
        base44.entities.GrowthMeasurement.filter({ patient_id: patientId }, '-date_mesure', WHOLE_RECORD),
      ]);
      return { vitals, growth };
    },
  });
  const { data } = query;
  const rows = useMemo(() => (data ? rowsOf(measureSeries(data.vitals, data.growth)) : []), [data]);
  return { ...query, rows };
}
