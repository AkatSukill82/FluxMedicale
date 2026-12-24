/**
 * Adresses du site public. Elles ne doivent jamais porter le nom d'une page de
 * l'application (React Router ne distingue pas les majuscules).
 */
export const SITE_PAGES = {
  '/': {
    title: 'FluxMed, dossier médical pour généralistes belges',
    description: "Dossier, agenda, ordonnances et factures d'un cabinet de médecine générale belge, pensés d'abord pour la tablette. Version de démonstration.",
  },
  '/fonctions': {
    title: 'Fonctions de FluxMed',
    description: 'Ce que FluxMed fait avant, pendant et après la consultation, et ce qu\'il ne fait pas encore.',
  },
  '/vos-donnees': {
    title: 'Vos données dans FluxMed',
    description: 'Les protections en place, ce qui est éteint par défaut et ce qui reste à faire avant de soigner avec FluxMed.',
  },
  '/etat-des-services': {
    title: 'État des services reliés à FluxMed',
    description: 'eID, SAM, Recip-e, MyCareNet, eHealthBox : ce qui fonctionne vraiment aujourd\'hui, service par service.',
  },
  '/aide': {
    title: 'Aide de FluxMed',
    description: 'Se connecter, lire une carte eID, choisir un appareil : les réponses aux questions courantes.',
  },
  '/mentions-legales': {
    title: 'Mentions légales de FluxMed',
    description: 'Éditeur, hébergement et état du produit.',
  },
  '/confidentialite': {
    title: 'Confidentialité et cookies de FluxMed',
    description: 'Les données traitées par ce site, les cookies et vos droits.',
  },
};

const normalise = (pathname) => pathname.toLowerCase().replace(/\/+$/, '') || '/';

export const sitePageOf = (pathname) => SITE_PAGES[normalise(pathname)] || null;
