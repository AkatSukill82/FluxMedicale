import { base44 } from '@/api/base44Client';
import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Activity, 
  CheckCircle2,
  Shield,
  Download,
  RefreshCw,
  Server,
  Lock
} from 'lucide-react';

import ModuleInventory from '@/components/health/ModuleInventory';
import ModuleTests from '@/components/health/ModuleTests';
import SecurityCheck from '@/components/health/SecurityCheck';
import { useHealthCheck } from '@/components/health/useHealthCheck';
import IntegrationInventory from '@/components/integrations/IntegrationInventory';

export default function HealthPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [auditCount24h, setAuditCount24h] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  
  const { 
    moduleStatuses, 
    testResults, 
    isRunningTests, 
    runAllTests,
    exportReport 
  } = useHealthCheck();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const user = await base44.auth.me();
      setCurrentUser(user);
      
      // Compter les logs d'audit des dernières 24h
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const recentLogs = await base44.entities.AuditLog.filter({ timestamp: { $gte: yesterday } }, '-timestamp');
      setAuditCount24h(recentLogs.length);
    } catch (error) {
      console.error('Erreur chargement:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Vérification des permissions - seuls les admin
  if (currentUser && currentUser.role !== 'admin') {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <Shield className="w-16 h-16 mx-auto text-red-400 mb-4" />
          <h3 className="text-lg font-semibold text-slate-900 mb-2">Accès restreint</h3>
          <p className="text-slate-600">Seuls les administrateurs peuvent accéder à cette page.</p>
        </div>
      </div>
    );
  }

  const modules = Object.values(moduleStatuses);
  const operationalCount = modules.filter(m => m.status === 'OK').length;
  const results = Object.values(testResults);
  const passedCount = results.filter(r => r.success).length;

  // L'état global repose sur les tests exécutés, jamais sur une supposition.
  const overallStatus = results.length === 0
    ? { label: 'Non testé', color: 'text-slate-600', bg: 'bg-slate-100' }
    : passedCount === results.length
      ? { label: 'Bon', color: 'text-green-600', bg: 'bg-green-100' }
      : { label: 'À corriger', color: 'text-red-600', bg: 'bg-red-100' };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Santé du système</h1>
          <p className="text-slate-600">Fonctionnement de l'application et état des connecteurs</p>
        </div>
        <div className="flex gap-3">
          <Button 
            onClick={runAllTests} 
            disabled={isRunningTests}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {isRunningTests ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                Tests en cours...
              </>
            ) : (
              <>
                <Activity className="w-4 h-4 mr-2" />
                Lancer tous les tests
              </>
            )}
          </Button>
          <Button 
            variant="outline" 
            onClick={exportReport}
            className="flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            Exporter le rapport
          </Button>
        </div>
      </div>

      {/* Vue d'ensemble */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">État Global</p>
                <p className={`text-2xl font-bold ${overallStatus.color}`}>
                  {overallStatus.label}
                </p>
              </div>
              <div className={`p-3 rounded-full ${overallStatus.bg}`}>
                <Server className={`w-6 h-6 ${overallStatus.color}`} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Modules opérationnels</p>
                <p className="text-2xl font-bold text-slate-900">
                  {operationalCount} / {modules.length}
                </p>
              </div>
              <CheckCircle2 className="w-8 h-8 text-green-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Tests Réussis</p>
                <p className="text-2xl font-bold text-slate-900">
                  {results.length === 0 ? '–' : `${passedCount} / ${results.length}`}
                </p>
              </div>
              <Activity className="w-8 h-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-600">Audit 24h</p>
                <p className="text-2xl font-bold text-slate-900">{isLoading ? '…' : auditCount24h}</p>
              </div>
              <Lock className="w-8 h-8 text-purple-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Onglets */}
      <Tabs defaultValue="inventory" className="w-full">
        <TabsList className="grid w-full h-auto grid-cols-2 md:grid-cols-4">
          <TabsTrigger value="inventory">Inventaire Modules</TabsTrigger>
          <TabsTrigger value="integrations">Intégrations</TabsTrigger>
          <TabsTrigger value="tests">Tests</TabsTrigger>
          <TabsTrigger value="security">Sécurité & Conformité</TabsTrigger>
        </TabsList>

        <TabsContent value="inventory">
          <ModuleInventory moduleStatuses={moduleStatuses} />
        </TabsContent>

        <TabsContent value="integrations">
          <IntegrationInventory />
        </TabsContent>

        <TabsContent value="tests">
          <ModuleTests 
            testResults={testResults} 
            isRunningTests={isRunningTests}
            onRunTests={runAllTests}
          />
        </TabsContent>

        <TabsContent value="security">
          <SecurityCheck auditCount24h={auditCount24h} />
        </TabsContent>
      </Tabs>

      {/* Note de conformité */}
      <Card className="bg-blue-50 border-blue-200">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-blue-600 mt-0.5" />
            <div>
              <h4 className="font-semibold text-blue-900 mb-1">Services eHealth</h4>
              <p className="text-sm text-blue-700">
                Les connecteurs marqués « simulé » n'échangent aucune donnée avec les services belges : rien n'est
                transmis à Recip-e, MyCareNet, eHealthBox ou aux hubs. L'onglet « Intégrations » précise ce que cela implique.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}