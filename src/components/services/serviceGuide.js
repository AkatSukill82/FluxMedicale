/**
 * Les services belges dont se sert un médecin, en mots simples, et quoi faire quand l'un d'eux
 * tombe en panne.
 *
 * Les conseils marqués `procedure` résument les procédures de secours officielles pour médecins
 * généralistes (status.ehealth.fgov.be, lues le 24 décembre 2026). Les autres sont de FluxMed.
 * `integration` : clé dans lib/integrationStatus.js, pour dire si FluxMed y est déjà relié.
 */
const PROCEDURES = 'https://status.ehealth.fgov.be/fr/procedure/medecins-generalistes';

export const SERVICES = [
  {
    id: 'myCareNet',
    name: 'MyCareNet',
    use: 'Mutuelles : attestations, factures, assurabilité',
    integration: 'myCareNet',
    advice: [
      'Donnez une attestation papier au patient.',
      'Les factures à la mutuelle peuvent partir plus tard, même après les consultations.',
      'Une assurabilité vérifiée il y a moins de 30 jours suffit encore.',
    ],
    procedure: `${PROCEDURES}/eattest`,
  },
  {
    id: 'recipE',
    name: 'Recip-e',
    use: 'Ordonnances électroniques',
    integration: 'recipE',
    advice: ['Si l\'envoi ne passe toujours pas, vous pouvez exceptionnellement prescrire sur papier.'],
    procedure: `${PROCEDURES}/recip-e-prescriber`,
  },
  {
    id: 'chapterIV',
    name: 'Chapitre IV',
    use: 'Accords de remboursement des médicaments',
    integration: 'chapterIV',
    advice: ['Faites la demande plus tard, ou sur papier si le patient ne peut pas attendre.'],
    procedure: `${PROCEDURES}/chapitre-iv-demande`,
  },
  {
    id: 'ehealthBox',
    name: 'eHealthBox',
    use: 'Messages entre soignants',
    integration: 'ehealthBox',
    advice: ['Envoyez le message plus tard. Si c\'est urgent, téléphonez au confrère.'],
  },
  {
    id: 'connexion',
    name: 'Connexion eHealth',
    use: 'La clé d\'entrée de tous ces services',
    integration: null,
    advice: ['Si votre logiciel est déjà connecté à eHealth, restez connecté : la session ouverte continue de servir, 24 heures au plus.'],
    procedure: `${PROCEDURES}/session-management`,
  },
  {
    id: 'hub',
    name: 'Réseaux de santé',
    use: 'Documents des hôpitaux et des labos',
    integration: 'hub',
    advice: ['Essayez directement le site de votre réseau : Réseau Santé Bruxellois, Réseau Santé Wallon ou CoZo.'],
    procedure: `${PROCEDURES}/repertoire-des-references-hubs-metahub`,
  },
  {
    id: 'vaccinnet',
    name: 'Vaccinnet',
    use: 'Registre des vaccins',
    integration: 'vaccinnet',
    advice: ['Les vaccins se lisent aussi dans votre dossier, sur Ma santé et sur la carte de vaccination. Déclarez les nouveaux plus tard.'],
    procedure: `${PROCEDURES}/vaccinnet`,
  },
  {
    id: 'consultRN',
    name: 'Registre national',
    use: 'Identité du patient',
    integration: 'consultRN',
    advice: ['Lisez la carte eID du patient, ou recopiez son identité à la main.'],
  },
  {
    id: 'sam',
    name: 'SAM',
    use: 'Liste officielle des médicaments',
    integration: 'sam',
    advice: ['Vous pouvez continuer à prescrire. Vérifiez le nom et le dosage avant de signer.'],
  },
];

const MUTUALITIES = {
  100: 'Mutualité chrétienne', 200: 'Mutualités neutres', 300: 'Solidaris', 400: 'Mutualités libérales', 500: 'Mutualités libres', 600: 'CAAMI', 900: 'HR Rail',
};
export const mutualityNames = (codes) => codes.map((code) => MUTUALITIES[code] || `Mutualité ${code}`);

