import { formatCents } from '@/lib/money';

const STORAGE_KEY = 'drug_favorites';

/** Deux fiches désignent le même médicament ; un CNK absent n'est pas une égalité. */
export const isSameDrug = (a, b) => (a?.cnk && b?.cnk
  ? String(a.cnk) === String(b.cnk)
  : !!a?.product_name && a.product_name === b?.product_name);

/** Favoris enregistrés sur ce poste. Un contenu illisible ne bloque pas l'écran. */
export function readFavorites() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    // Les anciennes versions proposaient des CNK de démonstration (0000123…) : les retirer
    return saved.filter(d => d?.product_name)
      .map(d => (/^0000\d{3}$/.test(d.cnk || '') ? { ...d, cnk: undefined, price: undefined } : d));
  } catch {
    return [];
  }
}

export function saveFavorites(favorites) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    return true;
  } catch {
    return false;
  }
}

export const formatDrugPrice = (cents) => (Number.isFinite(cents) ? `${formatCents(cents)}` : '-');

/** Substance, forme et dosage connus, sans « undefined ». */
export const describeDrug = (drug) => [drug.substance, drug.form, drug.strength].filter(Boolean).join(' • ');
