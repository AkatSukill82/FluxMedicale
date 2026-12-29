import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { clientIp } from '../../shared/auth.ts';
import {
  allowedOrigins, appointmentView, FREED, freeTimes, hashCancelCode, isCancelCode, MAX_DAYS_AHEAD, missingKeys, openPage, publicNames, RE_NAME, RE_PHONE, RE_TIME, settingsOf, stateOf,
} from '../../shared/booking.ts';
import { featureEnabled, googleCalendarOpenTo } from '../../shared/features.ts';
import { removeEvent } from '../../shared/googleCalendar.ts';
import { readBody } from '../../shared/input.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { addDays, brusselsDate, brusselsMinutes, localDateTime, TIME_ZONE, timeToMinutes } from '../../shared/brussels.ts';
import { inAgendaOf, practiceStamp } from '../../shared/practice.ts';

/**
 * Prise de rendez-vous depuis la page publique (src/rendezvous).
 *
 * Cet endpoint est, avec « questionnaire » et « patientChat », un des trois points d'entrée non
 * authentifiés de l'application et il opère en `asServiceRole`, donc hors de toute RLS. Chaque garde ci-dessous
 * est la seule chose qui sépare un visiteur anonyme de la base de production.
 *
 * Actions, avec le code public d'un médecin :
 *  - page                : noms du médecin et du cabinet, jours ouverts, clé publique du captcha
 *  - get_available_slots : heures libres d'un jour
 *  - book_appointment    : prend le rendez-vous
 * Avec le code d'annulation que seul le patient possède :
 *  - get_appointment     : date et heure de son rendez-vous
 *  - cancel_appointment  : l'annule, même si le médecin a coupé sa page entre-temps
 *
 * Rien n'y dit si une personne est déjà patiente : aucun dossier n'est lu.
 *
 * Configuration requise (secrets de Base44) :
 *   PUBLIC_BOOKING_ALLOWED_ORIGINS  origines autorisées, séparées par des virgules
 *   TURNSTILE_SITE_KEY              clé publique Cloudflare Turnstile (captcha), envoyée à la page
 *   TURNSTILE_SECRET_KEY            clé secrète Cloudflare Turnstile
 *   BOOKING_IP_SALT                 sel pour le hachage des adresses IP
 *
 * Fermé tant que l'administrateur n'a pas activé `online_booking_enabled` dans
 * les réglages du cabinet, ou qu'une de ces valeurs manque : un endpoint
 * public sans anti-automatisation permet de saturer l'agenda du cabinet.
 */

// Limites anti-abus
const MAX_BOOKINGS_PER_IP_PER_HOUR = 5;
const MAX_BOOKINGS_PER_CONTACT_PER_DAY = 3;
const MAX_BOOKINGS_PER_DOCTOR_PER_HOUR = 20;
const MAX_READS_PER_IP_PER_MINUTE = 60;
const MAX_CAPTCHA = 2048;

const TYPES_CONSULTATION = [
  // Doit rester inclus dans l'énumération RendezVous.type_consultation, sans
  // quoi la réservation est refusée à l'enregistrement.
  'Consultation',
  'Contrôle',
  'Téléconsultation',
  'Vaccination',
  'Bilan',
];

/** Réponse unique : elle ne dit pas si le code existe, si la page est coupée ou si un réglage manque. */
const CLOSED = 'La réservation en ligne n\'est pas ouverte. Contactez le cabinet par téléphone.';
/** Ni l'appareil ni le numéro : le second dirait que quelqu'un d'autre a réservé avec. */
/** Réservations relues pour compter : au-delà, toutes les limites sont dépassées depuis longtemps. */
const COUNTED = 100;
/** Combien de réservations de la liste ont été écrites avant celle-ci. */
function rankIn(list: { id: string; created_date: string }[], id: string): number {
  const place = (rdv: { id: string; created_date: string }) => `${rdv.created_date} ${rdv.id}`;
  const rank = [...list].sort((a, b) => place(a).localeCompare(place(b))).findIndex((rdv) => rdv.id === id);
  return rank < 0 ? list.length : rank;
}
const TOO_MANY = 'Trop de demandes. Réessayez plus tard, ou contactez le cabinet par téléphone.';
const TAKEN = 'Ce créneau n\'est plus disponible';

