import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { plainError } from '@/lib/plainError';
import { isMember } from '@/lib/practice';

const callCabinet = async (action, payload = {}) => (await base44.functions.invoke('cabinet', { action, ...payload })).data;

/** Le maître de stage choisit ses assistants ; l'assistant voit qui est le sien. */
export default function Trainees({ user }) {
  const queryClient = useQueryClient();
  const queryKey = ['trainees', user?.id];
  const { data, isLoading, isError, refetch } = useQuery({ queryKey, queryFn: () => callCabinet('trainees'), enabled: isMember(user) });
  const { people = [], supervisor } = data || {};
  const change = useMutation({
    mutationFn: ({ person, on }) => callCabinet('set_trainee', { user_id: person.id, on }),
    onSuccess: (_, { person, on }) => toast.success(on ? `Dr ${person.full_name} est votre assistant` : `Dr ${person.full_name} n'est plus votre assistant`),
    onError: (error) => toast.error("Le lien n'a pas changé", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const toggle = async (person, on) => {
    if (on && !await ask({
      title: `Devenir le maître de stage de Dr ${person.full_name} ?`,
      text: 'Ce médecin pourra attester en votre nom, avec votre numéro INAMI. L\'attestation cite aussi son nom. Vous la voyez dans Facturation, et vous seul, ou votre secrétariat, l\'envoyez à la mutuelle. Vous pouvez arrêter à tout moment.',
      confirm: 'Autoriser',
    })) return;
    change.mutate({ person, on });
  };

  return (
    <Card>
      <CardHeader><CardTitle>Médecins assistants</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!isMember(user) || (!isLoading && !isError && people.length === 0) ? (
          <p className="text-muted-foreground">{isMember(user) ? "Aucun autre médecin dans votre cabinet. L'administrateur ajoute votre assistant dans Utilisateurs." : "Vous n'êtes dans aucun cabinet : il faut d'abord y travailler avec votre assistant."}</p>
        ) : isError ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
            <p className="flex-1">Les médecins assistants n&apos;ont pas pu être lus.</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : supervisor ? (
          <p className="rounded-2xl bg-secondary px-4 py-3">{`Votre maître de stage est Dr ${supervisor.full_name}. Vos attestations se font en son nom, sauf si vous choisissez le vôtre.`}</p>
        ) : (
          <ul className="divide-y">
            {people.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <div className="min-w-0">
                  <Label htmlFor={`assistant-${person.id}`} translate="no" className="break-words text-base font-medium">{`Dr ${person.full_name}`}</Label>
                  <p className="text-sm text-muted-foreground">{person.since ? `Votre assistant depuis le ${format(new Date(person.since), 'dd/MM/yyyy')}` : "N'atteste pas en votre nom"}</p>
                </div>
                <Switch id={`assistant-${person.id}`} checked={!!person.since} disabled={change.isPending} onCheckedChange={(on) => toggle(person, on)} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">Les dossiers sont déjà partagés entre les médecins d&apos;un même cabinet : l&apos;assistant lit et complète ceux de vos patients qui acceptent ce partage.</p>
      </CardContent>
    </Card>
  );
}
