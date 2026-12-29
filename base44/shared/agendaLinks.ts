import { AgendaError, downloadCalendar } from './agendaDownload.ts';
import { type Calendar, readCalendar } from './agendaReader.ts';
import { isDoctor } from './auth.ts';
import { addDays, brusselsDate, brusselsInstant, brusselsMidnight, timeToMinutes } from './brussels.ts';
import { notifyPerson } from './notify.ts';
import { findPatients, isAbout } from './patientMatch.ts';
import { inAgendaOf, NOT_MERGED, practiceStamp } from './practice.ts';
import { batches, findAll, findAmong, updateAll } from './records.ts';

/**
 * Agendas externes d'un médecin : ce qui entre dans FluxMed, et ce qui en sort.
 *
 * Chaque rendez-vous a un seul maître. Celui qui porte `agenda_lien_id` se change dans l'autre agenda :
 * chaque lecture remet sa date, ses heures et son titre. Le reste (patient, arrivée, statut, notes)
 * appartient à FluxMed. Sans `agenda_lien_id`, il se change dans FluxMed.
 *
 * Une lecture ratée ne change aucun rendez-vous.
 */
const MINUTE = 60_000;
/** Une lecture au plus toutes les cinq minutes, quel que soit le nombre de postes ouverts. */
const READ_EVERY = 5 * MINUTE;
const ALERT_AFTER = 24 * 60 * MINUTE;
/** Un appel reste sous la limite de durée d'une fonction ; les autres agendas se lisent au passage suivant. */
const BUDGET_MS = 15_000;
/** Conservation d'un rendez-vous externe sans dossier relié et dont le patient n'est pas venu. */
const KEPT_DAYS = 30;
const COMING = ['Planifié', 'Confirmé'];
export const DIALOG = 'Agenda?vue=agendas';

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export async function hashFeedToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`agenda:${token}`));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Médecin de ce lien, tant que lui et la personne qui l'a créé travaillent encore dans ce cabinet.
 * Sinon `null` : le lien ne sert plus, même si personne ne l'a coupé.
 */
export async function doctorOfLink(db: Row, link: Row): Promise<Row | null> {
  const people = await db.User.filter({ id: { $in: [link.medecin_id, link.cree_par_id] } }, 'email', 2);
  const [doctor, author] = [link.medecin_id, link.cree_par_id].map((id) => people.find((user: Row) => user.id === id));
  const isHere = (user?: Row) => !!user && practiceStamp(user).cabinet_id === link.cabinet_id;
  return isDoctor(doctor) && isHere(doctor) && isHere(author) ? doctor : null;
}

/** Patients que tout le cabinet peut lire. Celui qui refuse le partage n'y est jamais. */
const sharedPatients = (link: Row): Row => ({
  ...NOT_MERGED,
  ...(link.cabinet_id === link.medecin_id
    ? { $or: [{ cabinet_id: link.cabinet_id }, { cabinet_id: null, created_by_id: link.medecin_id }] }
    : { cabinet_id: link.cabinet_id }),
});

const startOf = (rdv: Row): number => brusselsInstant(rdv.date, timeToMinutes(rdv.heure_debut)).getTime();
const isComing = (rdv: Row): boolean => COMING.includes(rdv.statut) && !rdv.arrive_a && startOf(rdv) > Date.now();
/** Le patient est venu : ce rendez-vous raconte ce qui s'est passé, il ne change plus de jour. */
const isLived = (rdv: Row): boolean => !!rdv.arrive_a || ['En cours', 'Terminé'].includes(rdv.statut);
const differs = (record: Row, values: Row): boolean => Object.entries(values).some(([field, value]) => (record[field] ?? '') !== value);

