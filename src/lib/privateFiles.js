import { base44 } from '@/api/base44Client';
import { checkFile, LOGOS } from '@/lib/fileCheck';

/**
 * Fichiers médicaux.
 *
 * `Core.UploadFile` dépose un fichier que toute personne ayant l'adresse peut
 * ouvrir, sans compte et sans limite de durée. Un document de patient passe
 * toujours par ici : stockage privé, et lien signé de quelques minutes au moment
 * de l'ouvrir.
 */
const LINK_SECONDS = 300;
/** Un dossier repris contient parfois de gros scans ; un fichier choisi à l'écran s'arrête à 10 Mo. */
const MAX_MB = 50;

/** Dépose un fichier et renvoie son identifiant privé, à enregistrer dans `file_uri`. */
export async function uploadPrivateFile(file) {
  await checkFile(file, { maxMb: MAX_MB });
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error("Le fichier n'a pas été enregistré");
  return file_uri;
}

/** Un logo est fait pour être vu : c'est le seul fichier déposé à une adresse publique. */
export async function uploadLogo(file) {
  await checkFile(file, { types: LOGOS, maxMb: 1 });
  const { file_url } = await base44.integrations.Core.UploadFile({ file });
  return file_url;
}

/** Adresse temporaire d'un fichier privé (de 60 à 3600 secondes). */
export async function signedUrl(fileUri, seconds = LINK_SECONDS) {
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
    file_uri: fileUri,
    expires_in: seconds,
  });
  if (!signed_url) throw new Error("Le lien du fichier n'a pas pu être créé");
  return signed_url;
}

const isHttps = (value) => typeof value === 'string' && /^https:\/\//i.test(value);

/** Un enregistrement porte-t-il un fichier ? Les anciens n'ont qu'une adresse publique. */
export const hasFile = (record) => Boolean(record?.file_uri || isHttps(record?.file_url));

/** Adresse utilisable du fichier d'un enregistrement, ancien ou nouveau ; null sinon. */
export async function fileUrlOf(record) {
  if (record?.file_uri) return signedUrl(record.file_uri);
  return isHttps(record?.file_url) ? record.file_url : null;
}

/**
 * Ouvre le fichier d'un enregistrement dans un nouvel onglet. L'onglet est ouvert
 * avant l'appel au serveur : après, le navigateur le bloquerait.
 */
export async function openFile(record) {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const url = await fileUrlOf(record);
    if (!url) throw new Error('Aucun fichier à ouvrir');
    if (tab) tab.location.replace(url);
    else window.location.assign(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
