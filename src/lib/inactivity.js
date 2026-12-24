/**
 * Durée d'inactivité, partagée entre la déconnexion automatique et le démarrage.
 */
export const IDLE_MINUTES = 15;
const ACTIVITY_KEY = 'fluxmed_last_activity';
/** Vrai dès que cet onglet a pu écrire l'heure : son absence a alors un sens. */
let written = false;

export function markActivity() {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    written = true;
  } catch {
    // Stockage indisponible : l'expiration reste assurée dans l'onglet.
  }
}

/** Dernière activité connue sur ce poste, tous onglets confondus ; null si inconnue. */
export function lastActivity() {
  try {
    const value = Number(localStorage.getItem(ACTIVITY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Vrai si un autre onglet s'est déconnecté : il efface l'heure commune. Sans ce
 * contrôle, l'onglet restant se croyait actif et ne se fermait plus jamais.
 */
export const sessionEndedElsewhere = () => written && lastActivity() === null;

/** Prévient dès qu'un autre onglet se déconnecte. Renvoie la fonction de désabonnement. */
export function onSessionEndedElsewhere(callback) {
  const check = (event) => {
    if ((event.key === ACTIVITY_KEY || event.key === null) && sessionEndedElsewhere()) callback();
  };
  window.addEventListener('storage', check);
  return () => window.removeEventListener('storage', check);
}

/**
 * Vrai si la session a été laissée sans activité au-delà du délai. Le minuteur
 * s'arrête quand on ferme le navigateur : sans ce contrôle au démarrage, le
 * rouvrir le lendemain rendait la session du médecin à la personne suivante.
 */
export function sessionLeftIdle() {
  const last = lastActivity();
  return last !== null && Date.now() - last > IDLE_MINUTES * 60_000;
}