const isActive = (rdv: Row): boolean => !['Annulé', 'Report'].includes(rdv.statut);
/** Laquelle garder parmi deux fiches du même événement : patient venu, dossier relié, active, puis la plus ancienne. */
const worthOf = (rdv: Row): number => (isLived(rdv) ? 4 : 0) + (rdv.patient_id ? 2 : 0) + (isActive(rdv) ? 1 : 0);
const byWorth = (a: Row, b: Row): number => worthOf(b) - worthOf(a) || `${a.created_date} ${a.id}`.localeCompare(`${b.created_date} ${b.id}`);

/**
 * Fiches déjà créées, par événement.
 *  - `own`    : celle que ce lien tient à jour. Celles d'un lien retiré sont reprises : relier à nouveau ne fait pas de doublon.
 *  - `extra`  : en trop, nées de deux lectures croisées du même lien.
 *  - `theirs` : encore valables, tenues par un autre lien du même médecin. Une fiche annulée là-bas ne compte pas : si
 *               l'événement est toujours ici, la plage est prise.
 */
function sortKnown(records: Row[], link: Row, otherLinks: Set<string>) {
  const own = new Map<string, Row>();
  const extra: Row[] = [];
  const theirs = new Map<string, Row[]>();
  const isMine = (record: Row) => record.agenda_lien_id === link.id;
  for (const record of [...records].sort((a, b) => Number(isMine(b)) - Number(isMine(a)) || byWorth(a, b))) {
    const uid = record.agenda_uid;
    if (otherLinks.has(record.agenda_lien_id)) {
      if (isActive(record)) theirs.set(uid, [...(theirs.get(uid) || []), record]);
    } else if (!own.has(uid)) own.set(uid, record);
    else if (isMine(record)) extra.push(record);
  }
  return { own, extra, theirs };
}

/** Fiche en trop. Celle d'un patient déjà venu reste, et se change désormais dans FluxMed. */
const dropAppointment = (db: Row, rdv: Row) => (isLived(rdv)
  ? db.RendezVous.update(rdv.id, { agenda_uid: '', agenda_lien_id: '' }) : db.RendezVous.delete(rdv.id));

/** Un événement absent du fichier a-t-il vraiment disparu ? Pas s'il est plus loin que la période lue, ni s'il est illisible. */
const hasVanished = ({ until, unreadable }: Calendar) => {
  const doubtful = [...unreadable];
  return (uid: string, start: number) => start < until && !doubtful.some((unread) => !unread || uid === unread || uid.startsWith(`${unread} `));
};

