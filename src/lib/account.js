/** Dernier compte connecté sur ce poste. Signe les consultations faites hors ligne. */
export const ACCOUNT_KEY = 'fluxmed_compte';

/** Saisie d'une consultation gardée sur ce poste, une par patient. */
export const DRAFT_KEY_PREFIX = 'consultation_draft_';

export const currentAccount = () => {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
};

/** Vrai si une autre personne a utilisé ce poste sans se déconnecter : rien d'elle ne doit rester. */
export const accountChanged = (email) => {
  const previous = currentAccount();
  return Boolean(previous) && previous.toLowerCase() !== String(email || '').toLowerCase();
};
