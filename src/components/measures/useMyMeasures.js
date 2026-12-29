import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { plainError } from '@/lib/plainError';

const EMPTY = [];

/** Mesures et calculs de la personne connectée, gardés dans son compte : les mêmes sur tous ses appareils. */
export function useMyMeasures() {
  const queryClient = useQueryClient();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const save = useMutation({
    // Relues juste avant d'écrire : une mesure ajoutée sur un autre appareil n'est pas effacée.
    mutationFn: async (change) => {
      const measures = change((await base44.auth.me()).mes_mesures || EMPTY);
      await base44.auth.updateMe({ mes_mesures: measures });
      return measures;
    },
    onSuccess: (measures) => {
      queryClient.setQueryData(['currentUser'], (known) => known && { ...known, mes_mesures: measures });
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
    },
    onError: (error) => toast.error("Vos mesures n'ont pas été enregistrées", { description: plainError(error) }),
  });
  return { measures: user?.mes_mesures || EMPTY, specialty: user?.specialite, isReady: !!user, save };
}
