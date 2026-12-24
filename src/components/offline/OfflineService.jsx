// Service de gestion du mode hors-ligne avec IndexedDB
const DB_NAME = 'medical_app_offline_db';
const DB_VERSION = 2;

// Stores dans IndexedDB
const STORES = {
  PATIENTS: 'patients',
  CONSULTATIONS: 'consultations',
  PRESCRIPTIONS: 'prescriptions',
  RENDEZVOUS: 'rendezvous',
  MEDICAL_HISTORY: 'medical_history',
  VACCINATIONS: 'vaccinations',
  DRUGS: 'drugs',
  NOMENCLATURE: 'nomenclature',
  PENDING_ACTIONS: 'pending_actions',
  CACHE_META: 'cache_meta'
};

let db = null;

/** Compte connecté, écrit par sessionPurge.rememberAccount(). */
export const ACCOUNT_KEY = 'fluxmed_compte';

const currentAccount = () => {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
};

/**
 * Une consultation non envoyée survit à la déconnexion de son auteur. Sur un
 * poste partagé, elle ne doit être ni montrée ni envoyée au nom d'un autre.
 */
const isMine = (action) => !action.owner || action.owner === currentAccount();

const OFFLINE_ID_PREFIX = 'offline_';

/** Identifiant provisoire d'un enregistrement créé hors-ligne, inconnu du serveur. */
export const isOfflineId = (id) => typeof id === 'string' && id.startsWith(OFFLINE_ID_PREFIX);

const newOfflineId = () => `${OFFLINE_ID_PREFIX}${Date.now()}_${
  globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2, 11)}`;

/** Magasin local correspondant à chaque entité pouvant être modifiée hors-ligne. */
const ENTITY_STORES = {
  Consultation: STORES.CONSULTATIONS,
  Prescription: STORES.PRESCRIPTIONS,
  Patient: STORES.PATIENTS
};

// Initialisation de la base de données IndexedDB
export async function initOfflineDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      // Un autre onglet supprime ou met à jour la base (déconnexion) : on libère
      // la connexion, sinon la suppression des données de santé reste bloquée.
      const connection = db;
      connection.onversionchange = () => {
        connection.close();
        if (db === connection) db = null;
      };
      connection.onclose = () => {
        if (db === connection) db = null;
      };
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = event.target.result;

      // Store pour les patients
      if (!database.objectStoreNames.contains(STORES.PATIENTS)) {
        const patientStore = database.createObjectStore(STORES.PATIENTS, { keyPath: 'id' });
        patientStore.createIndex('niss', 'niss', { unique: false });
        patientStore.createIndex('name', 'searchName', { unique: false });
      }

      // Store pour les consultations
      if (!database.objectStoreNames.contains(STORES.CONSULTATIONS)) {
        const consultStore = database.createObjectStore(STORES.CONSULTATIONS, { keyPath: 'id' });
        consultStore.createIndex('patient_id', 'patient_id', { unique: false });
        consultStore.createIndex('date', 'date_consultation', { unique: false });
      }

      // Store pour les prescriptions
      if (!database.objectStoreNames.contains(STORES.PRESCRIPTIONS)) {
        const prescStore = database.createObjectStore(STORES.PRESCRIPTIONS, { keyPath: 'id' });
        prescStore.createIndex('patient_id', 'patient_id', { unique: false });
      }

      // Store pour les actions en attente de sync
      if (!database.objectStoreNames.contains(STORES.PENDING_ACTIONS)) {
        const pendingStore = database.createObjectStore(STORES.PENDING_ACTIONS, { keyPath: 'id', autoIncrement: true });
        pendingStore.createIndex('timestamp', 'timestamp', { unique: false });
        pendingStore.createIndex('type', 'type', { unique: false });
      }

      // Store pour les métadonnées du cache
      if (!database.objectStoreNames.contains(STORES.CACHE_META)) {
        database.createObjectStore(STORES.CACHE_META, { keyPath: 'key' });
      }

      // Store pour les rendez-vous
      if (!database.objectStoreNames.contains(STORES.RENDEZVOUS)) {
        const rdvStore = database.createObjectStore(STORES.RENDEZVOUS, { keyPath: 'id' });
        rdvStore.createIndex('patient_id', 'patient_id', { unique: false });
        rdvStore.createIndex('date', 'date', { unique: false });
      }

      // Store pour les antécédents médicaux
      if (!database.objectStoreNames.contains(STORES.MEDICAL_HISTORY)) {
        const histStore = database.createObjectStore(STORES.MEDICAL_HISTORY, { keyPath: 'id' });
        histStore.createIndex('patient_id', 'patient_id', { unique: false });
      }

      // Store pour les vaccinations
      if (!database.objectStoreNames.contains(STORES.VACCINATIONS)) {
        const vaccStore = database.createObjectStore(STORES.VACCINATIONS, { keyPath: 'id' });
        vaccStore.createIndex('patient_id', 'patient_id', { unique: false });
      }

      // Store pour les médicaments (référentiel)
      if (!database.objectStoreNames.contains(STORES.DRUGS)) {
        const drugStore = database.createObjectStore(STORES.DRUGS, { keyPath: 'id' });
        drugStore.createIndex('name', 'name', { unique: false });
        drugStore.createIndex('cnk', 'cnk', { unique: false });
      }

      // Store pour la nomenclature (référentiel)
      if (!database.objectStoreNames.contains(STORES.NOMENCLATURE)) {
        const nomenStore = database.createObjectStore(STORES.NOMENCLATURE, { keyPath: 'id' });
        nomenStore.createIndex('code', 'code', { unique: false });
      }
    };
  });
}

