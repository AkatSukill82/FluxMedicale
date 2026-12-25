import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { AgendaError, type Failure, publicAddress } from '../../shared/agendaDownload.ts';
import { DIALOG, hashFeedToken, openCalendar, readDueLinks, removeLink, storeCalendar } from '../../shared/agendaLinks.ts';
import type { Calendar } from '../../shared/agendaReader.ts';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, readBody } from '../../shared/input.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { isMember, practiceStamp } from '../../shared/practice.ts';

/**
 * Relie l'agenda d'un médecin à Google, Outlook, Apple ou un autre, dans les deux sens.
 *
 * Seule cette fonction touche à `AgendaLink`. Le secrétariat et les médecins s'en servent pour tout médecin
 * de leur cabinet ; un médecin qui travaille seul, pour lui-même.
 *
 * Actions :
 *  - list        : les liens du cabinet, sans leur adresse ni leur jeton
 *  - add         : relie un agenda externe, après l'avoir lu une première fois
 *  - remove      : le retire, avec ses rendez-vous à venir que personne n'a reliés à un dossier
 *  - read        : lit ceux du cabinet dont la dernière lecture a plus de cinq minutes
 *  - create_feed : donne l'adresse où un autre agenda lit celui de FluxMed, une seule fois
 *  - cut_feed    : rend cette adresse inutilisable
 */
const MAX_LINKS = 10;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const nameOf = (person: Row) => person.full_name || person.email;

const REFUSALS: Record<Failure, string> = {
  panne: 'Cet agenda ne répond pas. Vérifiez le lien, ou réessayez dans quelques minutes.',
  refus: 'Cet agenda refuse de s\'ouvrir. Copiez le lien à nouveau : il a peut-être changé.',
  illisible: 'Ce lien n\'ouvre pas un agenda. Prenez celui qui finit souvent par « .ics ».',
  trop_grand: 'Cet agenda est trop grand pour être lu. Reliez un agenda qui ne garde pas toutes les anciennes années.',
  vide: 'Cet agenda est vide. Rien n\'a changé dans FluxMed.',
};

/** Réponse à un agenda qui ne s'ouvre pas. Toute autre erreur suit son cours. */
function refusal(error: unknown): Response {
  if (error instanceof AgendaError) return bad(REFUSALS[error.reason], 422);
  throw error;
}

/** Nom montré à l'écran. L'agenda principal de Google s'appelle comme l'adresse e-mail : son site est plus parlant. */
function nameFor(calendar: Calendar, host: string): string {
  if (calendar.name && !calendar.name.includes('@')) return calendar.name;
  const [, name] = [[/(^|\.)google\.com$/, 'Google Agenda'], [/(^|\.)(outlook|office|office365|live)\.com$/, 'Outlook'], [/(^|\.)icloud\.com$/, 'Apple']]
    .find(([site]) => (site as RegExp).test(host)) || [null, host];
  return name as string;
}

