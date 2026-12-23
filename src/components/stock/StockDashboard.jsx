import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Package,
  AlertTriangle,
  Plus,
  ShoppingCart,
  FileText
} from 'lucide-react';

import StockList from './StockList';
import StockForm from './StockForm';
import StockAlerts from './StockAlerts';
import StockOrders from './StockOrders';
import StockMovements from './StockMovements';
import { getQuantity, isExpired, isExpiringSoon, isLowStock, isOutOfStock } from './stockUtils';
import StatStrip from '../StatStrip';

export default function StockDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [showAddForm, setShowAddForm] = useState(false);
  const [productToOrder, setProductToOrder] = useState(null);

  const { data: stocks = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['stocks'],
    queryFn: () => base44.entities.Stock.list('-created_date', 1000)
  });

  const handleOrder = (stock) => {
    setProductToOrder(stock);
    setActiveTab('orders');
  };

  // Calculer les statistiques
  const stats = React.useMemo(() => {
    const outOfStock = stocks.filter(isOutOfStock);
    // Sans quantité restante, il n'y a plus rien de périmé à retirer.
    const expired = stocks.filter(s => !isOutOfStock(s) && isExpired(s));
    const expiringSoon = stocks.filter(s => !isOutOfStock(s) && isExpiringSoon(s));
    const lowStock = stocks.filter(isLowStock);

    const totalValue = stocks.reduce((sum, s) => sum + (getQuantity(s) * (s.purchase_price || 0)), 0);
    const totalItems = stocks.reduce((sum, s) => sum + getQuantity(s), 0);

    return {
      total: stocks.length,
      totalItems,
      totalValue,
      lowStock,
      outOfStock,
      expiringSoon,
      expired,
      alertCount: lowStock.length + outOfStock.length + expiringSoon.length + expired.length
    };
  }, [stocks]);

  const alertSummary = [
    stats.outOfStock.length > 0 && `${stats.outOfStock.length} rupture(s)`,
    stats.lowStock.length > 0 && `${stats.lowStock.length} stock(s) bas`,
    stats.expired.length > 0 && `${stats.expired.length} produit(s) expiré(s)`,
    stats.expiringSoon.length > 0 && `${stats.expiringSoon.length} expiration(s) proche(s)`
  ].filter(Boolean).join(', ');

  if (isError) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-red-600">Impossible de charger le stock.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Gestion des stocks</h1>
          <p className="mt-1 text-sm text-muted-foreground">Médicaments et fournitures médicales</p>
        </div>
        <Button onClick={() => setShowAddForm(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Ajouter un produit
        </Button>
      </div>

      {/* Alertes urgentes */}
      {stats.alertCount > 0 && (
        <Alert className="bg-orange-50 border-orange-200">
          <AlertTriangle className="w-4 h-4 text-orange-600" />
          <AlertDescription className="text-orange-800">
            <strong>{stats.alertCount} alerte(s) :</strong> {alertSummary}
          </AlertDescription>
        </Alert>
      )}

      {/* Stats cards */}
      <StatStrip
        items={[
          { label: 'Produits référencés', value: stats.total },
          { label: 'Stocks critiques', value: stats.lowStock.length + stats.outOfStock.length, tone: stats.lowStock.length + stats.outOfStock.length > 0 ? 'danger' : undefined },
          { label: 'Expirés ou bientôt expirés', value: stats.expiringSoon.length + stats.expired.length, tone: stats.expiringSoon.length + stats.expired.length > 0 ? 'warning' : undefined },
          { label: 'Valeur du stock', value: `${stats.totalValue.toFixed(0)} €` },
        ]}
      />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview" className="gap-2">
            <Package className="w-4 h-4" />
            Inventaire
          </TabsTrigger>
          <TabsTrigger value="alerts" className="gap-2">
            <AlertTriangle className="w-4 h-4" />
            Alertes
            {stats.alertCount > 0 && (
              <Badge variant="destructive" className="ml-1 text-xs">{stats.alertCount}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="orders" className="gap-2">
            <ShoppingCart className="w-4 h-4" />
            Commandes
          </TabsTrigger>
          <TabsTrigger value="movements" className="gap-2">
            <FileText className="w-4 h-4" />
            Mouvements
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <StockList stocks={stocks} isLoading={isLoading} />
        </TabsContent>

        <TabsContent value="alerts" className="mt-4">
          <StockAlerts 
            lowStock={stats.lowStock}
            outOfStock={stats.outOfStock}
            expiringSoon={stats.expiringSoon}
            expired={stats.expired}
            onOrder={handleOrder}
          />
        </TabsContent>

        <TabsContent value="orders" className="mt-4">
          <StockOrders
            stocks={stocks}
            productToOrder={productToOrder}
            onProductHandled={() => setProductToOrder(null)}
          />
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <StockMovements />
        </TabsContent>
      </Tabs>

      {/* Modal ajout produit */}
      {showAddForm && (
        <StockForm 
          isOpen={showAddForm}
          onClose={() => setShowAddForm(false)}
        />
      )}
    </div>
  );
}