// Obtenir la connexion DB
async function getDB() {
  if (!db) {
    await initOfflineDB();
  }
  return db;
}

const requestResult = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/**
 * Exécute `work` dans une transaction d'écriture et n'aboutit qu'une fois
 * celle-ci validée. Un quota dépassé annule la transaction : sans cette attente,
 * l'écran annonçait des données téléchargées qui n'avaient pas été stockées.
 * `work` ne doit attendre que des requêtes de cette même transaction.
 */
async function writeTransaction(storeNames, work) {
  const database = await getDB();
  const tx = database.transaction(storeNames, 'readwrite');
  const committed = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Écriture locale interrompue'));
    tx.onerror = () => reject(tx.error);
  });
  let result;
  try {
    result = await work(tx);
  } catch (error) {
    committed.catch(() => {});
    try { tx.abort(); } catch { /* transaction déjà terminée */ }
    throw error;
  }
  await committed;
  return result;
}

const actionRecordId = (action) => action.recordId || action.originalId || action.data?.id;

/**
 * Remplace le contenu d'un magasin par les données du serveur. Les
 * enregistrements supprimés côté serveur disparaissent donc aussi du cache ;
 * seuls ceux qui portent une modification locale non envoyée sont conservés.
 */
async function replaceCache(storeName, items, transform = (item) => item) {
  const cachedAt = new Date().toISOString();
  await writeTransaction([storeName, STORES.PENDING_ACTIONS], async (tx) => {
    const actions = await requestResult(tx.objectStore(STORES.PENDING_ACTIONS).getAll());
    const locallyModified = new Set(
      actions
        .filter(a => a.status !== 'synced' && ENTITY_STORES[a.entity] === storeName)
        .map(actionRecordId)
    );

    const store = tx.objectStore(storeName);
    const existingKeys = await requestResult(store.getAllKeys());
    existingKeys.filter(key => !locallyModified.has(key)).forEach(key => store.delete(key));
    items
      .filter(item => item?.id && !locallyModified.has(item.id))
      .forEach(item => store.put({ ...transform(item), cachedAt }));
  });
  return true;
}

/**
 * Supprime intégralement la base hors-ligne.
 *
 * Cette base contient des données de santé en clair (patients, consultations,
 * prescriptions, antécédents, NISS). Elle doit être détruite à la déconnexion :
 * sur un poste partagé de cabinet, `clearAllCache()` ne suffit pas puisqu'il
 * laisse les magasins en place et n'efface pas toutes les tables.
 */
export async function destroyOfflineDB() {
  if (db) {
    db.close();
    db = null;
  }

  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve(true);
    request.onerror = () => resolve(false);
    // Un autre onglet garde la base ouverte : on n'attend pas indéfiniment.
    request.onblocked = () => resolve(false);
  });
}

// ========== PATIENTS ==========

