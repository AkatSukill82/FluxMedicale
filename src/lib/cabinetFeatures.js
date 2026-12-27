import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { practiceStamp } from '@/lib/practice';
import { queryClientInstance } from '@/lib/query-client';

/**
 * Services qui font sortir des données du dossier. Tous sont éteints tant que
 * l'administrateur du cabinet ne les a pas activés : ils supposent un contrat
 * avec le prestataire et une information des patients.
 *
 * `limit` : ce qui empêcherait le service de marcher, dit avant de l'allumer.
 * `register` : sa ligne au registre des traitements, à la place de la description.
 */
export const EXTERNAL_SERVICES = {
  ai_text_enabled: {
    label: 'Assistance IA sur du texte',
    description: "Résumés, propositions de notes et analyses de documents. Le nom, le numéro national, l'adresse et les coordonnées notés dans la fiche sont retirés avant l'envoi. Un surnom ou une faute de frappe peut échapper au filtre. Le contenu médical, lui, part chez le fournisseur d'IA.",
  },
  ai_media_enabled: {
    label: 'Assistance IA sur photo, voix et document scanné',
    description: "Une photo, une voix ou un scan ne peut pas être rendu anonyme : l'identité du patient part avec le fichier. Ce service permet aussi d'écouter toute la consultation, avec un accord du patient à part. La voix et les scans envoyés restent dans le stockage privé de Base44.",
  },
  appointment_reminder_enabled: {
    label: 'Rappel de rendez-vous par e-mail',
    description: "La veille, entre 9 h et 19 h, un e-mail part tout seul au patient qui a donné son accord. Il donne la date, l'heure, le nom et le téléphone du cabinet. Ni motif ni spécialité : un nom de cabinet qui la dirait n'est pas écrit. Un e-mail n'est pas chiffré.",
    limit: "À régler d'abord dans Base44 : une formule payante et un nom de domaine relié à l'app. Sans cela, Base44 refuse d'écrire aux patients. Chaque e-mail coûte 1 crédit, ou 2 avec un nom de domaine.",
    register: {
      purpose: 'Rappeler au patient son rendez-vous du lendemain, pour éviter les oublis',
      data_categories: ['Adresse e-mail et langue du patient', 'Date et heure du rendez-vous', 'Nom et téléphone du cabinet', 'Accord du patient, date et heure du rappel envoyé'],
      retention: 'Date du rappel : avec le rendez-vous. Copie chez Base44 : à fixer avec lui',
    },
  },
  online_booking_enabled: {
    label: 'Rendez-vous en ligne',
    description: "Le patient choisit lui-même une heure libre, sur une page ouverte à tous. Il laisse son nom, son téléphone et, s'il veut, un motif. Cloudflare reçoit son adresse IP et des informations sur son navigateur, pour écarter les robots. Chaque médecin ouvre sa propre page dans son agenda.",
    limit: "À régler d'abord dans Base44 : quatre secrets, décrits dans le fichier README. Tant qu'il en manque un, la page dit au patient d'appeler.",
    register: {
      purpose: 'Permettre au patient de prendre et d\'annuler un rendez-vous en ligne',
      data_categories: ['Nom, prénom et téléphone écrits par la personne', 'Date et heure du rendez-vous, motif si elle en donne un', 'Adresse IP : lue par Cloudflare, gardée sous forme d\'empreinte pour limiter les abus'],
      retention: 'Rendez-vous : avec l\'agenda. Empreinte de l\'adresse IP : effacée à la première réservation faite plus d\'un jour après',
    },
  },
  patient_messages_enabled: {
    label: 'Messages avec les patients',
    description: "Le patient lit et écrit à son médecin sur une page ouverte par un lien secret et sa date de naissance. Le médecin note d'abord son accord. L'accueil ne lit pas ces messages. S'il accepte les e-mails, le patient est prévenu, sans rien du contenu.",
    limit: "Ce lien et cette date ne valent pas une connexion itsme ou eID : évitez les sujets les plus délicats.",
    register: {
      purpose: 'Permettre au patient et à son médecin de s\'écrire entre deux visites',
      legal_basis: "RGPD, art. 6.1.c et 9.2.h. L'accord du patient porte sur le moyen d'écrire, pas sur la tenue du dossier",
      data_categories: ['Messages écrits par le patient et par ses médecins', 'Accord du patient, date de lecture', "Date de naissance, pour ouvrir la page", 'Date et lien des consultations vidéo, visibles aussi par le secrétariat'],
      recipients: ['Médecins et administrateur du cabinet', 'Base44 : hébergement et e-mails', "L'outil vidéo choisi par le médecin"],
      retention: 'Avec le dossier du patient',
    },
  },
  google_calendar_enabled: {
    label: 'Envoi des rendez-vous vers Google Agenda',
    description: "Chaque rendez-vous pris, déplacé ou annulé dans l'agenda de votre cabinet y part tout seul. Seuls la date et l'heure sont envoyées, sous le titre « Rendez-vous ». Aucun nom, aucun motif.",
    limit: 'Un seul cabinet peut s\'en servir : celui de l\'administrateur qui l\'allume.',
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

/** Google Agenda allumé sans cabinet noté : éteint, jusqu'à ce qu'un administrateur l'allume pour le sien. */
const flags = (config) => Object.fromEntries(Object.keys(EXTERNAL_SERVICES)
  .map((key) => [key, config?.[key] === true && (key !== 'google_calendar_enabled' || !!config.google_calendar_cabinet_id)]));

/** Pour les écrans. Tout est faux tant que rien n'est chargé ; `isReady` dit que la réponse est connue. */
export function useCabinetFeatures() {
  const { data, isLoading } = useQuery(QUERY);
  return { features: flags(data), config: data || null, isLoading, isReady: data !== undefined };
}

/** Pour le code hors composant. Une configuration illisible laisse tout éteint. */
export async function getCabinetFeatures() {
  try {
    return flags(await queryClientInstance.fetchQuery(QUERY));
  } catch {
    return flags(null);
  }
}

/** Le compte Google est commun à toute l'app : le serveur ne l'ouvre qu'au cabinet qui l'a allumé. */
export async function usesGoogleCalendar() {
  const config = await queryClientInstance.fetchQuery(QUERY).catch(() => null);
  if (config?.google_calendar_enabled !== true) return false;
  return !!config.google_calendar_cabinet_id && config.google_calendar_cabinet_id === practiceStamp(await base44.auth.me()).cabinet_id;
}

/** Active ou éteint un service ; réservé à l'administrateur par les règles d'accès. */
export async function setCabinetFeature(key, enabled) {
  if (!EXTERNAL_SERVICES[key]) throw new Error(`Service inconnu : ${key}`);
  if (key === 'google_calendar_enabled') await base44.functions.invoke('cabinet', { action: 'use_google', on: enabled });
  else {
    const [config] = await base44.entities.CabinetConfig.list('created_date', 1);
    if (config) await base44.entities.CabinetConfig.update(config.id, { [key]: enabled });
    else await base44.entities.CabinetConfig.create({ [key]: enabled });
  }
  await queryClientInstance.invalidateQueries({ queryKey: QUERY.queryKey });
}
