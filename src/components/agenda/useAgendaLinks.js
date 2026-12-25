import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/** Le serveur ne lit un agenda qu'une fois toutes les cinq minutes, quel que soit le nombre de postes. */
const READ_EVERY = 5 * 60_000;

export const callAgendaLinks = async (payload) => (await base44.functions.invoke('agendaLinks', payload)).data;

/**
 * Agendas externes du cabinet. Tant que l'agenda est ouvert, ceux qui y sont reliés se relisent tout seuls.
 *
 * @returns {{ id: string, sens: 'entrant' | 'sortant', nom: string, medecin_id: string }[]}  jamais leur adresse
 */
export function useAgendaLinks({ enabled = true } = {}) {
  const queryClient = useQueryClient();
  const { data: links = [] } = useQuery({
    queryKey: ['agendaLinks'],
    queryFn: async () => (await callAgendaLinks({ action: 'list' })).links,
    enabled,
  });
  useQuery({
    queryKey: ['agendaReading'],
    queryFn: async () => {
      const { changed } = await callAgendaLinks({ action: 'read' });
      queryClient.invalidateQueries({ queryKey: ['agendaLinks'] });
      if (changed) queryClient.invalidateQueries({ queryKey: ['agendaData'] });
      return changed;
    },
    enabled: enabled && links.some(({ sens }) => sens === 'entrant'),
    refetchInterval: READ_EVERY,
    staleTime: 0,
    retry: false,
  });
  return links;
}
