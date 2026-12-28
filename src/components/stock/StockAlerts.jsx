import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import EmptyState from '../EmptyState';
import { AlertTriangle, Clock, PackageCheck, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { formatDateSafe } from '@/components/facturation/invoiceUtils';
import { applyMovement, getQuantity, invalidateStock, readStock } from './stockUtils';

function AlertSection({ title, icon: Icon, items, color, actionLabel, onAction, disabled }) {
  if (items.length === 0) return null;

  return (
    <section className={cn('space-y-2 rounded-3xl p-3', color)}>
      <h2 className="flex items-center gap-2 px-1 text-lg font-semibold"><Icon aria-hidden="true" className="h-5 w-5 shrink-0" /> <span>{title}</span> <span className="tabular font-normal">{items.length}</span></h2>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex min-h-14 items-center gap-3 rounded-xl bg-card px-4 py-2 text-foreground">
            <div className="min-w-0 flex-1">
              <p translate="no" className="break-words font-semibold">{item.product_name}</p>
              <p className="tabular text-sm text-muted-foreground"><span>{getQuantity(item)} {item.unit || 'unité'}(s) en stock</span>{item.expiry_date && <>, <span>expire le {formatDateSafe(item.expiry_date)}</span></>}</p>
            </div>
            {onAction && <Button size="sm" variant="outline" disabled={disabled} onClick={() => onAction(item)}>{actionLabel}</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function StockAlerts({ lowStock, outOfStock, expiringSoon, expired, onOrder }) {
  const queryClient = useQueryClient();

  // Marquer un produit expiré comme retiré
  const removeExpiredMutation = useMutation({
    mutationFn: async (stock) => {
      const currentUser = await base44.auth.me();
      const current = await readStock(stock.id);
      return applyMovement({
        stockId: stock.id,
        type: 'perime',
        quantity: getQuantity(current),
        reason: 'Produit expiré - retiré du stock',
        userEmail: currentUser.email
      });
    },
    onSuccess: () => toast.success('Produit retiré du stock'),
    onError: (error) => toast.error('Le produit n\'a pas pu être retiré', { description: plainError(error) }),
    onSettled: () => invalidateStock(queryClient)
  });

  const handleRemoveExpired = async (item) => {
    if (await ask({
      title: `Retirer du stock ${getQuantity(item)} ${item.unit || 'unité'}(s) de ${item.product_name} ?`,
      confirm: 'Retirer',
    })) {
      removeExpiredMutation.mutate(item);
    }
  };

  const hasAlerts = lowStock.length > 0 || outOfStock.length > 0 || expiringSoon.length > 0 || expired.length > 0;

  if (!hasAlerts) {
    return <EmptyState icon={PackageCheck} tone="menthe" title="Tout est en ordre" text="Aucun produit ne manque et aucune date n'approche." className="rounded-3xl bg-secondary/60" />;
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <AlertSection
        title="Rupture de stock"
        icon={XCircle}
        items={outOfStock}
        color="bg-red-50 text-red-800"
        actionLabel="Commander"
        onAction={onOrder}
      />

      <AlertSection
        title="Stock bas"
        icon={AlertTriangle}
        items={lowStock}
        color="bg-orange-50 text-orange-800"
        actionLabel="Commander"
        onAction={onOrder}
      />

      <AlertSection
        title="Produits expirés"
        icon={Trash2}
        items={expired}
        color="bg-red-50 text-red-800"
        actionLabel="Retirer"
        onAction={handleRemoveExpired}
        disabled={removeExpiredMutation.isPending}
      />

      <AlertSection
        title="Expiration proche (30 jours ou moins)"
        icon={Clock}
        items={expiringSoon}
        color="bg-yellow-50 text-yellow-800"
      />
    </div>
  );
}