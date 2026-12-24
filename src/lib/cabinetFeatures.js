import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { queryClientInstance } from '@/lib/query-client';

/**
 * Services qui font sortir des données du dossier. Tous sont éteints tant que
 * l'administrateur du cabinet ne les a pas activés : ils supposent un contrat
 * avec le prestataire et une information des patients.
 */
export const EXTERNAL_SERVICES = {
  ai_text_enabled: {
    label: 'Assistance IA sur du texte',
    description: "Résumés, propositions de notes et analyses de documents. Le nom, le numéro national, l'adresse et les coordonnées notés dans la fiche sont retirés avant l'envoi. Un surnom ou une faute de frappe peut échapper au filtre. Le contenu médical, lui, part chez le fournisseur d'IA.",
  },
  ai_media_enabled: {
    label: 'Assistance IA sur photo, voix et document scanné',
    description: "Une photo, une voix ou un scan ne peut pas être rendu anonyme : l'identité du patient part avec le fichier. La voix et les scans envoyés restent dans le stockage privé de Base44.",
  },
  google_calendar_enabled: {
    label: 'Envoi des rendez-vous vers Google Agenda',
    description: "Seuls la date et l'heure sont envoyées, sous le titre « Rendez-vous ». Aucun nom, aucun motif.",
  },
  epi_collection_enabled: {
    label: 'Statistiques épidémiologiques du cabinet',
    description: "Données pseudonymisées, et seulement pour les patients ayant accepté l'usage de leurs données pour la recherche.",
  },
};

const QUERY = {
  queryKey: ['cabinetConfig'],
  queryFn: async () => (await base44.entities.CabinetConfig.list('created_date', 1))[0] || null,
  staleTime: 5 * 60_000,
};

const flags = (config) => Object.fromEntries(
  Object.keys(EXTERNAL_SERVICES).map((key) => [key, config?.[key] === true]));

/** Pour les écrans : `{ features, config, isLoading }`. Tout est faux tant que rien n'est chargé. */
export function useCabinetFeatures() {
  const { data, isLoading } = useQuery(QUERY);
  return { features: flags(data), config: data || null, isLoading };
}

/** Pour le code hors composant. Une configuration illisible laisse tout éteint. */
export async function getCabinetFeatures() {
  try {
    return flags(await queryClientInstance.fetchQuery(QUERY));
  } catch {
    return flags(null);
  }
}

/** Active ou éteint un service ; réservé à l'administrateur par les règles d'accès. */
export async function setCabinetFeature(key, enabled) {
  if (!EXTERNAL_SERVICES[key]) throw new Error(`Service inconnu : ${key}`);
  const [config] = await base44.entities.CabinetConfig.list('created_date', 1);
  if (config) await base44.entities.CabinetConfig.update(config.id, { [key]: enabled });
  else await base44.entities.CabinetConfig.create({ [key]: enabled });
  await queryClientInstance.invalidateQueries({ queryKey: QUERY.queryKey });
}
