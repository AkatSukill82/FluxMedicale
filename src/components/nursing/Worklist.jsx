import React from 'react';
import { Link } from 'react-router-dom';
import { Bandage, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { OrderText } from './CareText';
import { useWorklist } from './useNursing';
import { LoadingRows } from '@/components/Loading';
import EmptyState from '@/components/EmptyState';

/** Une demande de la liste : la toucher ouvre le patient, prêt à noter le soin. */
export const OrderLink = ({ order, patient }) => (
  <li>
    <Link
      to={createPageUrl(`Patients?patient=${order.patient_id}&tab=soins`)}
      className="flex min-h-14 items-center gap-3 rounded-xl bg-card px-3.5 py-2.5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <OrderText order={order} name={getPatientDisplayName(patient)} />
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  </li>
);

/** Tous les soins demandés dans le cabinet : en retard, aujourd'hui, puis la semaine. */
export default function Worklist() {
  const { data, isPending, isError, refetch } = useWorklist();
  if (isPending) return <LoadingRows label="Chargement des soins" className="rounded-3xl border p-3" />;
  if (isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange-50 px-4 py-3 text-orange-900">
        <p className="flex-1">{"Les soins n'ont pas pu être lus."}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }
  const groups = [['En retard', data.late], ["Aujourd'hui", data.today], ['Les 7 prochains jours', data.next]].filter(([, orders]) => orders.length > 0);
  if (groups.length === 0) return <EmptyState icon={Bandage} tone="menthe" title="Aucun soin à faire cette semaine." text="Un soin demandé par un médecin dans un dossier arrive ici." className="rounded-3xl bg-secondary/60" />;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[repeat(auto-fit,minmax(24rem,1fr))]">
      {groups.map(([title, orders]) => (
        <section key={title} aria-label={title} className="space-y-2 rounded-3xl bg-secondary p-3">
          <h2 className="flex items-baseline justify-between gap-3 px-1 text-lg font-semibold"><span>{title}</span> <span className="tabular text-sm font-normal text-muted-foreground">{orders.length}</span></h2>
          <ul className="space-y-2">{orders.map((order) => <OrderLink key={order.id} order={order} patient={data.byId.get(order.patient_id)} />)}</ul>
        </section>
      ))}
    </div>
  );
}
