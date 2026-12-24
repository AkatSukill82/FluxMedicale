import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

const KEY = ['releaseEdits'];
const db = () => base44.entities.ReleaseEdit;

const ACTIONS = {
  /** Corrige ou cache une ligne. */
  change: ({ place, line, values }) => (line.editId
    ? db().update(line.editId, values)
    : db().create({ place, target: line.id, ...values })),
  add: ({ place, kind, text }) => db().create({ place, text, ...(kind && { kind }) }),
  /** Une ligne ajoutée disparaît, une ligne corrigée retrouve son texte d'origine. */
  remove: ({ line }) => db().delete(line.editId),
};

/** Corrections faites par l'administrateur. Illisibles, elles laissent les textes d'origine. */
export function useReleaseEdits() {
  const queryClient = useQueryClient();
  const { data: edits = [] } = useQuery({
    queryKey: KEY,
    queryFn: () => db().list('created_date', 500),
    staleTime: 60_000,
  });
  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({ action, ...options }) => ACTIONS[action](options),
    onError: () => toast.error("La modification n'est pas enregistrée. Réessayez."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  return { edits, edit: mutateAsync, isSaving: isPending };
}
