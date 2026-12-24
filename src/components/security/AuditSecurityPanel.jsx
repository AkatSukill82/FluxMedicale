import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  Eye, 
  Search, 
  User, 
  FileText,
  AlertTriangle,
  TrendingUp,
  Download
} from 'lucide-react';
import { format, isValid } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { downloadCsv } from '@/components/utils/csv';
import { recordAudit } from '@/lib/auditLog';

/** Accès chargés : au-delà, l'écran dit que la liste est limitée. */
const MAX_LOGS = 500;

/** Date locale formatée, ou chaîne vide si l'horodatage est absent ou invalide. */
const formatDate = (value, pattern) => {
  const date = value ? new Date(value) : null;
  return date && isValid(date) ? format(date, pattern, { locale: dateLocale }) : '';
};

export default function AuditSecurity() {
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const { data: accessLogs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['access-logs'],
    queryFn: () => base44.entities.DataAccessLog.list('-timestamp', MAX_LOGS)
  });

  const { data: patients = [] } = useQuery({
    // Clé propre à cet écran : ['patients'] contient ailleurs une liste limitée.
    queryKey: ['patients', 'audit-names'],
    queryFn: () => base44.entities.Patient.list()
  });

  const patientNames = useMemo(() => new Map(patients.map(patient => {
    const name = patient.name?.find(n => n.use === 'official') || patient.name?.[0];
    return [patient.id, [...(name?.given || []), name?.family].filter(Boolean).join(' ') || 'Sans nom'];
  })), [patients]);

  // Les anciens exports comptables portaient « GLOBAL » au lieu d'un patient.
  const getPatientName = (patientId) => (patientId === 'GLOBAL'
    ? 'Aucun patient en particulier'
    : patientNames.get(patientId) || `Dossier ${patientId}`);

  const filteredLogs = accessLogs.filter(log => {
    const matchSearch = !searchTerm || 
      log.user_email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.patient_id?.includes(searchTerm) ||
      getPatientName(log.patient_id).toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchDate = !dateFilter || 
      formatDate(log.timestamp, 'yyyy-MM-dd') === dateFilter;
    
    return matchSearch && matchDate;
  });


  const getActionColor = (action) => {
    const colors = {
      VIEW: 'bg-blue-100 text-blue-800',
      CREATE: 'bg-green-100 text-green-800',
      UPDATE: 'bg-yellow-100 text-yellow-800',
      DELETE: 'bg-red-100 text-red-800',
      EXPORT: 'bg-purple-100 text-purple-800',
      PRINT: 'bg-orange-100 text-orange-800'
    };
    return colors[action] || 'bg-slate-100 text-slate-800';
  };

  const exportLogs = () => {
    downloadCsv(`audit-logs-${format(new Date(), 'yyyy-MM-dd_HH-mm')}.csv`, [
      ['Date/Heure', 'Utilisateur', 'Patient', 'Action', 'Type', 'Justification'],
      ...filteredLogs.map(log => [
        formatDate(log.timestamp, 'yyyy-MM-dd HH:mm:ss'),
        log.user_email,
        getPatientName(log.patient_id),
        log.action,
        log.resource_type,
        log.justification
      ])
    ]);
    recordAudit({
      action: 'EXPORT_JOURNAL_ACCES',
      target_entity: 'DataAccessLog',
      details: JSON.stringify({ lignes: filteredLogs.length }),
    });
  };

  // Statistiques
  const stats = {
    totalAccess: accessLogs.length,
    uniqueUsers: new Set(accessLogs.map(l => l.user_email)).size,
    sensitiveActions: accessLogs.filter(l => ['EXPORT', 'PRINT', 'DELETE'].includes(l.action)).length,
    last24h: accessLogs.filter(l => {
      const logDate = new Date(l.timestamp);
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      return logDate > yesterday;
    }).length
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Accès aux dossiers
          </h1>
          <p className="text-slate-600 mt-1">
            Accès enregistrés par l'application. La liste peut ne pas les contenir tous.
          </p>
        </div>
        <Button onClick={exportLogs} className="gap-2" disabled={filteredLogs.length === 0}>
          <Download className="w-4 h-4" />
          Exporter CSV
        </Button>
      </div>

      {accessLogs.length === MAX_LOGS && (
        <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          Seuls les {MAX_LOGS} accès les plus récents sont chargés. Pour l'historique complet d'un patient, ouvrez sa
          fiche administrative, partie « Qui a consulté ce dossier ».
        </p>
      )}

      {/* Statistiques */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">Accès chargés</p>
                <p className="text-3xl font-bold">{stats.totalAccess}</p>
              </div>
              <Eye className="w-8 h-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">Utilisateurs</p>
                <p className="text-3xl font-bold">{stats.uniqueUsers}</p>
              </div>
              <User className="w-8 h-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">Exports, impressions, suppressions</p>
                <p className="text-3xl font-bold">{stats.sensitiveActions}</p>
              </div>
              <AlertTriangle className="w-8 h-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">Dernières 24h</p>
                <p className="text-3xl font-bold">{stats.last24h}</p>
              </div>
              <TrendingUp className="w-8 h-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filtres */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="w-5 h-5" />
            Filtres
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input
                placeholder="Rechercher par email, patient ou ID patient..."
                aria-label="Rechercher un accès"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div>
              <Input
                type="date"
                aria-label="Date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Logs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <FileText className="w-5 h-5" />
              Journal des accès ({filteredLogs.length})
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[600px]">
            {isLoading ? (
              <p className="text-center py-12 text-slate-500">Chargement...</p>
            ) : isError ? (
              <div className="text-center py-12 text-red-700" role="alert">
                Le journal d'accès n'a pas pu être chargé.
                <Button variant="outline" size="sm" className="ml-3" onClick={() => refetch()}>Réessayer</Button>
              </div>
            ) : filteredLogs.length === 0 ? (
              <p className="text-center py-12 text-slate-500">Aucun accès trouvé</p>
            ) : (
              <div className="space-y-2">
                {filteredLogs.map((log, idx) => (
                  <Card key={log.id || idx} className="p-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge className={getActionColor(log.action)}>
                            {log.action}
                          </Badge>
                          {log.resource_type && (
                            <Badge variant="outline">
                              {log.resource_type}
                            </Badge>
                          )}
                          <span className="text-sm text-slate-600">
                            {formatDate(log.timestamp, 'dd/MM/yyyy HH:mm:ss') || 'Date inconnue'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>
                            <span className="text-slate-600">Utilisateur:</span>
                            <span className="font-semibold ml-2">{log.user_email}</span>
                          </div>
                          <div>
                            <span className="text-slate-600">Patient:</span>
                            <span className="font-semibold ml-2">{getPatientName(log.patient_id)}</span>
                          </div>
                        </div>
                        {log.justification && (
                          <div className="p-2 bg-amber-50 rounded border border-amber-200">
                            <p className="text-xs text-slate-600">Justification:</p>
                            <p className="text-sm">{log.justification}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}