async function storeAppointments(db: Row, link: Row, doctor: Row, calendar: Calendar, otherLinks: Set<string>): Promise<boolean> {
  const home = { cabinet_id: link.cabinet_id };
  const ours = { agenda_lien_id: link.id };
  const known = await findAll(db.RendezVous, {
    ...home, date: { $gte: addDays(brusselsDate(), -1) }, agenda_uid: { $nin: [null, ''] }, $or: [ours, { medecin_assigne: doctor.email }],
  });
  const { own, extra: surplus, theirs } = sortKnown(known, link, otherLinks);
  // Le même rendez-vous, à la même heure, dans deux agendas reliés : une seule fiche, tenue par un seul lien. À une autre
  // heure, ce n'est pas le même : un second agenda ne peut pas cacher le premier.
  const events = calendar.appointments.filter((event) => {
    const twin = (theirs.get(event.uid) || []).find((rdv) => rdv.date === event.date && rdv.heure_debut === event.heure_debut);
    const mine = own.get(event.uid);
    if (!twin || (mine && isActive(mine) && byWorth(mine, twin) < 0)) return true;
    if (mine && isActive(mine) && mine.agenda_lien_id === link.id) surplus.push(mine);
    return false;
  });
  // Un événement passé, ramené à un jour à venir, a déjà sa fiche à l'ancienne date.
  (await findAmong(db.RendezVous, 'agenda_uid', events.map(({ uid }) => uid).filter((uid) => !own.has(uid)), { ...home, ...ours }))
    .forEach((rdv) => own.set(rdv.agenda_uid, rdv));

  const pairs = events.map((event) => ({ event, rdv: own.get(event.uid) }));
  const isRenamed = ({ event, rdv }: { event: { title: string }; rdv?: Row }) => !!rdv?.patient_id && rdv.patient_nom !== event.title;
  const found = await findPatients(db, sharedPatients(link), pairs.filter((pair) => !pair.rdv?.patient_id || isRenamed(pair)).map(({ event }) => event.title));
  const previous = new Map((await findAmong(db.Patient, 'id', pairs.filter(isRenamed).map(({ rdv }) => rdv!.patient_id), sharedPatients(link))).map((patient) => [patient.id, patient]));
  const patientFor = (rdv: Row, title: string): Row => {
    const next = found.get(title);
    if (!rdv.patient_id) return next ? { patient_id: next } : {};
    const patient = previous.get(rdv.patient_id);
    if (rdv.patient_nom === title || isLived(rdv)) return {};
    // La plage a été donnée à quelqu'un d'autre : garder l'ancien patient ouvrirait le mauvais dossier. Un dossier que le
    // cabinet ne lit pas est toujours délié : agir selon son contenu permettrait d'en deviner le nom, titre après titre.
    const isGivenAway = !patient || (next ? next !== rdv.patient_id : isAbout(rdv.patient_nom || '', patient) && !isAbout(title, patient));
    return isGivenAway ? { patient_id: next || '', rappel_pour: '', rappel_envoye: false } : {};
  };

  const created: Row[] = [];
  const updates: { id: string; values: Row }[] = [];
  for (const { event: { uid, title, ...when }, rdv } of pairs) {
    const values = { ...when, ...ours, patient_nom: title, medecin_assigne: doctor.email };
    if (rdv && !(isLived(rdv) && rdv.date !== when.date)) {
      const change = { ...values, ...patientFor(rdv, title), ...(rdv.statut === 'Annulé' && { statut: 'Planifié' }) };
      if (differs(rdv, change)) updates.push({ id: rdv.id, values: change });
      continue;
    }
    if (rdv) updates.push({ id: rdv.id, values: { agenda_uid: '', agenda_lien_id: '' } });
    created.push({ ...values, ...patientFor({}, title), ...home, agenda_uid: uid, type_consultation: 'Consultation', statut: 'Planifié', source: 'agenda_externe' });
  }
  const seen = new Set(calendar.appointments.map(({ uid }) => uid));
  const isGone = hasVanished(calendar);
  const dropped = new Set(surplus);
  const gone = known.filter((rdv) => rdv.agenda_lien_id === link.id && !dropped.has(rdv) && !seen.has(rdv.agenda_uid) && isComing(rdv) && isGone(rdv.agenda_uid, startOf(rdv)));

  for (const rdv of surplus) await dropAppointment(db, rdv);
  for (const batch of batches(updates, 10)) await Promise.all(batch.map(({ id, values }) => db.RendezVous.update(id, values)));
  for (const batch of batches(gone.map(({ id }) => id), 500)) await db.RendezVous.updateMany({ id: { $in: batch } }, { $set: { statut: 'Annulé' } });
  for (const batch of batches(created, 100)) await db.RendezVous.bulkCreate(batch);
  return surplus.length + updates.length + gone.length + created.length > 0;
}

