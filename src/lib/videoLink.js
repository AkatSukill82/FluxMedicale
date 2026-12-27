/** Adresse d'une salle vidéo qui peut s'ouvrir chez un patient, ou ''. Même règle que base44/shared/patientChat.ts. */
export function videoLink(value) {
  if (typeof value !== 'string' || value.length > 500) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') ? url.href : '';
  } catch {
    return '';
  }
}
export const videoHost = (link) => new URL(link).hostname.replace(/^www\./, '');
