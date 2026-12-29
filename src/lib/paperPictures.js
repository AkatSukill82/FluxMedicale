import { base44 } from '@/api/base44Client';
import { loadImage } from './loadImage';
import { signedUrl } from './privateFiles';

const isOwn = (record, user) => record.created_by_id === user.id || record.created_by === user.email;

/** La fiche où un médecin garde sa signature. Lui seul peut la lire : personne ne signe à sa place. */
async function signatureRecord(user) {
  const records = await base44.entities.PrescriptionTemplate.filter({ medecin_email: user.email });
  return records.find((record) => isOwn(record, user)) || null;
}

/** Identifiant privé de sa signature, ou ''. */
export const readSignature = async (user) => (await signatureRecord(user))?.signature_papiers || '';

/** Garde la signature de la personne connectée ; '' l'enlève. */
export async function saveSignature(user, signature_papiers) {
  const record = await signatureRecord(user);
  if (record) await base44.entities.PrescriptionTemplate.update(record.id, { signature_papiers });
  else if (signature_papiers) await base44.entities.PrescriptionTemplate.create({ medecin_email: user.email, signature_papiers });
}

/**
 * Le compte d'un médecin avec son logo et sa signature, prêts à imprimer. Une image absente ou illisible ne bloque
 * jamais un papier : la place de la signature reste vide.
 */
export async function withPictures(doctor) {
  if (!doctor) return doctor;
  const signature = async () => {
    const uri = doctor.email && await readSignature(doctor);
    return uri ? loadImage(await signedUrl(uri)) : null;
  };
  const [logo, signed] = await Promise.all([loadImage(doctor.logo_papiers), signature().catch(() => null)]);
  return { ...doctor, logo, signature: signed };
}

/**
 * Le médecin qui a écrit un papier : la personne connectée, un collègue avec son en-tête, ou à défaut son nom seul.
 *
 * @param {{ email?: string, name?: string }} author  ce que le papier dit de son auteur
 */
export async function paperAuthor({ email, name }, user) {
  if (email ? email === user?.email : !name) return withPictures(user);
  const known = email && await base44.functions.invoke('cabinet', { action: 'letterheads' })
    .then(({ data }) => data.doctors.find((doctor) => doctor.email === email)).catch(() => null);
  return withPictures(known || { full_name: name || email });
}
