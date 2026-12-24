import { ACCOUNT_KEY } from '@/lib/account';
import {
  clearAllCache,
  countUnsentActions,
  destroyOfflineDB,
} from '@/components/offline/OfflineService';

/**
 * Effacement des données locales à la déconnexion.
 *
 * L'application conserve côté poste : des brouillons de consultation en clair
 * (localStorage), des cohortes de patients, et une base IndexedDB complète
 * (patients, consultations, prescriptions, antécédents, NISS). Rien de tout
 * cela n'était effacé jusqu'ici — sur un poste partagé de cabinet, les données
 * du médecin précédent restaient accessibles après sa déconnexion.
 *
 * Principe : liste blanche. Tout est effacé sauf les préférences explicitement
 * listées ci-dessous. Une clé ajoutée plus tard est donc purgée par défaut,
 * plutôt que conservée par oubli.
 */

/** Préférences d'interface, sans donnée patient : conservées entre sessions. */
const PRESERVED_KEYS = new Set([
  'fluxmed_locale',
  'app-accessibility',
  'pwa_install_dismissed',
  'offline_auto_sync',
  'fluxmed_eid_auto',
  'fluxmed_version_vue',
  'fluxmed_debut_masque',
  'drug_favorites',
  'medical_app_backup_config',
]);

/** Vrai dès que la déconnexion commence : plus rien ne doit être gardé sur le poste. */
let over = false;
export const isSessionOver = () => over;

/** Compte connecté sur ce poste : signe les consultations faites hors ligne. */
export function rememberAccount(email) {
  over = false;
  try {
    if (email) localStorage.setItem(ACCOUNT_KEY, email);
  } catch {
    // Stockage indisponible : rien n'est conservé hors ligne non plus.
  }
}

/** Jetons du SDK Base44 : leur cycle de vie est géré par `base44.auth.logout()`. */
const SDK_PREFIX = 'base44_';

export function purgeLocalStorage() {
  let removed = 0;
  try {
    for (const key of Object.keys(localStorage)) {
      if (PRESERVED_KEYS.has(key)) continue;
      if (key.startsWith(SDK_PREFIX)) continue;
      localStorage.removeItem(key);
      removed += 1;
    }
  } catch (e) {
    console.warn('Purge localStorage incomplète:', e);
  }
  return removed;
}

export function purgeSessionStorage() {
  try {
    sessionStorage.clear();
  } catch (e) {
    console.warn('Purge sessionStorage incomplète:', e);
  }
}

/**
 * Efface toutes les données locales. Ne rejette jamais : une purge partielle
 * ne doit pas empêcher la déconnexion elle-même d'aboutir.
 *
 * Exception : une consultation faite hors ligne et pas encore envoyée n'existe
 * nulle part ailleurs. Elle seule est gardée jusqu'à la prochaine connexion de son
 * auteur ; tout le reste de la copie locale disparaît.
 */
export async function purgeLocalData() {
  over = true;
  let unsent = 0;
  try {
    unsent = await countUnsentActions();
  } catch (e) {
    console.warn('File hors-ligne illisible:', e);
  }

  purgeLocalStorage();
  purgeSessionStorage();
  try {
    if (unsent > 0) await clearAllCache();
    else await destroyOfflineDB();
  } catch (e) {
    console.warn('Suppression de la base hors-ligne impossible:', e);
  }
}
