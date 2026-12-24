/**
 * Utilisateur de la session, ou null si l'appelant n'est pas connecté.
 *
 * `auth.me()` ne renvoie pas null pour un visiteur anonyme : il rejette avec un
 * statut 401. Sans ce filtre, chaque fonction répondait 500 au lieu de 401.
 */
// deno-lint-ignore no-explicit-any
export async function sessionUser(base44: any): Promise<any | null> {
  try {
    return (await base44.auth.me()) || null;
  } catch (error) {
    const status = (error as { status?: number; response?: { status?: number } })?.status
      ?? (error as { response?: { status?: number } })?.response?.status;
    if (status === 401) return null;
    throw error;
  }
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
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(`[${reference}] ${label}:`, (error as Error)?.message);
  return Response.json({
    error: `Le serveur n'a pas pu traiter la demande. Référence : ${reference}`,
    reference,
  }, { status: 500 });
}
