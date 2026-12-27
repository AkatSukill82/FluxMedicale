import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { keepAsWritten } from '@/i18n/translate';
import { plainError } from '@/lib/plainError';
import ManyExport from '../dossier/ManyExport';
import { leavesWith } from './dmg';

const callCabinet = async (action, payload = {}) => (await base44.functions.invoke('cabinet', { action, ...payload })).data;
const showDay = (value) => format(new Date(value), 'dd/MM/yyyy');
const useDeparture = (enabled = true) => useQuery({
  queryKey: ['departure'], enabled,
  queryFn: async () => {
    const data = await callCabinet('departure');
    keepAsWritten([data.mine?.answered_by, ...data.to_answer.flatMap(({ name, note }) => [name, note])].filter(Boolean));
    return data;
  },
});
function useDepartureAction(message) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...payload }) => callCabinet(action, payload),
    onSuccess: (data) => toast.success(message(data)),
    onError: (error) => toast.error("Rien n'a changé", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['departure'] }),
  });
}

function AskForm({ count, onClose }) {
  const [note, setNote] = useState('');
  const [isInformed, setIsInformed] = useState(false);
  const send = useDepartureAction(() => 'Demande envoyée');
  return (
    <form className="max-w-[70ch] space-y-4" onSubmit={(event) => { event.preventDefault(); send.mutate({ action: 'ask_departure', count, note, informed: isInformed }, { onSuccess: onClose }); }}>
      <div>
        <Label htmlFor="depart-mot" className="mb-2 block">Un mot pour l&apos;administrateur (facultatif)</Label>
        <Textarea id="depart-mot" rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        <p className="mt-1.5 text-sm text-muted-foreground">Sans nom de patient. Par exemple la date de votre départ.</p>
      </div>
      <Label className="flex min-h-11 cursor-pointer items-center gap-3 font-normal leading-snug"><Checkbox checked={isInformed} onCheckedChange={(value) => setIsInformed(value === true)} /><span>Mes patients savent, ou sauront avant mon départ, que je pars avec une copie de leur dossier</span></Label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!isInformed || send.isPending}>Envoyer la demande</Button>
        <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
      </div>
    </form>
  );
}

/** Quitter le cabinet avec ses patients DMG : on le demande, un autre administrateur répond, puis le fichier se télécharge. */
export function LeaveWithPatients({ patients }) {
  const { data, isError, refetch } = useDeparture();
  const [isAsking, setIsAsking] = useState(false);
  const cancel = useDepartureAction(() => 'Demande retirée');
  const mine = data?.mine;
  const { going, staying } = leavesWith(patients);
  const cancelButton = <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate({ action: 'cancel_departure' })}>Retirer ma demande</Button>;

  return (
    <section className="space-y-4 rounded-3xl border bg-card p-5 sm:p-6">
      <div className="max-w-[80ch] space-y-1">
        <h2 className="text-lg font-semibold">Vous quittez le cabinet ?</h2>
        <p className="text-muted-foreground">Vous pouvez emporter une copie des dossiers dont vous tenez le DMG. Le cabinet garde les siens. Un administrateur doit d&apos;abord être d&apos;accord.</p>
      </div>
      {isError ? (
        <div className="flex flex-wrap items-center gap-3"><p>Votre demande n&apos;a pas pu être lue.</p><Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></div>
      ) : !data ? null : isAsking ? <AskForm count={going.length} onClose={() => setIsAsking(false)} />
        : mine?.state === 'demandee' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3"><p>{`Demande envoyée le ${showDay(mine.asked_at)}. Elle attend la réponse d'un administrateur.`}</p>{cancelButton}</div>
        ) : mine?.state === 'acceptee' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-green-50 px-4 py-3 text-green-900"><p>{`${mine.answered_by} a accepté le ${showDay(mine.answered_at)}. Téléchargez les dossiers avant de quitter le cabinet : ensuite, vous ne les lirez plus.`}</p>{cancelButton}</div>
            {staying.length > 0 && <p className="text-sm text-muted-foreground">{staying.length > 1 ? `${staying.length} patients ont demandé de limiter l'usage de leur dossier : ils ne sont pas dans le fichier. Demandez-leur d'abord.` : "1 patient a demandé de limiter l'usage de son dossier : il n'est pas dans le fichier. Demandez-lui d'abord."}</p>}
            <ManyExport patientIds={going.map(({ id }) => id)} action="DEPARTURE_EXPORT" details="Départ d'un médecin avec ses patients DMG" />
          </div>
        ) : (
          <div className="space-y-3">
            {mine?.state === 'refusee' && <p className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">{`${mine.answered_by} a refusé le ${showDay(mine.answered_at)}. Parlez-en ensemble, puis demandez à nouveau.`}</p>}
            <Button variant="outline" disabled={!going.length} onClick={() => setIsAsking(true)}>{mine ? 'Demander à nouveau' : 'Demander à partir avec mes patients'}</Button>
          </div>
        )}
    </section>
  );
}

/** Pour l'administrateur : les médecins qui veulent partir avec leurs patients. */
export function DepartureRequests() {
  const { data } = useDeparture();
  const answer = useDepartureAction(({ accepted }) => (accepted ? 'Accepté : le médecin peut télécharger ses dossiers' : 'Refusé : rien ne change'));
  const requests = data?.to_answer || [];
  if (!requests.length) return null;
  return (
    <Card className="mb-6">
      <CardHeader><CardTitle>Un médecin veut partir</CardTitle></CardHeader>
      <CardContent>
        <ul className="divide-y">
          {requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
              <div className="min-w-[14rem] flex-1">
                <p className="break-words font-medium">{request.count > 1 ? `Dr ${request.name}, avec ses ${request.count} patients DMG` : `Dr ${request.name}, avec 1 patient DMG`}</p>
                <p className="text-sm text-muted-foreground">{`Demandé le ${showDay(request.asked_at)}. Si vous acceptez, ce médecin télécharge une copie de ces dossiers. Le cabinet garde les siens.`}</p>
                {request.note && <p translate="no" className="mt-1 break-words text-sm">« {request.note} »</p>}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ action: 'answer_departure', request_id: request.id, accept: false })}>Refuser</Button>
                <Button disabled={answer.isPending} onClick={() => answer.mutate({ action: 'answer_departure', request_id: request.id, accept: true })}>Accepter</Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
