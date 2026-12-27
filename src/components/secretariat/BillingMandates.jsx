import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { plainError } from '@/lib/plainError';
import { isMember } from '@/lib/practice';
import { callSecretariat } from './secretariat';

/** Le médecin choisit qui, au secrétariat, facture en son nom. Personne d'autre ne peut le faire pour lui. */
export default function BillingMandates({ user }) {
  const queryClient = useQueryClient();
  const queryKey = ['billingMandates', user?.id];
  const { data: people = [], isLoading, isError, refetch } = useQuery({
    queryKey, queryFn: async () => (await callSecretariat('mandates')).people, enabled: isMember(user),
  });
  const change = useMutation({
    mutationFn: ({ person, on }) => callSecretariat('set_mandate', { secretary_id: person.id, on }),
    onSuccess: (_, { person, on }) => toast.success(on ? `${person.full_name} peut facturer en votre nom` : `${person.full_name} ne facture plus en votre nom`),
    onError: (error) => toast.error("L'autorisation n'a pas changé", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const toggle = async (person, on) => {
    if (on && !await ask({
      title: `Autoriser ${person.full_name} à facturer en votre nom ?`,
      text: 'Cette personne verra vos attestations, en créera, notera les paiements et les enverra aux mutuelles. Votre certificat et son mot de passe ne lui sont jamais donnés. Vous restez responsable de ce qui est facturé, et vous pouvez arrêter à tout moment.',
      confirm: 'Autoriser',
    })) return;
    change.mutate({ person, on });
  };

  return (
    <Card>
      <CardHeader><CardTitle>Secrétariat qui facture pour vous</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!isMember(user) || (!isLoading && !isError && people.length === 0) ? (
          <p className="text-muted-foreground">
            {isMember(user) ? "Aucun compte « Secrétaire médical(e) » dans votre cabinet. L'administrateur l'invite dans Utilisateurs." : "Vous n'êtes dans aucun cabinet : il faut d'abord y travailler avec votre secrétariat."}
          </p>
        ) : isError ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
            <p className="flex-1">Les autorisations n&apos;ont pas pu être lues.</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : (
          <ul className="divide-y">
            {people.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <div className="min-w-0">
                  <Label htmlFor={`mandat-${person.id}`} className="break-words text-base font-medium">{person.full_name}</Label>
                  <p className="text-sm text-muted-foreground">{person.since ? `Facture en votre nom depuis le ${format(new Date(person.since), 'dd/MM/yyyy')}` : 'Ne facture pas pour vous'}</p>
                </div>
                <Switch id={`mandat-${person.id}`} checked={!!person.since} disabled={change.isPending} onCheckedChange={(on) => toggle(person, on)} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          Une prestation peut laisser deviner un soin : la personne doit être tenue au secret par écrit. Seul un médecin prescrit. Le secrétariat peut vous transmettre une demande d&apos;ordonnance : vous la trouvez sur l&apos;accueil et dans le dossier du patient, et vous décidez.
        </p>
      </CardContent>
    </Card>
  );
}
