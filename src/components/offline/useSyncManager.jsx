import { useSyncExternalStore } from 'react';
import { addDays, format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { isSessionOver } from '@/lib/sessionPurge';
import {
  cachePatients,
  cacheConsultations,
  cachePrescriptions,
  cacheRendezVous,
  cacheMedicalHistory,
  cacheVaccinations,
  cacheNomenclature,
  completeAction,
  getPendingActions,
  isOfflineId,
  markActionAttempted,
  markActionConflict,
  markActionFailed,
  getOfflineStats,
  setCacheMeta
} from './OfflineService';

/**
 * État de synchronisation partagé par toute l'application.
 *
 * Le hook est utilisé à trois endroits en même temps (barre d'en-tête,
 * indicateur, panneau). Chaque instance écoutait le retour du réseau et envoyait
 * la file de son côté : une consultation créée hors-ligne était enregistrée
 * jusqu'à trois fois sur le serveur. Il n'y a désormais qu'un état, qu'un
 * écouteur et qu'une synchronisation à la fois.
 */
let state = {
  isOnline: navigator.onLine,
  isInitialized: false,
  isSyncing: false,
  syncProgress: { current: 0, total: 0 },
  pendingCount: 0,
  blockedCount: 0,
  lastSyncDate: null
};
const subscribers = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  subscribers.forEach(notify => notify());
}

const getSnapshot = () => state;

let started = false;
function subscribe(notify) {
  subscribers.add(notify);
  if (!started) {
    started = true;
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    refreshStats()
      .catch((e) => console.warn('Base hors-ligne indisponible:', e))
      .finally(() => setState({ isInitialized: true }));
  }
  return () => subscribers.delete(notify);
}

async function refreshStats() {
  const stats = await getOfflineStats();
  setState({
    pendingCount: stats.pendingActionsCount,
    blockedCount: stats.blockedActionsCount,
    lastSyncDate: stats.lastSyncDate
  });
  return stats;
}

function handleOnline() {
  setState({ isOnline: true });
  const autoSync = localStorage.getItem('offline_auto_sync') !== 'false';

  // Sans données téléchargées ni modification en attente, l'utilisateur ne se
  // sert pas du mode hors-ligne : on ne copie pas de dossiers sur son poste.
  if (!autoSync || (state.pendingCount === 0 && !state.lastSyncDate)) {
    toast.success('Connexion rétablie', {
      description: state.pendingCount > 0
        ? `${state.pendingCount} modification(s) à synchroniser`
        : undefined
    });
    return;
  }
  toast.success('Connexion rétablie', { description: 'Synchronisation automatique en cours...' });
  syncAll();
}

function handleOffline() {
  setState({ isOnline: false });
  toast.warning('Mode hors-ligne activé', {
    description: state.lastSyncDate
      ? 'Vous consultez les données téléchargées. Aucune modification n\'est enregistrée sans connexion.'
      : 'Aucune donnée n\'a été téléchargée sur cet appareil.',
    duration: 5000
  });
}

/** Une seule synchronisation à la fois, y compris entre deux onglets ouverts. */
async function runExclusive(task) {
  if (state.isSyncing) return null;
  setState({ isSyncing: true });
  try {
    if (!navigator.locks) return await task();
    return await navigator.locks.request('fluxmed-offline-sync', { ifAvailable: true },
      (lock) => (lock ? task() : null));
  } finally {
    setState({ isSyncing: false, syncProgress: { current: 0, total: 0 } });
  }
}

// ========== ENVOI DES MODIFICATIONS ==========

/** Champs ajoutés par le cache local ou gérés par le serveur : jamais envoyés. */
const SYSTEM_FIELDS = [
  'id', 'isOffline', 'offlineCreatedAt', 'cachedAt', 'searchName', 'niss',
  'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample'
];

function stripSystemFields(data = {}) {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !SYSTEM_FIELDS.includes(key)));
}

const isSame = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Le serveur n'a pas répondu, ou la session a expiré : l'action n'est pas en cause. */
function isTransientError(error) {
  if (!navigator.onLine) return true;
  if ([401, 429].includes(error?.status)) return true;
  return error?.name === 'Base44Error' && !error.status;
}

/** Le serveur renvoie des dates UTC parfois sans suffixe de fuseau. */
const toTime = (value) =>
  new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(value) || !String(value).includes('T') ? value : `${value}Z`).getTime();

