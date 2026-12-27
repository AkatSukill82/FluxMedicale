import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { keepAsWritten } from '@/i18n/translate';
import { plainError } from '@/lib/plainError';
import { ROLE_LABELS } from '../auth/RBACGuard';

/** Demandes auxquelles la personne peut répondre, et pour l'administrateur celles qui attendent encore. */
export const useCabinetEntries = () => useQuery({
  queryKey: ['cabinetEntries'],
  queryFn: async () => {
    const { data } = await base44.functions.invoke('cabinet', { action: 'entries' });
    keepAsWritten([...data.entries, ...data.waiting].flatMap(({ name, cabinet }) => [name, cabinet]));
    return data;
  },
});

const WILL_READ = {
  secretaire: "Lira l'identité et les coordonnées des patients, et l'agenda. Pas le dossier médical.",
  secretaire_medicale: "Lira l'identité et les coordonnées des patients, et l'agenda. Pas le dossier médical.",
  infirmier: 'Lira les dossiers médicaux partagés du cabinet et y notera ses soins. Ne prescrit pas et ne facture pas.',
  editor: 'Lira tous les dossiers partagés du cabinet.',
  admin: "Lira tous les dossiers partagés du cabinet, ses factures et l'historique des accès.",
};

/** Personne n'entre dans le cabinet sans l'accord d'un de ses médecins. Rien n'est ouvert avant la réponse. */
export default function CabinetEntries() {
  const queryClient = useQueryClient();
  const { data } = useCabinetEntries();
  const entries = data?.entries || [];
  const answer = useMutation({
    mutationFn: async ({ id, accept }) => (await base44.functions.invoke('cabinet', { action: 'answer_entry', entry_id: id, accept })).data,
    onSuccess: ({ accepted, waiting }) => toast.success(!accepted ? 'Refusé : rien ne change' : waiting ? 'Accepté, il manque encore un accord' : 'Accepté'),
    onError: (error) => toast.error("Votre réponse n'est pas enregistrée", { description: plainError(error) }),
    onSettled: () => {
      for (const key of ['cabinetEntries', 'practiceMembers', 'users', 'cabinets', 'currentUser']) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  if (!entries.length) return null;

  return (
    <Card>
      <CardHeader><CardTitle>Attend votre accord</CardTitle></CardHeader>
      <CardContent>
        <ul className="divide-y">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
              <div className="min-w-[14rem] flex-1">
                {entry.answer === 'personne' ? (
                  <>
                    <p className="font-medium">Rejoindre le cabinet {entry.cabinet}</p>
                    <p className="text-sm text-muted-foreground">Vos dossiers y seront partagés, sauf ceux des patients qui refusent.</p>
                  </>
                ) : (
                  <>
                    <p className="break-words font-medium">{entry.name}, {entry.sorte === 'role' && `${ROLE_LABELS[entry.before]} → `}{ROLE_LABELS[entry.role]}</p>
                    <p className="break-words text-sm text-muted-foreground">{entry.name !== entry.email && `${entry.email}. `}{WILL_READ[entry.role]}</p>
                  </>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id: entry.id, accept: false })}>Refuser</Button>
                <Button disabled={answer.isPending} onClick={() => answer.mutate({ id: entry.id, accept: true })}>Accepter</Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