const reads = new Map<string, number>();
let readsSince = 0;
/** Trop de lectures d'une même adresse en une minute. Compté en mémoire : écrire à chaque lecture coûterait plus qu'elle. */
function readsTooMuch(ip: string): boolean {
  // Une horloge remise à l'heure ne bloque personne.
  if (Math.abs(Date.now() - readsSince) > 60_000) {
    reads.clear();
    readsSince = Date.now();
  }
  reads.set(ip, (reads.get(ip) || 0) + 1);
  return reads.get(ip)! > MAX_READS_PER_IP_PER_MINUTE;
}

const readSecret = (name: string) => secrets.get(name);

/** Pas de wildcard : l'origine n'est renvoyée que si elle est explicitement autorisée. */
function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
  if (origin && allowedOrigins(readSecret).includes(origin)) {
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

async function verifyCaptcha(token: unknown, ip: string): Promise<boolean> {
  const secret = secrets.get('TURNSTILE_SECRET_KEY');
  if (!secret || typeof token !== 'string' || !token || token.length > MAX_CAPTCHA) return false;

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
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Uniquement des textes d'une longueur normale : une liste passe les expressions régulières comme un texte. */
const isPlain = (value: unknown) => value == null || (typeof value === 'string' && value.length <= 300);

/** « +32 470/00.00.00 » et « 0470 00 00 00 » sont le même numéro : la limite par contact doit le voir. */
const plainPhone = (phone: string) => phone.replace(/[\s./-]/g, '').replace(/^(\+|00)32/, '0');

/** Demande nettoyée, ou la phrase qui dit ce qui ne va pas. */
function readBooking(data: Record<string, unknown>): Record<string, string> | string {
  if (!Object.entries(data).every(([name, value]) => name === 'captcha_token' || isPlain(value))) return 'Demande invalide';
  const fields = Object.fromEntries(Object.entries(data).map(([name, value]) => [name, String(value ?? '').trim()]));
  const { date, heure_debut, type_consultation, motif, patient_nom, patient_prenom, patient_telephone, patient_email } = fields;

  if (!RE_DATE.test(date)) return 'Date invalide';
  if (!RE_TIME.test(heure_debut)) return 'Heure invalide';

  const day = new Date(`${date}T00:00:00Z`);
  // Rejette aussi les dates inexistantes que Date reporterait (31 février).
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return 'Date invalide';

  const today = brusselsDate();
  if (date < today) return 'Date dans le passé';
  if (date === today && timeToMinutes(heure_debut) <= brusselsMinutes()) return 'Créneau déjà passé';
  if (date > addDays(today, MAX_DAYS_AHEAD)) return `Réservation limitée à ${MAX_DAYS_AHEAD} jours`;

  if (!RE_NAME.test(patient_nom)) return 'Nom invalide';
  if (!RE_NAME.test(patient_prenom)) return 'Prénom invalide';
  if (!RE_PHONE.test(patient_telephone)) return 'Téléphone invalide';
  // Facultatif, et la page ne le demande pas : aucun e-mail ne part.
  if (patient_email && !RE_EMAIL.test(patient_email)) return 'Email invalide';

  if (type_consultation && !TYPES_CONSULTATION.includes(type_consultation)) {
    return 'Type de consultation invalide';
  }
  if (motif && motif.length > 300) return 'Motif trop long (300 caractères)';
  if (!isCancelCode(fields.annulation)) return 'Demande invalide';

  return { ...fields, patient_telephone: plainPhone(patient_telephone) };
}

/** Rendez-vous que désigne ce code d'annulation, ou `null`. */
async function findByCancelCode(db: any, code: unknown): Promise<any | null> {
  if (!isCancelCode(code)) return null;
  const [found] = await db.RendezVous.filter({ annulation_hash: await hashCancelCode(code) }, 'created_date', 1);
  return found || null;
}

/** Retire l'heure de Google Agenda. Le rendez-vous est déjà annulé : un échec ici ne concerne pas le patient. */
async function forgetInGoogle(base44: any, rdv: any, doctor: any): Promise<void> {
  if (!doctor || !rdv.google_calendar_event_id) return;
  try {
    if (!await googleCalendarOpenTo(base44, doctor)) return;
    const token = await base44.asServiceRole.connectors.getAccessToken('googlecalendar');
    if (!token) return;
    await removeEvent(token, rdv.google_calendar_event_id, rdv.id);
    await base44.asServiceRole.entities.RendezVous.update(rdv.id, { google_calendar_event_id: '' });
  } catch (error) {
    console.error('Google Agenda non prévenu d\'une annulation :', (error as Error)?.message);
  }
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
    const { action } = body;
    const data = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {};
    const db = base44.asServiceRole.entities;

    const ip = clientIp(req);
    if (action !== 'book_appointment' && readsTooMuch(ip)) return json({ error: TOO_MANY }, req, 429);

    if (action === 'get_appointment' || action === 'cancel_appointment') {
      const rdv = await findByCancelCode(db, data.annulation);
      if (!rdv) return json({ error: 'Lien inconnu' }, req, 404);
      const [assigned] = await db.User.filter({ email: rdv.medecin_assigne }, 'email', 1);
      // Un rendez-vous écrit dans un autre cabinet au nom de ce médecin ne dit rien de lui, et ne le dérange pas.
      const doctor = assigned && practiceStamp(assigned).cabinet_id === rdv.cabinet_id ? assigned : null;
      const etat = stateOf(rdv);
      if (action === 'get_appointment') return json({ etat, appointment: appointmentView(rdv), ...await publicNames(db, doctor) }, req);
      if (etat === 'trop_tard') return json({ error: 'Trop tard pour annuler en ligne. Appelez le cabinet.' }, req, 409);
      const { updated } = etat === 'annule' ? { updated: 0 } : await db.RendezVous.updateMany(
        { id: rdv.id, statut: { $in: ['Planifié', 'Confirmé'] } }, { $set: { statut: 'Annulé' } });
      if (updated) {
        await forgetInGoogle(base44, rdv, doctor);
        if (doctor) await notifyPerson(db, rdv.medecin_assigne, {
          title: 'Rendez-vous annulé par le patient',
          message: `Le rendez-vous en ligne du ${rdv.date.slice(8, 10)}/${rdv.date.slice(5, 7)} à ${rdv.heure_debut} est annulé. La place est à nouveau libre.`,
          link: `Agenda?date=${rdv.date}`,
        });
      }
      return json({ etat: 'annule' }, req);
    }

    if (!await featureEnabled(base44, 'online_booking_enabled') || missingKeys(readSecret).length) {
      return json({ error: CLOSED }, req, 503);
    }

    switch (action) {
      case 'page': {
        const found = await openPage(db, data.code);
        if (!found) return json({ error: CLOSED }, req, 404);
        const settings = settingsOf(found.page);
        const today = brusselsDate();
        const free = await freeTimes(db, found.doctor, settings, today, addDays(today, MAX_DAYS_AHEAD));
        return json({
          ...await publicNames(db, found.doctor), accueil: settings.accueil, cle_captcha: secrets.get('TURNSTILE_SITE_KEY'),
          jours: [...free].map(([date, times]) => ({ date, complet: !times.length })),
        }, req);
      }

      /**
       * Heures libres d'un jour. Il n'existe volontairement pas d'action listant les
       * médecins : chaque page est celle d'un seul, désigné par son code. Une adresse
       * e-mail n'est jamais acceptée ici, elle permettrait de deviner les comptes.
       */
      case 'get_available_slots': {
        const { date, code } = data;
        if (!isPlain(date) || !RE_DATE.test(date || '')) {
          return json({ error: 'Date invalide' }, req, 400);
        }
        const found = await openPage(db, code);
        if (!found) return json({ error: CLOSED }, req, 404);
        const today = brusselsDate();
        if (date < today || date > addDays(today, MAX_DAYS_AHEAD)) return json({ slots: [] }, req);
        const times = (await freeTimes(db, found.doctor, settingsOf(found.page), date)).get(date) || [];
        return json({ slots: times.map((time) => ({ time, available: true })) }, req);
      }

      case 'book_appointment': {
        // 1. Anti-automatisation.
        if (!await verifyCaptcha(data.captcha_token, ip)) {
          return json({ error: 'Vérification anti-robot échouée' }, req, 403);
        }

        // 2. Validation stricte des entrées.
        const booking = readBooking(data);
        if (typeof booking === 'string') return json({ error: booking }, req, 400);

        const {
          date, heure_debut, type_consultation, motif,
          patient_nom, patient_prenom, patient_telephone, patient_email,
        } = booking;

        // 3. Déjà enregistré, mais la réponse s'est perdue : le même envoi est confirmé, pas doublé.
        //    La page tire donc elle-même le code d'annulation : il désigne aussi l'envoi.
        const known = await findByCancelCode(db, booking.annulation);
        if (known && !FREED.includes(known.statut)) return json({ success: true, appointment: appointmentView(known) }, req);

        // 4. Limitation de débit.
        const ipHash = await hashIp(ip);
        const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
        const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString();

        const fromIp = () => db.RendezVous.filter({ booking_ip_hash: ipHash, created_date: { $gte: oneHourAgo } }, 'created_date', COUNTED);
        if ((await fromIp()).length >= MAX_BOOKINGS_PER_IP_PER_HOUR) return json({ error: TOO_MANY }, req, 429);

        const found = await openPage(db, data.code);
        if (!found) return json({ error: CLOSED }, req, 404);
        const { doctor, page } = found;
        const medecin_assigne = doctor.email;
        const fromContact = () => db.RendezVous.filter({
          medecin_assigne,
          created_date: { $gte: oneDayAgo },
          $or: [{ patient_telephone }, ...(patient_email ? [{ patient_email }] : [])],
        }, 'created_date', COUNTED);
        // Des adresses et des numéros inventés ne remplissent pas l'agenda d'un médecin.
        const forDoctor = () => db.RendezVous.filter({ medecin_assigne, source: 'en_ligne', created_date: { $gte: oneHourAgo } }, 'created_date', COUNTED);
        if ((await fromContact()).length >= MAX_BOOKINGS_PER_CONTACT_PER_DAY || (await forDoctor()).length >= MAX_BOOKINGS_PER_DOCTOR_PER_HOUR) {
          return json({ error: TOO_MANY }, req, 429);
        }

        // 5. Disponibilité, d'après les réglages du médecin et son agenda.
        const settings = settingsOf(page);
        if (!(await freeTimes(db, doctor, settings, date)).get(date)?.includes(heure_debut)) {
          return json({ error: TAKEN }, req, 409);
        }
        const start = timeToMinutes(heure_debut);
        const end = start + settings.duree;
        const agenda = inAgendaOf(doctor);

        const newRdv = await db.RendezVous.create({
          date,
          heure_debut,
          heure_fin: localDateTime(date, end).slice(11, 16),
          type_consultation: type_consultation || 'Consultation',
          motif: motif || '',
          medecin_assigne,
          statut: 'Planifié',
          source: 'en_ligne',
          patient_nom,
          patient_prenom,
          patient_telephone,
          ...(patient_email && { patient_email }),
          duree_estimee: settings.duree,
          booking_ip_hash: ipHash,
          annulation_hash: await hashCancelCode(booking.annulation),
          ...practiceStamp(doctor),
        });

        // 6. Des demandes envoyées ensemble passent toutes les limites avant la première écriture : on recompte.
        //    Une limite atteinte par celles d'avant, et celle-ci disparaît, sans avoir été confirmée à personne.
        const [ofIp, ofContact, ofDoctor] = await Promise.all([fromIp(), fromContact(), forDoctor()]);
        if (rankIn(ofIp, newRdv.id) >= MAX_BOOKINGS_PER_IP_PER_HOUR || rankIn(ofContact, newRdv.id) >= MAX_BOOKINGS_PER_CONTACT_PER_DAY
          || rankIn(ofDoctor, newRdv.id) >= MAX_BOOKINGS_PER_DOCTOR_PER_HOUR) {
          await db.RendezVous.delete(newRdv.id);
          return json({ error: TOO_MANY }, req, 429);
        }

        // 7. Détection d'une réservation concurrente sur le même créneau.
        //    La création n'est pas atomique : on relit, et seule la première
        //    réservation reste, même quand trois patients cliquent ensemble.
        const afterCreate = await db.RendezVous.filter({
          date,
          heure_debut,
          medecin_assigne,
          statut: { $nin: FREED },
          ...agenda,
        });
        if (afterCreate.length > 1) {
          if (rankIn(afterCreate, newRdv.id) > 0) {
            await db.RendezVous.update(newRdv.id, {
              statut: 'Annulé',
              // Le patient garde ce code pour l'heure qu'il choisira ensuite.
              annulation_hash: '',
              notes_rdv: 'Annulé automatiquement : créneau pris simultanément',
            });
            return json({ error: 'Ce créneau vient d\'être réservé' }, req, 409);
          }
        }

        // 8. Synchronisation agenda externe. Le motif de consultation est une
        //    donnée de santé : il n'est pas transmis à Google, pas plus que les
        //    coordonnées du patient.
        try {
          const accessToken = await googleCalendarOpenTo(base44, doctor)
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

        // 8. L'empreinte de l'adresse IP ne sert qu'à la limite d'une heure : elle s'efface ensuite.
        await db.RendezVous.updateMany(
          { booking_ip_hash: { $nin: [null, ''] }, created_date: { $lt: oneDayAgo } }, { $set: { booking_ip_hash: '' } },
        ).catch((error: Error) => console.error('Empreintes non effacées :', error?.message));

        // 9. Confirmation minimale : le dossier interne n'est pas renvoyé.
        return json({ success: true, appointment: appointmentView(newRdv) }, req);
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
