import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { clientIp } from '../../shared/auth.ts';
import { featureEnabled } from '../../shared/features.ts';
import { readBody } from '../../shared/input.ts';
import { addDays, brusselsDate, brusselsMidnight, brusselsMinutes, localDateTime, TIME_ZONE } from '../../shared/brussels.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';

/**
 * Prise de rendez-vous depuis la page publique.
 *
 * Cet endpoint est, avec « questionnaire », le seul point d'entrée non
 * authentifié de l'application et il opère en `asServiceRole`, donc hors de toute RLS. Chaque garde ci-dessous
 * est la seule chose qui sépare un visiteur anonyme de la base de production.
 *
 * Configuration requise (variables d'environnement de la fonction) :
 *   PUBLIC_BOOKING_ALLOWED_ORIGINS  origines autorisées, séparées par des virgules
 *   TURNSTILE_SECRET_KEY            clé secrète Cloudflare Turnstile (captcha)
 *   BOOKING_IP_SALT                 sel pour le hachage des adresses IP
 *
 * Fermé tant que l'administrateur n'a pas activé `online_booking_enabled` dans
 * les réglages du cabinet.
 *
 * En l'absence de TURNSTILE_SECRET_KEY la réservation est refusée : un endpoint
 * public sans anti-automatisation permet de saturer l'agenda du cabinet.
 */

const SLOT_MINUTES = 30;
const DAY_START_HOUR = 8;
const DAY_END_HOUR = 18;
const MAX_DAYS_AHEAD = 90;

// Limites anti-abus
const MAX_BOOKINGS_PER_IP_PER_HOUR = 5;
const MAX_BOOKINGS_PER_CONTACT_PER_DAY = 3;

const TYPES_CONSULTATION = [
  // Doit rester inclus dans l'énumération RendezVous.type_consultation, sans
  // quoi la réservation est refusée à l'enregistrement.
  'Consultation',
  'Contrôle',
  'Téléconsultation',
  'Vaccination',
  'Bilan',
];

