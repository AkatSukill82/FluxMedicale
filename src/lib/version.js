import VERSIONS from '@/data/versions.json';

/** Version ouverte dans ce navigateur : la première de la liste. */
export const APP_VERSION = VERSIONS[0].number;

const parts = (number) => String(number || '').split('.').map((part) => Number(part) || 0);

/** « 0.10 » vient après « 0.9 ». */
export function isNewer(a, b = APP_VERSION) {
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i += 1) {
    if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) > (right[i] || 0);
  }
  return false;
}

const SEEN_KEY = 'fluxmed_version_vue';

/** Les nouveautés de cette version ont-elles déjà été ouvertes sur cet appareil ? */
export function isVersionSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === APP_VERSION;
  } catch {
    return true;
  }
}

export function markVersionSeen() {
  try {
    localStorage.setItem(SEEN_KEY, APP_VERSION);
  } catch { /* stockage refusé : la pastille reste */ }
}
