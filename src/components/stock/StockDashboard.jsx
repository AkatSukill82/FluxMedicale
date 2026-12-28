import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Package, Plus } from 'lucide-react';

import StockList from './StockList';
import StockForm from './StockForm';
import StockAlerts from './StockAlerts';
import StockOrders from './StockOrders';
import StockMovements from './StockMovements';
import { getQuantity, isExpired, isExpiringSoon, isLowStock, isOutOfStock } from './stockUtils';
import EmptyState from '../EmptyState';
import { LoadingRows } from '../Loading';
import PageHeader from '../PageHeader';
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

  const critical = [stats.outOfStock.length > 0 && `${stats.outOfStock.length} rupture(s)`, stats.lowStock.length > 0 && `${stats.lowStock.length} stock(s) bas`].filter(Boolean).join(', ');
  const outdated = stats.expired.length > 0 ? `${stats.expired.length} produit(s) expiré(s)` : undefined;

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
        <p>Impossible de charger le stock.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  const add = <Button onClick={() => setShowAddForm(true)}><Plus /> Ajouter un produit</Button>;

  return (
    <div className="space-y-4">
      <PageHeader title="Gestion des stocks">{stocks.length > 0 && add}</PageHeader>

      {isLoading ? <LoadingRows label="Chargement du stock" className="rounded-3xl border p-3" /> : stocks.length === 0 ? (
        <EmptyState icon={Package} tone="menthe" title="Votre armoire est encore vide" text="Ajoutez vos vaccins, médicaments et fournitures. L'app vous prévient quand il en reste peu ou qu'une date approche." className="rounded-3xl bg-secondary/60 md:min-h-[60vh]">{add}</EmptyState>
      ) : <>
      <StatStrip
        items={[
          { label: 'Produits référencés', value: stats.total },
          { label: 'Stocks critiques', value: stats.lowStock.length + stats.outOfStock.length, hint: critical || undefined, tone: critical ? 'danger' : undefined },
          { label: 'Expirés ou bientôt expirés', value: stats.expiringSoon.length + stats.expired.length, hint: outdated, tone: stats.expiringSoon.length + stats.expired.length > 0 ? 'warning' : undefined },
          { label: 'Valeur du stock', value: `${stats.totalValue.toFixed(0)} €` },
        ]}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Inventaire</TabsTrigger>
          <TabsTrigger value="alerts">Alertes{stats.alertCount > 0 && <span className="tabular ml-1.5">{stats.alertCount}</span>}</TabsTrigger>
          <TabsTrigger value="orders">Commandes</TabsTrigger>
          <TabsTrigger value="movements">Mouvements</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <StockList stocks={stocks} />
        </TabsContent>

        <TabsContent value="alerts">
          <StockAlerts 
            lowStock={stats.lowStock}
            outOfStock={stats.outOfStock}
            expiringSoon={stats.expiringSoon}
            expired={stats.expired}
            onOrder={handleOrder}
          />
        </TabsContent>

        <TabsContent value="orders">
          <StockOrders
            stocks={stocks}
            productToOrder={productToOrder}
            onProductHandled={() => setProductToOrder(null)}
          />
        </TabsContent>

        <TabsContent value="movements">
          <StockMovements />
        </TabsContent>
      </Tabs>
      </>}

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