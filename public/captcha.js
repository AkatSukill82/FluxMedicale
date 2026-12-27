/**
 * Captcha de la page de rendez-vous (Cloudflare Turnstile), dans son propre cadre.
 *
 * La règle de sécurité de FluxMed refuse tout script venu d'ailleurs (scripts/csp.mjs). L'ouvrir à Cloudflare
 * l'ouvrirait aussi pour les dossiers, qui partagent la même page : seul ce cadre l'accepte donc.
 * Le cadre a la même adresse que l'app : il limite où ce script tourne, il ne l'isole pas. Il faut faire confiance à Cloudflare.
 * Il ne parle qu'à une page de la même adresse. Voir src/rendezvous/Captcha.jsx.
 */
const params = new URLSearchParams(window.location.search);
const siteKey = params.get('cle') || '';
const language = ['fr', 'nl', 'en'].includes(params.get('langue')) ? params.get('langue') : 'auto';

const tell = (state, token = '') => window.parent.postMessage({ captcha: state, token }, window.location.origin);
const fail = () => tell('failed');

if (/^[\w.-]{1,100}$/.test(siteKey)) {
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror = fail;
  script.onload = () => window.turnstile.render('#captcha', {
    sitekey: siteKey, language, size: 'flexible', theme: 'light',
    callback: (token) => tell('done', token),
    'expired-callback': () => tell('expired'),
    'error-callback': () => { fail(); return true; },
  });
  document.head.append(script);
} else fail();
