import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Combine, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { PointTable } from './ComparedPoints';
import MergeDialog from './MergeDialog';
import { useDuplicateGroups, useTellApart } from './useDuplicates';

const Merging = () => <p role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Fusion des dossiers identiques…</p>;

/** En haut de la liste des patients : la question, seulement s'il y a des doubles. */
export function DuplicateBanner() {
  const { groups, isMerging } = useDuplicateGroups();
  if (!isMerging && !groups.length) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">
      {isMerging ? <Merging /> : (
        <>
          <p className="min-w-0 flex-1 basis-60 font-medium">{groups.length > 1 ? `${groups.length} patients semblent avoir plusieurs dossiers. Les fusionner ?` : '1 patient semble avoir plusieurs dossiers. Les fusionner ?'}</p>
          <Button asChild variant="outline" size="sm"><Link to={createPageUrl('Patients?vue=doublons')}>Vérifier</Link></Button>
        </>
      )}
    </div>
  );
}

function Group({ patients, onMerge }) {
  const tellApart = useTellApart();
  const [{ birthDate }] = patients;
  const name = getPatientDisplayName(patients[0]);
  return (
    <li>
      <section aria-label={name} className="space-y-3 rounded-3xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 translate="no" className="text-lg font-semibold">{name}</h2>
          {birthDate && <span className="tabular text-muted-foreground">{birthDate.slice(0, 10).split('-').reverse().join('/')}</span>}
        </div>
        <PointTable patients={patients} />
        <div className="flex flex-wrap gap-2">
          <Button onClick={onMerge} disabled={tellApart.isPending}><Combine /> {`Fusionner ces ${patients.length} dossiers`}</Button>
          <Button variant="outline" onClick={() => tellApart.mutate(patients)} disabled={tellApart.isPending}>{patients.length > 2 ? 'Ce sont des personnes différentes' : 'Ce sont deux personnes'}</Button>
        </div>
      </section>
    </li>
  );
}

/** Chaque personne qui semble avoir plusieurs dossiers, avec les quatre points comparés. */
export default function DuplicateReview() {
  const { groups, isLoading, isError, isMerging, refetch } = useDuplicateGroups();
  const [merging, setMerging] = useState(null);

  if (isError) {
    return (
      <div className="space-y-3 py-16 text-center">
        <p>Les dossiers n&apos;ont pas pu être comparés.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }
  if (isLoading) return <p role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Comparaison des dossiers…</p>;
  return (
    <div className="space-y-4">
      {isMerging && <Merging />}
      {!isMerging && (groups.length
        ? <p className="max-w-prose text-muted-foreground">L&apos;app compare le nom, le prénom, le numéro national et l&apos;adresse. Quand tout est pareil, elle fusionne elle-même. Ici, un point diffère ou manque : vous décidez.</p>
        : <p className="py-16 text-center text-muted-foreground">Aucun dossier en double.</p>)}
      <ul className="space-y-4">
        {!isMerging && groups.map((patients) => <Group key={patients.map(({ id }) => id).join()} patients={patients} onMerge={() => setMerging(patients)} />)}
      </ul>
      {merging && <MergeDialog patient={merging[0]} others={merging.slice(1)} onClose={() => setMerging(null)} />}
    </div>
  );
}