const DATE_FIELDS = { Consultation: 'date_consultation', Prescription: 'date_prescription' };

/** Recherche une création dont la réponse s'est perdue lors d'un envoi précédent. */
async function findAlreadyCreated(action, data) {
  if (!action.attemptedAt) return null;
  const dateField = DATE_FIELDS[action.entity];
  const candidates = await base44.entities[action.entity].filter(
    { patient_id: data.patient_id, medecin_email: data.medecin_email }, '-created_date', 50
  );
  // Marge de 10 min : les horloges du poste et du serveur peuvent différer.
  const notBefore = toTime(action.attemptedAt) - 10 * 60 * 1000;
  return candidates.find(c =>
    toTime(c.created_date) >= notBefore
    && toTime(c[dateField]) === toTime(data[dateField])) || null;
}

async function sendCreation(action) {
  const entity = base44.entities[action.entity];
  const data = stripSystemFields(action.data);
  const existing = await findAlreadyCreated(action, data);
  if (existing) {
    // Le patient et l'auteur sont verrouillés dès la création.
    const { patient_id: _patient, medecin_email: _author, ...changes } = data;
    return entity.update(existing.id, changes);
  }

  await markActionAttempted(action.id);
  return entity.create(data);
}

class SyncConflict extends Error {}

async function sendUpdate(action) {
  const entity = base44.entities[action.entity];
  const id = action.originalId || action.recordId;
  if (!id || isOfflineId(id)) throw new Error('Enregistrement d\'origine introuvable');

  const [server] = await entity.filter({ id });
  if (!server) throw new Error('Enregistrement supprimé du serveur');

  // Seuls les champs modifiés hors-ligne partent : renvoyer l'enregistrement
  // complet écrasait les changements faits entre-temps sur un autre poste.
  const { base } = action;
  const changes = Object.fromEntries(
    Object.entries(stripSystemFields(action.data))
      .filter(([key, value]) => !isSame(value, (base || server)[key]))
  );
  if (Object.keys(changes).length === 0) return server;

  const changedOnServer = !base || server.updated_date !== base.updated_date;
  const conflicts = changedOnServer
    ? Object.keys(changes).filter(key =>
      !isSame(server[key], changes[key]) && (!base || !isSame(server[key], base[key])))
    : [];
  if (conflicts.length > 0 && !action.force) {
    throw new SyncConflict(`Modifié entre-temps sur le serveur (${conflicts.join(', ')})`);
  }

  return entity.update(id, changes);
}

function sendAction(action) {
  if (!base44.entities[action.entity]) throw new Error(`Entité inconnue : ${action.entity}`);
  if (action.type?.startsWith('CREATE_')) return sendCreation(action);
  if (action.type?.startsWith('UPDATE_')) return sendUpdate(action);
  // Ne surtout pas clore une action non reconnue : elle serait perdue.
  throw new Error(`Type d'action inconnu : ${action.type}`);
}

async function uploadPendingActions() {
  const pending = await getPendingActions();
  let success = 0;
  let failed = 0;
  let interrupted = false;

  for (let i = 0; i < pending.length; i++) {
    const action = pending[i];
    setState({ syncProgress: { current: i + 1, total: pending.length } });
    try {
      const saved = await sendAction(action);
      await completeAction(action, saved);
      success++;
    } catch (error) {
      if (isTransientError(error)) {
        // On s'arrête en gardant la file et son ordre, sans consommer d'essai.
        interrupted = true;
        break;
      }
      failed++;
      console.error('Échec de synchronisation:', action.type, action.id, error?.message);
      if (error instanceof SyncConflict) {
        await markActionConflict(action.id, error.message);
      } else {
        const rejected = error?.status >= 400 && error?.status < 500;
        await markActionFailed(action.id, plainError(error), { rejected });
      }
    }
  }

  if (success > 0) queryClientInstance.invalidateQueries();
  await refreshStats();
  return { success, failed, interrupted };
}

function syncPendingActions() {
  if (!navigator.onLine) {
    toast.error('Synchronisation impossible hors-ligne');
    return Promise.resolve({ success: 0, failed: 0 });
  }
  return runExclusive(uploadPendingActions).then(result => result || { success: 0, failed: 0 });
}

