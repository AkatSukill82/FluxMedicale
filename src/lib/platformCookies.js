/** Cookies de provenance que Base44 ajoute dans la page publiée, sans demander l'accord du visiteur. */
const NAMES = ['base44_referrer_id', 'base44_referrer_origin'];

/** `www.cabinet.example` : lui-même, puis `cabinet.example`. Un cookie posé plus haut ne s'efface qu'à son niveau. */
const domainsOf = (hostname) => hostname.split('.').map((_, i, parts) => parts.slice(i).join('.')).slice(0, -1);

/** Les efface dès l'ouverture. Rien dans FluxMed ne s'en sert. */
export function dropPlatformCookies(page = document, { hostname } = window.location) {
  const present = NAMES.filter((name) => page.cookie.split(/;\s*/).some((cookie) => cookie.startsWith(`${name}=`)));
  present.forEach((name) => ['', ...domainsOf(hostname).map((domain) => `; domain=${domain}`)].forEach((domain) => {
    page.cookie = `${name}=; max-age=0; path=/${domain}`;
  }));
}
