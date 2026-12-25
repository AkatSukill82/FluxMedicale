import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { doctorOfLink, hashFeedToken } from '../../shared/agendaLinks.ts';
import { FLUXMED_NOTE, FLUXMED_UID } from '../../shared/agendaReader.ts';
import { serverError } from '../../shared/auth.ts';
import { addDays, brusselsDate, brusselsInstant, brusselsMidnight, timeToMinutes } from '../../shared/brussels.ts';
import { inAgendaOf } from '../../shared/practice.ts';

/**
 * Heures prises d'un médecin, au format iCalendar, pour Google, Outlook ou Apple.
 *
 * Point d'entrée ouvert sans connexion, comme « publicBooking » et « questionnaire » : le jeton de l'adresse
 * est la seule garde. Il ne donne que des heures. Jamais de nom, de motif, de type ni de statut.
 */
const DAYS_BEFORE = 7;
const DAYS_AFTER = 180;
const RE_TOKEN = /^[\w-]{43}$/;
const MINUTE = 60_000;

const HEADERS = { 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' };
const refuse = (status: number, error: string, headers = {}) => Response.json({ error }, { status, headers: { ...HEADERS, 'Cache-Control': 'no-store', ...headers } });

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const stamp = (instant: number): string => `${new Date(instant).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
/** Rien pour une heure illisible : une seule fiche abîmée ne doit pas fermer tout l'agenda. */
const eventLines = (id: string, start: number, end: number, title: string): string[] => (!(end > start) ? [] : [
  'BEGIN:VEVENT', `UID:${id}${FLUXMED_UID}`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
  `SUMMARY:${title}`, `DESCRIPTION:${FLUXMED_NOTE}`, 'END:VEVENT',
]);

function appointmentLines(rdv: Row): string[] {
  const debut = timeToMinutes(rdv.heure_debut);
  const fin = timeToMinutes(rdv.heure_fin);
  const length = fin > debut ? fin - debut : Number(rdv.duree_estimee) || 30;
  const start = brusselsInstant(rdv.date, debut).getTime();
  return eventLines(rdv.id, start, start + length * MINUTE, 'Rendez-vous');
}

export default async function (req: Request): Promise<Response> {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return refuse(405, 'Méthode non autorisée', { Allow: 'GET, HEAD' });
    const token = new URL(req.url).searchParams.get('k') || '';
    const db = createClientFromRequest(req).asServiceRole.entities;
    const [link] = RE_TOKEN.test(token) ? await db.AgendaLink.filter({ sens: 'sortant', jeton_hash: await hashFeedToken(token) }, 'created_date', 1) : [];
    if (!link) return refuse(404, 'Lien inconnu');
    const doctor = await doctorOfLink(db, link);
    if (!doctor) return refuse(410, 'Ce lien ne sert plus');

    const today = brusselsDate();
    const [from, to] = [addDays(today, -DAYS_BEFORE), addDays(today, DAYS_AFTER)];
    // Seulement les champs utiles : le reste de la fiche ne passe même pas par ici.
    const [appointments, slots] = await Promise.all([
      db.RendezVous.filter({
        medecin_assigne: doctor.email, date: { $gte: from, $lte: to }, statut: { $nin: ['Annulé', 'Report'] }, agenda_lien_id: { $in: [null, ''] }, ...inAgendaOf(doctor),
      }, 'date', 5000, 0, ['date', 'heure_debut', 'heure_fin', 'duree_estimee']),
      db.CalendarSlot.filter({
        medecin_email: doctor.email, type: 'Bloque', agenda_lien_id: { $in: [null, ''] }, ...inAgendaOf(doctor),
        end_time: { $gte: brusselsMidnight(from).toISOString() }, start_time: { $lte: brusselsMidnight(addDays(to, 1)).toISOString() },
      }, 'start_time', 1000, 0, ['start_time', 'end_time']),
    ]);
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FluxMed//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:FluxMed',
      // Outlook et Apple relisent le lien à ce rythme. Google choisit le sien.
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
      ...appointments.flatMap(appointmentLines),
      ...slots.flatMap((slot: Row) => eventLines(slot.id, Date.parse(slot.start_time), Date.parse(slot.end_time), 'Absent')),
      'END:VCALENDAR', '',
    ];
    return new Response(req.method === 'HEAD' ? null : lines.join('\r\n'), { headers: { ...HEADERS, 'Content-Type': 'text/calendar; charset=utf-8' } });
  } catch (error) {
    return serverError('agendaFeed', error);
  }
}
