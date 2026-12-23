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