export const STATES = {
  ok: 'Fonctionne',
  gene: 'Perturbé',
  panne: 'En panne',
  inconnu: 'État inconnu',
  attente: 'Vérification',
};
export const isTroubled = (state) => state === 'gene' || state === 'panne';

export const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]);

/** Services perturbés en ce moment, le plus grave d'abord. */
export const troubled = (states = {}) => SERVICES
  .filter(({ id }) => isTroubled(states[id]))
  .sort((a, b) => (states[a.id] === 'panne' ? 0 : 1) - (states[b.id] === 'panne' ? 0 : 1));

/**
 * « MyCareNet et Recip-e sont perturbés en ce moment », ou « MyCareNet est perturbé pour les
 * patients de Solidaris en ce moment » : les autres patients n'ont pas à s'inquiéter.
 */
export function troubleSentence(services, states, incidents = []) {
  const isMany = services.length > 1;
  const allDown = services.every(({ id }) => states[id] === 'panne');
  // Seuls les incidents publiés parlent de MyCareNet : s'ils visent tous une mutualité, elle seule est touchée.
  const ongoing = services.length === 1 && services[0].id === 'myCareNet'
    ? incidents.filter((incident) => !incident.isOver && incident.services.includes('myCareNet')) : [];
  const only = ongoing.length > 0 && ongoing.every(({ mutualities }) => mutualities.length > 0)
    ? ` pour les patients de ${listed(mutualityNames([...new Set(ongoing.flatMap(({ mutualities }) => mutualities))]))}` : '';
  return `${listed(services.map(({ name }) => name))} ${isMany ? 'sont' : 'est'} ${allDown ? 'en panne' : `perturbé${isMany ? 's' : ''}`}${only} en ce moment`;
}

/**
 * La phrase du haut de la page : d'abord rassurer, ensuite expliquer.
 *
 * @param {{ states?: Record<string, string>, incidents?: object[], isOnline: boolean, isLoading: boolean, isPartlyConnected?: boolean }} options
 * @returns {{ state: 'ok' | 'neutre' | 'gene' | 'inconnu' | 'attente', title: string, text: string }}  jamais rouge :
 *   la panne d'un service en ligne n'empêche pas de soigner
 */
export function summaryOf({ states, incidents, isOnline, isLoading, isPartlyConnected = false }) {
  if (!isOnline) {
    return { state: 'gene', title: 'Cet appareil n\'a plus internet', text: 'Les services de santé n\'y sont pour rien. Vérifiez le Wi-Fi ou la box : la page se met à jour toute seule au retour de la connexion.' };
  }
  if (isLoading) return { state: 'attente', title: 'Vérification en cours', text: 'Quelques secondes.' };
  if (!states || SERVICES.every(({ id }) => (states[id] ?? 'inconnu') === 'inconnu')) {
    return { state: 'inconnu', title: 'L\'état des services n\'est pas lisible pour le moment', text: 'Cela ne veut pas dire qu\'ils sont en panne. La page réessaie toute seule. Vos dossiers restent accessibles.' };
  }
  const down = troubled(states);
  if (down.length) {
    return {
      state: 'gene',
      title: troubleSentence(down, states, incidents),
      text: 'Cela ne vient pas de vous. Vos dossiers restent dans FluxMed. Plus bas, ce que vous pouvez faire en attendant.',
    };
  }
  const unknown = SERVICES.filter(({ id }) => (states[id] ?? 'inconnu') === 'inconnu');
  if (unknown.length) {
    return { state: isPartlyConnected ? 'neutre' : 'ok', title: 'Aucune panne connue', text: `L'état de ${listed(unknown.map(({ name }) => name))} n'est pas lisible pour le moment. Les autres services fonctionnent.` };
  }
  // Un grand « Tout fonctionne » laisserait croire que les envois de FluxMed partent.
  if (isPartlyConnected) return { state: 'neutre', title: 'Pas de panne en Belgique', text: 'Les services de santé répondent. FluxMed doit encore y être relié.' };
  return { state: 'ok', title: 'Tout fonctionne', text: 'Les services de santé en ligne répondent normalement.' };
}
