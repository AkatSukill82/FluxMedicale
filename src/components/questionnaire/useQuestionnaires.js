import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const MINUTE = 60_000;

export const callQuestionnaire = async (payload) => (await base44.functions.invoke('questionnaire', payload)).data;

/**
 * Où en est le questionnaire du jour de chaque patient : en attente ou rempli, sans les réponses.
 * Rend une table par identifiant de patient.
 */
export function useQuestionnaireStatus(patientIds, { every = MINUTE, enabled = true } = {}) {
  const ids = [...new Set(patientIds)].sort();
  return useQuery({
    queryKey: ['questionnaire-status', ids],
    queryFn: async () => (await callQuestionnaire({ action: 'status', patient_ids: ids })).questionnaires,
    select: (list) => Object.fromEntries(list.map((questionnaire) => [questionnaire.patient_id, questionnaire])),
    enabled: enabled && ids.length > 0,
    refetchInterval: every,
    staleTime: 0,
  });
}

/** Réponses d'un patient, les plus récentes d'abord. Réservées aux médecins par le serveur. */
export const useAnswers = (patientId, options) => useQuery({
  queryKey: ['visit-questionnaires', patientId],
  queryFn: () => base44.entities.VisitQuestionnaire.filter({ patient_id: patientId, status: 'rempli' }, '-submitted_at', 100),
  staleTime: 0,
  ...options,
});
