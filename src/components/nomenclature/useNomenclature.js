import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { useSpecialistRates } from '../facturation/specialistRates';
import { withOfficialRates } from '../facturation/tarifs';

/**
 * Toute la nomenclature, avec les tarifs officiels du jour pour tous les médecins.
 * Limite explicite : sans elle, l'API tronque la liste et des codes sont introuvables.
 *
 * `isPartial` : les codes des spécialistes n'ont pas pu être lus.
 */
export function useNomenclature({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: ['nomenclature'],
    queryFn: () => base44.entities.NomenCode.list('code', 5000),
    staleTime: 1000 * 60 * 30,
    enabled,
  });
  const { isReady, isError: isPartial } = useSpecialistRates({ enabled });
  const data = useMemo(() => (query.data && isReady ? withOfficialRates(query.data) : undefined), [query.data, isReady]);
  return { data, isLoading: enabled && !query.isError && !data, isError: query.isError, isPartial };
}

/** Bornes incluses : un code reste valable son dernier jour. */
export const isCodeValid = (code, today = format(new Date(), 'yyyy-MM-dd')) => code.is_current !== false
  && !(code.valid_from && today < code.valid_from.slice(0, 10))
  && !(code.valid_to && today > code.valid_to.slice(0, 10));
