import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { WHOLE_RECORD } from '@/lib/steadyReads';
import { prepareVisit, SOURCES } from './prepareVisit';

/** Les fiches de ces patients, par entité. Ce qui n'a pas pu être lu manque : l'écran le dit. */
async function readRecords(ids) {
  const read = await Promise.allSettled(SOURCES.map(([entity, , sort]) => base44.entities[entity].filter({ patient_id: ids.length > 1 ? { $in: ids } : ids[0] }, sort, WHOLE_RECORD)));
  if (read.every(({ status }) => status === 'rejected')) throw read[0].reason;
  // Une lecture tronquée cacherait des fiches sans le dire.
  return Object.fromEntries(read.flatMap(({ value }, i) => (value && value.length < WHOLE_RECORD ? [[SOURCES[i][0], value]] : [])));
}

const ofPatient = (records, id) => Object.fromEntries(Object.entries(records).map(([entity, list]) => [entity, list.filter((record) => record.patient_id === id)]));

/** La visite préparée d'un patient. */
export function usePreparedVisit(patient, { enabled = true } = {}) {
  const query = useQuery({ queryKey: ['visit-preparation', patient.id], queryFn: () => readRecords([patient.id]), enabled, staleTime: 0 });
  const visit = useMemo(() => query.data && prepareVisit(patient, query.data), [patient, query.data]);
  return { visit, isLoading: query.isLoading, isError: query.isError, refetch: query.refetch };
}

const OVER = ['Annulé', 'Report', 'Reporté', 'Terminé'];

/** Les patients du jour de ce médecin, dans l'ordre, chacun avec sa visite préparée. */
export function useDayVisits(doctorEmail) {
  const day = format(new Date(), 'yyyy-MM-dd');
  const query = useQuery({
    queryKey: ['visit-preparation', 'day', doctorEmail, day],
    enabled: !!doctorEmail,
    queryFn: async () => {
      const appointments = (await base44.entities.RendezVous.filter({ date: day, medecin_assigne: doctorEmail }, 'heure_debut', 200))
        .filter((rdv) => rdv.patient_id && !OVER.includes(rdv.statut));
      const ids = [...new Set(appointments.map((rdv) => rdv.patient_id))];
      if (!ids.length) return [];
      const [patients, records] = await Promise.all([base44.entities.Patient.filter({ id: { $in: ids } }, '-created_date', ids.length), readRecords(ids)]);
      return appointments.flatMap((appointment) => {
        const patient = patients.find((p) => p.id === appointment.patient_id);
        return patient ? [{ appointment, patient, visit: prepareVisit(patient, ofPatient(records, patient.id)) }] : [];
      });
    },
    refetchInterval: 5 * 60_000,
  });
  return { visits: query.data || [], isError: query.isError };
}
