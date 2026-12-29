import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export const GENRES = { salle: 'Salle', appareil: 'Appareil' };
const AUCUNE = [];

/** Salles et appareils du cabinet : les salles d'abord, puis par nom. */
export function usePracticeRooms({ enabled = true } = {}) {
  const { data = AUCUNE, isLoading, isError } = useQuery({
    queryKey: ['practiceRooms'], queryFn: () => base44.entities.PracticeRoom.list('nom', 200), staleTime: 5 * 60_000, enabled,
  });
  const rooms = useMemo(() => [...data].sort((a, b) => b.genre.localeCompare(a.genre) || a.nom.localeCompare(b.nom, 'fr', { numeric: true })), [data]);
  return { rooms, isLoading, isError };
}
