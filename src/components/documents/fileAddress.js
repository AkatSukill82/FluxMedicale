import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { fileUrlOf, hasFile, openFile } from '@/lib/privateFiles';
import { recordPatientAccess } from '@/lib/auditLog';

/**
 * Les pièces jointes et les photos n'ont qu'un champ d'adresse dans leur schéma.
 * Il contient l'identifiant privé du fichier ou, pour les anciennes, une adresse
 * publique https.
 */
export const fileOf = (address) => (/^https?:\/\//i.test(address || '')
  ? { file_url: address }
  : { file_uri: address });

/** Adresse signée d'un fichier, à demander au moment de l'afficher. */
export function useFileUrl(file) {
  return useQuery({
    queryKey: ['fileUrl', file?.file_uri || file?.file_url],
    queryFn: () => fileUrlOf(file),
    enabled: hasFile(file),
    // Le lien vit 5 minutes : il est redemandé avant.
    staleTime: 4 * 60_000,
    gcTime: 4 * 60_000,
  });
}

/**
 * Ouvre un document de patient et inscrit l'accès au journal.
 *
 * @param {object} file enregistrement portant `file_uri` ou `file_url`
 * @param {object} access
 * @param {string} access.patientId
 * @param {string} access.resourceType nom de l'entité, sans espace ni tiret
 * @param {string} [access.resourceId]
 * @param {'VIEW'|'PRINT'|'EXPORT'} [access.action]
 */
export async function openPatientFile(file, { patientId, resourceType, resourceId, action = 'VIEW' }) {
  try {
    await openFile(file);
  } catch (error) {
    console.error('Ouverture du fichier :', error?.message);
    toast.error(hasFile(file)
      ? "Le fichier n'a pas pu être ouvert. Réessayez."
      : 'Aucun fichier à ouvrir.');
    return;
  }
  recordPatientAccess({ patientId, action, resourceType, resourceId });
}
