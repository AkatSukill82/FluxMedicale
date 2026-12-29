import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const NONE = [];

/** Grossesses notées dans ce dossier, la plus récente d'abord. Un homme n'en a pas : rien n'est lu. */
export function usePregnancies(patient) {
  const { data = NONE, isLoading, isPending } = useQuery({
    queryKey: ['pregnancies', patient?.id],
    queryFn: () => base44.entities.Pregnancy.filter({ patient_id: patient.id }, '-terme', 50),
    select: (all) => all.filter((one) => !one.deleted_at),
    enabled: !!patient?.id && patient.gender !== 'male',
  });
  return { pregnancies: data, ongoing: data.find(({ statut }) => statut === 'EN_COURS'), isLoading, isError: isPending && !isLoading };
}