/** Mêmes champs qu'une absence notée à la main : voir UnavailabilityManager.jsx. */
async function storeAbsences(db: Row, link: Row, doctor: Row, calendar: Calendar, otherLinks: Set<string>): Promise<boolean> {
  const home = { cabinet_id: link.cabinet_id };
  const ours = { agenda_lien_id: link.id };
  const known = await findAll(db.CalendarSlot, {
    ...home, medecin_email: doctor.email, agenda_uid: { $nin: [null, ''] }, end_time: { $gte: brusselsMidnight(addDays(brusselsDate(), -1)).toISOString() },
  });
  const { own, extra, theirs } = sortKnown(known, link, otherLinks);
  const isAt = (slot: Row, when: Row) => Date.parse(slot.start_time) === Date.parse(when.start_time) && Date.parse(slot.end_time) === Date.parse(when.end_time);
  const created: Row[] = [];
  let changes = 0;
  const surplus = new Set(extra);
  for (const { uid, ...when } of calendar.absences) {
    const slot = own.get(uid);
    const twin = (theirs.get(uid) || []).find((other) => isAt(other, when));
    if (twin && !(slot && byWorth(slot, twin) < 0)) {
      if (slot?.agenda_lien_id === link.id) surplus.add(slot);
      continue;
    }
    if (!slot) created.push({ ...when, ...ours, ...home, agenda_uid: uid, medecin_email: doctor.email, type: 'Bloque', statut: 'Indisponible' });
    else if (slot.agenda_lien_id !== link.id || !isAt(slot, when)) {
      await db.CalendarSlot.update(slot.id, { ...when, ...ours });
      changes += 1;
    }
  }
  const seen = new Set(calendar.absences.map(({ uid }) => uid));
  const isGone = hasVanished(calendar);
  for (const slot of known) {
    const hasLeft = slot.agenda_lien_id === link.id && !seen.has(slot.agenda_uid) && Date.parse(slot.end_time) > Date.now() && isGone(slot.agenda_uid, Date.parse(slot.start_time));
    if (!hasLeft && !surplus.has(slot)) continue;
    await db.CalendarSlot.delete(slot.id);
    changes += 1;
  }
  for (const batch of batches(created, 100)) await db.CalendarSlot.bulkCreate(batch);
  return changes + created.length > 0;
}

/** Google écrit l'adresse du médecin dans l'adresse secrète de son agenda. */
function ownerIn(address: string): string {
  try { return /[^/\s]+@[^/\s]+/.exec(decodeURIComponent(new URL(address).pathname))?.[0] || ''; } catch { return ''; }
}

/** Contenu de l'agenda, sans ce que FluxMed y a lui-même envoyé. Lève une `AgendaError`. */
export async function openCalendar(db: Row, address: string, doctor: Row): Promise<Calendar> {
  const text = await downloadCalendar(address);
  const sent = await findAll(db.RendezVous, {
    ...inAgendaOf(doctor), date: { $gte: addDays(brusselsDate(), -1) }, google_calendar_event_id: { $nin: [null, ''] },
  });
  const googleIds = new Set(sent.map((rdv) => `${rdv.google_calendar_event_id}@google.com`));
  try {
    return readCalendar(text, (uid) => googleIds.has(uid), [ownerIn(address), doctor.email]);
  } catch (error) {
    // Le texte d'une autre erreur peut reprendre un morceau de l'agenda.
    throw error instanceof AgendaError ? error : new AgendaError('illisible');
  }
}

/** Cet agenda a-t-il encore quelque chose à perdre ? */
async function hasComing(db: Row, link: Row): Promise<boolean> {
  const [[rdv], [slot]] = await Promise.all([
    db.RendezVous.filter({ agenda_lien_id: link.id, date: { $gte: brusselsDate() }, statut: { $in: COMING } }, 'date', 1),
    db.CalendarSlot.filter({ agenda_lien_id: link.id, end_time: { $gt: new Date().toISOString() } }, 'end_time', 1),
  ]);
  return !!(rdv || slot);
}

