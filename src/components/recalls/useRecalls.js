import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOfflinePatients } from '../offline/useOfflineData';
import { recordAudit } from '@/lib/auditLog';
import { usePractice } from '../cabinet/usePractice';
import { dueScreenings, dueTasks, dueVaccines, groupByPatient, horizon, isMine, OPEN_TASKS } from './recalls';

const LIMIT = 5000;

/** Patients à rappeler : les siens, ou ceux de tout le cabinet à la demande. */
export function useRecalls({ enabled = true } = {}) {
  const { user, shared, members } = usePractice();
  const hasColleagues = shared && members.filter((m) => m.role !== 'user').length > 1;
  const [showsPractice, setShowsPractice] = useState(false);
  const patientsQuery = useOfflinePatients('-created_date', LIMIT, { enabled });
  const query = useQuery({
    queryKey: ['recalls'],
    enabled,
    queryFn: async () => {
      const [tasks, pending, screenings] = await Promise.all([
        base44.entities.FollowUpTask.filter({ status: { $in: OPEN_TASKS } }, 'due_date', LIMIT),
        base44.entities.Vaccination.filter({ next_dose_date: { $lte: horizon() } }, 'next_dose_date', LIMIT),
        base44.entities.Screening.list('-done_at', LIMIT),
      ]);
      // La dose suivante a peut-être été donnée : relire tous les vaccins de ces patients.
      const ids = [...new Set(pending.map((v) => v.patient_id))];
      const vaccinations = ids.length ? await base44.entities.Vaccination.filter({ patient_id: { $in: ids } }, '-vaccination_date', LIMIT) : [];
      return { tasks, vaccinations, screenings };
    },
  });

  const lists = useMemo(() => {
    if (!query.data || !patientsQuery.data) return { followUps: [], screenings: [] };
    const { tasks, vaccinations, screenings } = query.data;
    const patients = patientsQuery.data;
    const records = Map.groupBy ? Map.groupBy(screenings, (s) => s.patient_id)
      : screenings.reduce((map, s) => map.set(s.patient_id, [...(map.get(s.patient_id) || []), s]), new Map());
    return {
      followUps: groupByPatient([...dueTasks(tasks), ...dueVaccines(vaccinations)], patients),
      screenings: groupByPatient(patients.flatMap((p) => dueScreenings(p, records.get(p.id)).map((item) => ({ ...item, patientId: p.id }))), patients),
    };
  }, [query.data, patientsQuery.data]);

  const visible = useMemo(() => {
    if (!hasColleagues || showsPractice) return lists;
    const mine = (groups) => groups.filter((group) => isMine(group, user, members));
    return { followUps: mine(lists.followUps), screenings: mine(lists.screenings) };
  }, [lists, hasColleagues, showsPractice, user, members]);

  /** Voir les patients des collègues laisse une trace. */
  const showPractice = (next) => {
    setShowsPractice(next);
    if (next) recordAudit({ action: 'RECALLS_PRACTICE_VIEW', target_entity: 'Cabinet', target_id: user.cabinet_id, details: 'Rappels de tout le cabinet affichés' });
  };

  return {
    ...visible,
    hasColleagues, showsPractice, showPractice,
    patients: patientsQuery.data || [],
    isLoading: query.isLoading || patientsQuery.isLoading,
    isError: query.isError || patientsQuery.isError,
    refetch: () => Promise.all([query.refetch(), patientsQuery.refetch()]),
  };
}
