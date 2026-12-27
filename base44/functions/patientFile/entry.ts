import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, readBody } from '../../shared/input.ts';
import { isNurse } from '../../shared/staff.ts';

/**
 * Contenu d'un fichier du dossier, pour le joindre à un export ou le lire ligne par ligne dans le navigateur.
 *
 * La page n'a pas le droit de contacter elle-même le stockage : sa règle de sécurité n'autorise que Base44
 * (scripts/csp.mjs). La fiche est relue avec les droits de l'appelant, et seul le fichier privé qu'elle
 * désigne est ouvert : aucune adresse ne vient de la demande.
 */
const MAX_BYTES = 15 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const ADDRESS: Record<string, (record: Row, index: number) => unknown> = {
  PatientDocument: (record) => record.file_uri,
  LabResult: (record) => record.pdf_url,
  EHealthBoxMessage: (record, index) => record.attachments?.[index]?.file_url,
};

const bad = (error: string, status: number) => Response.json({ error }, { status });

/** Octets de la réponse, ou null si elle dépasse la limite : la taille annoncée ne suffit pas. */
async function readBytes(response: Response): Promise<Uint8Array | null> {
  if (Number(response.headers.get('content-length')) > MAX_BYTES) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const reader = response.body!.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768) binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(binary);
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user) && !isNurse(user)) return forbidden();

    const { entity, id, index = 0 } = await readBody(req, 2000);
    const addressOf = Object.hasOwn(ADDRESS, entity) ? ADDRESS[entity] : null;
    if (!addressOf || !asId(id) || !Number.isInteger(index) || index < 0 || index > 200) return bad('Demande incomplète', 400);

    const [record] = await base44.entities[entity].filter({ id: asId(id) });
    const address = record && addressOf(record, index);
    if (!address || typeof address !== 'string') return bad('Fichier introuvable', 404);
    // Une ancienne pièce jointe n'a qu'une adresse publique : le serveur n'ouvre pas une adresse écrite dans une fiche.
    if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return bad('Ancien fichier : ouvrez-le, enregistrez-le, puis ajoutez-le à nouveau.', 409);

    const { signed_url: link } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: address, expires_in: 60 });
    if (!/^https:\/\//.test(link || '')) return bad('Fichier introuvable', 404);
    const response = await fetch(link, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok || !response.body) return bad('Fichier introuvable', 404);
    const bytes = await readBytes(response);
    if (!bytes) return bad('Ce fichier est trop lourd (15 Mo au maximum).', 413);
    return Response.json({ base64: toBase64(bytes), mime: (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), size: bytes.length });
  } catch (error) {
    return serverError('patientFile', error);
  }
}