/** Enregistre ce qui a été lu. Seul ce qui a changé est écrit. Rend `true` si l'agenda de FluxMed a bougé. */
export async function storeCalendar(db: Row, link: Row, doctor: Row, calendar: Calendar): Promise<boolean> {
  const links = await db.AgendaLink.filter({ sens: 'entrant', medecin_id: doctor.id }, 'created_date', 100);
  // Retiré pendant la lecture.
  if (!links.some(({ id }: Row) => id === link.id)) return false;
  if (calendar.isEmpty && await hasComing(db, link)) throw new AgendaError('vide');
  const otherLinks = new Set<string>(links.map(({ id }: Row) => id).filter((id: string) => id !== link.id));

  const hasChanged = [
    await storeAppointments(db, link, doctor, calendar, otherLinks),
    await storeAbsences(db, link, doctor, calendar, otherLinks),
  ].includes(true);

  const [current] = await db.AgendaLink.filter({ id: link.id }, 'created_date', 1);
  if (!current) {
    await emptyLink(db, link);
    return true;
  }
  const today = brusselsDate();
  await db.AgendaLink.update(link.id, {
    lu_le: new Date().toISOString(), nombre: calendar.appointments.filter(({ date }) => date >= today).length,
    lu_jusqu_au: calendar.isCut ? brusselsDate(new Date(calendar.until)) : '', echec: '', echec_depuis: '', alerte_le: '',
  });
  return hasChanged;
}

async function reportFailure(db: Row, link: Row, doctor: Row, error: unknown): Promise<void> {
  // Quelle que soit l'erreur, les agendas des autres médecins doivent encore se lire.
  const reason = error instanceof AgendaError ? error.reason : 'panne';
  // Ni l'adresse ni le nom de l'agenda : seulement de quoi retrouver le lien.
  console.error('Agenda externe non lu :', link.id, reason, error instanceof AgendaError ? '' : (error as Error)?.name);
  const now = new Date().toISOString();
  const since = link.echec_depuis || now;
  const isAlert = !link.alerte_le && Date.now() - Date.parse(since) >= ALERT_AFTER;
  await db.AgendaLink.update(link.id, { echec: reason, echec_depuis: since, ...(isAlert && { alerte_le: now }) });
  if (isAlert) {
    await notifyPerson(db, doctor.email, {
      title: 'Un agenda relié n\'est plus lu',
      message: reason === 'vide'
        ? `« ${link.nom} » est vide depuis hier. Ses rendez-vous déjà lus restent dans FluxMed. Si c'est voulu, retirez ce lien.`
        : `« ${link.nom} » ne répond plus depuis hier. Ses rendez-vous déjà lus restent, mais les changements n'arrivent plus. Collez son lien à nouveau.`,
      link: DIALOG,
    });
  }
}

/**
 * Lit les agendas dont la dernière lecture a plus de cinq minutes.
 *
 * @param query  pour n'en lire que certains, ceux d'un cabinet par exemple
 */
export async function readDueLinks(db: Row, query: Row = {}): Promise<{ read: number; hasChanged: boolean }> {
  const result = { read: 0, hasChanged: false };
  const startedAt = Date.now();
  const links = await db.AgendaLink.filter({ ...query, sens: 'entrant' }, 'lecture_debut', 1000);
  const readBefore = new Map<string, { link: Row; calendar: Calendar }[]>();
  for (const link of links) {
    if (Date.now() - startedAt > BUDGET_MS) break;
    if (link.lecture_debut && Date.now() - Date.parse(link.lecture_debut) < READ_EVERY) continue;
    // Noté avant de lire, et par un seul poste : les autres trouvent la lecture déjà commencée.
    const { updated } = await db.AgendaLink.updateMany(
      { id: link.id, lecture_debut: link.lecture_debut ?? null }, { $set: { lecture_debut: new Date().toISOString() } });
    if (!updated) continue;
    const doctor = await doctorOfLink(db, link);
    if (!doctor) {
      await closeLink(db, link);
      continue;
    }
    try {
      const calendar = await openCalendar(db, link.adresse, doctor);
      const others = readBefore.get(doctor.id) || [];
      if (await storeCalendar(db, link, doctor, calendar)) {
        result.hasChanged = true;
        // Une plage que cet agenda vient de libérer est peut-être encore prise dans un autre, lu juste avant.
        for (const other of others) await storeCalendar(db, other.link, doctor, other.calendar);
      }
      readBefore.set(doctor.id, [...others, { link, calendar }]);
      result.read += 1;
    } catch (error) {
      await reportFailure(db, link, doctor, error);
    }
  }
  return result;
}

