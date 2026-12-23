import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sessionUser } from '../../shared/auth.ts';
import { localDateTime, timeToMinutes, TIME_ZONE } from '../../shared/brussels.ts';

const API = 'https://www.googleapis.com/calendar/v3';

class GoogleError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Appelle Google Agenda et lève une erreur si la réponse n'est pas un succès. */
async function google(token: string, path: string, init: RequestInit = {}) {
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

const eventsPath = (calendarId: string, eventId?: string) =>
  `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`;

/**
 * Événement d'un rendez-vous.
 *
 * Le motif est une donnée de santé : il reste dans FluxMed et n'est pas transmis
 * à Google, comme pour la réservation en ligne.
 */
function appointmentEvent(appointment: Record<string, any>, patient?: Record<string, any>) {
  const name = patient?.name?.[0];
  const patientName = [...(name?.given || []), name?.family].filter(Boolean).join(' ')
    || [appointment.patient_prenom, appointment.patient_nom].filter(Boolean).join(' ')
    || 'Patient';

  const day = String(appointment.date).slice(0, 10);
  const start = timeToMinutes(appointment.heure_debut);
  let end = timeToMinutes(appointment.heure_fin);
  if (Number.isNaN(end) || end <= start) end = start + (Number(appointment.duree_estimee) || 30);

  return {
    summary: `RDV: ${patientName} - ${appointment.type_consultation || 'Consultation'}`,
    description: `Type: ${appointment.type_consultation || 'Consultation'}\n`
      + `Statut: ${appointment.statut || 'Planifié'}\nDétails dans FluxMed.`,
    // Heure locale + fuseau : le serveur est en UTC, convertir ici décalerait
    // le rendez-vous d'une ou deux heures.
    start: { dateTime: localDateTime(day, start), timeZone: TIME_ZONE },
    end: { dateTime: localDateTime(day, end), timeZone: TIME_ZONE },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 30 },
        { method: 'email', minutes: 1440 },
      ],
    },
  };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { action, data = {} } = await req.json().catch(() => ({}));
    const { calendarId = 'primary', eventId, event } = data || {};

    const token = await base44.asServiceRole.connectors.getAccessToken('googlecalendar');
    if (!token) {
      return Response.json({ error: 'Google Agenda n\'est pas connecté' }, { status: 409 });
    }

    switch (action) {
      case 'list_calendars': {
        const calendars = await google(token, '/users/me/calendarList');
        return Response.json({ calendars: calendars?.items || [] });
      }

      case 'list_events': {
        const params = new URLSearchParams({
          timeMin: data.timeMin || new Date().toISOString(),
          timeMax: data.timeMax || new Date(Date.now() + 30 * 86_400_000).toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
        });
        const events = await google(token, `${eventsPath(calendarId)}?${params}`);
        return Response.json({ events: events?.items || [] });
      }

      case 'create_event': {
        if (!event) return Response.json({ error: 'Événement requis' }, { status: 400 });
        const created = await google(token, eventsPath(calendarId), {
          method: 'POST', body: JSON.stringify(event),
        });
        return Response.json({ event: created });
      }

      case 'update_event': {
        if (!eventId || !event) return Response.json({ error: 'Événement requis' }, { status: 400 });
        const updated = await google(token, eventsPath(calendarId, eventId), {
          method: 'PUT', body: JSON.stringify(event),
        });
        return Response.json({ event: updated });
      }

      case 'delete_event': {
        if (!eventId) return Response.json({ error: 'Événement requis' }, { status: 400 });
        try {
          await google(token, eventsPath(calendarId, eventId), { method: 'DELETE' });
        } catch (error) {
          // Déjà supprimé côté Google : le résultat voulu est atteint.
          if (!(error instanceof GoogleError) || ![404, 410].includes(error.status)) throw error;
        }
        return Response.json({ success: true });
      }

      case 'sync_appointment': {
        const { appointment, patient } = data;
        if (!appointment?.id || !appointment.date
          || Number.isNaN(timeToMinutes(appointment.heure_debut))) {
          return Response.json({ error: 'Rendez-vous incomplet' }, { status: 400 });
        }

        const body = JSON.stringify(appointmentEvent(appointment, patient));
        const known = appointment.google_calendar_event_id;
        let synced = null;

        // Déjà synchronisé : on met à jour au lieu de créer un doublon.
        if (known) {
          try {
            synced = await google(token, eventsPath('primary', known), { method: 'PUT', body });
          } catch (error) {
            if (!(error instanceof GoogleError) || ![404, 410].includes(error.status)) throw error;
          }
        }
        if (!synced) {
          synced = await google(token, eventsPath('primary'), { method: 'POST', body });
          await base44.entities.RendezVous.update(appointment.id, {
            google_calendar_event_id: synced.id,
          });
        }

        return Response.json({ event: synced, success: true });
      }

      case 'get_free_busy': {
        const freeBusy = await google(token, '/freeBusy', {
          method: 'POST',
          body: JSON.stringify({
            timeMin: data.timeMin || new Date().toISOString(),
            timeMax: data.timeMax || new Date(Date.now() + 7 * 86_400_000).toISOString(),
            items: [{ id: calendarId }],
          }),
        });
        return Response.json({ freeBusy });
      }

      default:
        return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }
  } catch (error) {
    console.error('Erreur Google Calendar:', error);
    const status = error instanceof GoogleError ? 502 : 500;
    return Response.json({ error: (error as Error).message }, { status });
  }
}
