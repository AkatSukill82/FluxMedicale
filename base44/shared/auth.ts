import { hasOpenAccess } from './access.ts';

/** L'accès aux dossiers est fermé : le code, ou une simple reprise, est demandé à l'écran. */
class ClosedAccess extends Error {}

/**
 * Utilisateur de la session, ou null si l'appelant n'est pas connecté.
 *
 * `auth.me()` ne renvoie pas null pour un visiteur anonyme : il rejette avec un
 * statut 401. Sans ce filtre, chaque fonction répondait 500 au lieu de 401.
 *
 * Même si son accès aux dossiers est fermé : réservé aux fonctions de `WITHOUT_ACCESS`.
 */
// deno-lint-ignore no-explicit-any
export async function signedInUser(base44: any): Promise<any | null> {
  try {
    return (await base44.auth.me()) || null;
  } catch (error) {
    const status = (error as { status?: number; response?: { status?: number } })?.status
      ?? (error as { response?: { status?: number } })?.response?.status;
    if (status === 401) return null;
    throw error;
  }
}

/**
 * Fonctions qui répondent avant le code de vérification, parce qu'elles ne donnent rien d'un dossier :
 * `mfa` ouvre l'accès, `notificationScheduler` ne rend que des nombres, les deux autres parlent de pannes.
 */
export const WITHOUT_ACCESS = ['mfa', 'errorJournal', 'serviceStatus', 'notificationScheduler'];

/**
 * Utilisateur de la session, dont l'accès aux dossiers est ouvert. Une fonction lit avec le compte du serveur,
 * sans les règles des entités : sans ce contrôle, un mot de passe volé suffirait. Accès fermé : la réponse
 * vient de `serverError`.
 */
// deno-lint-ignore no-explicit-any
export async function sessionUser(base44: any): Promise<any | null> {
  const user = await signedInUser(base44);
  if (user && !hasOpenAccess(user)) throw new ClosedAccess();
  return user;
}

/** Médecins et administrateur : seuls rôles autorisés à prescrire, soigner et transmettre. */
export const isDoctor = (user: { role?: string } | null): boolean =>
  user?.role === 'admin' || user?.role === 'editor';

export const forbidden = (message = 'Action réservée aux médecins'): Response =>
  Response.json({ error: message }, { status: 403 });

/**
 * Adresse de l'appelant. `x-forwarded-for` peut être complété par le client :
 * l'en-tête posé par Cloudflare passe donc en premier.
 */
export function clientIp(req: Request): string {
  return req.headers.get('cf-connecting-ip')
    || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
}

/**
 * Réponse à une erreur imprévue. Le détail reste dans le journal du serveur :
 * il peut contenir un nom de champ, une adresse interne ou une donnée patient.
 */
export function serverError(label: string, error: unknown): Response {
  if (error instanceof ClosedAccess) {
    return Response.json({ error: "Votre accès aux dossiers s'est fermé. Rechargez la page pour l'ouvrir à nouveau.", code: 'acces_ferme' }, { status: 403 });
  }
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(`[${reference}] ${label}:`, (error as Error)?.message);
  return Response.json({
    error: `Le serveur n'a pas pu traiter la demande. Référence : ${reference}`,
    reference,
  }, { status: 500 });
}
