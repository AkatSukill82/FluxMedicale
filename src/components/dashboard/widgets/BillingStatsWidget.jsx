import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Euro, TrendingUp, Clock, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatCents, getBalance, getCollected, isBillable, isUnpaid } from '../../facturation/invoiceUtils';

export default function BillingStatsWidget() {
  const today = new Date();
  const mois = format(today, 'yyyy-MM');

  const { data: invoices = [], isLoading, isError } = useQuery({
    queryKey: ['monthly-invoices', mois],
    queryFn: async () => {
      const all = await base44.entities.Invoice.list('-invoice_date');
      // Brouillons, factures annulées et notes de crédit ne sont pas du chiffre facturé.
      return all.filter(inv => inv.invoice_date?.startsWith(mois) && isBillable(inv));
    }
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (isError) {
    return <p role="alert" className="text-center py-8 text-sm text-slate-500">Facturation indisponible</p>;
  }

  // Montants en centimes, paiements partiels compris.
  const totalFacture = invoices.reduce((sum, inv) => sum + (inv.total_amount || 0), 0);
  const totalPaye = invoices.reduce((sum, inv) => sum + getCollected(inv), 0);
  const resteDu = invoices.reduce((sum, inv) => sum + getBalance(inv), 0);
  const enAttente = invoices.filter(isUnpaid).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="p-4 bg-blue-50 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <Euro className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-semibold text-blue-900">Total facturé</span>
          </div>
          <p className="text-2xl font-bold text-blue-600">
            {formatCents(totalFacture)}
          </p>
          <p className="text-xs text-blue-700 mt-1">
            {invoices.length} facture(s)
          </p>
        </div>

        <div className="p-4 bg-green-50 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-green-600" />
            <span className="text-xs font-semibold text-green-900">Payé</span>
          </div>
          <p className="text-2xl font-bold text-green-600">
            {formatCents(totalPaye)}
          </p>
          <p className="text-xs text-green-700 mt-1">
            {totalFacture > 0 ? Math.round((totalPaye / totalFacture) * 100) : 0} % encaissé
          </p>
        </div>
      </div>

      <div className="p-4 bg-orange-50 rounded-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-600" />
            <span className="text-sm font-semibold text-orange-900">Factures à encaisser</span>
          </div>
          <span className="text-2xl font-bold text-orange-600">{enAttente}</span>
        </div>
        <p className="text-xs text-orange-700 mt-2">
          {formatCents(resteDu)} à encaisser
        </p>
      </div>

      <p className="text-xs text-center text-slate-500">
        {format(today, 'MMMM yyyy', { locale: fr })}
      </p>
    </div>
  );
}