import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { 
  Plus, 
  ShoppingCart, 
  Send, 
  Check,
  X,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { formatDateSafe, generateInvoiceNumber } from '@/components/facturation/invoiceUtils';
import {
  applyMovement, getMinQuantity, getQuantity, getSuggestedOrder, invalidateStock, todayStr
} from './stockUtils';
import { formatEuros } from '@/lib/money';

const STATUS_CONFIG = {
  brouillon: { label: 'Brouillon', color: 'bg-slate-100 text-slate-800' },
  envoyee: { label: 'Envoyée', color: 'bg-blue-100 text-blue-800' },
  confirmee: { label: 'Confirmée', color: 'bg-purple-100 text-purple-800' },
  livree: { label: 'Livrée', color: 'bg-green-100 text-green-800' },
  annulee: { label: 'Annulée', color: 'bg-red-100 text-red-800' }
};

/** Total en euros, calculé en centimes pour éviter les écarts d'arrondi. */
const getOrderTotal = (items) =>
  items.reduce((sum, i) => sum + (Number(i.quantity_ordered) || 0) * Math.round((Number(i.unit_price) || 0) * 100), 0) / 100;

const toOrderItem = (stock) => ({
  stock_id: stock.id,
  product_name: stock.product_name,
  quantity_ordered: getSuggestedOrder(stock),
  unit_price: stock.purchase_price || 0
});

export default function StockOrders({ stocks = [], productToOrder = null, onProductHandled }) {
  const queryClient = useQueryClient();
  const [showCreateOrder, setShowCreateOrder] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState([]);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['stockOrders'],
    queryFn: () => base44.entities.StockOrder.list('-created_date', 100)
  });

  // Ouverture depuis « Commander » dans les alertes
  useEffect(() => {
    if (!productToOrder) return;
    setSelectedProducts([toOrderItem(productToOrder)]);
    setShowCreateOrder(true);
    onProductHandled?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productToOrder]);

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => base44.entities.StockOrder.update(id, { status }),
    onSuccess: (_, { status }) => {
      queryClient.invalidateQueries({ queryKey: ['stockOrders'] });
      toast.success(
        status === 'envoyee' ? 'Commande marquée comme envoyée'
          : status === 'confirmee' ? 'Commande confirmée' : 'Commande annulée',
        status === 'envoyee' ? { description: 'Aucun message n\'est envoyé au fournisseur depuis l\'application.' } : undefined
      );
    },
    onError: (error) => toast.error('La commande n\'a pas pu être modifiée', { description: plainError(error) })
  });

  const receiveMutation = useMutation({
    mutationFn: async (orderId) => {
      const currentUser = await base44.auth.me();
      const [order] = await base44.entities.StockOrder.filter({ id: orderId });
      if (!order || ['livree', 'annulee'].includes(order.status)) {
        throw new Error('Cette commande est déjà clôturée.');
      }

      // quantity_received est enregistré article par article : une réception
      // interrompue reprend où elle s'est arrêtée, sans entrée en double.
      const items = (order.items || []).map(item => ({ ...item }));
      const missing = [];
      for (const item of items) {
        const quantity = (item.quantity_ordered || 0) - (item.quantity_received || 0);
        if (quantity <= 0) continue;
        if (!stocks.some(s => s.id === item.stock_id)) {
          missing.push(item.product_name);
          continue;
        }
        await applyMovement({
          stockId: item.stock_id,
          type: 'entree',
          quantity,
          reason: `Réception commande ${order.order_number || ''}`.trim(),
          userEmail: currentUser.email,
          orderId: order.id
        });
        item.quantity_received = item.quantity_ordered;
        await base44.entities.StockOrder.update(order.id, { items });
      }
      await base44.entities.StockOrder.update(order.id, { status: 'livree', delivery_date: todayStr() });
      return missing;
    },
    onSuccess: (missing) => {
      if (missing.length > 0) {
        toast.warning(`Commande réceptionnée, sauf les produits supprimés du stock : ${missing.join(', ')}`);
      } else {
        toast.success('Commande réceptionnée, stock mis à jour');
      }
    },
    onError: (error) => toast.error('La réception n\'est pas terminée', { description: plainError(error) }),
    onSettled: () => invalidateStock(queryClient)
  });

  const isBusy = statusMutation.isPending || receiveMutation.isPending;

  const handleReceive = async (order) => {
    if (await ask({
      title: `Réceptionner la commande ${order.order_number || ''} ?`,
      text: 'Les quantités commandées seront ajoutées au stock.',
      confirm: 'Réceptionner',
    })) {
      receiveMutation.mutate(order.id);
    }
  };

  const handleCancel = async (order) => {
    if (await ask({
      title: `Annuler la commande ${order.order_number || ''} ?`,
      confirm: 'Annuler la commande',
      cancel: 'La garder',
      danger: true,
    })) {
      statusMutation.mutate({ id: order.id, status: 'annulee' });
    }
  };

  // Produits en stock bas pour suggestion
  const lowStockProducts = stocks.filter(s => getQuantity(s) <= getMinQuantity(s));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {lowStockProducts.length} produit(s) à commander
          </p>
        </div>
        <Button onClick={() => setShowCreateOrder(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Nouvelle commande
        </Button>
      </div>

      {/* Suggestions de commande */}
      {lowStockProducts.length > 0 && (
        <Card className="border-orange-200 bg-orange-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-orange-800">
              <ShoppingCart className="w-4 h-4" />
              Produits à commander
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {lowStockProducts.slice(0, 5).map(p => (
                <Badge key={p.id} variant="outline" className="bg-white">
                  {p.product_name} ({getQuantity(p)}/{getMinQuantity(p)})
                </Badge>
              ))}
              {lowStockProducts.length > 5 && (
                <Badge variant="secondary">+{lowStockProducts.length - 5} autres</Badge>
              )}
            </div>
            <Button 
              size="sm" 
              className="mt-3"
              onClick={() => {
                setSelectedProducts(lowStockProducts.map(toOrderItem));
                setShowCreateOrder(true);
              }}
            >
              Créer commande pour tous
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Liste des commandes */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>N° Commande</TableHead>
              <TableHead>Fournisseur</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Articles</TableHead>
              <TableHead>Montant</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                  {isLoading ? 'Chargement...' : 'Aucune commande'}
                </TableCell>
              </TableRow>
            ) : (
              orders.map(order => (
                <TableRow key={order.id}>
                  <TableCell className="font-mono">{order.order_number || order.id.slice(0, 8)}</TableCell>
                  <TableCell>{order.supplier}</TableCell>
                  <TableCell>{formatDateSafe(order.order_date)}</TableCell>
                  <TableCell>{order.items?.length || 0} article(s)</TableCell>
                  <TableCell>{order.total_amount?.toFixed(2) || '0.00'}€</TableCell>
                  <TableCell>
                    <Badge className={STATUS_CONFIG[order.status]?.color}>
                      {STATUS_CONFIG[order.status]?.label || order.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {order.status === 'brouillon' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          title="Marquer comme envoyée au fournisseur"
                          onClick={() => statusMutation.mutate({ id: order.id, status: 'envoyee' })}
                        >
                          <Send className="w-3 h-3 mr-1" />
                          Marquer envoyée
                        </Button>
                      )}
                      {order.status === 'envoyee' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          title="Le fournisseur a confirmé la commande"
                          onClick={() => statusMutation.mutate({ id: order.id, status: 'confirmee' })}
                        >
                          <Check className="w-3 h-3 mr-1" />
                          Confirmer
                        </Button>
                      )}
                      {['envoyee', 'confirmee'].includes(order.status) && (
                        <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handleReceive(order)}>
                          {receiveMutation.isPending && receiveMutation.variables === order.id
                            ? <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            : <Check className="w-3 h-3 mr-1" />}
                          Réceptionner
                        </Button>
                      )}
                      {['brouillon', 'envoyee', 'confirmee'].includes(order.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          disabled={isBusy}
                          onClick={() => handleCancel(order)}
                          aria-label={`Annuler la commande ${order.order_number || ''}`}
                          title="Annuler la commande"
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Modal création commande */}
      {showCreateOrder && (
        <CreateOrderModal
          isOpen={showCreateOrder}
          onClose={() => {
            setShowCreateOrder(false);
            setSelectedProducts([]);
          }}
          stocks={stocks}
          initialItems={selectedProducts}
        />
      )}
    </div>
  );
}

function CreateOrderModal({ isOpen, onClose, stocks, initialItems = [] }) {
  const queryClient = useQueryClient();
  const [supplier, setSupplier] = useState('');
  const [items, setItems] = useState(initialItems);
  const [selectedStock, setSelectedStock] = useState('');

  const createMutation = useMutation({
    mutationFn: async () => {
      await base44.entities.StockOrder.create({
        order_number: generateInvoiceNumber('CMD'),
        supplier: supplier.trim(),
        status: 'brouillon',
        items: items.map(i => ({
          ...i,
          quantity_ordered: Number(i.quantity_ordered),
          quantity_received: 0,
          unit_price: Number(i.unit_price) || 0
        })),
        total_amount: total,
        order_date: todayStr()
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stockOrders'] });
      toast.success('Commande créée');
      onClose();
    },
    onError: (error) => toast.error('La commande n\'a pas pu être créée', { description: plainError(error) })
  });

  const addItem = () => {
    const stock = stocks.find(s => s.id === selectedStock);
    if (!stock || items.some(i => i.stock_id === selectedStock)) return;

    setItems([...items, toOrderItem(stock)]);
    setSelectedStock('');
  };

  const updateItem = (index, field, value) => {
    setItems(items.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const removeItem = (index) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const total = getOrderTotal(items);
  const itemsValid = items.length > 0
    && items.every(i => Number(i.quantity_ordered) > 0 && Number(i.unit_price || 0) >= 0);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingCart className="w-5 h-5" />
            Nouvelle commande
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Fournisseur</Label>
            <Input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Nom du fournisseur"
            />
          </div>

          {/* Ajouter un produit */}
          <div className="flex gap-2">
            <Select value={selectedStock} onValueChange={setSelectedStock}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Ajouter un produit..." />
              </SelectTrigger>
              <SelectContent>
                {stocks.map(s => (
                  <SelectItem key={s.id} value={s.id} disabled={items.some(i => i.stock_id === s.id)}>
                    {s.product_name} (stock: {getQuantity(s)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={addItem} disabled={!selectedStock} aria-label="Ajouter le produit">
              <Plus className="w-4 h-4" />
            </Button>
          </div>

          {/* Liste des articles */}
          {items.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produit</TableHead>
                    <TableHead className="w-24">Quantité</TableHead>
                    <TableHead className="w-28">Prix unit.</TableHead>
                    <TableHead className="w-24">Total</TableHead>
                    <TableHead className="w-12"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{item.product_name}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min="1"
                          value={item.quantity_ordered}
                          onChange={(e) => updateItem(idx, 'quantity_ordered', e.target.value)}
                          aria-label={`Quantité de ${item.product_name}`}
                          className="h-8"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.unit_price}
                          onChange={(e) => updateItem(idx, 'unit_price', e.target.value)}
                          aria-label={`Prix unitaire de ${item.product_name}`}
                          className="h-8"
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        {formatEuros(getOrderTotal([item]))}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10 text-red-500"
                          onClick={() => removeItem(idx)}
                          aria-label={`Retirer ${item.product_name}`}
                        >
                          ×
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="p-3 bg-slate-50 border-t flex justify-between">
                <span className="font-medium">Total</span>
                <span className="font-bold">{formatEuros(total)}</span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button 
            onClick={() => createMutation.mutate()} 
            disabled={!supplier.trim() || !itemsValid || createMutation.isPending}
          >
            {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Créer la commande
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}