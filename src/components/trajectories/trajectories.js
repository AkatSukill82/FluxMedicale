import { addMonths, addYears, format, isValid, parseISO, subDays } from 'date-fns';
import { SPECIALIST_GRACE_MONTHS, TRAJECTORIES } from '../../data/careTrajectories.js';

/**
 * Échéances administratives d'un trajet de soins, comptées sur ce que contient le dossier. Fonctions pures : aucune ne
 * regarde une valeur médicale, et aucune ne propose un trajet.
 */
const iso = (date) => format(date, 'yyyy-MM-dd');
const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value));
/** Jour local d'une consultation, enregistrée avec son heure ; '' si la date est illisible. */
const dayOf = (value) => { const date = new Date(value || ''); return isValid(date) ? iso(date) : ''; };

export const rulesOf = (kind) => (Object.hasOwn(TRAJECTORIES, kind) ? TRAJECTORIES[kind] : null);

/** Une année du trajet, d'une date anniversaire à la veille de la suivante. `index` : 0 pour la première. */
export function yearOf(start, index) {
  const next = addYears(parseISO(start), index + 1);
  return { from: iso(addYears(parseISO(start), index)), to: iso(subDays(next, 1)), specialistTo: iso(subDays(addMonths(next, SPECIALIST_GRACE_MONTHS), 1)) };
}

/** Année du trajet où tombe ce jour ; -1 avant le début. */
export function currentYear(start, today) {
  const index = Number(today.slice(0, 4)) - Number(start.slice(0, 4));
  return index >= 0 && yearOf(start, index).from > today ? index - 1 : index;
}

/** En cours, et déjà commencé. */
const isRunning = ({ kind, status, start_date: start }, today) => !!rulesOf(kind) && status === 'EN_COURS' && isDay(start) && start <= today;

/**
 * Ce que la mutualité regarde pour ce trajet, et ce que le dossier en dit.
 *
 * @param {object} trajectory  fiche CareTrajectory
 * @param {object} known  ce qui a été lu ; une source absente n'a pas pu l'être, ce qui n'est pas « rien trouvé »
 * @param {object[]} [known.consultations]
 * @param {string[]} [known.specialists]  e-mails des collègues spécialistes : leurs consultations ne comptent pas
 * @param {boolean | null} [known.hasDmg]  null : pas renseigné
 * @param {object[]} [known.invoices]
 * @param {string} today  AAAA-MM-JJ
 */
export function deadlinesOf(trajectory, { consultations, specialists = [], hasDmg, invoices }, today) {
  if (!isRunning(trajectory, today)) return [];
  const { gpContacts, openingCodes } = rulesOf(trajectory.kind);
  const list = [];
  if (gpContacts) {
    const index = currentYear(trajectory.start_date, today);
    const { from, to, specialistTo } = yearOf(trajectory.start_date, index);
    const days = new Set((consultations || []).filter((c) => !c.deleted_at && c.statut !== 'Brouillon' && !specialists.includes(c.medecin_email))
      .map((c) => dayOf(c.date_consultation)).filter((day) => day >= from && day <= to));
    list.push({ key: 'contacts', found: days.size, wanted: gpContacts, from, to, ...(!consultations && { isUnread: true }) });

    const seen = trajectory.specialist_seen_on || '';
    const within = (start, end) => (seen >= start && seen <= end ? seen : '');
    const before = index > 0 && yearOf(trajectory.start_date, index - 1);
    if (before && today <= before.specialistTo && !within(before.from, before.specialistTo)) {
      list.push({ key: 'specialistBefore', day: '', from: before.from, to: before.specialistTo });
    }
    list.push({ key: 'specialist', day: within(from, specialistTo), from, to: specialistTo });
  }
  if (openingCodes) {
    const days = (invoices || []).filter(({ status, invoice_lines: lines }) => !['DRAFT', 'CANCELLED', 'CREDIT_NOTE'].includes(status)
      && (lines || []).some((line) => openingCodes.includes(line.nomenclature_code))).map((invoice) => String(invoice.invoice_date || '').slice(0, 10)).filter(isDay).sort();
    list.push({ key: 'opening', day: days[0] || '', ...(!invoices && { isUnread: true }) });
  }
  list.push({ key: 'dmg', hasDmg: hasDmg ?? null, ...(hasDmg === undefined && { isUnread: true }) });
  return list;
}

/** Mentions que le médecin peut cocher sur une ordonnance : celles des trajets en cours. */
export const mentionsFor = (trajectories, today) => Object.entries(TRAJECTORIES)
  .filter(([kind, { mention }]) => mention && trajectories.some((t) => t.kind === kind && isRunning(t, today))).map(([, { mention }]) => mention);

/** Texte officiel des mentions cochées. Un code inconnu ne s'imprime pas. */
export const mentionTexts = (codes) => (Array.isArray(codes)
  ? Object.values(TRAJECTORIES).filter(({ mention }) => mention && codes.includes(mention.code)).map(({ mention }) => mention.text) : []);

/** Ce qui empêche d'enregistrer, en une phrase ; '' si tout va bien. `others` : les autres trajets du patient. */
export function problemOf({ kind, status, start_date: start, end_date: end, specialist_seen_on: seen }, others, today) {
  const rules = rulesOf(kind);
  if (!rules) return 'Choisissez le trajet.';
  const isOpen = status !== 'TERMINE';
  const isPast = (value) => isDay(value) && value <= today;
  if (start ? !isPast(start) : status !== 'EN_ATTENTE') return 'Indiquez la date de début, au plus tard aujourd\'hui.';
  if (start && start < rules.since) return 'Vérifiez la date de début : ce trajet n\'existait pas encore.';
  if (seen && !isPast(seen)) return 'Vérifiez la date de la consultation chez le spécialiste.';
  if (!isOpen && (!isPast(end) || (start && end < start))) return 'Indiquez la date de fin, entre le début et aujourd\'hui.';
  const running = others.filter((other) => other.status !== 'TERMINE').map((other) => other.kind);
  if (isOpen && running.includes(kind)) return 'Ce trajet est déjà noté.';
  const rival = { DIABETE: 'DIABETE_DEMARRAGE', DIABETE_DEMARRAGE: 'DIABETE' }[kind];
  if (isOpen && running.includes(rival)) return 'Terminez d\'abord l\'autre trajet du diabète : les deux ne vont pas ensemble.';
  return '';
}
