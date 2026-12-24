import { createClient } from '@base44/sdk';
import { keepNames } from '@/i18n/names';
import { appParams } from '@/lib/app-params';
import { connectJournal, noteFailedRequest } from '@/lib/errorJournal';
import { sharePracticeRecords } from '@/lib/practice';

const { appId, serverUrl, token, functionsVersion } = appParams;

const client = createClient({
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
  options: { onError: (error) => noteFailedRequest(error) },
});

// Le SDK ne signale pas les échecs des fonctions du serveur.
const invoke = client.functions.invoke.bind(client.functions);
if (token) connectJournal((fault) => invoke('errorJournal', fault));
client.functions.invoke = (name, data) => invoke(name, data).catch((error) => {
  noteFailedRequest(error, `fonction ${name}`);
  throw error;
});

export const base44 = keepNames(sharePracticeRecords(client));
