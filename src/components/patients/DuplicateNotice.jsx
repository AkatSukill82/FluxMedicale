import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PointList } from './ComparedPoints';
import MergeDialog, { useMerge } from './MergeDialog';
import { findDuplicates } from './mergePatients';
import { useAutoMerge } from './useDuplicates';

/**
 * Prévient qu'un patient a plusieurs dossiers, ou que leur réunion s'est arrêtée au milieu. Pareils en tout point,
 * ils sont réunis dans celui qui est ouvert ; sinon, l'app demande.
 * `isChoosing` : « Fusionner avec un autre dossier » demandé dans le menu ; `onClose` : ce choix est fini.
 */
export default function DuplicateNotice({ patient, isChoosing, onClose }) {
  const [others, setOthers] = useState(null);
  const { merge } = useMerge(patient);
  const isUnfinished = !!patient.fusion_avec;
  const { data: found } = useQuery({
    queryKey: ['patient-duplicates', patient.id, patient.birthDate, patient.name, patient.identifier, patient.address, patient.dossiers_distincts],
    queryFn: () => findDuplicates(patient),
    enabled: !isUnfinished,
    staleTime: 5 * 60_000,
  });
  const isAsked = !!others || isChoosing;
  // Pendant un choix à l'écran, rien ne bouge tout seul.
  const groups = useMemo(() => (found?.length && !isAsked && !isUnfinished ? [[patient, ...found]] : null), [found, patient, isAsked, isUnfinished]);
  const isMerging = useAutoMerge(groups);

  return (
    <>
      {isUnfinished && !isMerging && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">
          <p className="min-w-0 flex-1 basis-60 font-medium">Ce dossier est incomplet : des fiches de l&apos;autre dossier doivent encore y venir.</p>
          <Button variant="outline" size="sm" disabled={merge.isPending} onClick={() => merge.mutate({ otherIds: [patient.fusion_avec] })}>{merge.isPending && <Loader2 className="animate-spin" />} Terminer</Button>
        </div>
      )}
      {isMerging && <p role="status" className="flex items-center gap-2 rounded-2xl bg-card/70 px-4 py-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Un dossier identique rejoint celui-ci…</p>}
      {!isUnfinished && !isMerging && found?.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-medium">{`Ce patient semble avoir ${found.length + 1} dossiers. Les fusionner ?`}</p>
            <PointList patients={[patient, ...found]} />
          </div>
          <Button variant="outline" size="sm" onClick={() => setOthers(found)}>Comparer</Button>
        </div>
      )}
      {isAsked && <MergeDialog patient={patient} others={others} onClose={() => { setOthers(null); onClose(); }} />}
    </>
  );
}
