import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { createSamBase, isNewerList } from './samBase';

let bundled = null;
/** Dernière liste reçue du serveur : elle n'est pas téléchargée une seconde fois. */
let received = null;

async function loadList() {
  bundled = (await import('../../data/sam/medicaments.json')).default;
  return createSamBase(bundled);
}

/** Liste du jour, si le serveur en a une plus récente que celle livrée avec l'app. Sinon `null`. */
async function loadLatest() {
  const { data } = await base44.functions.invoke('samList', { version: (received || bundled).version });
  if (isNewerList(data?.list, bundled)) received = createSamBase(data.list);
  return received;
}

const options = { staleTime: 60 * 60_000, gcTime: Infinity, retry: false, structuralSharing: false, refetchOnWindowFocus: false };

/** Liste officielle des médicaments : celle de l'app tout de suite, puis celle du jour dès qu'elle arrive. */
export function useSam() {
  const own = useQuery({ ...options, queryKey: ['sam-list'], queryFn: loadList, staleTime: Infinity });
  const latest = useQuery({ ...options, queryKey: ['sam-latest'], queryFn: loadLatest, enabled: !!own.data });
  return { base: latest.data || own.data || null, isError: own.isError, retry: own.refetch };
}
