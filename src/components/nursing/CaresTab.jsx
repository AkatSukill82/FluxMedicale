import React, { useState } from 'react';
import { Check, CheckCircle, Ellipsis, Loader2, Plus, X } from 'lucide-react';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { isNurse } from '@/lib/staff';
import { LookIcon } from '../patients/record/look';
import Panes from '../patients/record/Panes';
import { awaitsConfirmation, awaitsReading, byUrgency } from './acts';
import CareCard from './CareCard';
import CareForm from './CareForm';
import { OrderText } from './CareText';
import OrderForm from './OrderForm';
import { useCares, useNursingAction, useOrders } from './useNursing';

const STEP = 20;

function Orders({ orders, isAsking }) {
  const stop = useNursingAction('Demande arrêtée', "La demande n'a pas été arrêtée");
  const askStop = async (order) => {
    if (await ask({ title: 'Arrêter cette demande ?', text: "L'infirmière ne la verra plus dans ses soins à faire.", confirm: 'Arrêter', danger: true })) stop.mutate({ action: 'stop_order', order_id: order.id });
  };
  return (
    <ul className="space-y-2">
      {orders.map((order) => (
        <li key={order.id} className="flex items-start gap-2 rounded-xl bg-card p-3.5">
          <OrderText order={order} />
          {isAsking && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="-my-1 shrink-0" aria-label="Autres actions pour cette demande"><Ellipsis /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end"><DropdownMenuItem className="text-red-700" disabled={stop.isPending} onSelect={() => askStop(order)}><X /> Arrêter la demande</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Ce que ce médecin doit régler : confirmer ce qu'il a demandé de vive voix. */
function ToConfirm({ orders }) {
  const confirm = useNursingAction('Demande confirmée', "Ce n'est pas enregistré");
  if (orders.length === 0) return null;
  const answer = (order, accept) => confirm.mutate({ action: 'confirm_order', order_id: order.id, accept, said: accept ? undefined : "L'infirmière est prévenue" });
  return (
    <section aria-label="À confirmer" className="space-y-2 rounded-3xl bg-orange-50 p-3">
      <h2 className="px-1 font-semibold">Avez-vous demandé ce soin ?</h2>
      {orders.map((order) => (
        <div key={order.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-3.5">
          <span className="min-w-0 flex-1 basis-60"><OrderText order={order} /></span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" disabled={confirm.isPending} onClick={() => answer(order, false)}><X /> Non</Button>
            <Button size="sm" disabled={confirm.isPending} onClick={() => answer(order, true)}><Check /> Oui, je confirme</Button>
          </span>
        </div>
      ))}
    </section>
  );
}

/**
 * Soins infirmiers d'un patient : à gauche ce qui est demandé et ce qui a été fait, à droite ce que l'on ajoute.
 * L'infirmière note un soin, le médecin en demande un.
 *
 * @param {boolean} isShared  dossier partagé dans le cabinet : sans cela, l'équipe infirmière ne le voit pas
 */
export default function CaresTab({ patient, user, isShared, onDirtyChange }) {
  const orders = useOrders(patient.id);
  const cares = useCares(patient.id);
  const [round, setRound] = useState(0);
  const [isSaved, setIsSaved] = useState(false);
  const [editing, setEditing] = useState(null);
  const [limit, setLimit] = useState(STEP);
  const isCaring = isNurse(user);
  const active = (orders.data || []).filter(({ statut }) => statut === 'active').sort(byUrgency);
  const done = cares.data || [];
  const unread = done.filter((care) => awaitsReading(care, user?.id));
  const isLoading = orders.isLoading || cares.isLoading;
  const isError = orders.isError || cares.isError;

  const finish = () => { setEditing(null); setIsSaved(true); setRound(round + 1); };
  const again = () => { setIsSaved(false); setEditing(null); };
  const edit = (care) => { setIsSaved(false); setEditing(care); };

  const side = (
    <section aria-labelledby="soin-titre" className="space-y-4 p-4 xl:p-5">
      <div className="flex items-center gap-3">
        <LookIcon look="soin" className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" />
        <h2 id="soin-titre" className="flex-1 text-xl font-semibold">{editing ? 'Corriger le soin' : isCaring ? 'Noter un soin' : 'Demander un soin'}</h2>
      </div>
      {!isShared ? <p>{"Ce dossier n'est pas partagé dans le cabinet : l'équipe infirmière ne peut pas le lire."}</p>
        : isSaved ? (
          <div className="space-y-4">
            <p role="status" className="flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-lg font-semibold text-green-900"><CheckCircle className="h-6 w-6 shrink-0" aria-hidden="true" /> {isCaring ? "C'est dans le dossier." : "L'équipe infirmière est prévenue."}</p>
            <Button variant="outline" onClick={again}><Plus /> Un autre soin</Button>
          </div>
        ) : isCaring ? (orders.isLoading ? <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement" /></div>
          : <CareForm key={editing?.id || round} patient={patient} user={user} orders={active} care={editing} onDirtyChange={onDirtyChange} onDone={editing ? again : finish} />)
          : <OrderForm key={round} patient={patient} onDirtyChange={onDirtyChange} onDone={finish} />}
    </section>
  );

  return (
    <Panes look="soin" label="Soins infirmiers du patient" side={side} first={<ToConfirm orders={(orders.data || []).filter((order) => awaitsConfirmation(order, user?.id))} />}>
      {isLoading ? <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement des soins" /></div> : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-3 text-orange-900">
          <p className="flex-1">{"Les soins n'ont pas pu être lus."}</p>
          <Button variant="outline" size="sm" onClick={() => { orders.refetch(); cares.refetch(); }}>Réessayer</Button>
        </div>
      ) : (
        <>
          {unread.length > 0 && (
            <section className="space-y-2">
              <h2 className="px-1 font-semibold">À lire</h2>
              <ul className="space-y-2">{unread.map((care) => <CareCard key={care.id} care={care} user={user} />)}</ul>
            </section>
          )}
          {/* L'infirmière qui note un soin a déjà ces demandes devant elle, à cocher. */}
          {(!isCaring || !isShared || isSaved || !!editing) && (
            <section className="space-y-2">
              <h2 className="px-1 font-semibold">À faire</h2>
              {active.length === 0 ? <p className="rounded-xl bg-card p-4 text-muted-foreground">Aucun soin demandé.</p> : <Orders orders={active} isAsking={!isCaring} />}
            </section>
          )}
          <section className="space-y-2">
            <h2 className="px-1 font-semibold">Soins faits</h2>
            {done.length === unread.length ? <p className="rounded-xl bg-card p-4 text-muted-foreground">Aucun soin noté.</p> : (
              <ul className="space-y-2">{done.filter((care) => !unread.includes(care)).slice(0, limit).map((care) => <CareCard key={care.id} care={care} user={user} onEdit={edit} />)}</ul>
            )}
            {done.length - unread.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit(limit + STEP)}>Voir la suite</Button>}
          </section>
        </>
      )}
    </Panes>
  );
}
