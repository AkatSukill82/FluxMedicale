import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  AlertTriangle, 
  Package, 
  Clock, 
  XCircle,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { formatDateSafe } from '@/components/facturation/invoiceUtils';
import { applyMovement, getQuantity, invalidateStock, readStock } from './stockUtils';

function AlertSection({ title, icon: Icon, items, color, actionLabel, onAction, disabled }) {
  if (items.length === 0) return null;

  return (
    <Card className={`border-l-4 ${color}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Icon className="w-4 h-4" />
          {title}
          <Badge variant="secondary">{items.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.map(item => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 p-2 bg-slate-50 rounded"
          >
            <div>
              <p className="font-medium text-sm">{item.product_name}</p>
              <p className="text-xs text-muted-foreground">
                {getQuantity(item)} {item.unit || 'unité'}(s) en stock
                {item.expiry_date && (
                  <> • Exp: {formatDateSafe(item.expiry_date)}</>
                )}
              </p>
            </div>
            {onAction && (
              <Button size="sm" variant="outline" disabled={disabled} onClick={() => onAction(item)}>
                {actionLabel}
              </Button>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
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
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Package className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>Aucune alerte de stock</p>
        <p className="text-sm">Tous les produits sont en ordre</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <AlertSection
        title="Rupture de stock"
        icon={XCircle}
        items={outOfStock}
        color="border-l-red-500"
        actionLabel="Commander"
        onAction={onOrder}
      />

      <AlertSection
        title="Stock bas"
        icon={AlertTriangle}
        items={lowStock}
        color="border-l-orange-500"
        actionLabel="Commander"
        onAction={onOrder}
      />

      <AlertSection
        title="Produits expirés"
        icon={Trash2}
        items={expired}
        color="border-l-red-500"
        actionLabel="Retirer"
        onAction={handleRemoveExpired}
        disabled={removeExpiredMutation.isPending}
      />

      <AlertSection
        title="Expiration proche (30 jours ou moins)"
        icon={Clock}
        items={expiringSoon}
        color="border-l-yellow-500"
      />
    </div>
  );
}