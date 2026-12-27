import { useMemo } from 'react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { plainError } from '@/lib/plainError';
import { readAll } from '@/lib/readAll';
import { usePractice } from '../cabinet/usePractice';
import { FIELDS, indexData, SOURCES } from './criteria';

/** Les fiches utiles à ces analyses, et seulement elles. Gardées deux minutes, ou jusqu'au prochain enregistrement. */
export function useAnalysisData(entities) {
  const names = [...new Set(entities)].sort();
  const results = useQueries({
    queries: names.map((entity) => ({ queryKey: ['analysis', entity], queryFn: () => readAll(SOURCES[entity] || entity, FIELDS[entity]), staleTime: 2 * 60_000 })),
  });
  const isReady = results.every((r) => r.data);
  const version = results.map((r) => r.dataUpdatedAt).join();
  const data = useMemo(() => {
    if (!isReady) return null;
    const records = Object.fromEntries(names.map((entity, i) => [entity, results[i].data]));
    return { records, patients: records.Patient || [], index: indexData(records) };
  }, [isReady, names.join(), version]);
  return {
    data,
    isError: !isReady && results.some((r) => r.isError),
    isRefreshing: isReady && results.some((r) => r.isFetching),
    refetch: () => Promise.all(results.map((r) => r.refetch())),
  };
}

const EMPTY = [];

/** Analyses enregistrées dans le compte. Elles ne contiennent que des critères, jamais de patient. */
export function useMyAnalyses() {
  const queryClient = useQueryClient();
  const { user, shared, members } = usePractice();
  const save = useMutation({
    mutationFn: async (change) => {
      const analyses = change((await base44.auth.me()).mes_analyses || EMPTY);
      await base44.auth.updateMe({ mes_analyses: analyses });
      return analyses;
    },
    onSuccess: (analyses) => {
      queryClient.setQueryData(['currentUser'], (known) => known && { ...known, mes_analyses: analyses });
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
    },
    onError: (error) => toast.error("L'analyse n'a pas été enregistrée", { description: plainError(error) }),
  });
  const doctors = useMemo(() => members.filter((m) => m.role !== 'user').map((m) => m.email), [members]);
  // Tant que la liste des collègues n'est pas lue, on suppose qu'il y en a : pas de « tout le cabinet » par erreur.
  return { user, analyses: user?.mes_analyses || EMPTY, hasColleagues: shared && doctors.length !== 1, doctors: doctors.length ? doctors : undefined, save };
}
