/** Ce que dit une facture : reçu, reste, échéance, noms. Sans réseau ni écran. */
import { addDays, format, isValid, parseISO } from 'date-fns';

/** Statuts qui ne représentent pas une créance : ni facturés, ni dus. */
const NON_BILLABLE = ['DRAFT', 'CANCELLED', 'CREDIT_NOTE'];

/** Montant encaissé : une facture PAID sans amount_paid est réputée réglée. */
export const getCollected = (invoice) => {
  const total = invoice?.total_amount || 0;
  if (invoice?.status === 'PAID') return total;
  return Math.min(invoice?.amount_paid || 0, Math.max(total, 0));
};

/** Reste à payer, jamais négatif. */
export const getBalance = (invoice) =>
  Math.max(0, (invoice?.total_amount || 0) - getCollected(invoice));

/**
 * Ce que le patient doit encore. En tiers payant, la part de la mutuelle ne lui est pas réclamée.
 */
export const getPatientDue = (invoice) => {
  if (!invoice || NON_BILLABLE.includes(invoice.status)) return 0;
  const share = invoice.type === 'EFACT' ? invoice.patient_contribution ?? invoice.total_amount ?? 0 : invoice.total_amount || 0;
  return Math.min(getBalance(invoice), Math.max(0, share - getCollected(invoice)));
};

/**
 * PARTIAL sert à deux choses : acceptation partielle par la mutuelle et
 * paiement partiel. Seule la première est une anomalie à traiter.
 */
export const isPaymentPartial = (invoice) =>
  invoice?.status === 'PARTIAL'
  && (invoice.amount_paid || 0) > 0
  && !invoice.oa_error_code
  && !invoice.oa_response;

export const isInsuranceError = (invoice) =>
  ['ERROR', 'REJECTED', 'PARTIAL'].includes(invoice?.status) && !isPaymentPartial(invoice);

const ELECTRONIC = ['EFACT', 'EATTEST'];
/** Statuts que le serveur accepte encore d'envoyer. */
export const canBeSent = (invoice) => ELECTRONIC.includes(invoice?.type) && ['PENDING', 'NOT_SENT', 'ERROR_CORRECTED'].includes(invoice.status);

/**
 * Où en est une attestation électronique, pour la mutuelle :
 *  - waiting : attend l'envoi ; paper : jamais mise à l'envoi, le patient a souvent reçu l'attestation papier ;
 *  - sent    : envoyée, ou acceptée ; refused : refusée, en tout ou en partie.
 * null : rien à envoyer (papier, brouillon, annulée).
 */
export function sendingState(invoice) {
  if (!ELECTRONIC.includes(invoice?.type) || NON_BILLABLE.includes(invoice.status)) return null;
  if (isInsuranceError(invoice)) return 'refused';
  if (canBeSent(invoice)) return invoice.status === 'NOT_SENT' ? 'paper' : 'waiting';
  return invoice.sent_at || ['SENT', 'ACCEPTED'].includes(invoice.status) ? 'sent' : 'paper';
}

export const isBillable = (invoice) => !NON_BILLABLE.includes(invoice?.status);

export const isUnpaid = (invoice) => isBillable(invoice) && getBalance(invoice) > 0;

const toDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : parseISO(String(value));
  return isValid(date) ? date : null;
};

/** format() qui ne lève pas d'exception sur une date absente ou invalide. */
export const formatDateSafe = (value, pattern = 'dd/MM/yyyy', options) => {
  const date = toDate(value);
  return date ? format(date, pattern, options) : '-';
};

/** Échéance : due_date si elle existe, sinon date de facture + 30 jours. */
export const getDueDate = (invoice) => {
  const due = toDate(invoice?.due_date);
  if (due) return due;
  const issued = toDate(invoice?.invoice_date);
  return issued ? addDays(issued, 30) : null;
};

export const isOverdue = (invoice, now = new Date()) => {
  if (!isUnpaid(invoice)) return false;
  const due = getDueDate(invoice);
  return !!due && format(due, 'yyyy-MM-dd') < format(now, 'yyyy-MM-dd');
};

export const getPatientName = (patient, fallback = '') => {
  const name = patient?.name?.find?.((n) => n.use === 'official') || patient?.name?.[0];
  if (!name) return fallback;
  return `${(name.given || []).join(' ')} ${name.family || ''}`.trim() || fallback;
};

export const getInvoiceLabel = (invoice) =>
  invoice?.invoice_number || invoice?.id?.slice(0, 8) || '-';
