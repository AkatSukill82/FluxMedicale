import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { 
  HardDrive, 
  Download, 
  CheckCircle2, 
  Loader2,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { differenceInHours, format, formatDistanceToNow } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { useQueryClient } from '@tanstack/react-query';

import { recordAudit, recordPatientsExport } from '@/lib/auditLog';
import { PERMISSIONS, usePermissions } from '@/components/auth/RBACGuard';

// Cette clé est conservée à la déconnexion (voir sessionPurge) : la date de la
// dernière sauvegarde y est donc rangée avec les préférences.
const BACKUP_KEY = 'medical_app_backup_config';

const DEFAULT_CONFIG = { enabled: true, frequency: 'daily', lastBackup: null };

function loadConfig() {
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem(BACKUP_KEY) || '{}') };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Entités sauvegardées, parents avant enfants : la restauration suit cet ordre
 * pour rattacher chaque enregistrement recréé au nouvel identifiant de son parent.
 */
const BACKUP_ENTITIES = [
  'Patient',
  'FamilyLink',
  'Letter',
  'Allergy',
  'MedicalHistory',
  'RendezVous',
  'Consultation',
  'ConsultationNote',
  'ClinicalNote',
  'Prescription',
  'EPrescription',
  'LabResult',
  'Vaccination',
  'Screening',
  'VitalSigns',
  'GrowthMeasurement',
  'DMG',
  'CareGoal',
  'TherapeuticGoal',
  'TreatmentPlan',
  'TreatmentProgress',
  'MedicalReport',
  'MedexCertificate',
  'ChapterIVRequest',
  'Annexe82',
  'Document',
  'PatientDocument',
  'FollowUpTask',
  'Assurabilite',
  'Sumehr',
  'GeneratedReport',
  'FollowUpReport',
  'TimelineEvent',
  'PrescriptionReminder',
  'PrescriptionRenewalRequest',
  'PatientReminder',
  'PatientPathwayEnrollment',
  'CareTrajectory',
  'Pregnancy',
  'VisitQuestionnaire',
  'PatientChat',
  'PatientChatMessage',
  'NursingOrder',
  'NursingCare',
  'Invoice',
  'InvoiceLine',
  'CreditNote',
  'Payment'
];

const PAGE_SIZE = 1000;

/** Lit tous les enregistrements : un simple list() s'arrête à la limite du serveur. */
async function listAll(entityName) {
  const byId = new Map();
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await base44.entities[entityName].list('created_date', PAGE_SIZE, skip);
    const sizeBefore = byId.size;
    page.forEach(record => byId.set(record.id, record));
    if (page.length < PAGE_SIZE || byId.size === sizeBefore) return [...byId.values()];
  }
}

const SYSTEM_FIELDS = ['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample'];

const stripSystemFields = (record) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => !SYSTEM_FIELDS.includes(key)));

/** Remplace, à toute profondeur, les anciens identifiants par les nouveaux. */
function remapIds(value, idMap) {
  if (typeof value === 'string') return idMap.get(value) || value;
  if (Array.isArray(value)) return value.map(item => remapIds(item, idMap));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapIds(v, idMap)]));
  }
  return value;
}

/** Empreinte du contenu, indépendante de l'ordre des champs et des champs vides. */
function fingerprint(value) {
  return JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v));
}

