import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MergeDialog, { useMerge } from './MergeDialog';
import { findDuplicates } from './mergePatients';

const KINDS = {
  name: 'Un autre dossier porte le même nom et la même date de naissance.',
  niss: 'Un autre dossier porte le même numéro national.',
};

/**
 * Prévient qu'un patient a deux dossiers, ou que leur réunion s'est arrêtée au milieu.
 * `isChoosing` : « Réunir avec un autre dossier » demandé dans le menu ; `onClose` : ce choix est fini.
 */
export default function DuplicateNotice({ patient, isChoosing, onClose }) {
  const [other, setOther] = useState(null);
  const { merge } = useMerge(patient);
  const isUnfinished = !!patient.fusion_avec;
  const { data: [duplicate] = [] } = useQuery({
    queryKey: ['patient-duplicates', patient.id, patient.birthDate, patient.name, patient.identifier],
    queryFn: () => findDuplicates(patient),
    enabled: !isUnfinished,
    staleTime: 5 * 60_000,
  });

  return (
    <>
      {isUnfinished && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">
          <p className="min-w-0 flex-1 basis-60 font-medium">Ce dossier est incomplet : des fiches de l&apos;autre dossier doivent encore y venir.</p>
          <Button variant="outline" size="sm" disabled={merge.isPending} onClick={() => merge.mutate({ otherId: patient.fusion_avec })}>{merge.isPending && <Loader2 className="animate-spin" />} Terminer</Button>
        </div>
      )}
      {!isUnfinished && duplicate && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-card/70 px-4 py-2 text-sm">
          <p className="min-w-0 flex-1 basis-60">{KINDS[duplicate.kind]}</p>
          <Button variant="outline" size="sm" onClick={() => setOther(duplicate.patient)}>Comparer</Button>
        </div>
      )}
      {(other || isChoosing) && <MergeDialog patient={patient} other={other} onClose={() => { setOther(null); onClose(); }} />}
    </>
  );
}
