import { useQuery } from '@tanstack/react-query';
import { addSpecialistRates } from './tarifs';

let loading = null;

/** Tarifs des autres médecins que le généraliste : un gros fichier, lu une fois quand on facture. */
export function loadSpecialistRates() {
  loading ??= import('../../data/tarifs/specialistes.js').then(addSpecialistRates).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * @returns {{ isReady: boolean, isError: boolean }}  prêt aussi en cas d'échec : seuls les codes du
 *   généraliste sont alors connus
 */
export function useSpecialistRates({ enabled = true } = {}) {
  const { isPending, isError } = useQuery({
    queryKey: ['specialistRates'],
    queryFn: () => loadSpecialistRates().then(() => true),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    networkMode: 'always',
    retry: 1,
  });
  return { isReady: !isPending, isError };
}
