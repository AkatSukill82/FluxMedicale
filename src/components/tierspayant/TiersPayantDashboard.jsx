import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  CreditCard,
  FileText,
  Send,
  XCircle,
  Clock,
  AlertTriangle,
  Euro,
  TrendingUp,
  Building2,
  Plus,
  Loader2,
  RefreshCw
} from 'lucide-react';
import TiersPayantFacturesList from './TiersPayantFacturesList';
import TiersPayantLotsList from './TiersPayantLotsList';
import MutuelleConventionsManager from './MutuelleConventionsManager';
import TiersPayantStats from './TiersPayantStats';
import CreateTiersPayantModal from './CreateTiersPayantModal';
import OverdueInvoicesAlert from './OverdueInvoicesAlert';
import BankReconciliation from './BankReconciliation';
import MyCareNetPaymentTracker from './MyCareNetPaymentTracker';
import TiersPayantDetailModal from './TiersPayantDetailModal';
import { useBillingAccess } from '@/components/facturation/invoiceUtils';
import { formatEuros, getReceived, getRemaining, isAwaitingPayment, isLate, todayStr } from './tiersPayantUtils';

export default function TiersPayantDashboard() {
  const [activeTab, setActiveTab] = useState('factures');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailFacture, setDetailFacture] = useState(null);
  const { canCreate, canEdit } = useBillingAccess();

  // Charger les factures TP
  const {
    data: factures = [], isLoading: loadingFactures, isError: facturesError, refetch: refetchFactures
  } = useQuery({
    queryKey: ['tiersPayantFactures'],
    queryFn: () => base44.entities.TiersPayantFacture.list('-date_facturation', 1000)
  });

  // Charger les lots
  const { data: lots = [] } = useQuery({
    queryKey: ['tiersPayantLots'],
    queryFn: () => base44.entities.TiersPayantLot.list('-date_creation', 200)
  });

  // Charger les conventions actives (clé distincte de la liste complète de l'onglet Conventions)
  const { data: conventions = [] } = useQuery({
    queryKey: ['mutuelleConventions', 'actives'],
    queryFn: () => base44.entities.MutuelleConvention.filter({ actif: true })
  });

  // Calculer les statistiques. « En attente » couvre tout ce que la mutuelle
  // doit encore : envoyé, accepté, et le solde des paiements partiels.
  const enAttente = factures.filter(isAwaitingPayment);
  const moisCourant = todayStr().slice(0, 7);
  const stats = {
    enAttente: enAttente.length,
    montantEnAttente: enAttente.reduce((sum, f) => sum + getRemaining(f), 0),
    aEnvoyer: factures.filter(f => f.statut === 'brouillon').length,
    refusees: factures.filter(f => f.statut === 'refusee' || f.statut === 'contestee').length,
    overdue: factures.filter(isLate).length,
    payesCeMois: factures
      .filter(f => ['payee', 'partielle'].includes(f.statut) && f.date_paiement?.startsWith(moisCourant))
      .reduce((sum, f) => sum + getReceived(f), 0)
  };

  if (loadingFactures) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (facturesError) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-red-600">Impossible de charger les factures tiers payant.</p>
        <Button variant="outline" onClick={() => refetchFactures()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <CreditCard className="w-7 h-7 text-blue-600" />
            Gestion Tiers Payant
          </h2>
          <p className="text-muted-foreground">
            Facturation mutuelles, suivi des paiements et conventions
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => refetchFactures()}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Actualiser
          </Button>
          {canCreate && (
            <Button onClick={() => setShowCreateModal(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Nouvelle facture TP
            </Button>
          )}
        </div>
      </div>

      {/* Statistiques rapides */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-blue-600 font-medium">En attente</p>
                <p className="text-2xl font-bold text-blue-900">{stats.enAttente}</p>
                <p className="text-xs text-blue-700">{formatEuros(stats.montantEnAttente)}</p>
              </div>
              <Clock className="w-8 h-8 text-blue-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-orange-50 to-orange-100 border-orange-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-orange-600 font-medium">À envoyer</p>
                <p className="text-2xl font-bold text-orange-900">{stats.aEnvoyer}</p>
                <p className="text-xs text-orange-700">factures brouillon</p>
              </div>
              <FileText className="w-8 h-8 text-orange-400" />
            </div>
          </CardContent>
        </Card>

        <Card className={`bg-gradient-to-br ${stats.overdue > 0 ? 'from-red-100 to-red-200 border-red-300 animate-pulse' : 'from-red-50 to-red-100 border-red-200'}`}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-red-600 font-medium">Impayées &gt;60j</p>
                <p className="text-2xl font-bold text-red-900">{stats.overdue}</p>
                <p className="text-xs text-red-700">action requise</p>
              </div>
              <AlertTriangle className="w-8 h-8 text-red-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-red-50 to-red-100 border-red-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-red-600 font-medium">Refusées</p>
                <p className="text-2xl font-bold text-red-900">{stats.refusees}</p>
                <p className="text-xs text-red-700">à traiter</p>
              </div>
              <XCircle className="w-8 h-8 text-red-400" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-emerald-50 to-emerald-100 border-emerald-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-emerald-600 font-medium">Reçu ce mois</p>
                <p className="text-2xl font-bold text-emerald-900">{formatEuros(stats.payesCeMois)}</p>
                <p className="text-xs text-emerald-700">paiements mutuelles</p>
              </div>
              <TrendingUp className="w-8 h-8 text-emerald-400" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Overdue alert banner — always visible if there are overdue invoices */}
      <OverdueInvoicesAlert factures={factures} onSelectFacture={setDetailFacture} canEdit={canEdit} />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="factures" className="gap-2">
            <FileText className="w-4 h-4" />
            Factures TP
            {stats.aEnvoyer > 0 && (
              <Badge variant="secondary" className="ml-1">{stats.aEnvoyer}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="suivi_mcn" className="gap-2">
            <Send className="w-4 h-4" />
            Suivi MyCareNet
          </TabsTrigger>
          {canEdit && (
            <TabsTrigger value="reconciliation" className="gap-2 relative">
              <Euro className="w-4 h-4" />
              Réconciliation
            </TabsTrigger>
          )}
          <TabsTrigger value="lots" className="gap-2">
            <FileText className="w-4 h-4" />
            Lots d'envoi
          </TabsTrigger>
          <TabsTrigger value="conventions" className="gap-2">
            <Building2 className="w-4 h-4" />
            Conventions
          </TabsTrigger>
          <TabsTrigger value="stats" className="gap-2">
            <TrendingUp className="w-4 h-4" />
            Statistiques
          </TabsTrigger>
        </TabsList>

        <TabsContent value="factures" className="mt-6">
          <TiersPayantFacturesList 
            factures={factures} 
            onRefresh={refetchFactures}
          />
        </TabsContent>

        <TabsContent value="suivi_mcn" className="mt-6">
          <MyCareNetPaymentTracker />
        </TabsContent>

        <TabsContent value="reconciliation" className="mt-6">
          <BankReconciliation factures={factures} />
        </TabsContent>

        <TabsContent value="lots" className="mt-6">
          <TiersPayantLotsList lots={lots} factures={factures} />
        </TabsContent>

        <TabsContent value="conventions" className="mt-6">
          <MutuelleConventionsManager />
        </TabsContent>

        <TabsContent value="stats" className="mt-6">
          <TiersPayantStats factures={factures} />
        </TabsContent>
      </Tabs>

      {/* Détail ouvert depuis les alertes de retard */}
      {detailFacture && (
        <TiersPayantDetailModal
          facture={detailFacture}
          isOpen={!!detailFacture}
          onClose={() => setDetailFacture(null)}
        />
      )}

      {/* Modal création */}
      <CreateTiersPayantModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        conventions={conventions}
        onSuccess={() => {
          refetchFactures();
          setShowCreateModal(false);
        }}
      />
    </div>
  );
}