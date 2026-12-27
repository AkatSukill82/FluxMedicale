import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { appOrigin, chosenDoctor, forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { bookingAddress, DELAIS, DUREES, isStillThere, MAX_RANGES, missingKeys, newCode, publicNames, readSettings, settingsOf } from '../../shared/booking.ts';
import { featureEnabled } from '../../shared/features.ts';
import { asId, readBody } from '../../shared/input.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';

/**
 * Réglages de la page publique où les patients prennent rendez-vous chez un médecin.
 *
 * Seule cette fonction écrit `BookingPage`. Comme pour les agendas externes, le secrétariat et les médecins
 * s'en servent pour tout médecin de leur cabinet, qui en est prévenu ; un médecin seul, pour lui-même.
 *
 * Actions, pour le médecin `medecin_id` :
 *  - get  : réglages, adresse de la page, et ce qui empêche encore les patients de s'en servir
 *  - save : enregistre les réglages, ouvre ou coupe la page. Son code est tiré à la première fois, puis ne change plus
 */
const DIALOG = 'Agenda?vue=enligne';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const nameOf = (person: Row) => person.full_name || person.email;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user) && !isMember(user)) return forbidden('Réservé aux personnes d\'un cabinet');

    const db = base44.asServiceRole.entities;
    const body = await readBody(req, 10_000);
    const doctor = await chosenDoctor(db, user, asId(body.medecin_id));
    if (!doctor) return bad('Choisissez un médecin de votre cabinet');

    const home = practiceStamp(doctor);
    const pageOf = async (): Promise<Row | undefined> => (await db.BookingPage.filter({ medecin_id: doctor.id }, 'created_date', 1))[0];
    const isOpen = (page?: Row): boolean => !!page && page.actif === true && isStillThere(page, doctor);
    const answer = async (page?: Row) => {
      const origin = appOrigin(req);
      return Response.json({
        ...settingsOf(page), ...await publicNames(db, doctor), actif: isOpen(page), adresse: page && origin ? bookingAddress(origin, page.code) : '',
        service_allume: await featureEnabled(base44, 'online_booking_enabled'), manque: missingKeys((name) => secrets.get(name), origin),
        durees: DUREES, delais: DELAIS, plages_max: MAX_RANGES,
      });
    };

    switch (body.action) {
      case 'get':
        return await answer(await pageOf());

      case 'save': {
        const settings = readSettings(body);
        if (typeof settings === 'string') return bad(settings);
        const values = { ...settings, ...home, actif: body.actif === true };
        const before = await pageOf();
        let page: Row = before ? await db.BookingPage.update(before.id, values)
          : await db.BookingPage.create({ medecin_id: doctor.id, code: newCode(), ...values });

        // Ouverte deux fois au même instant : la première page reste, avec son code.
        if (!before) {
          const [first] = (await db.BookingPage.filter({ medecin_id: doctor.id }, 'created_date', 10))
            .toSorted((a: Row, b: Row) => `${a.created_date}${a.id}`.localeCompare(`${b.created_date}${b.id}`));
          if (first && first.id !== page.id) {
            await db.BookingPage.delete(page.id);
            page = first;
          }
        }

        const [was, is] = [isOpen(before), isOpen(page)];
        await db.AuditLog.create({
          ...practiceStamp(user), user_email: user.email, action: was === is ? 'SERVER_BOOKING_CHANGED' : is ? 'SERVER_BOOKING_OPENED' : 'SERVER_BOOKING_CLOSED',
          target_entity: 'BookingPage', target_id: page.id, details: JSON.stringify({ medecin: doctor.id }), timestamp: new Date().toISOString(),
        });
        if (was !== is && doctor.id !== user.id) {
          await notifyPerson(db, doctor.email, {
            title: is ? 'Vos rendez-vous en ligne sont ouverts' : 'Vos rendez-vous en ligne sont coupés',
            message: is ? `${nameOf(user)} a ouvert la page où vos patients prennent rendez-vous. Vous pouvez la couper.`
              : `${nameOf(user)} a coupé la page où vos patients prennent rendez-vous.`,
            link: DIALOG,
          });
        }
        return await answer(page);
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('bookingSettings', error);
  }
}
