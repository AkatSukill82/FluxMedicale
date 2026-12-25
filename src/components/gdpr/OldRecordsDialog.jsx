import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { keepAsWritten } from '@/i18n/translate';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { showDate } from './rightsRequests';

const call = async (payload) => (await base44.functions.invoke('retention', payload)).data;

const STATES = {
  peut: ['Peut être effacé', 'bg-secondary text-foreground'],
  doit: ['Doit être effacé', 'bg-orange-100 text-orange-900'],
  commence: ['Effacement à terminer', 'bg-red-50 text-red-800'],
};

async function loadAll() {
  const records = [];
  for (let after = 0; after !== null;) {
    const page = await call({ action: 'list', after });
    // Un nom ne se traduit pas, même s'il est aussi un mot.
    keepAsWritten(page.records.map(({ name }) => name));
    records.push(...page.records);
    after = page.next;
  }
  return records;
}

/** Dossiers sans contact depuis plus de 30 ans. Le serveur calcule la date et refuse d'effacer avant ; rien ne part tout seul. */
export default function OldRecordsDialog({ onClose }) {
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState(null);
  const [progress, setProgress] = useState(0); // de 0 à 1
  const { data: records = [], isLoading, isError, refetch } = useQuery({ queryKey: ['oldRecords'], queryFn: loadAll });

  const erase = useMutation({
    mutationFn: async ({ id }) => {
      setProgress(0);
      for (;;) {
        const step = await call({ action: 'erase', patient_id: id, confirm: true });
        if (step.done) return step;
        setProgress(step.step / step.total);
      }
    },
    onSuccess: ({ files }) => {
      toast.success('Dossier effacé', files > 0 && {
        description: files > 1 ? `${files} documents joints restent chez Base44, avec ce qu'ils contiennent. L'éditeur est prévenu : il doit les effacer.` : "Un document joint reste chez Base44, avec ce qu'il contient. L'éditeur est prévenu : il doit l'effacer.",
        duration: 15000,
      });
      setChosen(null);
      // Le patient peut figurer dans n'importe quelle liste déjà lue.
      queryClient.invalidateQueries();
    },
    onError: (error) => {
      toast.error("Le dossier n'est pas effacé en entier", { description: plainError(error) });
      refetch();
    },
  });
  const isBusy = erase.isPending;

  return (
    <Dialog open onOpenChange={(next) => !next && !isBusy && onClose()}>
      <DialogContent>
        {chosen ? (
          <>
            <DialogHeader>
              <DialogTitle>Effacer le dossier de {chosen.name} ?</DialogTitle>
              <DialogDescription>
                Consultations, ordonnances, résultats, documents et factures quittent FluxMed, sans retour possible. Il ne reste au journal que des lignes sans nom.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Base44, qui héberge FluxMed, garde encore les fiches dans sa corbeille et les documents joints. L&apos;éditeur doit les y effacer.
            </p>
            {isBusy && (
              <div role="status" className="space-y-1.5">
                <p className="text-sm">Effacement en cours… Laissez cette fenêtre ouverte.</p>
                <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(4, progress * 100)}%` }} /></div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={isBusy} onClick={() => setChosen(null)}>Annuler</Button>
              {chosen.state !== 'commence' && !isBusy && <Button variant="outline" asChild><Link to={`/Patients?patient=${chosen.id}&tab=admin`}>Exporter d&apos;abord</Link></Button>}
              <Button variant="destructive" disabled={isBusy} onClick={() => erase.mutate(chosen)}>Effacer le dossier</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Dossiers de plus de 30 ans</DialogTitle>
              <DialogDescription>Un dossier se garde au moins 30 ans et au plus 50 ans après le dernier contact. Rien ne s&apos;efface tout seul.</DialogDescription>
            </DialogHeader>
            {isLoading ? <p role="status" className="text-muted-foreground">Lecture des dossiers…</p> : isError ? (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
                <p className="flex-1">Les dossiers n&apos;ont pas pu être lus.</p>
                <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
              </div>
            ) : records.length === 0 ? <p className="rounded-2xl bg-secondary px-4 py-3">Aucun dossier sans contact depuis plus de 30 ans.</p> : (
              <ul className="divide-y">
                {records.map((record) => (
                  <li key={record.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{record.name}</p>
                      <p className="text-sm text-muted-foreground">Dernier contact le {showDate(record.contact)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={cn('rounded-full px-3 py-1 text-sm', STATES[record.state][1])}>{STATES[record.state][0]}</span>
                      <Button size="sm" variant="outline" aria-label={`Effacer le dossier de ${record.name}`} onClick={() => setChosen(record)}>Effacer</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
