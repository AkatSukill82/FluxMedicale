import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePractice } from './usePractice';

/**
 * Rattache au cabinet les fiches encodées avant lui, étape par étape et sans rien demander : la
 * décision a été prise en composant le cabinet. Interrompu, cela reprend à l'ouverture suivante.
 */
export default function PracticeCatchUp() {
  const queryClient = useQueryClient();
  const { user, pending } = usePractice();
  const cabinetId = user?.cabinet_id;

  useEffect(() => {
    if (!pending) return undefined;
    let isStopped = false;
    (async () => {
      for (let next = 0; next !== null && !isStopped;) {
        ({ next } = (await base44.functions.invoke('cabinet', { action: 'attach', cabinet_id: cabinetId })).data);
      }
      if (!isStopped) queryClient.invalidateQueries();
    })().catch((error) => console.warn('Rattachement des anciennes fiches interrompu :', error?.message));
    return () => { isStopped = true; };
  }, [pending, cabinetId, queryClient]);

  return null;
}
