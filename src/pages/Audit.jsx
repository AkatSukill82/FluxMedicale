import { base44 } from '@/api/base44Client';
import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Shield, Search, Filter, Calendar } from "lucide-react";
import { format, isValid } from "date-fns";
import { fr } from "date-fns/locale";
import RBACGuard, { PERMISSIONS } from "../components/auth/RBACGuard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AuditSecurityPanel from '@/components/security/AuditSecurityPanel';
import GDPRRegistryPanel from '@/components/gdpr/GDPRRegistryPanel';
import HealthPanel from '@/components/health/HealthPanel';
import { downloadCsv } from '@/components/utils/csv';

/** Au-delà, l'affichage du tableau fige le navigateur ; l'export reste complet. */
const MAX_ROWS = 500;

/** Date locale formatée, ou texte neutre si l'horodatage est absent ou invalide. */
const formatDate = (value, pattern) => {
  const date = value ? new Date(value) : null;
  return date && isValid(date) ? format(date, pattern, { locale: fr }) : '';
};

export default function AuditPage() {
  const [logs, setLogs] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterUser, setFilterUser] = useState("all");
  const [filterAction, setFilterAction] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    loadCurrentUser();
    loadLogs();
  }, []);

  const loadCurrentUser = async () => {
    try {
      const user = await base44.auth.me();
      setCurrentUser(user);
    } catch (error) {
      console.error("Erreur chargement utilisateur:", error);
    } finally {
      setUserLoaded(true);
    }
  };

  const loadLogs = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const logData = await base44.entities.AuditLog.list("-timestamp");
      setLogs(logData);
    } catch (error) {
      console.error("Erreur chargement du journal d'audit:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const term = searchTerm.trim().toLowerCase();
  const filteredLogs = logs.filter(log => {
    const matchesSearch = !term || [log.action, log.user_email, log.target_entity, log.target_id, log.details]
      .some(value => String(value ?? '').toLowerCase().includes(term));
    const matchesUser = filterUser === "all" || log.user_email === filterUser;
    const matchesAction = filterAction === "all" || log.action?.split('_')[0] === filterAction;

    // Jours locaux, bornes incluses : comparer à minuit excluait tout le dernier jour.
    const day = formatDate(log.timestamp, 'yyyy-MM-dd');
    const matchesDateRange = (!startDate || day >= startDate) && (!endDate || (day && day <= endDate));

    return matchesSearch && matchesUser && matchesAction && matchesDateRange;
  });

  const exportToCSV = () => {
    downloadCsv(`audit_log_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.csv`, [
      ["Horodatage", "Utilisateur", "Action", "Entité", "ID entité", "Détails"],
      ...filteredLogs.map(log => [
        formatDate(log.timestamp, 'yyyy-MM-dd HH:mm:ss'),
        log.user_email,
        log.action,
        log.target_entity,
        log.target_id,
        log.details
      ])
    ]);
  };

  const today = format(new Date(), 'yyyy-MM-dd');
  const uniqueUsers = [...new Set(logs.map(log => log.user_email).filter(Boolean))].sort();
  const uniqueActions = [...new Set(logs.map(log => log.action?.split('_')[0]).filter(Boolean))].sort();

  // Évite d'afficher « Authentification requise » le temps de lire la session.
  if (!userLoaded) {
    return <p className="p-8 text-center text-muted-foreground">Chargement...</p>;
  }

  return (
    <RBACGuard user={currentUser} permission={PERMISSIONS.VIEW_AUDIT}>
      <div className="space-y-6">
      <Tabs defaultValue="main">
        <TabsList>
          <TabsTrigger value="main">📜 Journal d'audit</TabsTrigger>
          <TabsTrigger value="securite">🛡️ Sécurité</TabsTrigger>
          <TabsTrigger value="rgpd">📋 Registre RGPD</TabsTrigger>
          <TabsTrigger value="sante">❤️ Santé système</TabsTrigger>
        </TabsList>

        <TabsContent value="main" className="mt-4">
          <div className="space-y-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-2">Journal d'Audit</h1>
            <p className="text-muted-foreground">Traçabilité complète des actions système - Conformité RGPD</p>
          </div>
          <Button onClick={exportToCSV} disabled={filteredLogs.length === 0} className="shadow-lg">
            <Download className="w-4 h-4 mr-2" />
            Exporter CSV
          </Button>
        </div>

        {/* Statistiques */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Événements</p>
                  <p className="text-2xl font-bold text-foreground">{logs.length}</p>
                </div>
                <Shield className="w-8 h-8 text-blue-600" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Aujourd'hui</p>
                  <p className="text-2xl font-bold text-foreground">
                    {logs.filter(log => formatDate(log.timestamp, 'yyyy-MM-dd') === today).length}
                  </p>
                </div>
                <Calendar className="w-8 h-8 text-green-600" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Utilisateurs Actifs</p>
                  <p className="text-2xl font-bold text-foreground">{uniqueUsers.length}</p>
                </div>
                <Shield className="w-8 h-8 text-orange-600" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Filtrés</p>
                  <p className="text-2xl font-bold text-foreground">{filteredLogs.length}</p>
                </div>
                <Filter className="w-8 h-8 text-purple-600" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filtres */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5" />
              Filtres
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-4 h-4" />
                <Input
                  placeholder="Rechercher..."
                  aria-label="Rechercher dans le journal"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={filterUser} onValueChange={setFilterUser}>
                <SelectTrigger>
                  <SelectValue placeholder="Tous les utilisateurs" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les utilisateurs</SelectItem>
                  {uniqueUsers.map(user => (
                    <SelectItem key={user} value={user}>{user}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterAction} onValueChange={setFilterAction}>
                <SelectTrigger>
                  <SelectValue placeholder="Toutes les actions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les actions</SelectItem>
                  {uniqueActions.map(action => (
                    <SelectItem key={action} value={action}>{action}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                aria-label="Du"
                title="Du"
                max={endDate || undefined}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <Input
                type="date"
                aria-label="Au (inclus)"
                title="Au (inclus)"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Journal */}
        <Card className="shadow-lg">
          <CardHeader>
            <CardTitle>Événements d'audit ({filteredLogs.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Horodatage
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Utilisateur
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Action
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Cible
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Détails
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {loading ? (
                    <tr>
                      <td colSpan="5" className="text-center p-8 text-muted-foreground">
                        Chargement des données d'audit...
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan="5" className="text-center p-8 text-red-700" role="alert">
                        Le journal d'audit n'a pas pu être chargé.
                        <Button variant="outline" size="sm" className="ml-3" onClick={loadLogs}>Réessayer</Button>
                      </td>
                    </tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="text-center p-8 text-muted-foreground">
                        Aucun événement d'audit trouvé
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.slice(0, MAX_ROWS).map(log => (
                      <tr key={log.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatDate(log.timestamp, "dd/MM/yyyy HH:mm:ss") || 'Date inconnue'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {log.user_email}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                            /CREATION|CREATE/.test(log.action) ? 'bg-green-100 text-green-800' :
                            /MODIFICATION|UPDATE/.test(log.action) ? 'bg-blue-100 text-blue-800' :
                            /SUPPRESSION|DELETE/.test(log.action) ? 'bg-red-100 text-red-800' :
                            'bg-gray-100 text-gray-800'
                          }`}>
                            {log.action || 'Non précisée'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {log.target_entity} {log.target_id && `(${log.target_id})`}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate" title={log.details}>
                          {log.details}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {filteredLogs.length > MAX_ROWS && (
              <p className="pt-4 text-sm text-center text-muted-foreground">
                {MAX_ROWS} événements affichés sur {filteredLogs.length}. Affinez les filtres ou exportez le CSV pour tout voir.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Note légale */}
        <Card className="bg-blue-50 border-blue-200">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-blue-600 mt-0.5" />
              <div>
                <h4 className="font-semibold text-blue-900 mb-1">Conformité Légale</h4>
                <p className="text-sm text-blue-700">
                  Ce journal d'audit respecte les exigences du RGPD et de la législation belge sur les données de santé.
                  Les données sont conservées de manière sécurisée et sont accessibles uniquement aux personnes autorisées.
                  Rétention : 10 ans minimum conformément aux obligations légales belges.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
</div>
        </TabsContent>

        <TabsContent value="securite" className="mt-4">
          <AuditSecurityPanel />
        </TabsContent>

        <TabsContent value="rgpd" className="mt-4">
          <GDPRRegistryPanel />
        </TabsContent>

        <TabsContent value="sante" className="mt-4">
          <HealthPanel />
        </TabsContent>
      </Tabs>
          </div>
    </RBACGuard>
  );
}