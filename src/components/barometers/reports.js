import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { isMember } from '@/lib/practice';
import { lastCollection } from './barometers';
import { managesBarometers } from './due';

const placeOf = (user) => (isMember(user) ? user.cabinet_id : user.id);

/** Baromètres créés par le cabinet : des totaux, jamais un patient. `reports` vaut `undefined` tant qu'ils ne sont pas lus. */
export function useBarometerReports(user) {
  const queryClient = useQueryClient();
  const queryKey = ['barometerReports', user?.id, user?.cabinet_id];
  const { data: reports, isError } = useQuery({
    queryKey, enabled: managesBarometers(user), staleTime: 5 * 60_000,
    queryFn: () => base44.entities.BarometerReport.filter({ cabinet_id: placeOf(user) }, '-collecte', 200),
  });
  /** Change le baromètre de la dernière collecte, ou le crée. */
  const save = useMutation({
    mutationFn: async ({ barometer, today, changes }) => {
      const collecte = lastCollection(barometer, today);
      const [known] = await base44.entities.BarometerReport.filter({ cabinet_id: placeOf(user), barometer: barometer.id, collecte }, '-created_date', 1);
      const saved = known
        ? await base44.entities.BarometerReport.update(known.id, changes)
        : await base44.entities.BarometerReport.create({ cabinet_id: placeOf(user), barometer: barometer.id, collecte, ...changes });
      recordAudit({ action: 'BAROMETER_REPORT_SAVED', target_entity: 'BarometerReport', target_id: saved.id, details: `${barometer.name}, collecte du ${collecte} : ${Object.keys(changes).join(', ')}` });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['barometerReports'] }),
  });
  return { reports, isError, save };
}
