import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';
import { sharePracticeRecords } from '@/lib/practice';

const { appId, serverUrl, token, functionsVersion } = appParams;

export const base44 = sharePracticeRecords(createClient({
  appId,
  serverUrl,
  token,
  functionsVersion,
  // La redirection vers la connexion est décidée par AuthContext : le SDK, lui,
  // l'imposait aussi aux visiteurs du site public et y joignait l'adresse
  // complète de la page, identifiant du patient compris.
  requiresAuth: false,
  // Pas de mesure d'audience dans un dossier médical.
  analytics: { enabled: false },
}));
