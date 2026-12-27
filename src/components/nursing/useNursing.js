import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { plainError } from '@/lib/plainError';
import { sortOrders } from './acts';

export const callNursing = async (action, payload = {}) => (await base44.functions.invoke('nursing', { action, ...payload })).data;

export const useOrders = (patientId) => useQuery({
  queryKey: ['nursing', 'orders', patientId], enabled: !!patientId,
  queryFn: () => base44.entities.NursingOrder.filter({ patient_id: patientId }, '-created_date', 300),
});
export const useCares = (patientId, isEnabled = true) => useQuery({
  queryKey: ['nursing', 'cares', patientId], enabled: !!patientId && isEnabled,
  queryFn: () => base44.entities.NursingCare.filter({ patient_id: patientId }, '-fait_le', 500),
});

/** Un geste du serveur, puis tout ce qui montre des soins se relit. */
export function useNursingAction(success, failure) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...payload }) => callNursing(action, payload),
    onSuccess: (_, { said }) => toast.success(said || success),
    onError: (error) => toast.error(failure, { description: plainError(error) }),
    onSettled: () => { for (const key of ['nursing', 'toFix']) queryClient.invalidateQueries({ queryKey: [key] }); },
  });
}

/** Demandes en cours dans le cabinet, jusqu'à une semaine, avec leur patient. */
export function useWorklist({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['nursing', 'worklist'], enabled,
    queryFn: async () => {
      const until = format(addDays(new Date(), 7), 'yyyy-MM-dd');
      const orders = await base44.entities.NursingOrder.filter({ statut: 'active', prochain_le: { $lte: until } }, 'prochain_le', 500);
      const ids = [...new Set(orders.map(({ patient_id: id }) => id))];
      const patients = ids.length ? await base44.entities.Patient.filter({ id: { $in: ids } }, 'created_date', 500) : [];
      const byId = new Map(patients.map((patient) => [patient.id, patient]));
      // Un dossier que cette personne ne peut pas ouvrir n'a rien à faire dans sa liste.
      return { ...sortOrders(orders.filter((order) => byId.has(order.patient_id)), format(new Date(), 'yyyy-MM-dd'), until), byId };
    },
  });
}
