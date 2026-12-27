import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useOfflinePatients } from '../offline/useOfflineData';
import { recordAudit } from '@/lib/auditLog';
import { readAll } from '@/lib/readAll';
import { isDoctorAccount } from '@/lib/staff';
import { usePractice } from '../cabinet/usePractice';
import { dueBaseVaccines, dueScreenings, dueTasks, dueVaccines, groupByPatient, horizon, isMine, OPEN_TASKS } from './recalls';

const LIMIT = 5000;
const VACCINE_FIELDS = ['id', 'patient_id', 'vaccine_name', 'vaccine_type', 'vaccination_date', 'next_dose_date', 'deleted_at'];
const groupById = (records) => {
  const groups = new Map();
  records.forEach((r) => { if (groups.has(r.patient_id)) groups.get(r.patient_id).push(r); else groups.set(r.patient_id, [r]); });
  return groups;
};

/** Patients à rappeler : les siens, ou ceux de tout le cabinet à la demande. */
export function useRecalls({ enabled = true } = {}) {
  const { user, shared, members } = usePractice();
  // L'infirmière suit les patients de tout le cabinet : « les miens » ne veut rien dire pour elle.
  const hasColleagues = shared && isDoctorAccount(user) && members.filter(isDoctorAccount).length > 1;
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

  /** Tous les vaccins du cabinet : lus seulement quand on ouvre cette liste. */
  const [wantsBase, setWantsBase] = useState(false);
  const baseQuery = useQuery({ queryKey: ['recalls', 'base'], enabled: enabled && wantsBase, queryFn: () => readAll('Vaccination', VACCINE_FIELDS) });
  const base = useMemo(() => {
    if (!baseQuery.data || !patientsQuery.data) return [];
    const records = groupById(baseQuery.data);
    const patients = patientsQuery.data;
    return groupByPatient(patients.flatMap((p) => dueBaseVaccines(p, records.get(p.id)).map((item) => ({ ...item, patientId: p.id }))), patients);
  }, [baseQuery.data, patientsQuery.data]);

  const lists = useMemo(() => {
    if (!query.data || !patientsQuery.data) return { followUps: [], screenings: [] };
    const { tasks, vaccinations, screenings } = query.data;
    const patients = patientsQuery.data;
    const records = groupById(screenings);
    return {
      followUps: groupByPatient([...dueTasks(tasks), ...dueVaccines(vaccinations)], patients),
      screenings: groupByPatient(patients.flatMap((p) => dueScreenings(p, records.get(p.id)).map((item) => ({ ...item, patientId: p.id }))), patients),
    };
  }, [query.data, patientsQuery.data]);

  const visible = useMemo(() => {
    if (!hasColleagues || showsPractice) return { ...lists, base };
    const mine = (groups) => groups.filter((group) => isMine(group, user, members));
    return { followUps: mine(lists.followUps), screenings: mine(lists.screenings), base: mine(base) };
  }, [lists, base, hasColleagues, showsPractice, user, members]);

  /** Voir les patients des collègues laisse une trace. */
  const showPractice = (next) => {
    setShowsPractice(next);
    if (next) recordAudit({ action: 'RECALLS_PRACTICE_VIEW', target_entity: 'Cabinet', target_id: user.cabinet_id, details: 'Rappels de tout le cabinet affichés' });
  };

  return {
    ...visible,
    hasColleagues, showsPractice, showPractice,
    patients: patientsQuery.data || [],
    readBase: () => setWantsBase(true),
    isBaseRead: !!baseQuery.data,
    isBaseError: !baseQuery.data && baseQuery.isError,
    refetchBase: baseQuery.refetch,
    isLoading: query.isLoading || patientsQuery.isLoading,
    isError: query.isError || patientsQuery.isError,
    refetch: () => Promise.all([query.refetch(), patientsQuery.refetch()]),
  };
}
