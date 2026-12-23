import { base44 } from '@/api/base44Client';
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Lock, Shield, Download, CheckCircle2, XCircle, HelpCircle } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { downloadCsv } from '@/components/utils/csv';

const RESULT = {
  ok: { Icon: CheckCircle2, color: 'text-green-600', badge: 'bg-green-50 text-green-700', label: 'OK' },
  failed: { Icon: XCircle, color: 'text-red-600', badge: 'bg-red-50 text-red-700', label: 'Échec' },
  unknown: { Icon: HelpCircle, color: 'text-slate-400', badge: 'bg-slate-50 text-slate-700', label: 'À vérifier' }
};

export default function SecurityCheck({ auditCount24h }) {
  // Le navigateur ne peut contrôler que les deux premiers points. Les autres
  // dépendent du serveur : les annoncer « OK » sans contrôle serait trompeur.
  const securityChecks = {
    https: { result: window.isSecureContext ? 'ok' : 'failed', label: 'Connexion chiffrée (HTTPS)' },
    audit: { result: auditCount24h > 0 ? 'ok' : 'failed', label: `Journal d'audit alimenté (${auditCount24h} entrées en 24 h)` },
    rls: { result: 'unknown', label: 'Règles d\'accès par rôle (RLS), appliquées par Base44' },
    headers: { result: 'unknown', label: 'En-têtes CSP et HSTS de l\'hébergement' },
    cookies: { result: 'unknown', label: 'Protection de session et CSRF de la plateforme' }
  };

  const handleExportAudit = async () => {
    try {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const recentLogs = await base44.entities.AuditLog.filter({ timestamp: { $gte: yesterday } }, '-timestamp');
      if (recentLogs.length === 0) {
        toast.info('Aucun événement dans les dernières 24 heures');
        return;
      }
      downloadCsv(`audit-log-${format(new Date(), 'yyyy-MM-dd')}.csv`, [
        ['Horodatage', 'Utilisateur', 'Action', 'Entité', 'ID entité', 'Détails'],
        ...recentLogs.map(log => [
          log.timestamp, log.user_email, log.action, log.target_entity, log.target_id, log.details
        ])
      ]);
    } catch (error) {
      console.error('Erreur export audit:', error);
      toast.error('Le journal d\'audit n\'a pas pu être exporté');
    }
  };

  return (
    <Card className="shadow-lg">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            Sécurité & Conformité
          </CardTitle>

        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Vérifications de sécurité */}
        <div>
          <h4 className="font-semibold text-slate-900 mb-3">Vérifications de Sécurité</h4>
          <div className="space-y-3">
            {Object.entries(securityChecks).map(([key, check]) => {
              const { Icon, color, badge, label } = RESULT[check.result];
              return (
                <div key={key} className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                  <div className="flex items-center gap-3">
                    <Icon className={`w-5 h-5 ${color}`} />
                    <span className="text-slate-700">{check.label}</span>
                  </div>
                  <Badge variant="outline" className={badge}>{label}</Badge>
                </div>
              );
            })}
          </div>
        </div>

        {/* Journal d'audit */}
        <div>
          <h4 className="font-semibold text-slate-900 mb-3">Journal d'Audit</h4>
          <div className="p-4 bg-slate-50 rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm text-slate-600">Activité des dernières 24h</p>
                <p className="text-2xl font-bold text-slate-900">{auditCount24h} événements</p>
              </div>
              <Lock className="w-8 h-8 text-purple-600" />
            </div>
            <Button 
              variant="outline" 
              onClick={handleExportAudit}
              className="w-full flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Exporter les dernières 24 h (CSV)
            </Button>
          </div>
        </div>

        {/* Conformité RGPD */}
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <h4 className="font-semibold text-blue-900 mb-2">Points à garantir (RGPD et législation belge)</h4>
          <ul className="text-sm text-blue-700 space-y-1 list-disc pl-5">
            <li>Chiffrement des données en transit et au repos (à confirmer auprès de l'hébergeur)</li>
            <li>Accès limité au rôle de chacun : relire les rôles dans « Utilisateurs »</li>
            <li>Traçabilité par le journal d'audit</li>
            <li>Consentement du patient consigné avant tout partage</li>
            <li>Conservation du journal pendant la durée légale : l'exporter régulièrement</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}