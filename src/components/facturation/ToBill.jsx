import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Ellipsis } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { atTime } from '@/i18n/dateLocale';
import { plainError } from '@/lib/plainError';
import { createPageUrl } from '@/utils';
import { formatDate } from '../prescriptions/drugSafety';
import { callSecretariat } from '../secretariat/secretariat';

const SHOWN = 8;

/** Secrétariat : les visites que le médecin a terminées et qui n'ont pas encore d'attestation. */
export const useToBill = (enabled) => useQuery({ queryKey: ['toBill'], enabled, queryFn: async () => (await callSecretariat('to_bill')).visits });

/** @param {object} query  résultat de useToBill. Aucune visite : rien à l'écran */
export default function ToBill({ query: { data: visits = [], isError, refetch } }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showsAll, setShowsAll] = useState(false);
  const skip = useMutation({
    mutationFn: (visit) => callSecretariat('no_bill', { consultation_id: visit.id }),
    onSuccess: () => toast.success('Visite retirée de la liste'),
    onError: (error) => toast.error("La visite n'a pas été retirée", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['toBill'] }),
  });
  if (isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange-50 px-4 py-3 text-orange-900">
        <p className="flex-1">{"Les visites à facturer n'ont pas pu être lues."}</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }
  if (visits.length === 0) return null;
  return (
    <section aria-labelledby="a-facturer" className="space-y-2.5">
      <h2 id="a-facturer" className="flex items-baseline gap-2.5 text-lg font-semibold">Visites à facturer <span className="tabular text-sm font-normal text-muted-foreground">{visits.length}</span></h2>
      <ul className="divide-y rounded-2xl border bg-card">
        {visits.slice(0, showsAll ? undefined : SHOWN).map((visit) => (
          <li key={visit.id} className="flex items-center gap-2 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p translate="no" className="break-words font-medium">{visit.patient_name}</p>
              <p className="tabular flex flex-wrap gap-x-2.5 text-sm text-muted-foreground"><span>{formatDate(visit.date_consultation, atTime('d MMMM'))}</span> <span translate="no">{`Dr ${visit.medecin_nom}`}</span></p>
            </div>
            <Button size="sm" onClick={() => navigate(createPageUrl(`Patients?patient=${visit.patient_id}&action=attestation`), { state: { visit } })}>Facturer</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Autres actions pour ${visit.patient_name}`}><Ellipsis /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end"><DropdownMenuItem disabled={skip.isPending} onSelect={() => skip.mutate(visit)}>Rien à facturer</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      {!showsAll && visits.length > SHOWN && <Button variant="outline" size="sm" onClick={() => setShowsAll(true)}>{`Voir les ${visits.length} visites`}</Button>}
    </section>
  );
}
