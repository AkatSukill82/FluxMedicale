import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { featureEnabled, googleCalendarOpenTo } from '../../shared/features.ts';
import { asId, readBody } from '../../shared/input.ts';
import { localDateTime, timeToMinutes, TIME_ZONE } from '../../shared/brussels.ts';
import { EVENT_NOTE, eventsPath, google, GoogleError, isMissing, isOwnEvent, removeEvent } from '../../shared/googleCalendar.ts';
import { isMember } from '../../shared/practice.ts';

/**
 * Événement d'un rendez-vous.
 *
 * Google n'a pas à savoir qui consulte ni pourquoi : le créneau part sans nom,
 * sans motif et sans type de consultation.
 */
function appointmentEvent(appointment: Record<string, any>) {
  const day = String(appointment.date).slice(0, 10);
  const start = timeToMinutes(appointment.heure_debut);
  let end = timeToMinutes(appointment.heure_fin);
  if (Number.isNaN(end) || end <= start) end = start + (Number(appointment.duree_estimee) || 30);

  return {
    summary: 'Rendez-vous',
    description: EVENT_NOTE,
    visibility: 'private',
    extendedProperties: { private: { fluxmed_rdv: appointment.id } },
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

    if (!isDoctor(user) && !isMember(user)) return forbidden();
    if (!await featureEnabled(base44, 'google_calendar_enabled')) {
      return Response.json(
        { error: 'La synchronisation avec Google Agenda est désactivée pour ce cabinet', disabled: true },
        { status: 409 },
      );
    }

    if (!await googleCalendarOpenTo(base44, user)) return forbidden('Google Agenda est réservé au cabinet qui l\'a allumé');

    // Aucun agenda, événement ou contenu n'est repris de la requête : le compte
    // Google est commun au cabinet, un appelant pourrait sinon y lire ou écrire
    // n'importe quoi.
    const { action, data } = await readBody(req, 10_000);

    const token = await base44.asServiceRole.connectors.getAccessToken('googlecalendar');
    if (!token) {
      return Response.json({ error: 'Google Agenda n\'est pas connecté' }, { status: 409 });
    }

    switch (action) {
      case 'sync_appointment': {
        const id = asId(data?.appointment_id);
        // Relu en base avec les droits de l'appelant.
        const [appointment] = id ? await base44.entities.RendezVous.filter({ id }) : [];
        if (!appointment) {
          return Response.json({ error: 'Rendez-vous introuvable' }, { status: 404 });
        }
        // Il vient d'un autre agenda : le renvoyer ferait un doublon.
        if (appointment.agenda_lien_id) return Response.json({ success: true });
        const known = appointment.google_calendar_event_id;
        if (['Annulé', 'Report'].includes(appointment.statut)) {
          if (known) {
            await removeEvent(token, known, appointment.id);
            await base44.entities.RendezVous.update(appointment.id, { google_calendar_event_id: '' });
          }
          return Response.json({ success: true });
        }
        if (!appointment.date
          || Number.isNaN(timeToMinutes(appointment.heure_debut))) {
          return Response.json({ error: 'Rendez-vous incomplet' }, { status: 400 });
        }

        const body = JSON.stringify(appointmentEvent(appointment));
        let synced = null;

        // Déjà synchronisé : on met à jour au lieu de créer un doublon.
        if (known) {
          try {
            const current = await google(token, eventsPath('primary', known));
            if (isOwnEvent(current, appointment.id)) {
              synced = await google(token, eventsPath('primary', known), { method: 'PUT', body });
            }
          } catch (error) {
            if (!isMissing(error)) throw error;
          }
        }
        if (!synced) {
          synced = await google(token, eventsPath('primary'), { method: 'POST', body });
          await base44.entities.RendezVous.update(appointment.id, {
            google_calendar_event_id: synced.id,
          });
        }

        return Response.json({ success: true });
      }

      default:
        return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof GoogleError) {
      console.error('googleCalendarSync :', error.status, error.message);
      return Response.json({ error: 'Google Agenda a refusé la demande. Réessayez ; si cela continue, reconnectez Google Agenda.' }, { status: 502 });
    }
    return serverError('googleCalendarSync', error);
  }
}