// ========== TÉLÉCHARGEMENT ==========

async function downloadData(options = {}) {
  const startTime = Date.now();
  const today = new Date();
  const steps = [
    ['des patients', () => base44.entities.Patient.list('-created_date', options.patientLimit || 200), cachePatients],
    ['des consultations', () => base44.entities.Consultation.list('-date_consultation', options.consultationLimit || 500), cacheConsultations],
    ['des prescriptions', () => base44.entities.Prescription.list('-date_prescription', options.prescriptionLimit || 300), cachePrescriptions],
    // Rendez-vous du jour et des 7 prochains jours
    ['des rendez-vous', () => base44.entities.RendezVous.filter({
      date: { $gte: format(today, 'yyyy-MM-dd'), $lte: format(addDays(today, 7), 'yyyy-MM-dd') }
    }, 'date', 500), cacheRendezVous],
    ['des antécédents', () => base44.entities.MedicalHistory.list('-created_date', 500), cacheMedicalHistory],
    ['des vaccinations', () => base44.entities.Vaccination.list('-vaccination_date', 300), cacheVaccinations],
    ['de la nomenclature', () => base44.entities.NomenclatureAuto.list('code', 1000), cacheNomenclature]
  ];

  let totalItems = 0;
  const errors = [];
  for (const [label, load, store] of steps) {
    if (isSessionOver()) return false;
    toast.loading(`Téléchargement ${label}...`, { id: 'download-progress' });
    try {
      const items = await load();
      // Déconnecté pendant la réponse : rien ne doit revenir sur ce poste, déjà vidé.
      if (isSessionOver()) { toast.dismiss('download-progress'); return false; }
      await store(items);
      totalItems += items.length;
    } catch (error) {
      console.error(`Téléchargement ${label} impossible:`, error);
      errors.push(label.replace(/^(des|de la) /, ''));
    }
  }

  if (errors.length === steps.length) {
    toast.error("Le téléchargement n'a pas abouti", {
      id: 'download-progress',
      description: 'Aucune donnée n\'a pu être téléchargée.'
    });
    return false;
  }

  await setCacheMeta('last_full_sync', new Date().toISOString());
  await refreshStats();
  if (errors.length > 0) {
    toast.warning('Téléchargement incomplet', {
      id: 'download-progress',
      description: `Non téléchargé : ${errors.join(', ')}`
    });
    return false;
  }
  toast.success('Données téléchargées', {
    id: 'download-progress',
    description: `${totalItems} éléments en ${((Date.now() - startTime) / 1000).toFixed(1)}s`
  });
  return true;
}

async function downloadForOffline(options) {
  if (!navigator.onLine) {
    toast.error('Impossible de télécharger en mode hors-ligne');
    return false;
  }
  try {
    return Boolean(await runExclusive(() => downloadData(options)));
  } catch (error) {
    console.error('Download error:', error);
    toast.error("Le téléchargement n'a pas abouti", { id: 'download-progress', description: plainError(error) });
    return false;
  }
}

/** Synchronisation complète : envoi des modifications, puis téléchargement. */
async function syncAll() {
  if (!navigator.onLine) {
    toast.error('Synchronisation impossible hors-ligne');
    return;
  }
  try {
    await runExclusive(async () => {
      toast.loading('Envoi des modifications...', { id: 'sync-all' });
      const { success, failed, interrupted } = await uploadPendingActions();
      if (interrupted) {
        toast.warning('Synchronisation interrompue', {
          id: 'sync-all',
          description: 'Vos modifications restent en attente sur cet appareil.'
        });
        return;
      }

      const downloaded = await downloadData();
      if (failed > 0) {
        toast.warning(`${success} élément(s) synchronisé(s), ${failed} échec(s)`, {
          id: 'sync-all',
          description: 'Détails dans le panneau « Visite à domicile ».'
        });
      } else if (downloaded) {
        toast.success('Synchronisation terminée', { id: 'sync-all' });
      } else {
        toast.dismiss('sync-all');
      }
    });
  } catch (error) {
    console.error('Sync all error:', error);
    toast.error("La synchronisation n'a pas abouti", { id: 'sync-all', description: plainError(error) });
  }
}

const actions = { downloadForOffline, syncPendingActions, syncAll, refreshStats };

export function useSyncManager() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  return { ...snapshot, ...actions };
}
