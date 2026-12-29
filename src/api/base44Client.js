import { createClient } from '@base44/sdk';
import { keepNames } from '@/i18n/names';
import { ensureAccess, retryWhenReopened } from '@/lib/access';
import { appParams } from '@/lib/app-params';
import { connectJournal, noteFailedRequest } from '@/lib/errorJournal';
import { hideMergedPatients } from '@/lib/mergedPatients';
import { showChosenNames } from '@/lib/names';
import { statusOf } from '@/lib/plainError';
import { sharePracticeRecords } from '@/lib/practice';
import { steadyReads } from '@/lib/steadyReads';

const { appId, serverUrl, token, functionsVersion } = appParams;

/** Un refus parce que l'accès s'est fermé n'est pas une panne : le code le rouvre. */
const note = async (error, what) => {
  if (statusOf(error) === 403 && await ensureAccess().catch(() => false)) return;
  noteFailedRequest(error, what);
};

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
  options: { onError: (error) => { note(error); } },
});

// Le SDK ne signale pas les échecs des fonctions du serveur.
const invoke = client.functions.invoke.bind(client.functions);
if (token) connectJournal((fault) => invoke('errorJournal', fault));
client.functions.invoke = (name, data) => invoke(name, data).catch((error) => {
  note(error, `fonction ${name}`);
  throw error;
});

export const base44 = keepNames(hideMergedPatients(sharePracticeRecords(showChosenNames(retryWhenReopened(steadyReads(client))))));
