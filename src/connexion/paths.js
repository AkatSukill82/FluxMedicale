/**
 * Adresses de connexion. Celles en anglais sont imposées par Base44 : l'e-mail
 * « mot de passe oublié » mène toujours à /reset-password.
 */
const LOGIN = ['/connexion', '/login'];
const FIRST_LOGIN = ['/premiere-connexion', '/register'];
const FORGOTTEN = ['/mot-de-passe-oublie', '/forgot-password'];
const RESET = ['/reset-password'];

export const ENTRY_PATHS = { LOGIN, FIRST_LOGIN, FORGOTTEN, RESET };

const normalise = (pathname) => pathname.toLowerCase().replace(/\/+$/, '');

export const isEntryPage = (pathname) => Object.values(ENTRY_PATHS).flat().includes(normalise(pathname));

/**
 * Base44 garde sa propre page à /login tant que l'app n'utilise que la nôtre. Si c'est
 * FluxMed qui répond à cette adresse, il n'y a pas d'autre page vers laquelle renvoyer.
 */
export const hasHostedLogin = () => normalise(window.location.pathname) !== '/login';
