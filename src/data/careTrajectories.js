/**
 * Trajets de soins reconnus en Belgique : leurs règles administratives, telles qu'elles sont publiées. Rien de médical.
 *
 * L'arrêté royal du 21 janvier 2009 (art. 3) n'en connaît que deux, avec un contrat signé : diabète de type 2 et
 * insuffisance rénale chronique. Le trajet de démarrage du diabète de type 2 s'y ajoute, sans contrat.
 *
 * `rules` : l'adresse où chaque règle a été lue. À relire chaque janvier, puis changer READ_ON.
 */
export const READ_ON = '2026-12-27';

const INAMI = 'https://www.inami.fgov.be/fr';
const JUSTEL = 'https://www.ejustice.just.fgov.be';
const PRESCRIBE = `${INAMI}/professionnels/professionnels-de-la-sante/medecins/qualite-des-soins/trajets-de-soins`;
const ILLNESSES = `${INAMI}/themes/soins-de-sante-cout-et-remboursement/maladies`;
/** Arrêté royal du 21 janvier 2009, texte en vigueur, mis à jour le 27/05/2026. */
const DECREE = `${JUSTEL}/eli/arrete/2009/01/21/2009022031/justel`;

/**
 * Trajet avec contrat, arrêté royal du 21 janvier 2009 :
 *  - il débute le jour où la mutualité reçoit le contrat, et elle confirme cette date (art. 6) ;
 *  - par année du trajet, deux consultations ou visites chez le généraliste et une consultation chez le spécialiste (art. 10) ;
 *  - celle du spécialiste compte encore pendant les six mois qui suivent la date anniversaire (art. 16/3).
 *    La circulaire 2014/489 en donne un exemple daté, repris dans l'essai ;
 *  - sans DMG au départ, il s'ouvre pendant la première année (art. 10, 2°).
 */
const CONTRACT = { hasContract: true, since: '2009-04-01', gpContacts: 2 };
export const SPECIALIST_GRACE_MONTHS = 6;

export const TRAJECTORIES = {
  /**
   * Règlement du 28 juillet 2003, art. 30undecies, et nomenclature, art. 2, en vigueur depuis le 1er mars 2026 : le
   * 400374 (400396 en maison médicale au forfait) s'atteste une seule fois. Les années suivantes, la mutualité paie seule
   * si elle a payé le DMG et si le patient n'a, au 1er janvier, ni trajet de soins ni convention diabète.
   */
  DIABETE_DEMARRAGE: {
    label: 'Trajet de démarrage, diabète de type 2',
    since: '2024-01-01',
    startHint: 'Le jour où vous avez attesté le code 400374.',
    openingCodes: ['400374', '400396'],
    page: `${INAMI}/professionnels/professionnels-de-la-sante/medecins/soins-par-le-medecin/trajet-de-demarrage-diabete-de-type-2-votre-role-central-en-tant-que-medecin-generaliste`,
    rules: {
      dmg: `${INAMI}/professionnels/professionnels-de-la-sante/medecins/soins-par-le-medecin/trajet-de-demarrage-diabete-de-type-2-votre-role-central-en-tant-que-medecin-generaliste`,
      opening: `${JUSTEL}/eli/arrete/2026/01/23/2026000774/moniteur`,
      renewal: `${JUSTEL}/cgi/article.pl?language=fr&sum_date=2026-02-06&lg_txt=f&numac_search=2026000775`,
    },
  },
  DIABETE: {
    ...CONTRACT,
    label: 'Trajet de soins, diabète de type 2',
    startHint: 'La date que la mutualité vous a confirmée.',
    // Mots exacts demandés par l'INAMI. Depuis le 1er février 2026, ils ne suffisent plus pour un analogue du GLP-1.
    mention: { code: 'TSD', text: 'trajet de soins diabète (TSD)', limit: "Pour un analogue du GLP-1, cette mention ne remplace pas l'accord du médecin-conseil." },
    page: `${ILLNESSES}/diabete-remboursement-des-differentes-prises-en-charge/conditions-pour-suivre-un-trajet-de-soins-diabete-de-type-2`,
    rules: {
      contacts: DECREE,
      specialist: DECREE,
      dmg: DECREE,
      mention: `${PRESCRIBE}/trajet-de-soins-diabete-de-type-2-que-pouvez-vous-prescrire-en-tant-que-medecin-generaliste`,
    },
  },
  RENAL: {
    ...CONTRACT,
    label: 'Trajet de soins, insuffisance rénale chronique',
    startHint: 'La date que la mutualité vous a confirmée.',
    mention: { code: 'TSI', text: 'trajet de soins insuffisance rénale chronique (TSI)' },
    page: `${ILLNESSES}/maladies-renales/conditions-pour-suivre-un-trajet-de-soins-insuffisance-renale-chronique`,
    rules: {
      contacts: DECREE,
      specialist: DECREE,
      dmg: DECREE,
      mention: `${PRESCRIBE}/trajet-de-soins-insuffisance-renale-chronique-que-pouvez-vous-prescrire-en-tant-que-medecin-generaliste`,
    },
  },
};

export const STATUSES = { EN_ATTENTE: 'En attente de la mutualité', EN_COURS: 'En cours', TERMINE: 'Terminé' };