/** Médecin choisi, s'il travaille dans le même cabinet. */
async function chosenDoctor(db: Row, user: Row, id: string): Promise<Row | null> {
  const [person] = id === user.id ? [user]
    : isMember(user) && id ? await db.User.filter({ id, cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'email', 1) : [];
  return person && isDoctor(person) ? person : null;
}

/** 256 bits tirés au hasard : ne se devine pas. */
const newToken = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Origine publique de l'app, posée par Base44 ; à défaut, celle de la page qui demande, et qui seule lira la réponse. */
function appOrigin(req: Request): string | null {
  try {
    return new URL(req.headers.get('X-Base44-App-Url') || req.headers.get('Origin') || '').origin;
  } catch {
    return null;
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isDoctor(user) && !isMember(user)) return forbidden('Réservé aux personnes d\'un cabinet');

    const db = base44.asServiceRole.entities;
    const body = await readBody(req, 10_000);
    const home = practiceStamp(user);

    const linksOf = (doctor: Row, sens: string): Promise<Row[]> => db.AgendaLink.filter({ ...home, medecin_id: doctor.id, sens }, 'created_date', 100);
    /** Lien de ce cabinet. Celui d'un autre répond comme s'il n'existait pas. */
    const findLink = async (sens: string): Promise<Row | null> => {
      const id = asId(body.id);
      return id ? (await db.AgendaLink.filter({ id, sens, ...home }, 'created_date', 1))[0] || null : null;
    };
    /** Trace dans le journal, et le médecin l'apprend si quelqu'un d'autre le fait pour lui. */
    const tell = async (action: string, link: Row, title: string, message: string) => {
      await db.AuditLog.create({
        ...home, user_email: user.email, action, target_entity: 'AgendaLink', target_id: link.id,
        details: JSON.stringify({ medecin: link.medecin_id, ...(link.domaine && { site: link.domaine }) }), timestamp: new Date().toISOString(),
      });
      const [doctor] = link.medecin_id === user.id ? [] : await db.User.filter({ id: link.medecin_id }, 'email', 1);
      if (doctor) await notifyPerson(db, doctor.email, { title, message, link: DIALOG });
    };

    switch (body.action) {
      case 'list': {
        const links: Row[] = await db.AgendaLink.filter(home, 'created_date', 1000);
        const ids = [...new Set(links.flatMap((link) => [link.medecin_id, link.cree_par_id]))];
        const people: Row[] = ids.length ? await db.User.filter({ id: { $in: ids } }, 'email', ids.length) : [];
        const personName = (id: string) => { const person = people.find((other) => other.id === id); return person ? nameOf(person) : ''; };
        // Champ par champ : ni l'adresse ni l'empreinte du jeton ne quittent le serveur.
        return Response.json({
          links: links.map((link) => ({
            id: link.id, sens: link.sens, nom: link.nom, domaine: link.domaine, medecin_id: link.medecin_id, medecin: personName(link.medecin_id),
            cree_par: personName(link.cree_par_id), cree_le: link.created_date, nombre: link.nombre, lu_le: link.lu_le,
            lu_jusqu_au: link.lu_jusqu_au, echec: link.echec, echec_depuis: link.echec_depuis,
          })),
        });
      }

      case 'add': {
        const doctor = await chosenDoctor(db, user, asId(body.medecin_id));
        if (!doctor) return bad('Choisissez un médecin de votre cabinet');
        const adresse = publicAddress(body.adresse);
        if (!adresse) return bad('Collez le lien entier : il commence par « https:// » ou « webcal:// ».');
        const links = await linksOf(doctor, 'entrant');
        if (links.some((link) => link.adresse === adresse && !link.echec_depuis)) return bad('Cet agenda est déjà relié.', 409);

        let calendar: Calendar;
        try {
          calendar = await openCalendar(db, adresse, doctor);
        } catch (error) {
          return refusal(error);
        }
        const domaine = new URL(adresse).hostname;
        const values = { nom: nameFor(calendar, domaine), domaine, adresse, cree_par_id: user.id, lecture_debut: new Date().toISOString() };

        // Un lien qui ne répondait plus, collé à nouveau : même nom et mêmes rendez-vous, c'est le même agenda.
        const broken = links.filter((link) => link.echec_depuis && link.nom === values.nom).map(({ id }) => id);
        const [same] = broken.length ? await db.RendezVous.filter({
          agenda_lien_id: { $in: broken }, agenda_uid: { $in: calendar.appointments.slice(0, 200).map(({ uid }) => uid) },
        }, 'date', 1) : [];
        const repaired = links.find((link) => link.id === same?.agenda_lien_id || (link.adresse === adresse && link.echec_depuis));
        if (!repaired && links.length >= MAX_LINKS) return bad(`${MAX_LINKS} agendas au plus par médecin. Retirez-en un d'abord.`, 409);
        const link = repaired ? await db.AgendaLink.update(repaired.id, values)
          : await db.AgendaLink.create({ ...home, ...values, sens: 'entrant', medecin_id: doctor.id });

        // Collé deux fois au même instant : le premier reste.
        const [first] = (await linksOf(doctor, 'entrant')).filter((other) => other.adresse === adresse)
          .sort((a, b) => `${a.created_date}${a.id}`.localeCompare(`${b.created_date}${b.id}`));
        if (first && first.id !== link.id) {
          await db.AgendaLink.delete(link.id);
          return bad('Cet agenda est déjà relié.', 409);
        }
        try {
          await storeCalendar(db, link, doctor, calendar);
        } catch (error) {
          return refusal(error);
        }
        await tell('AGENDA_LINKED', link, 'Un autre agenda est relié au vôtre',
          `${nameOf(user)} a relié « ${link.nom} ». Ses rendez-vous s'affichent dans votre agenda FluxMed.`);
        return Response.json({ id: link.id, nom: link.nom });
      }

      case 'remove': {
        const link = await findLink('entrant');
        if (!link) return bad('Lien introuvable', 404);
        await removeLink(db, link);
        await tell('AGENDA_UNLINKED', link, 'Un agenda n\'est plus relié',
          `${nameOf(user)} a retiré « ${link.nom} ». Ses rendez-vous à venir, sans dossier relié, sont annulés dans FluxMed.`);
        return Response.json({ success: true });
      }

      case 'read':
        return Response.json({ changed: (await readDueLinks(db, home)).hasChanged });

      case 'create_feed': {
        const doctor = await chosenDoctor(db, user, asId(body.medecin_id));
        if (!doctor) return bad('Choisissez un médecin de votre cabinet');
        if ((await linksOf(doctor, 'sortant')).length >= MAX_LINKS) return bad(`${MAX_LINKS} liens au plus par médecin. Coupez-en un d'abord.`, 409);
        const origin = appOrigin(req);
        if (!origin) throw new Error('X-Base44-App-Url absente');
        const token = newToken();
        const link = await db.AgendaLink.create({ ...home, sens: 'sortant', medecin_id: doctor.id, cree_par_id: user.id, jeton_hash: await hashFeedToken(token) });
        await tell('AGENDA_FEED_CREATED', link, 'Vos heures peuvent se voir dans un autre agenda',
          `${nameOf(user)} a créé un lien vers votre agenda. Il montre les heures prises, jamais le nom d'un patient. Vous pouvez le couper.`);
        return Response.json({ id: link.id, adresse: `${origin}/functions/agendaFeed?k=${token}` });
      }

      case 'cut_feed': {
        const link = await findLink('sortant');
        if (!link) return bad('Lien introuvable', 404);
        await db.AgendaLink.delete(link.id);
        await tell('AGENDA_FEED_CUT', link, 'Un lien vers votre agenda est coupé', `${nameOf(user)} a coupé un lien qui montrait vos heures dans un autre agenda.`);
        return Response.json({ success: true });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('agendaLinks', error);
  }
}
