import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatCents, getBalance, getCollected, isBillable, isUnpaid } from '../../facturation/invoiceUtils';
import WidgetCard from '../WidgetCard';
import { Euro } from 'lucide-react';

export default function BillingStatsWidget() {
  const today = new Date();
  const mois = format(today, 'yyyy-MM');

  const { data: invoices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['monthly-invoices', mois],
    queryFn: async () => {
      const all = await base44.entities.Invoice.list('-invoice_date');
      // Brouillons, factures annulées et notes de crédit ne sont pas du chiffre facturé.
      return all.filter(inv => inv.invoice_date?.startsWith(mois) && isBillable(inv));
    }
  });

  // Montants en centimes, paiements partiels compris.
  const totalFacture = invoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0);
  const totalPaye = invoices.reduce((sum, inv) => sum + getCollected(inv), 0);
  const resteDu = invoices.reduce((sum, inv) => sum + getBalance(inv), 0);
  const enAttente = invoices.filter(isUnpaid).length;

  const part = totalFacture > 0 ? Math.min(100, Math.round((totalPaye / totalFacture) * 100)) : 0;

  const lignes = [
    { label: 'Facturé', value: formatCents(totalFacture), detail: `${invoices.length} facture${invoices.length > 1 ? 's' : ''}` },
    { label: 'Encaissé', value: formatCents(totalPaye), detail: '' },
    { label: 'À encaisser', value: formatCents(resteDu), detail: `${enAttente} facture${enAttente > 1 ? 's' : ''}` },
  ];

  return (
    <WidgetCard
      title="Facturation du mois"
      icon={Euro}
      tone="lilas"
      aside={format(today, 'MMMM yyyy', { locale: fr })}
      isLoading={isLoading}
      isError={isError}
      onRetry={refetch}
      empty={invoices.length === 0 && 'Aucune facture ce mois-ci.'}
    >
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`${part} % encaissé`}>
          <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
            <circle cx="18" cy="18" r="15" pathLength="100" fill="none" strokeWidth="6" className="stroke-white" />
            {part > 0 && <circle cx="18" cy="18" r="15" pathLength="100" fill="none" strokeWidth="6" strokeDasharray={`${part} 100`} className="stroke-primary" />}
          </svg>
          <span className="tabular absolute inset-0 grid place-items-center text-xl font-extrabold">{part} %</span>
        </div>
        <dl className="min-w-[12rem] flex-1 space-y-2">
          {lignes.map(({ label, value, detail }) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <dt className="font-semibold">{label}{detail && <span className="ml-2 text-sm font-medium text-muted-foreground">{detail}</span>}</dt>
              <dd className="tabular text-lg font-extrabold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </WidgetCard>
  );
}