export default function AutoBackupService({ user }) {
  const queryClient = useQueryClient();
  const { hasPermission } = usePermissions(user);
  const canExport = hasPermission(PERMISSIONS.EXPORT_DATA);
  const canRestore = hasPermission(PERMISSIONS.MANAGE_SETTINGS);

  const [config, setConfig] = useState(loadConfig);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [progress, setProgress] = useState(0);
  const [restoreReport, setRestoreReport] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const fileInputRef = useRef(null);

  const lastBackupInfo = config.lastBackup;
  const lastBackupDate = lastBackupInfo?.date ? new Date(lastBackupInfo.date) : null;
  const isOverdue = config.enabled && lastBackupDate
    && differenceInHours(new Date(), lastBackupDate) >= (config.frequency === 'weekly' ? 7 * 24 : 24);
  const isUpToDate = lastBackupInfo && !isOverdue && !lastBackupInfo.missing?.length;

  useEffect(() => {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(config));
  }, [config]);

  const performBackup = async () => {
    setConfirming(false);
    setIsBackingUp(true);
    setProgress(0);

    try {
      const backup = {
        version: '1.1',
        created_at: new Date().toISOString(),
        entities: {},
        missing: []
      };

      for (const [index, name] of BACKUP_ENTITIES.entries()) {
        try {
          backup.entities[name] = await listAll(name);
        } catch (e) {
          // Une entité illisible ne doit pas passer pour une entité vide.
          console.error(`Lecture de ${name} impossible:`, e);
          backup.missing.push(name);
        }
        setProgress(Math.round(((index + 1) / BACKUP_ENTITIES.length) * 100));
      }

      if (backup.missing.length === BACKUP_ENTITIES.length) {
        throw new Error('Aucune donnée n\'a pu être lue.');
      }

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const recordCount = Object.values(backup.entities).reduce((sum, arr) => sum + arr.length, 0);

      // Une copie des dossiers ne sort pas de l'application sans laisser de trace.
      const logged = await recordAudit({
        action: 'BACKUP_EXPORT',
        target_entity: 'System',
        details: `Sauvegarde exportée : ${recordCount} enregistrements`
      }) && await recordPatientsExport((backup.entities.Patient || []).map(({ id }) => id), { action: 'BACKUP_EXPORT_PATIENTS', resourceType: 'Sauvegarde' });
      if (!logged) throw new Error('Le journal n\'a pas répondu. Aucun fichier n\'a été créé.');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_medical_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      setConfig(prev => ({
        ...prev,
        lastBackup: { date: backup.created_at, size: blob.size, recordCount, missing: backup.missing }
      }));

      if (backup.missing.length > 0) {
        toast.warning('Sauvegarde incomplète', {
          description: `Données non lues : ${backup.missing.join(', ')}`,
          duration: 10000
        });
      } else {
        toast.success(`Sauvegarde terminée : ${recordCount} enregistrements`);
      }
    } catch (error) {
      console.error('Backup error:', error);
      toast.error("La sauvegarde n'a pas été faite", { description: plainError(error) });
    } finally {
      setIsBackingUp(false);
      setProgress(0);
    }
  };

  /**
   * Recrée uniquement les enregistrements absents. Un enregistrement encore
   * présent (même identifiant, ou même contenu après une restauration
   * précédente) n'est ni modifié ni dupliqué.
   */
  const restoreBackup = async (backup) => {
    const report = { created: 0, kept: 0, failed: 0, unreadable: [] };
    const idMap = new Map();
    const names = BACKUP_ENTITIES.filter(name => Array.isArray(backup.entities[name]));
    const total = names.reduce((sum, name) => sum + backup.entities[name].length, 0);
    let done = 0;

    for (const name of names) {
      const records = backup.entities[name];
      if (records.length === 0) continue;

      let existing;
      try {
        existing = await listAll(name);
      } catch (e) {
        // Sans savoir ce qui existe déjà, on créerait des doublons.
        console.error(`Lecture de ${name} impossible:`, e);
        report.unreadable.push(name);
        report.failed += records.length;
        done += records.length;
        continue;
      }
      const existingIds = new Set(existing.map(record => record.id));
      const existingContent = new Map(existing.map(r => [fingerprint(stripSystemFields(r)), r.id]));

      for (const record of records) {
        const data = remapIds(stripSystemFields(record), idMap);
        const sameContentId = existingContent.get(fingerprint(data));
        if (existingIds.has(record.id)) {
          report.kept++;
        } else if (sameContentId) {
          if (record.id) idMap.set(record.id, sameContentId);
          report.kept++;
        } else {
          try {
            const created = await base44.entities[name].create(data);
            if (record.id) idMap.set(record.id, created.id);
            existingContent.set(fingerprint(data), created.id);
            report.created++;
          } catch (e) {
            console.error(`Restauration ${name} ${record.id} refusée:`, e?.message);
            report.failed++;
          }
        }
        done++;
        setProgress(Math.round((done / total) * 100));
      }
    }
    return report;
  };

  const handleRestore = async (event) => {
    const file = event.target.files?.[0];
    // Permet de resélectionner le même fichier ensuite.
    event.target.value = '';
    if (!file || isRestoring) return;

    let backup;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      toast.error('Ce fichier n\'est pas une sauvegarde lisible');
      return;
    }
    if (!backup?.version || !backup.entities || typeof backup.entities !== 'object') {
      toast.error('Format de sauvegarde invalide');
      return;
    }

    const count = BACKUP_ENTITIES.reduce((sum, name) => sum + (backup.entities[name]?.length || 0), 0);
    if (!await ask({
      title: 'Restaurer cette sauvegarde ?',
      text: `Elle contient ${count} enregistrements. Seuls ceux qui n'existent plus seront recréés. Les données actuelles ne seront pas modifiées.`,
      confirm: 'Restaurer',
    })) return;

    setIsRestoring(true);
    setProgress(0);
    setRestoreReport(null);
    try {
      const report = await restoreBackup(backup);
      setRestoreReport(report);
      recordAudit({
        action: 'BACKUP_RESTORE',
        target_entity: 'System',
        details: `Restauration : ${report.created} recréés, ${report.kept} conservés, ${report.failed} échecs`
      });
      queryClient.invalidateQueries();
      if (report.failed > 0) toast.warning(`Restauration incomplète : ${report.failed} échec(s)`);
      else toast.success('Restauration terminée');
    } catch (error) {
      console.error('Restore error:', error);
      toast.error("La restauration s'est arrêtée", { description: plainError(error) });
    } finally {
      setIsRestoring(false);
      setProgress(0);
    }
  };

  if (!canExport) {
    return (
      <Card>
        <CardContent className="p-5 text-sm text-muted-foreground">
          Votre rôle ne permet pas d&apos;exporter les données du cabinet. Adressez-vous à un administrateur.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-blue-600" />
          Sauvegarde des données
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Elle contient vos dossiers et ceux que votre cabinet partage, jamais ceux d'un autre cabinet.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Statut dernière sauvegarde */}
        <div className="flex items-center justify-between gap-3 p-4 bg-slate-50 rounded-lg">
          <div className="flex items-center gap-3">
            {isUpToDate ? (
              <CheckCircle2 className="w-8 h-8 text-green-500" />
            ) : (
              <AlertTriangle className="w-8 h-8 text-yellow-500" />
            )}
            <div>
              <p className="font-medium">
                {lastBackupInfo ? 'Dernière sauvegarde' : 'Aucune sauvegarde'}
              </p>
              {lastBackupInfo && (
                <p className="text-sm text-muted-foreground">
                  {formatDistanceToNow(lastBackupDate, { addSuffix: true, locale: dateLocale })}
                  {' • '}{lastBackupInfo.recordCount} enregistrements
                  {' • '}{(lastBackupInfo.size / 1024).toFixed(1)} Ko
                </p>
              )}
              {lastBackupInfo?.missing?.length > 0 && (
                <p className="text-sm text-orange-700">
                  Incomplète, non lu : {lastBackupInfo.missing.join(', ')}
                </p>
              )}
            </div>
          </div>
          <Badge variant={isUpToDate ? 'secondary' : 'destructive'}>
            {isUpToDate ? 'OK' : !lastBackupInfo ? 'Aucune' : isOverdue ? 'En retard' : 'Incomplète'}
          </Badge>
        </div>

        {/* Configuration */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="backup-reminder">Signaler les retards</Label>
              <p className="text-sm text-muted-foreground">
                Affiche ici « En retard » passé le délai choisi. La sauvegarde reste manuelle.
              </p>
            </div>
            <Switch
              id="backup-reminder"
              checked={config.enabled}
              onCheckedChange={(checked) => setConfig({ ...config, enabled: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label>Fréquence conseillée</Label>
            <Select 
              value={config.frequency} 
              onValueChange={(value) => setConfig({ ...config, frequency: value })}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Quotidien</SelectItem>
                <SelectItem value="weekly">Hebdomadaire</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Progress bar pendant backup */}
        {(isBackingUp || isRestoring) && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">
                {isRestoring ? 'Restauration en cours, ne fermez pas cette page...' : 'Sauvegarde en cours...'}
              </span>
            </div>
            <Progress value={progress} />
          </div>
        )}

        {restoreReport && (
          <div role="status" className="p-3 text-sm rounded-lg border bg-slate-50">
            {restoreReport.created} enregistrement(s) recréé(s), {restoreReport.kept} déjà présent(s),{' '}
            {restoreReport.failed} échec(s).
            {restoreReport.unreadable.length > 0 && ` Non restauré : ${restoreReport.unreadable.join(', ')}.`}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          <Button 
            onClick={() => { setUnderstood(false); setConfirming(true); }}
            disabled={isBackingUp || isRestoring}
            className="flex-1"
          >
            {isBackingUp ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            Sauvegarder maintenant
          </Button>
          
          {canRestore && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestore}
                className="hidden"
                aria-label="Fichier de sauvegarde à restaurer"
              />
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBackingUp || isRestoring}
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Restaurer
              </Button>
            </>
          )}
        </div>

        <p className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
          Le fichier reprend uniquement les données accessibles à votre compte. Les fichiers joints n&apos;y sont pas :
          seuls leurs liens y figurent.
        </p>

        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Créer une copie des dossiers sur ce poste ?</DialogTitle>
              <DialogDescription>
                Le fichier n&apos;est pas chiffré : toute personne qui l&apos;ouvre lit les dossiers des patients.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm">
                Il arrive dans le dossier des téléchargements. Déplacez-le aussitôt sur un support chiffré, puis
                effacez-le de ce poste. N&apos;utilisez pas une tablette ou un ordinateur partagé.
              </p>
              <Label htmlFor="backup-understood" className="flex min-h-11 cursor-pointer items-center gap-3 leading-snug">
                <Checkbox
                  id="backup-understood"
                  checked={understood}
                  onCheckedChange={(checked) => setUnderstood(checked === true)}
                />
                J&apos;ai un support chiffré pour ranger ce fichier
              </Label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirming(false)}>Annuler</Button>
              <Button onClick={performBackup} disabled={!understood}>Créer la copie</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}