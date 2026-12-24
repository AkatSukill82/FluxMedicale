import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { withOfficialRates } from '../facturation/tarifs';

const withTodaysRates = (rows) => withOfficialRates(rows);

/**
 * Toute la nomenclature, avec les tarifs officiels du jour pour les codes du généraliste.
 * Limite explicite : sans elle, l'API tronque la liste et des codes sont introuvables.
 */
export const useNomenclature = (options) => useQuery({
  queryKey: ['nomenclature'],
  queryFn: () => base44.entities.NomenCode.list('code', 5000),
  select: withTodaysRates,
  staleTime: 1000 * 60 * 30,
  ...options,
});

/** Bornes incluses : un code reste valable son dernier jour. */
export const isCodeValid = (code, today = format(new Date(), 'yyyy-MM-dd')) => code.is_current !== false
  && !(code.valid_from && today < code.valid_from.slice(0, 10))
  && !(code.valid_to && today > code.valid_to.slice(0, 10));
