import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { formatCents, getBalance, statusAfterPayment } from './invoiceUtils';

/** Mode de paiement d'une facture → mode d'un encaissement. */
const PAYMENT_METHODS = { CARD: 'CARD', CASH: 'CASH', BANK: 'BANK_TRANSFER', PAYCONIQ: 'BANK_TRANSFER' };
export const toPaymentMethod = (invoiceMethod) => PAYMENT_METHODS[invoiceMethod] || 'BANK_TRANSFER';

/**
 * Enregistre un encaissement et met la facture à jour.
 *
 * La connexion peut tomber entre le paiement et la facture, ou avant la réponse : `ref`
 * permet au nouvel essai de terminer ce qui était commencé, sans compter le montant deux fois.
 *
 * @param {number} amountCents  montant reçu, en centimes
 * @param {string} ref          référence de cet encaissement, la même à chaque essai
 * @returns {Promise<object>}   la facture à jour
 */
export async function recordPayment({ invoiceId, amountCents, method, date, reference = '', notes = '', ref }) {
  const user = await base44.auth.me();
  if (isSecretariat(user)) return (await callSecretariat('pay', { invoice_id: invoiceId, amount: amountCents, method, ref })).invoice;
  // Relire la facture : un autre paiement a pu être enregistré entre-temps.
  const [current] = await base44.entities.Invoice.filter({ id: invoiceId });
  if (!current) throw new Error("Cette facture n'existe plus.");

  const payments = await base44.entities.Payment.filter({ invoice_id: invoiceId });
  const recorded = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const alreadyPaid = current.amount_paid || 0;
  const earlier = payments.find((p) => p.creation_ref === ref);
  if (earlier && recorded <= alreadyPaid) return current;
  // Paiement resté sans facture à jour, d'un essai abandonné : il est repris, pas doublé.
  const pending = earlier
    || (recorded === alreadyPaid + amountCents && payments.find((p) => p.amount === amountCents));

  const balance = getBalance(current);
  if (amountCents > balance) {
    throw new Error(`Le reste à payer de cette facture est maintenant de ${formatCents(balance)}.`);
  }
  const amountDue = balance - amountCents;

  const payment = pending || await base44.entities.Payment.create({
    creation_ref: ref,
    invoice_id: current.id,
    ...(current.medecin_id && { medecin_id: current.medecin_id }),
    patient_id: current.patient_id,
    amount: amountCents,
    payment_method: method,
    payment_date: date || format(new Date(), 'yyyy-MM-dd'),
    payment_type: amountDue > 0 ? 'PARTIAL' : 'FULL',
    reference,
    notes,
    reconciled: true,
    reconciled_by: user.email,
    reconciled_at: new Date().toISOString(),
  });

  const changes = {
    amount_paid: alreadyPaid + amountCents,
    amount_due: amountDue,
    status: statusAfterPayment(current, amountDue),
    ...(amountDue <= 0 && { paid_at: new Date().toISOString() }),
  };
  // Refusé par le serveur : retirer le paiement, qui resterait sans facture pour le montrer.
  // Sans réponse claire (coupure, délai dépassé), la facture est peut-être à jour : ne rien retirer.
  try {
    await base44.entities.Invoice.update(current.id, changes);
  } catch (error) {
    if (!(error.status >= 400 && error.status < 500)) throw new Error('La connexion a été coupée. Réessayez : le paiement ne sera compté qu\'une fois.');
    await base44.entities.Payment.delete(payment.id).catch((rollbackError) => {
      console.error('Paiement orphelin à supprimer:', payment.id, rollbackError);
    });
    throw error;
  }
  return { ...current, ...changes };
}
