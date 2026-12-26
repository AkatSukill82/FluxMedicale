import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { clientIp, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, readBody } from '../../shared/input.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';

/**
 * Écriture du journal d'audit, côté serveur.
 *
 * Le journal était auparavant écrit directement par le navigateur, via
 * `AuditLog.create()`. Trois conséquences :
 *  - l'identité, l'horodatage et l'adresse IP étaient fournis par le client,
 *    donc falsifiables (le champ ip_address contenait littéralement la chaîne
 *    'client-side') ;
 *  - la RLS autorisait l'utilisateur à modifier et supprimer ses propres
 *    traces ;
 *  - la journalisation était facultative : appeler l'API entité directement
 *    n'écrivait rien.
 *
 * Ici l'identité vient de la session vérifiée, l'horodatage de l'horloge
 * serveur, et l'IP des en-têtes de la requête. Les champs équivalents envoyés
 * par le client sont ignorés. L'écriture passe par `asServiceRole`, ce qui
 * permet de fermer la RLS en écriture pour tout le monde : plus personne ne
 * peut forger, modifier ou effacer une entrée depuis l'application.
 */

const MAX_ENTRIES_PER_CALL = 50;
/** Patients d'une même liste exportée : une ligne chacun dans le registre des accès. */
const MAX_PATIENTS_PER_ENTRY = 500;
const MAX_DETAILS_LENGTH = 4000;

function truncate(value: unknown, max: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  return str.length > max ? `${str.slice(0, max)}…[tronqué]` : str;
}

/** Valeurs admises par DataAccessLog.action. */
const ACCESS_ACTIONS = ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'EXPORT', 'PRINT'];
const ACCESS_SYNONYMS: Record<string, string> = {
  READ: 'VIEW', OPEN: 'VIEW', SEARCH: 'VIEW',
  ADD: 'CREATE', IMPORT: 'CREATE',
  EDIT: 'UPDATE', MODIFY: 'UPDATE',
  REMOVE: 'DELETE', ARCHIVE: 'DELETE',
  DOWNLOAD: 'EXPORT', SHARE: 'EXPORT', SEND: 'EXPORT',
};

/**
 * Ramène l'action à une valeur admise par le registre. Une valeur inconnue est
 * consignée comme consultation : refuser l'écriture ferait disparaître l'accès
 * du registre, alors que l'action exacte reste dans AuditLog.
 */
function accessAction(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    for (const word of String(candidate || '').toUpperCase().split(/[^A-Z]+/)) {
      if (ACCESS_ACTIONS.includes(word)) return word;
      if (ACCESS_SYNONYMS[word]) return ACCESS_SYNONYMS[word];
    }
  }
  return 'VIEW';
}

/** Forme des actions : MAJUSCULES_ET_SOULIGNÉS. Écarte le texte libre du journal. */
const ACTION_PATTERN = /^[A-Z][A-Z0-9_]{2,99}$/;
/** Constatées par le serveur : un navigateur ne peut pas les déclarer. */
const SERVER_ONLY = /^(MFA_|SERVER_|CABINET_|INAMI_|QUESTIONNAIRE_|PATIENT_(ERAS|SHARED|UNSHARED))/;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);

    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    // Un compte sans cabinet n'ouvre aucun dossier : il n'a rien à noter, et ne doit pas pouvoir noyer le registre.
    if (!isDoctor(user) && !isMember(user)) return Response.json({ written: 0 });

    const body = await readBody(req, 2_000_000);
    const entries = Array.isArray(body?.entries) ? body.entries : [body];

    if (entries.length === 0) {
      return Response.json({ written: 0 });
    }
    if (entries.length > MAX_ENTRIES_PER_CALL) {
      return Response.json(
        { error: `Maximum ${MAX_ENTRIES_PER_CALL} entrées par appel` },
        { status: 400 },
      );
    }

    // Contexte établi par le serveur — jamais repris de la charge utile.
    const timestamp = new Date().toISOString();
    const ip = clientIp(req);
    const userAgent = truncate(req.headers.get('user-agent'), 500);

    // Le journal d'un cabinet ne se lit que dans ce cabinet.
    const { cabinet_id } = practiceStamp(user);
    let written = 0;

    for (const entry of entries) {
      const action = String(entry?.action || '').toUpperCase();
      if (!ACTION_PATTERN.test(action) || SERVER_ONLY.test(action)) continue;

      await base44.asServiceRole.entities.AuditLog.create({
        cabinet_id,
        user_email: user.email,
        action,
        target_entity: truncate(entry?.target_entity, 100),
        target_id: truncate(entry?.target_id, 200),
        details: truncate(entry?.details, MAX_DETAILS_LENGTH),
        timestamp,
      });
      written += 1;

      // Un accès rattaché à un patient alimente en plus le registre RGPD des
      // accès aux données de santé.
      const isList = Array.isArray(entry?.patient_ids);
      if (isList && entry.patient_ids.length > MAX_PATIENTS_PER_ENTRY) {
        return Response.json({ error: `Maximum ${MAX_PATIENTS_PER_ENTRY} patients par entrée` }, { status: 400 });
      }
      const patientIds: string[] = isList
        ? [...new Set<string>(entry.patient_ids.filter((id: unknown) => typeof id === 'string' && id))]
        : [asId(entry?.patient_id)].filter(Boolean);
      if (patientIds.length) {
        const access = patientIds.map((patientId) => ({
          cabinet_id,
          user_email: user.email,
          patient_id: patientId,
          action: accessAction(entry?.access_action, action),
          resource_type: truncate(entry?.resource_type, 100)
            || truncate(entry?.target_entity, 100),
          resource_id: truncate(entry?.resource_id, 200)
            || truncate(entry?.target_id, 200)
            || patientId,
          timestamp,
          justification: truncate(entry?.justification, 1000) || '',
          data_fields_accessed: Array.isArray(entry?.data_fields_accessed)
            ? entry.data_fields_accessed.slice(0, 100).map((field: unknown) => truncate(field, 100))
            : [],
          ip_address: ip,
          user_agent: userAgent,
          session_id: truncate(entry?.session_id, 100),
        }));
        const log = base44.asServiceRole.entities.DataAccessLog;
        if (isList) await log.bulkCreate(access);
        else await log.create(access[0]);
      }
    }

    return Response.json({ written, timestamp });
  } catch (error) {
    return serverError('auditLog', error);
  }
}