export async function cachePatients(patients) {
  await replaceCache(STORES.PATIENTS, patients, (patient) => {
    const name = patient.name?.find(n => n.use === 'official') || patient.name?.[0] || {};
    return {
      ...patient,
      searchName: `${(name.given || []).join(' ')} ${name.family || ''}`.toLowerCase(),
      niss: patient.identifier?.find(id => id.system?.includes('ssin'))?.value || ''
    };
  });
  return true;
}

export async function getCachedPatients() {
  const database = await getDB();
  const tx = database.transaction(STORES.PATIENTS, 'readonly');
  const store = tx.objectStore(STORES.PATIENTS);
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getCachedPatient(id) {
  const database = await getDB();
  const tx = database.transaction(STORES.PATIENTS, 'readonly');
  const store = tx.objectStore(STORES.PATIENTS);
  
  return new Promise((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function searchCachedPatients(query) {
  const patients = await getCachedPatients();
  const lowerQuery = query.toLowerCase();
  
  return patients.filter(p => 
    p.searchName?.includes(lowerQuery) || 
    p.niss?.includes(query)
  );
}

// ========== CONSULTATIONS ==========

export async function cacheConsultations(consultations) {
  return replaceCache(STORES.CONSULTATIONS, consultations);
}

export async function getCachedConsultations(patientId) {
  const database = await getDB();
  const tx = database.transaction(STORES.CONSULTATIONS, 'readonly');
  const store = tx.objectStore(STORES.CONSULTATIONS);
  const index = store.index('patient_id');
  
  return new Promise((resolve, reject) => {
    const request = index.getAll(patientId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Enregistre une création ou une modification faite hors-ligne et la place dans
 * la file de synchronisation, dans une seule transaction : jamais l'une sans
 * l'autre.
 *
 * Une seule action existe par enregistrement. Modifier une consultation créée
 * hors-ligne complète donc sa création au lieu d'empiler une mise à jour sur un
 * identifiant que le serveur ne connaît pas.
 */
async function saveOfflineRecord(entity, record) {
  const storeName = ENTITY_STORES[entity];

  // L'enregistrement a pu être synchronisé pendant que le formulaire était ouvert.
  const syncedId = isOfflineId(record.id)
    ? (await getCacheMeta(`synced:${record.id}`))?.value
    : null;
  const id = syncedId || record.id || newOfflineId();
  const now = new Date().toISOString();
  const local = { ...record, id, isOffline: true, offlineCreatedAt: now };

  await writeTransaction([storeName, STORES.PENDING_ACTIONS], async (tx) => {
    const store = tx.objectStore(storeName);
    const queue = tx.objectStore(STORES.PENDING_ACTIONS);
    const [previous, actions] = await Promise.all([
      requestResult(store.get(id)),
      requestResult(queue.getAll())
    ]);
    const queued = actions.find(a =>
      a.status !== 'synced' && a.entity === entity && actionRecordId(a) === id);

    store.put(local);
    if (queued) {
      queue.put({ ...queued, data: local, status: 'pending', retryCount: 0, lastError: null });
      return;
    }
    const isCreation = isOfflineId(id);
    queue.add({
      type: `${isCreation ? 'CREATE' : 'UPDATE'}_${entity.toUpperCase()}`,
      entity,
      owner: currentAccount(),
      recordId: id,
      originalId: isCreation ? undefined : id,
      data: local,
      // Version de départ : permet de n'envoyer que les champs modifiés et de
      // repérer une modification faite entre-temps sur un autre poste.
      base: isCreation ? null : (previous || null),
      timestamp: now,
      status: 'pending',
      retryCount: 0
    });
  });

  return local;
}

export async function saveOfflineConsultation(consultation) {
  return saveOfflineRecord('Consultation', consultation);
}

// ========== PRESCRIPTIONS ==========

export async function cachePrescriptions(prescriptions) {
  return replaceCache(STORES.PRESCRIPTIONS, prescriptions);
}

export async function getCachedPrescriptions(patientId) {
  const database = await getDB();
  const tx = database.transaction(STORES.PRESCRIPTIONS, 'readonly');
  const store = tx.objectStore(STORES.PRESCRIPTIONS);
  const index = store.index('patient_id');
  
  return new Promise((resolve, reject) => {
    const request = index.getAll(patientId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveOfflinePrescription(prescription) {
  // Une prescription créée hors-ligne reste un brouillon. Une prescription déjà
  // connue du serveur garde son statut : elle peut avoir été délivrée.
  const isCreation = !prescription.id || isOfflineId(prescription.id);
  return saveOfflineRecord('Prescription', isCreation
    ? { ...prescription, statut_recip_e: 'Brouillon' }
    : prescription);
}

// ========== PENDING ACTIONS (Sync Queue) ==========

export async function addPendingAction(action) {
  const database = await getDB();
  const tx = database.transaction(STORES.PENDING_ACTIONS, 'readwrite');
  const store = tx.objectStore(STORES.PENDING_ACTIONS);

  const actionData = {
    ...action,
    owner: currentAccount(),
    timestamp: new Date().toISOString(),
    status: 'pending',
    retryCount: 0
  };

  return new Promise((resolve, reject) => {
    const request = store.add(actionData);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllActions() {
  const database = await getDB();
  const tx = database.transaction(STORES.PENDING_ACTIONS, 'readonly');
  return requestResult(tx.objectStore(STORES.PENDING_ACTIONS).getAll());
}

/** Actions à envoyer, dans l'ordre où elles ont été créées (clé auto-incrémentée). */
export async function getPendingActions() {
  return (await getAllActions()).filter(a => a.status === 'pending' && isMine(a));
}

/** Actions bloquées : refusées par le serveur ou en conflit. À traiter par l'utilisateur. */
export async function getBlockedActions() {
  return (await getAllActions()).filter(a =>
    (a.status === 'failed' || a.status === 'conflict') && isMine(a));
}

/**
 * Nombre de modifications locales que le serveur n'a pas encore. Ne crée pas la
 * base si ce poste n'a jamais servi hors ligne.
 */
export async function countUnsentActions() {
  if (typeof indexedDB === 'undefined') return 0;
  if (!db && indexedDB.databases) {
    const known = await indexedDB.databases();
    if (!known.some(({ name }) => name === DB_NAME)) return 0;
  }
  return (await getAllActions()).filter(a => a.status !== 'synced').length;
}

async function patchAction(actionId, patch) {
  return writeTransaction([STORES.PENDING_ACTIONS], async (tx) => {
    const store = tx.objectStore(STORES.PENDING_ACTIONS);
    const action = await requestResult(store.get(actionId));
    if (!action) return null;
    const updated = { ...action, ...(typeof patch === 'function' ? patch(action) : patch) };
    store.put(updated);
    return updated;
  });
}

/**
 * À appeler juste avant une création. Si la réponse du serveur se perd (réseau
 * coupé, onglet fermé), la prochaine synchronisation sait que l'enregistrement
 * existe peut-être déjà et le recherche avant de le recréer.
 */
export async function markActionAttempted(actionId) {
  return patchAction(actionId, { attemptedAt: new Date().toISOString() });
}

export async function markActionFailed(actionId, error, { rejected = false } = {}) {
  return patchAction(actionId, (action) => {
    const retryCount = (action.retryCount || 0) + 1;
    return {
      retryCount,
      lastError: error,
      lastRetryAt: new Date().toISOString(),
      // Rejet explicite du serveur : rien n'a été créé.
      attemptedAt: rejected ? null : action.attemptedAt,
      status: retryCount >= 3 ? 'failed' : 'pending'
    };
  });
}

export async function markActionConflict(actionId, message) {
  return patchAction(actionId, { status: 'conflict', lastError: message });
}

/** Remet une action bloquée dans la file. `force` : la version locale l'emporte. */
export async function retryAction(actionId, { force = false } = {}) {
  return patchAction(actionId, { status: 'pending', retryCount: 0, force });
}

/**
 * Clôt une action envoyée : retire l'action et remplace la copie locale par la
 * version du serveur, sinon la consultation apparaissait en double et restait
 * affichée « en attente ».
 */
export async function completeAction(action, serverRecord) {
  const storeName = ENTITY_STORES[action.entity];
  const localId = actionRecordId(action);
  return writeTransaction([storeName, STORES.PENDING_ACTIONS, STORES.CACHE_META], async (tx) => {
    const queue = tx.objectStore(STORES.PENDING_ACTIONS);
    const store = tx.objectStore(storeName);
    const current = await requestResult(queue.get(action.id));
    const serverId = serverRecord?.id || localId;

    if (localId) store.delete(localId);
    if (isOfflineId(localId) && serverRecord?.id) {
      tx.objectStore(STORES.CACHE_META).put({ key: `synced:${localId}`, value: serverRecord.id });
    }

    // Modifié de nouveau pendant l'envoi : le reste part comme mise à jour.
    if (current && current.data?.offlineCreatedAt !== action.data?.offlineCreatedAt) {
      const data = { ...current.data, id: serverId };
      store.put(data);
      queue.put({
        ...current,
        type: `UPDATE_${action.entity.toUpperCase()}`,
        recordId: serverId,
        originalId: serverId,
        data,
        base: serverRecord || null,
        attemptedAt: null,
        force: false,
        retryCount: 0,
        status: 'pending'
      });
      return;
    }

    queue.delete(action.id);
    if (serverRecord?.id) store.put({ ...serverRecord, cachedAt: new Date().toISOString() });
  });
}

/** Abandonne une action bloquée et sa copie locale (choix explicite de l'utilisateur). */
export async function discardAction(action) {
  const storeName = ENTITY_STORES[action.entity];
  return writeTransaction([storeName, STORES.PENDING_ACTIONS], async (tx) => {
    tx.objectStore(STORES.PENDING_ACTIONS).delete(action.id);
    const localId = actionRecordId(action);
    if (!localId) return;
    if (action.base) tx.objectStore(storeName).put(action.base);
    else tx.objectStore(storeName).delete(localId);
  });
}

// ========== CACHE META ==========

export async function getCacheMeta(key) {
  const database = await getDB();
  const tx = database.transaction(STORES.CACHE_META, 'readonly');
  const store = tx.objectStore(STORES.CACHE_META);
  
  return new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function setCacheMeta(key, value) {
  const database = await getDB();
  const tx = database.transaction(STORES.CACHE_META, 'readwrite');
  const store = tx.objectStore(STORES.CACHE_META);
  
  return new Promise((resolve, reject) => {
    const request = store.put({ key, value, updatedAt: new Date().toISOString() });
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

// ========== UTILITAIRES ==========

export async function getOfflineStats() {
  const database = await getDB();
  
  const [patients, consultations, prescriptions, pending, blocked] = await Promise.all([
    getCachedPatients(),
    new Promise((resolve, reject) => {
      const tx = database.transaction(STORES.CONSULTATIONS, 'readonly');
      const request = tx.objectStore(STORES.CONSULTATIONS).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }),
    new Promise((resolve, reject) => {
      const tx = database.transaction(STORES.PRESCRIPTIONS, 'readonly');
      const request = tx.objectStore(STORES.PRESCRIPTIONS).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }),
    getPendingActions(),
    getBlockedActions()
  ]);

  const lastSync = await getCacheMeta('last_full_sync');

  return {
    patientsCount: patients.length,
    consultationsCount: consultations.length,
    prescriptionsCount: prescriptions.length,
    pendingActionsCount: pending.length,
    blockedActionsCount: blocked.length,
    offlineConsultations: consultations.filter(c => c.isOffline).length,
    offlinePrescriptions: prescriptions.filter(p => p.isOffline).length,
    lastSyncDate: lastSync?.value || null
  };
}

export async function clearAllCache() {
  // La file de synchronisation n'est pas touchée : une modification non envoyée
  // ne doit pas disparaître avec le cache.
  const stores = [
    STORES.PATIENTS,
    STORES.CONSULTATIONS,
    STORES.PRESCRIPTIONS,
    STORES.RENDEZVOUS,
    STORES.MEDICAL_HISTORY,
    STORES.VACCINATIONS,
    STORES.DRUGS,
    STORES.NOMENCLATURE
  ];

  await writeTransaction([...stores, STORES.CACHE_META], async (tx) => {
    stores.forEach(name => tx.objectStore(name).clear());
    tx.objectStore(STORES.CACHE_META).delete('last_full_sync');
  });

  return true;
}

// ========== RENDEZ-VOUS ==========

export async function cacheRendezVous(rdvList) {
  return replaceCache(STORES.RENDEZVOUS, rdvList);
}

export async function getCachedRendezVous(date) {
  const database = await getDB();
  const tx = database.transaction(STORES.RENDEZVOUS, 'readonly');
  const store = tx.objectStore(STORES.RENDEZVOUS);
  const index = store.index('date');
  
  return new Promise((resolve, reject) => {
    const request = date ? index.getAll(date) : store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getCachedRendezVousForPatient(patientId) {
  const database = await getDB();
  const tx = database.transaction(STORES.RENDEZVOUS, 'readonly');
  const store = tx.objectStore(STORES.RENDEZVOUS);
  const index = store.index('patient_id');
  
  return new Promise((resolve, reject) => {
    const request = index.getAll(patientId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ========== ANTÉCÉDENTS MÉDICAUX ==========

export async function cacheMedicalHistory(historyList) {
  return replaceCache(STORES.MEDICAL_HISTORY, historyList);
}

export async function getCachedMedicalHistory(patientId) {
  const database = await getDB();
  const tx = database.transaction(STORES.MEDICAL_HISTORY, 'readonly');
  const store = tx.objectStore(STORES.MEDICAL_HISTORY);
  const index = store.index('patient_id');
  
  return new Promise((resolve, reject) => {
    const request = index.getAll(patientId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ========== VACCINATIONS ==========

export async function cacheVaccinations(vaccinations) {
  return replaceCache(STORES.VACCINATIONS, vaccinations);
}

export async function getCachedVaccinations(patientId) {
  const database = await getDB();
  const tx = database.transaction(STORES.VACCINATIONS, 'readonly');
  const store = tx.objectStore(STORES.VACCINATIONS);
  const index = store.index('patient_id');
  
  return new Promise((resolve, reject) => {
    const request = index.getAll(patientId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ========== RÉFÉRENTIELS (Médicaments, Nomenclature) ==========

export async function cacheDrugs(drugs) {
  return replaceCache(STORES.DRUGS, drugs);
}

export async function searchCachedDrugs(query) {
  const database = await getDB();
  const tx = database.transaction(STORES.DRUGS, 'readonly');
  const store = tx.objectStore(STORES.DRUGS);
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const lowerQuery = query.toLowerCase();
      const results = request.result.filter(d => 
        d.product_name?.toLowerCase().includes(lowerQuery) ||
        d.cnk?.includes(query)
      );
      resolve(results.slice(0, 50));
    };
    request.onerror = () => reject(request.error);
  });
}

export async function cacheNomenclature(codes) {
  return replaceCache(STORES.NOMENCLATURE, codes);
}

export async function searchCachedNomenclature(query) {
  const database = await getDB();
  const tx = database.transaction(STORES.NOMENCLATURE, 'readonly');
  const store = tx.objectStore(STORES.NOMENCLATURE);
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const lowerQuery = query.toLowerCase();
      const results = request.result.filter(n => 
        n.code?.includes(query) ||
        n.description_fr?.toLowerCase().includes(lowerQuery)
      );
      resolve(results.slice(0, 50));
    };
    request.onerror = () => reject(request.error);
  });
}

// ========== STATS ÉTENDUES ==========

export async function getExtendedOfflineStats() {
  const database = await getDB();
  
  const stats = await getOfflineStats();
  
  // Ajouter les stats des nouveaux stores
  const additionalStats = await Promise.all([
    new Promise((resolve) => {
      try {
        const tx = database.transaction(STORES.RENDEZVOUS, 'readonly');
        const request = tx.objectStore(STORES.RENDEZVOUS).count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(0);
      } catch { resolve(0); }
    }),
    new Promise((resolve) => {
      try {
        const tx = database.transaction(STORES.MEDICAL_HISTORY, 'readonly');
        const request = tx.objectStore(STORES.MEDICAL_HISTORY).count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(0);
      } catch { resolve(0); }
    }),
    new Promise((resolve) => {
      try {
        const tx = database.transaction(STORES.VACCINATIONS, 'readonly');
        const request = tx.objectStore(STORES.VACCINATIONS).count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(0);
      } catch { resolve(0); }
    }),
    new Promise((resolve) => {
      try {
        const tx = database.transaction(STORES.DRUGS, 'readonly');
        const request = tx.objectStore(STORES.DRUGS).count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(0);
      } catch { resolve(0); }
    }),
    new Promise((resolve) => {
      try {
        const tx = database.transaction(STORES.NOMENCLATURE, 'readonly');
        const request = tx.objectStore(STORES.NOMENCLATURE).count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(0);
      } catch { resolve(0); }
    })
  ]);

  return {
    ...stats,
    rendezVousCount: additionalStats[0],
    medicalHistoryCount: additionalStats[1],
    vaccinationsCount: additionalStats[2],
    drugsCount: additionalStats[3],
    nomenclatureCount: additionalStats[4]
  };
}