/** Les fiches qui restent après la fin d'un lien se changent désormais dans FluxMed. */
async function handOver(db: Row, link: Row): Promise<void> {
  for (const entity of ['RendezVous', 'CalendarSlot']) await updateAll(db[entity], { agenda_lien_id: link.id }, { agenda_lien_id: '' });
}

/** Annule ce que cet agenda avait apporté, sauf les patients déjà venus ou reliés à un dossier. */
async function emptyLink(db: Row, link: Row): Promise<void> {
  const coming = await findAll(db.RendezVous, { agenda_lien_id: link.id, date: { $gte: brusselsDate() } });
  const cancelled = coming.filter((rdv) => isComing(rdv) && !rdv.patient_id).map(({ id }) => id);
  for (const batch of batches(cancelled, 500)) await db.RendezVous.updateMany({ id: { $in: batch } }, { $set: { statut: 'Annulé' } });
  for (const slot of await findAll(db.CalendarSlot, { agenda_lien_id: link.id, end_time: { $gt: new Date().toISOString() } })) await db.CalendarSlot.delete(slot.id);
  await handOver(db, link);
}

/** Un titre que personne n'a relié à un dossier ne sert plus après la visite. Quelques-uns à chaque passage. */
export async function purgeOldAppointments(db: Row): Promise<void> {
  const old = await db.RendezVous.filter({
    source: 'agenda_externe', date: { $lt: addDays(brusselsDate(), -KEPT_DAYS) }, patient_id: { $in: [null, ''] }, arrive_a: { $in: [null, ''] },
    statut: { $nin: ['En cours', 'Terminé'] },
  }, 'date', 200);
  for (const { id } of old) await db.RendezVous.delete(id);
}

/** Quelqu'un retire cet agenda. Le lien d'abord : une lecture en cours s'arrête. */
export async function removeLink(db: Row, link: Row): Promise<void> {
  await db.AgendaLink.delete(link.id);
  await emptyLink(db, link);
}

/**
 * Le lien ne peut plus servir, sans que personne ne l'ait retiré. Aucun rendez-vous n'est annulé : les
 * patients viendront quand même.
 */
async function closeLink(db: Row, link: Row): Promise<void> {
  await db.AgendaLink.delete(link.id);
  await handOver(db, link);
  await db.AuditLog.create({
    cabinet_id: link.cabinet_id, user_email: 'départ du cabinet', action: link.sens === 'entrant' ? 'AGENDA_UNLINKED' : 'AGENDA_FEED_CUT',
    target_entity: 'AgendaLink', target_id: link.id, details: JSON.stringify({ medecin: link.medecin_id }), timestamp: new Date().toISOString(),
  });
  const [doctor] = await db.User.filter({ id: link.medecin_id }, 'email', 1);
  if (!doctor) return;
  await notifyPerson(db, doctor.email, {
    title: 'Un agenda n\'est plus relié',
    message: link.sens === 'entrant'
      ? `« ${link.nom} » n'est plus lu, car l'équipe du cabinet a changé. Ses rendez-vous restent dans FluxMed. S'il sert encore, reliez-le à nouveau.`
      : 'Le lien qui montrait vos heures dans un autre agenda est coupé, car l\'équipe du cabinet a changé. S\'il sert encore, créez-en un autre.',
    link: DIALOG,
  });
}

/** Coupe les liens d'une personne qui quitte le cabinet : ceux de son agenda, et ceux qu'elle a créés pour un collègue. */
export async function forgetAgendaLinks(db: Row, user: Row): Promise<void> {
  for (const link of await findAll(db.AgendaLink, { $or: [{ medecin_id: user.id }, { cree_par_id: user.id }] })) await closeLink(db, link);
}
