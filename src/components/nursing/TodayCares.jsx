import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useWorklist } from './useNursing';
import { OrderLink } from './Worklist';

const SHOWN = 6;

/** À l'accueil de l'infirmière : ce qui est en retard ou prévu aujourd'hui. Rien à faire : rien à l'écran. */
export default function TodayCares() {
  const { data, isError } = useWorklist();
  if (isError) return <p className="text-sm text-muted-foreground">{"Les soins du jour n'ont pas pu être lus. Ils restent dans « Soins »."}</p>;
  const orders = data ? [...data.late, ...data.today] : [];
  if (!orders.length) return null;
  return (
    <section aria-labelledby="soins-du-jour" className="rounded-3xl bg-secondary p-2.5 duration-200 animate-in fade-in">
      <h2 id="soins-du-jour" className="flex items-baseline justify-between gap-3 px-3 pb-2 pt-1 text-lg font-semibold">
        Soins à faire <span className="text-sm font-normal text-muted-foreground">{orders.length > 1 ? `${orders.length} soins aujourd'hui` : "1 soin aujourd'hui"}</span>
      </h2>
      <ul className="space-y-1">{orders.slice(0, SHOWN).map((order) => <OrderLink key={order.id} order={order} patient={data.byId.get(order.patient_id)} />)}</ul>
      {orders.length > SHOWN && <Link to={createPageUrl('Soins')} className="mt-1 block rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-card">Voir tous les soins</Link>}
    </section>
  );
}
