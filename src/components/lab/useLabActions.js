import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { shortDate } from './LabCurve';

/** Marquer un rapport comme lu, ou le retirer du dossier. */
export function useLabActions(patientId) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: ({ id, data }) => base44.entities.LabResult.update(id, data),
    onSuccess: (_, { message }) => {
      queryClient.invalidateQueries({ queryKey: ['labResults', patientId] });
      queryClient.invalidateQueries({ queryKey: ['receivedLabs'] });
      toast.success(message);
    },
    onError: (error) => toast.error("Le changement n'a pas été enregistré", { description: plainError(error) }),
  });
  return {
    isPending: update.isPending,
    markRead: (report, currentUser) => update.mutate({
      id: report.id, message: 'Rapport marqué comme lu',
      // Lu, mais le laboratoire doit encore envoyer la suite
      data: { status: report.status === 'partial' ? 'partial' : 'validated', read_by: currentUser.email, read_at: new Date().toISOString() },
    }),
    remove: async (report) => {
      if (await ask({
        title: `Retirer le rapport du ${shortDate(report.sample_date)} ?`,
        text: 'Il ne sera plus affiché ni compté dans les courbes.',
        confirm: 'Retirer',
        danger: true,
      })) {
        update.mutate({ id: report.id, data: { status: 'archived' }, message: 'Rapport retiré du dossier' });
      }
    },
  };
}