function allowedOrigins(): string[] {
  return (secrets.get('PUBLIC_BOOKING_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Pas de wildcard : l'origine n'est renvoyée que si elle est explicitement autorisée. */
function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
  if (origin && allowedOrigins().includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function json(body: unknown, req: Request, status = 200) {
  return Response.json(body, { status, headers: corsHeaders(req) });
}

async function hashIp(ip: string): Promise<string> {
  const salt = secrets.get('BOOKING_IP_SALT');
  // Sans sel, l'empreinte d'une adresse IP se retrouve en quelques minutes.
  if (!salt) throw new Error('BOOKING_IP_SALT absente');
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

async function verifyCaptcha(token: string, ip: string): Promise<boolean> {
  const secret = secrets.get('TURNSTILE_SECRET_KEY');
  if (!secret || !token) return false;

  try {
    const form = new FormData();
    form.append('secret', secret);
    form.append('response', token);
    if (ip !== 'unknown') form.append('remoteip', ip);

    const res = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      { method: 'POST', body: form, signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return false;
    const data = await res.json();
    return data.success === true;
  } catch {
    return false;
  }
}

// --- Validation -------------------------------------------------------------

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const RE_PHONE = /^[+0-9][0-9\s./-]{7,19}$/;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const RE_NAME = /^[\p{L}\p{M}\s'’-]{1,60}$/u;

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function toTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function isValidSlotStart(time: string): boolean {
  const mins = toMinutes(time);
  return mins >= DAY_START_HOUR * 60
    && mins < DAY_END_HOUR * 60
    && mins % SLOT_MINUTES === 0;
}

/** Uniquement des textes d'une longueur normale : une liste passe les expressions régulières comme un texte. */
const isPlain = (value: unknown) => value == null || (typeof value === 'string' && value.length <= 300);

/** Renvoie un message d'erreur, ou null si l'entrée est valide. */
function validateBooking(data: Record<string, string>): string | null {
  if (!Object.entries(data).every(([name, value]) => name === 'captcha_token' || isPlain(value))) return 'Demande invalide';
  const {
    date, heure_debut, type_consultation, motif,
    medecin_assigne, patient_nom, patient_prenom,
    patient_telephone, patient_email,
  } = data;

  if (!RE_DATE.test(date || '')) return 'Date invalide';
  if (!RE_TIME.test(heure_debut || '')) return 'Heure invalide';
  if (!isValidSlotStart(heure_debut)) return 'Créneau hors plage horaire';

  const day = new Date(`${date}T00:00:00Z`);
  // Rejette aussi les dates inexistantes que Date reporterait (31 février).
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return 'Date invalide';

  const today = brusselsDate();
  if (date < today) return 'Date dans le passé';
  if (date === today && toMinutes(heure_debut) <= brusselsMinutes()) return 'Créneau déjà passé';
  if (date > addDays(today, MAX_DAYS_AHEAD)) return `Réservation limitée à ${MAX_DAYS_AHEAD} jours`;

  if (!RE_NAME.test(patient_nom || '')) return 'Nom invalide';
  if (!RE_NAME.test(patient_prenom || '')) return 'Prénom invalide';
  if (!RE_PHONE.test(patient_telephone || '')) return 'Téléphone invalide';
  if (!RE_EMAIL.test(patient_email || '')) return 'Email invalide';

  if (type_consultation && !TYPES_CONSULTATION.includes(type_consultation)) {
    return 'Type de consultation invalide';
  }
  if (motif && String(motif).length > 300) return 'Motif trop long (300 caractères)';
  if (medecin_assigne && !RE_EMAIL.test(medecin_assigne)) return 'Médecin invalide';

  return null;
}

/** Deux créneaux se chevauchent-ils ? */
function overlaps(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

function bookedIntervals(appointments: Array<Record<string, string>>) {
  return appointments
    .filter((rdv) => rdv.heure_debut)
    .map((rdv) => {
      const start = toMinutes(rdv.heure_debut);
      const end = rdv.heure_fin ? toMinutes(rdv.heure_fin) : start + SLOT_MINUTES;
      return { start, end };
    });
}

const doctorOf = async (base44: any, email: string) => (await base44.asServiceRole.entities.User.filter({
  email, role: { $in: ['admin', 'editor'] },
}))[0];

/** L'agenda de ce médecin, sans ce qu'un autre cabinet aurait écrit à son nom. */
const inAgendaOf = (doctor: any) => ({
  cabinet_id: { $in: [null, '', ...(doctor ? [doctor.id] : []), ...(isMember(doctor) ? [doctor.cabinet_id] : [])] },
});

/** Indisponibilités encodées par le médecin dans son agenda, en minutes du jour. */
async function blockedIntervals(base44: any, medecin: string, date: string, agenda: Record<string, unknown>) {
  const blocks = await base44.asServiceRole.entities.CalendarSlot.filter({
    medecin_email: medecin, type: 'Bloque', ...agenda,
  }, '-start_time', 1000);
  const midnight = brusselsMidnight(date).getTime();
  const nextMidnight = brusselsMidnight(addDays(date, 1)).getTime();
  // Heure affichée, et non durée depuis minuit : elles diffèrent aux changements d'heure.
  const minuteOf = (time: number) => time <= midnight
    ? 0 : time >= nextMidnight ? 1440 : brusselsMinutes(new Date(time));
  return blocks
    .map((b: any) => ({ from: Date.parse(b.start_time), to: Date.parse(b.end_time) }))
    .filter((b: any) => b.from < nextMidnight && b.to > midnight)
    .map((b: any) => ({ start: minuteOf(b.from), end: minuteOf(b.to) }));
}

// --- Handler ----------------------------------------------------------------

export default async function (req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Méthode non autorisée' }, req, 405);
  }

  try {
    const base44 = createClientFromRequest(req);
    const body = await readBody(req, 10_000);
    const { action, data } = body;

    if (!await featureEnabled(base44, 'online_booking_enabled')) {
      return json({
        error: 'La réservation en ligne n\'est pas ouverte. Contactez le cabinet par téléphone.',
      }, req, 503);
    }

    const ip = clientIp(req);

    switch (action) {
      /**
       * Créneaux libres d'un médecin donné. Le médecin est obligatoire : sans
       * lui, les disponibilités seraient calculées tous praticiens confondus.
       *
       * Il n'existe volontairement pas d'action listant les médecins : la
       * page publique doit être configurée avec le praticien concerné. Exposer
       * l'annuaire des comptes reviendrait à publier les adresses e-mail de
       * connexion du cabinet.
       */
      case 'get_available_slots': {
        const { date, medecin_email } = data || {};

        if (!isPlain(date) || !isPlain(medecin_email)) return json({ error: 'Demande invalide' }, req, 400);
        if (!RE_DATE.test(date || '')) {
          return json({ error: 'Date invalide' }, req, 400);
        }
        if (!medecin_email || !RE_EMAIL.test(medecin_email)) {
          return json({ error: 'Médecin non spécifié' }, req, 400);
        }

        const agenda = inAgendaOf(await doctorOf(base44, medecin_email));
        const existing = await base44.asServiceRole.entities.RendezVous.filter({
          date,
          medecin_assigne: medecin_email,
          statut: { $nin: ['Annulé'] },
          ...agenda,
        });

        const busy = [
          ...bookedIntervals(existing),
          ...await blockedIntervals(base44, medecin_email, date, agenda),
        ];
        const today = brusselsDate();
        if (date < today) return json({ slots: [] }, req);
        const earliest = date === today ? brusselsMinutes() + 1 : 0;
        const slots = [];
        for (
          let mins = DAY_START_HOUR * 60;
          mins < DAY_END_HOUR * 60;
          mins += SLOT_MINUTES
        ) {
          if (mins < earliest) continue;
          const free = !busy.some((b) => overlaps(mins, mins + SLOT_MINUTES, b.start, b.end));
          if (free) slots.push({ time: toTime(mins), available: true });
        }

        return json({ slots }, req);
      }

      case 'book_appointment': {
        const payload = data || {};

        // 1. Anti-automatisation. Refus si le captcha n'est pas configuré :
        //    un endpoint public sans captcha permet de saturer l'agenda.
        if (!secrets.get('TURNSTILE_SECRET_KEY') || !secrets.get('BOOKING_IP_SALT')) {
          return json({
            error: 'La réservation en ligne n\'est pas configurée. '
              + 'Contactez le cabinet par téléphone.',
          }, req, 503);
        }
        if (!await verifyCaptcha(payload.captcha_token, ip)) {
          return json({ error: 'Vérification anti-robot échouée' }, req, 403);
        }

        // 2. Validation stricte des entrées.
        const invalid = validateBooking(payload);
        if (invalid) return json({ error: invalid }, req, 400);

        const {
          date, heure_debut, type_consultation, motif, medecin_assigne,
          patient_nom, patient_prenom, patient_telephone, patient_email,
        } = payload;

        if (!medecin_assigne) {
          return json({ error: 'Médecin non spécifié' }, req, 400);
        }

        // 3. Limitation de débit.
        const ipHash = await hashIp(ip);
        const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
        const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString();

        const recentFromIp = await base44.asServiceRole.entities.RendezVous.filter({
          booking_ip_hash: ipHash,
          created_date: { $gte: oneHourAgo },
        });
        if (recentFromIp.length >= MAX_BOOKINGS_PER_IP_PER_HOUR) {
          return json({ error: 'Trop de demandes. Réessayez plus tard.' }, req, 429);
        }

        const recentFromContact = await base44.asServiceRole.entities.RendezVous.filter({
          created_date: { $gte: oneDayAgo },
          $or: [
            { patient_email },
            { patient_telephone },
          ],
        });
        if (recentFromContact.length >= MAX_BOOKINGS_PER_CONTACT_PER_DAY) {
          return json({
            error: 'Limite de rendez-vous atteinte pour aujourd\'hui. '
              + 'Contactez le cabinet.',
          }, req, 429);
        }

        // L'adresse vient du visiteur : sans ce contrôle, il recevrait une confirmation
        // pour un médecin qui n'existe pas. Vérifié après la limite de débit, pour ne pas
        // permettre de deviner les comptes du cabinet.
        const doctor = await doctorOf(base44, medecin_assigne);
        if (!doctor) return json({ error: 'Ce créneau n\'est plus disponible' }, req, 409);

        // 4. Disponibilité, par chevauchement réel et non par égalité d'horaire.
        const start = toMinutes(heure_debut);
        const end = start + SLOT_MINUTES;
        const heure_fin = toTime(end);

        const agenda = inAgendaOf(doctor);
        const sameDay = await base44.asServiceRole.entities.RendezVous.filter({
          date,
          medecin_assigne,
          statut: { $nin: ['Annulé'] },
          ...agenda,
        });
        const unavailable = [
          ...bookedIntervals(sameDay),
          ...await blockedIntervals(base44, medecin_assigne, date, agenda),
        ];
        if (unavailable.some((b) => overlaps(start, end, b.start, b.end))) {
          return json({ error: 'Ce créneau n\'est plus disponible' }, req, 409);
        }

        const newRdv = await base44.asServiceRole.entities.RendezVous.create({
          date,
          heure_debut,
          heure_fin,
          type_consultation: type_consultation || 'Consultation',
          motif: motif || '',
          medecin_assigne,
          statut: 'Planifié',
          source: 'en_ligne',
          patient_nom,
          patient_prenom,
          patient_telephone,
          patient_email,
          duree_estimee: SLOT_MINUTES,
          booking_ip_hash: ipHash,
          ...practiceStamp(doctor),
        });

        // 5. Détection d'une réservation concurrente sur le même créneau.
        //    La création n'est pas atomique : on relit et on annule le doublon
        //    le plus récent plutôt que de laisser deux patients sur un créneau.
        const afterCreate = await base44.asServiceRole.entities.RendezVous.filter({
          date,
          heure_debut,
          medecin_assigne,
          statut: { $nin: ['Annulé'] },
          ...agenda,
        });
        if (afterCreate.length > 1) {
          const sorted = [...afterCreate].sort(
            (a, b) => String(a.created_date).localeCompare(String(b.created_date)),
          );
          if (sorted[sorted.length - 1].id === newRdv.id) {
            await base44.asServiceRole.entities.RendezVous.update(newRdv.id, {
              statut: 'Annulé',
              notes_rdv: 'Annulé automatiquement : créneau pris simultanément',
            });
            return json({ error: 'Ce créneau vient d\'être réservé' }, req, 409);
          }
        }

        // 6. Synchronisation agenda externe. Le motif de consultation est une
        //    donnée de santé : il n'est pas transmis à Google, pas plus que les
        //    coordonnées du patient.
        try {
          const accessToken = await featureEnabled(base44, 'google_calendar_enabled')
            ? await base44.asServiceRole.connectors.getAccessToken('googlecalendar')
            : null;
          if (accessToken) {
            const event = {
              summary: 'Rendez-vous',
              description: 'Détails dans FluxMed.',
              visibility: 'private',
              extendedProperties: { private: { fluxmed_rdv: newRdv.id } },
              start: {
                dateTime: localDateTime(date, start),
                timeZone: TIME_ZONE,
              },
              end: {
                dateTime: localDateTime(date, end),
                timeZone: TIME_ZONE,
              },
            };

            const response = await fetch(
              'https://www.googleapis.com/calendar/v3/calendars/primary/events',
              {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(event),
                signal: AbortSignal.timeout(5000),
              },
            );
            const createdEvent = await response.json();
            if (createdEvent.id) {
              await base44.asServiceRole.entities.RendezVous.update(newRdv.id, {
                google_calendar_event_id: createdEvent.id,
              });
            }
          }
        } catch (e) {
          console.log('Google Calendar sync skipped:', (e as Error).message);
        }

        // 7. Confirmation minimale : le dossier interne n'est pas renvoyé.
        return json({
          success: true,
          appointment: { date, heure_debut, heure_fin },
          message: 'Votre rendez-vous a été confirmé',
        }, req);
      }

      default:
        return json({ error: 'Action non reconnue' }, req, 400);
    }
  } catch (error) {
    // Aucun détail interne n'est renvoyé à un appelant anonyme.
    console.error('Erreur booking:', (error as Error)?.message);
    return json({ error: 'Une erreur est survenue' }, req, 500);
  }
}
