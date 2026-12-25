/**
 * Ce que la page a le droit de charger et de contacter (Content-Security-Policy).
 *
 * Un texte piégé qui passerait nos filtres ne pourrait ni exécuter de script, ni envoyer le jeton de
 * session ailleurs : le navigateur refuse. Ce filet couvre aussi les scripts de suivi que Base44 ajoute
 * dans la page publiée. Il n'est écrit que dans la version compilée : l'éditeur Base44 et `npm run dev`
 * insèrent leurs propres scripts dans la page.
 *
 * Une page ne peut pas interdire elle-même qu'on l'affiche dans une autre (`frame-ancestors` exige un
 * en-tête du serveur) : voir `frameContext` dans src/lib/app-params.js.
 */
const PLATFORM = 'https://base44.app';
/** Petit programme qui lit la carte eID sur ce PC : voir src/components/eid/eidHelper.js. */
const EID_HELPER = 'http://127.0.0.1:21964';

const originOf = (address) => {
  try { return new URL(address).origin; } catch { return null; }
};

export function contentPolicy(backend) {
  const servers = [...new Set([PLATFORM, originOf(backend)].filter(Boolean))];
  return Object.entries({
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    // Les documents imprimés et les graphiques portent leur mise en page.
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    // Un fichier du dossier arrive par une adresse temporaire dont Base44 choisit le serveur.
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', 'https:'],
    'frame-src': ["'self'", 'blob:', 'https:'],
    'connect-src': ["'self'", 'data:', 'blob:', ...servers, ...servers.map((server) => server.replace(/^http/, 'ws')), EID_HELPER],
    'worker-src': ["'self'"],
    'object-src': ["'self'", 'blob:'],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  }).map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ');
}

/** Extension Vite : écrit la règle au début de la page compilée. */
export default function writeContentPolicy() {
  let backend;
  return {
    name: 'fluxmed-csp',
    apply: 'build',
    configResolved(config) { backend = config.env.VITE_BASE44_BACKEND_URL; },
    transformIndexHtml: {
      order: 'post',
      // Juste après l'encodage, avant tout ce que la page charge.
      handler(html) {
        const written = html.replace(/<meta charset="[^"]+" \/>/i, (charset) => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${contentPolicy(backend)}" />`);
        if (written === html) throw new Error('Page sans encodage : la règle de sécurité n\'a pas pu être écrite.');
        return written;
      },
    },
  };
}
