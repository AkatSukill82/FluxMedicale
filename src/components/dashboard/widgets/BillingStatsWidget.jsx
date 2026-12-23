import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatCents, getBalance, getCollected, isBillable, isUnpaid } from '../../facturation/invoiceUtils';
import WidgetCard from '../WidgetCard';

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

  const lignes = [
    { label: 'Facturé', value: formatCents(totalFacture), detail: `${invoices.length} facture${invoices.length > 1 ? 's' : ''}` },
    { label: 'Encaissé', value: formatCents(totalPaye), detail: totalFacture > 0 ? `${Math.round((totalPaye / totalFacture) * 100)} %` : '' },
    { label: 'À encaisser', value: formatCents(resteDu), detail: `${enAttente} facture${enAttente > 1 ? 's' : ''}` },
  ];

  return (
    <WidgetCard
      title="Facturation du mois"
      aside={format(today, 'MMMM yyyy', { locale: fr })}
      isLoading={isLoading}
      isError={isError}
      onRetry={refetch}
      empty={invoices.length === 0 && 'Aucune facture ce mois-ci.'}
    >
      <dl className="divide-y">
        {lignes.map(({ label, value, detail }) => (
          <div key={label} className="flex items-baseline gap-3 px-5 py-3">
            <dt className="flex-1">{label}</dt>
            <dd className="text-sm text-muted-foreground">{detail}</dd>
            <dd className="tabular w-28 text-right text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </WidgetCard>
  );
}
