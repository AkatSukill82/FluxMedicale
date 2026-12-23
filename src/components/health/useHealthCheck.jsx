import { base44 } from '@/api/base44Client';
import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { recordAudit } from '@/lib/auditLog';
import { INTEGRATIONS, STATUS } from '@/lib/integrationStatus';
import { getOfflineStats } from '@/components/offline/OfflineService';
import { downloadCsv } from '@/components/utils/csv';

/**
 * L'état des connecteurs vient du registre `integrationStatus`, seule source de
 * vérité. Un connecteur simulé ne doit jamais apparaître « opérationnel » ici.
 */
const STATUS_BY_INTEGRATION = {
  [STATUS.LIVE]: 'OK',
  [STATUS.PARTIAL]: 'PARTIAL',
  [STATUS.SIMULATED]: 'SIMULATED'
};

const LOCAL_MODULES = {
  importExport: { name: 'Import/Export', description: 'PMF, SMF, KMEHR (traitement local)', status: 'OK', local: true },
  annexe82: { name: 'Annexe 82', description: 'Canevas de demandes d\'imagerie (local)', status: 'OK', local: true },
  timeline: { name: 'Timeline + SumEHR', description: 'Vue chronologique unifiée (locale)', status: 'OK', local: true }
};

const MODULE_STATUSES = {
  ...Object.fromEntries(Object.entries(INTEGRATIONS).map(([key, integration]) => [key, {
    name: integration.label,
    description: integration.impact || 'Connecteur raccordé',
    status: STATUS_BY_INTEGRATION[integration.status] || 'SIMULATED',
    local: false
  }])),
  ...LOCAL_MODULES
};

/** Vérifications réellement exécutées : chacune échoue si le service ne répond pas. */
const CHECKS = [
  ['Session', async () => {
    const user = await base44.auth.me();
    if (!user?.email) throw new Error('Session non reconnue');
    return 'Session valide';
  }],
  ['Base de données', async () => {
    await base44.entities.Patient.list('-created_date', 1);
    return 'Lecture des dossiers possible';
  }],
  ['Journal d\'audit', async () => {
    const logs = await base44.entities.AuditLog.list('-timestamp', 1);
    if (logs.length === 0) throw new Error('Aucun événement enregistré');
    return 'Journal lisible et alimenté';
  }],
  ['Fonctions serveur', async () => {
    const res = await base44.functions.invoke('mfa', { action: 'status' });
    const data = res?.data ?? res;
    if (data?.error) throw new Error(data.error);
    return 'Le service de double authentification répond';
  }],
  ['Stockage hors-ligne', async () => {
    await getOfflineStats();
    return 'Base locale du navigateur accessible';
  }]
];

async function runCheck([module, check]) {
  const start = performance.now();
  try {
    const message = await check();
    return { module, success: true, message, duration: Math.round(performance.now() - start) };
  } catch (error) {
    return {
      module,
      success: false,
      message: error?.response?.data?.error || error?.message || 'Service indisponible',
      duration: Math.round(performance.now() - start)
    };
  }
}

export const useHealthCheck = () => {
  const [testResults, setTestResults] = useState({});
  const [isRunningTests, setIsRunningTests] = useState(false);

  const runAllTests = useCallback(async () => {
    setIsRunningTests(true);
    setTestResults({});
    try {
      const timestamp = new Date().toISOString();
      const results = await Promise.all(CHECKS.map(runCheck));
      setTestResults(Object.fromEntries(results.map(r => [r.module, { ...r, timestamp }])));

      recordAudit({
        action: 'HEALTH_CHECK_RUN',
        target_entity: 'System',
        details: `Tests exécutés : ${results.filter(r => r.success).length}/${results.length} réussis`
      });
    } finally {
      setIsRunningTests(false);
    }
  }, []);

  const exportReport = useCallback(() => {
    downloadCsv(`fluxmed-etat-systeme-${format(new Date(), 'yyyy-MM-dd')}.csv`, [
      ['FluxMed — état du système'],
      ['Date', format(new Date(), 'yyyy-MM-dd HH:mm')],
      [],
      ['Module', 'Statut', 'Remarque'],
      ...Object.values(MODULE_STATUSES).map(module => [
        module.name,
        { OK: 'Opérationnel', PARTIAL: 'Partiel', SIMULATED: 'Simulé, non raccordé' }[module.status],
        module.description
      ]),
      [],
      ['Test', 'Résultat', 'Message', 'Durée (ms)', 'Horodatage'],
      ...Object.values(testResults).map(result => [
        result.module,
        result.success ? 'OK' : 'ÉCHEC',
        result.message,
        result.duration,
        result.timestamp
      ])
    ]);
    toast.success('Rapport exporté');
    recordAudit({
      action: 'HEALTH_REPORT_EXPORT',
      target_entity: 'System',
      details: 'Export du rapport d\'état du système'
    });
  }, [testResults]);

  return {
    moduleStatuses: MODULE_STATUSES,
    testResults,
    isRunningTests,
    runAllTests,
    exportReport
  };
};
