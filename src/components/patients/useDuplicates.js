import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { useOnlineStatus } from '../OfflineIndicator';
import { comparePoints } from './duplicates';
import { mergeAutomatically, scanDuplicates, surelySame, tellApart } from './mergePatients';

/**
 * Réunit sans rien demander les dossiers pareils en tout point, l'un après l'autre.
 *
 * @param {object[][]} groups  pour chaque personne : le dossier gardé, puis les autres
 * @returns {boolean} vrai tant que des dossiers sont en train d'être réunis
 */
export function useAutoMerge(groups) {
  const queryClient = useQueryClient();
  const [isMerging, setIsMerging] = useState(false);
  const isRunning = useRef(false);
  const isShown = useRef(true);
  useEffect(() => { isShown.current = true; return () => { isShown.current = false; }; }, []);

  useEffect(() => {
    const work = (groups || []).flatMap((group) => surelySame(group).map((other) => [group[0], other]));
    if (!work.length || isRunning.current) return;
    isRunning.current = true;
    setIsMerging(true);
    (async () => {
      const merged = [];
      for (const [keep, other] of work) {
        // Écran quitté : le reste attend la prochaine ouverture.
        if (!isShown.current) break;
        if (await mergeAutomatically(keep, other)) merged.push(keep);
      }
      isRunning.current = false;
      if (merged.length) {
        toast.success(merged.length > 1 ? `${merged.length} dossiers en double ont été fusionnés` : '1 dossier en double a été fusionné', {
          description: [...new Set(merged.map((patient) => getPatientDisplayName(patient)))].join(', '),
        });
        await queryClient.invalidateQueries();
      }
      setIsMerging(false);
    })();
  }, [groups, queryClient]);
  return isMerging;
}

/** Toute la patientèle, comparée une fois par demi-heure : les doubles certains sont réunis, les autres attendent une réponse. */
export function useDuplicateGroups({ enabled = true } = {}) {
  const isOnline = useOnlineStatus();
  const { data: groups, isLoading, isError, refetch } = useQuery({
    queryKey: ['duplicate-groups'], queryFn: scanDuplicates, enabled: enabled && isOnline, staleTime: 30 * 60_000,
  });
  const isMerging = useAutoMerge(groups);
  return { groups: groups || [], isLoading, isError, isMerging, refetch };
}

/** « Ce sont deux personnes » : la question ne revient plus. */
export function useTellApart(onDone) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: tellApart,
    onSuccess: (_, patients) => {
      const hasSameNumber = comparePoints(patients).find(({ key }) => key === 'niss').state === 'same';
      if (hasSameNumber) toast.warning("C'est noté. Un des deux numéros nationaux est faux : corrigez-le dans la fiche.");
      else toast.success("C'est noté : l'app ne le demandera plus");
      queryClient.invalidateQueries({ queryKey: ['duplicate-groups'] });
      queryClient.invalidateQueries({ queryKey: ['patient-duplicates'] });
      queryClient.invalidateQueries({ queryKey: ['patient'] });
      onDone?.();
    },
    onError: (error) => toast.error("La réponse n'a pas été enregistrée", { description: plainError(error) }),
  });
}
