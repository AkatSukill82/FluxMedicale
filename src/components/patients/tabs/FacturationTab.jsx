import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, CircleCheck, Loader2, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { cn } from '@/lib/utils';
import InvoiceDetails from '../../facturation/InvoiceDetails';
import { useInvoiceAuthors } from '../../facturation/useInvoiceAuthors';
import { describeInvoice, servicesOf } from '../../facturation/InvoiceList';
import { formatCents, formatDateSafe, getInvoiceLabel, getPatientDue, useBillingAccess } from '../../facturation/invoiceUtils';
import PaidDialog from '../../facturation/PaidDialog';
import { callSecretariat, isSecretariat } from '../../secretariat/secretariat';
import { DetailHeader } from '../record/Detail';
import { LookIcon } from '../record/look';
import Panes from '../record/Panes';

const RECENT = 12;

const byYear = (invoices) => {
  const years = new Map();
  invoices.forEach((invoice) => {
    const year = (invoice.invoice_date || '').slice(0, 4);
    years.set(year, [...(years.get(year) || []), invoice]);
  });
  return [...years];
};

/** Ce que le patient doit encore, en grand : la première chose à savoir ici. */
function Due({ due, invoices }) {
  const unpaid = invoices.filter((invoice) => getPatientDue(invoice) > 0).length;
  return (
    <div className="flex items-center gap-3 rounded-xl bg-card p-4">
      {due > 0 || invoices.length === 0 ? <LookIcon look="facture" className="h-12 w-12 rounded-lg" /> : <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-green-100 text-green-700"><CircleCheck className="h-6 w-6" /></span>}
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-semibold leading-snug">{due > 0 ? `Le patient doit encore ${formatCents(due)}` : invoices.length > 0 ? 'Tout est payé' : 'Aucune attestation'}</h2>
        <p className="tabular text-sm text-muted-foreground">{invoices.length === 0 ? "La première s'affichera ici, avec ce qui reste à payer." : due > 0 ? `${unpaid} sur ${invoices.length} à payer` : `Dernière attestation : ${formatDateSafe(invoices[0].invoice_date)}`}</p>
      </div>
    </div>
  );
}

/** @param {boolean} hasPayColumn  une autre ligne a le bouton « Payé » : les montants restent alignés */
function Row({ invoice, author, isSelected, withDoctor, hasPayColumn, onOpen, onPay }) {
  const state = describeInvoice(invoice);
  const isDue = getPatientDue(invoice) > 0;
  return (
    <li className={cn('flex items-center gap-2 rounded-xl bg-card pr-3 transition-shadow hover:shadow-md', isSelected && 'bg-accent ring-1 ring-inset ring-blush')}>
      <button type="button" aria-current={isSelected ? 'true' : undefined} onClick={onOpen} className="grid min-w-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <LookIcon look="facture" />
        <span className="min-w-0">
          <span translate="no" className="line-clamp-2 break-words font-semibold leading-snug">{servicesOf(invoice) || getInvoiceLabel(invoice)}</span>
          <span className="tabular mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
            <span>{formatDateSafe(invoice.invoice_date)}</span>
            {withDoctor && <span translate="no">{author.doctor}</span>}
            {author.creator && author.creator !== author.doctor && <span>{`Créée par ${author.creator}`}</span>}
            <Badge className={state.color}>{state.label}</Badge>
          </span>
        </span>
        <span className="tabular font-semibold">{formatCents(invoice.total_amount)}</span>
      </button>
      {hasPayColumn && (
        <span className="flex w-[4.5rem] shrink-0 justify-end">
          {isDue && <Button size="sm" variant="outline" aria-label={`Noter le paiement de ${invoice.patient_name || 'ce patient'}`} onClick={onPay}>Payé</Button>}
        </span>
      )}
    </li>
  );
}

/**
 * Attestations du patient : ce qu'il doit encore, puis la liste. Celle que l'on touche s'ouvre à droite.
 *
 * @param {React.ReactNode} [writing]  nouvelle attestation ; gardée pendant qu'on en lit une autre
 */
export default function FacturationTab({ patient, writing }) {
  const [limit, setLimit] = useState(RECENT);
  const [openId, setOpenId] = useState(null);
  const [paying, setPaying] = useState(null);
  const { user } = useAuth();
  const { canCreate } = useBillingAccess();
  const { data: invoices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices', patient.id],
    queryFn: async () => (isSecretariat(user) ? (await callSecretariat('invoices', { patient_id: patient.id })).invoices
      : base44.entities.Invoice.filter({ patient_id: patient.id }, '-invoice_date')),
    enabled: !!user,
  });
  const due = invoices.reduce((sum, invoice) => sum + getPatientDue(invoice), 0);
  const opened = invoices.find(({ id }) => id === openId);
  const authorsOf = useInvoiceAuthors();
  const hasSeveralDoctors = new Set(invoices.map((invoice) => authorsOf(invoice).doctor)).size > 1;
  const open = (id) => {
    setOpenId(id);
    if (!window.matchMedia('(min-width: 1024px)').matches) document.querySelector('main')?.scrollTo(0, 0);
  };

  const side = (opened || writing) && (
    <>
      {opened && (
        <article key={opened.id} className="p-4 duration-200 animate-in fade-in slide-in-from-bottom-2 xl:p-5">
          <Button variant="ghost" size="sm" className="-ml-3 mb-1 text-muted-foreground lg:hidden" onClick={() => open(null)}><ChevronLeft /> Retour à la liste</Button>
          <DetailHeader look="facture" label="Attestation" type={describeInvoice(opened).label} title={`Facture ${getInvoiceLabel(opened)}`} note={formatDateSafe(opened.invoice_date)}>
            <Button variant="ghost" size="icon" aria-label="Fermer l'attestation" className="max-lg:hidden" onClick={() => open(null)}><X /></Button>
          </DetailHeader>
          <InvoiceDetails invoice={opened} patient={patient} onChanged={() => {}} />
        </article>
      )}
      {writing && <div className={cn(opened && 'hidden')}>{writing}</div>}
    </>
  );

  return (
    <Panes look="facture" label="Attestations du patient" side={side} isReading={Boolean(opened)}>
      {isLoading ? <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement" /></div> : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-3 text-orange-900">
          <p className="flex-1">Les attestations n&apos;ont pas pu être lues.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : (
        <>
          <Due due={due} invoices={invoices} />
          {byYear(invoices.slice(0, limit)).map(([year, list]) => (
            <section key={year}>
              <h3 className="mb-1.5 px-1 text-sm font-semibold text-muted-foreground">{year || 'Sans date'}</h3>
              <ul className="space-y-2">
                {list.map((invoice) => (
                  <Row key={invoice.id} invoice={invoice} isSelected={invoice.id === openId} author={authorsOf(invoice)} withDoctor={hasSeveralDoctors} onOpen={() => open(invoice.id)} hasPayColumn={canCreate && due > 0} onPay={() => setPaying(invoice)} />
                ))}
              </ul>
            </section>
          ))}
          {invoices.length > limit && <Button variant="outline" onClick={() => setLimit(invoices.length)}>Voir les {invoices.length} attestations</Button>}
        </>
      )}
      {paying && <PaidDialog invoice={paying} onClose={() => setPaying(null)} />}
    </Panes>
  );
}
