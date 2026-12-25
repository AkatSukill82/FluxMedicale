import { addDays, addMonths, differenceInCalendarDays, format } from 'date-fns';
import { parseLocalDate } from '@/components/agenda/agendaUtils';

/**
 * Droits que le patient peut exercer. Délai de réponse : 15 jours pour consulter
 * ou copier le dossier (loi du 22 août 2002, art. 9), un mois sinon (RGPD, art. 12.3).
 */
export const REQUEST_TYPES = {
  ACCES: { label: 'Consulter son dossier', days: 15 },
  COPIE: {
    label: 'Recevoir une copie de son dossier',
    days: 15,
    hint: 'Copie sur papier ou électronique, au choix du patient. La première est gratuite. Retirez ce qui concerne une autre personne.',
  },
  RECTIFICATION: {
    label: 'Corriger une donnée',
    hint: "Une erreur du dossier s'archive avec un motif, elle ne s'efface pas. Corrigez la fiche avant de répondre : accepter ne fait que noter votre réponse.",
    answerLabel: 'Ce qui a été corrigé, ou motif du refus',
  },
  EFFACEMENT: {
    label: 'Effacer des données',
    hint: "Un dossier de soins se conserve au moins 30 ans après le dernier contact (loi du 22 avril 2019, art. 35). Un refus s'explique par écrit (RGPD, art. 17.3). FluxMed n'efface rien tout seul : accepter ne fait que noter votre réponse.",
    answerLabel: 'Ce qui est effacé, ce qui est gardé et pourquoi',
  },
  LIMITATION: {
    label: "Limiter l'utilisation de ses données",
    hint: 'Si vous acceptez, le dossier porte la mention « Traitement limité ». Prévenez les personnes qui y travaillent.',
  },
  OPPOSITION: {
    label: "S'opposer à un usage de ses données",
    hint: "Si vous acceptez, l'opposition est inscrite au dossier. Prévenez les personnes concernées.",
  },
  PORTABILITE: { label: 'Recevoir ses données dans un format réutilisable' },
  JOURNAL_ACCES: { label: 'Savoir qui a consulté son dossier' },
};

export const STATUS_LABELS = {
  RECUE: 'Reçue',
  EN_COURS: 'En cours',
  REPONDUE: 'Répondue',
  REFUSEE: 'Refusée',
};

export const today = () => format(new Date(), 'yyyy-MM-dd');

export const showDate = (value) => {
  const date = parseLocalDate(value);
  return date ? format(date, 'dd/MM/yyyy') : '';
};

/** Date limite de réponse, AAAA-MM-JJ ; vide si la date de réception est illisible. */
export const dueDate = (type, receivedAt) => {
  const received = parseLocalDate(receivedAt);
  if (!received) return '';
  const { days } = REQUEST_TYPES[type] || {};
  return format(days ? addDays(received, days) : addMonths(received, 1), 'yyyy-MM-dd');
};

export const isPending = (request) => !['REPONDUE', 'REFUSEE'].includes(request.status);

/** « Il reste 4 jours » ou « En retard de 2 jours », et s'il faut le signaler. */
export const remaining = (request) => {
  const due = parseLocalDate(request.due_at || dueDate(request.request_type, request.received_at));
  if (!due) return { text: 'Échéance inconnue', late: true };
  const days = differenceInCalendarDays(due, new Date());
  const count = `${Math.abs(days)} jour${Math.abs(days) > 1 ? 's' : ''}`;
  if (days < 0) return { text: `En retard de ${count}`, late: true };
  if (days === 0) return { text: "À répondre aujourd'hui", late: true };
  return { text: `Il reste ${count}`, late: false };
};
