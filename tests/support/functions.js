import { registerHooks } from 'node:module';
import { ApiError } from './database.js';

/**
 * Exécute les vraies fonctions de `base44/functions` dans Node, reliées à une base en mémoire.
 * Leurs deux imports propres à Base44 sont remplacés par ce module.
 */

const SECRETS = { MFA_ENCRYPTION_KEY: 'ab'.repeat(32), TURNSTILE_SECRET_KEY: 'essai', TURNSTILE_SITE_KEY: 'cle-publique', BOOKING_IP_SALT: 'essai', PUBLIC_BOOKING_ALLOWED_ORIGINS: 'https://essai.test', FEEDBACK_AGENT_KEY: 'cle-de-l-agent-pour-les-essais-1234567890' };
/** `secrets` : ceux de Base44. `sendEmail` : ce que Base44 répond à un envoi fait par une fonction serveur. `askAi` : la réponse de l'IA. `files` : fichiers privés, par identifiant. */
export const backend = { secrets: SECRETS, database: null, userOf: () => null, sendEmail: async () => ({ success: true }), askAi: async () => ({}), files: new Map() };

globalThis.fluxmedTestPlatform = {
  createClientFromRequest(request) {
    const { database } = backend;
    const user = backend.userOf(request);
    const service = database.entitiesFor(null, true);
    return {
      entities: database.entitiesFor(user, false),
      integrations: { Core: { CreateFileSignedUrl: async ({ file_uri: uri }) => ({ signed_url: `https://stockage.test/${encodeURIComponent(uri)}` }) } },
      auth: {
        async me() {
          if (!user) throw new ApiError(401, 'Unauthorized');
          return structuredClone(user);
        },
        // Chacun peut modifier son compte, sauf les champs que les règles réservent à l'administrateur.
        updateMe: (values) => database.updateSelf(user, values),
      },
      asServiceRole: {
        entities: service,
        connectors: { getAccessToken: async () => 'jeton-essai' },
        integrations: { Core: { SendEmail: (mail) => backend.sendEmail(mail), InvokeLLM: (request) => backend.askAi(request) } },
      },
    };
  },
  secrets: { get: (name) => backend.secrets[name] },
};

const module = (code) => ({ format: 'module', shortCircuit: true, source: code });
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@base44/sdk')) return { url: 'fluxmed-test:sdk', shortCircuit: true };
    if (specifier === 'base44:runtime') return { url: 'fluxmed-test:runtime', shortCircuit: true };
    // Les autres bibliothèques sont celles de node_modules, dans la même version.
    if (specifier.startsWith('npm:')) return next(specifier.slice(4).replace(/(?!^)@[^/]*$/, ''), context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'fluxmed-test:sdk') return module('export const { createClientFromRequest } = globalThis.fluxmedTestPlatform;');
    if (url === 'fluxmed-test:runtime') return module('export const { secrets } = globalThis.fluxmedTestPlatform;');
    return next(url, context);
  },
});

/** Gestionnaire d'une fonction serveur, par son nom de dossier. */
export const loadFunction = async (name) => (await import(new URL(`../../base44/functions/${name}/entry.ts`, import.meta.url))).default;
