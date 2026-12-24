import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const EVERY = 5 * 60_000;

/** État officiel des services, relu toutes les cinq minutes tant qu'une page qui s'en sert est ouverte. */
export const useServiceStatus = () => useQuery({
  queryKey: ['serviceStatus'],
  queryFn: async () => (await base44.functions.invoke('serviceStatus', {})).data,
  staleTime: EVERY,
  refetchInterval: EVERY,
  refetchOnWindowFocus: true,
  refetchOnReconnect: 'always',
  retry: 1,
});
