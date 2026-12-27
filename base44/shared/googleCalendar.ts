/** Agenda Google commun à l'app : appels, et ce qui prouve qu'un événement est à nous. */
const API = 'https://www.googleapis.com/calendar/v3';

export class GoogleError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Appelle Google Agenda et lève une erreur si la réponse n'est pas un succès. */
export async function google(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new GoogleError(response.status, body?.error?.message || `Google Agenda : erreur ${response.status}`);
  }
  return body;
}

export const eventsPath = (calendarId: string, eventId?: string) =>
  `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`;

/** Reconnue par la lecture des agendas externes, pour ne pas faire revenir ces événements : voir agendaReader.ts. */
export const EVENT_NOTE = 'Détails dans FluxMed.';

/**
 * L'événement a-t-il été créé par FluxMed pour ce rendez-vous ? L'identifiant vient du
 * rendez-vous, que l'appelant peut modifier : sans ce contrôle, il pourrait remplacer
 * n'importe quel événement de l'agenda commun.
 */
export const isOwnEvent = (event: Record<string, any> | null, appointmentId: string) => {
  const mark = event?.extendedProperties?.private?.fluxmed_rdv;
  // Les événements créés avant la marque se reconnaissent à leur note. Un titre ne prouve rien : le médecin peut l'avoir écrit.
  return mark ? mark === appointmentId : event?.description === EVENT_NOTE;
};

export const isMissing = (error: unknown) => error instanceof GoogleError && [404, 410].includes(error.status);

/** Retire l'événement d'un rendez-vous annulé. Déjà supprimé dans Google, ou pas à nous : rien à faire. */
export async function removeEvent(token: string, eventId: string, appointmentId: string): Promise<void> {
  try {
    if (isOwnEvent(await google(token, eventsPath('primary', eventId)), appointmentId)) await google(token, eventsPath('primary', eventId), { method: 'DELETE' });
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}
