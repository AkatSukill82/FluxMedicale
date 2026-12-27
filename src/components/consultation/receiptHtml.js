import { format, parseISO } from 'date-fns';
import { formatCents as euros } from '@/lib/money';
import { paperHtml } from '@/lib/paperHtml';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { isPatientPaid } from '../facturation/invoiceUtils';
import { invoiceTotals, lineAmount } from './consultationPayload';

const TYPES = { EFACT: 'eFact, à transmettre par le médecin', EATTEST: 'eAttest, à transmettre par le médecin' };
const PAYMENTS = { CARD: 'Bancontact', CASH: 'Espèces', BANK: 'Virement', PAYCONIQ: 'QR de virement' };

/** Papier remis au patient : un reçu si le paiement est noté, sinon le montant à payer. Toute valeur saisie est échappée. */
export function receiptHtml({ invoice, codes, conventioned, doctor, patientName, niss }) {
  const paid = isPatientPaid(invoice);
  const title = paid ? 'Reçu' : 'Montant à payer';
  const totals = invoiceTotals(codes, { conventioned, type: invoice.type });
  const isBim = codes.some((code) => code.situation?.preferential && code.rate_reason);
  const rateLabel = isBim ? ' au tarif BIM' : '';
  const digits = String(niss || '').replace(/\D/g, '');
  const maskedNiss = digits ? `***.**.***.${digits.slice(-2)}` : 'N/A';

  const rows = codes.map((code) => `
      <tr>
        <td>${escapeHtml(code.code)}</td>
        <td>${escapeHtml(code.title_fr)}</td>
        <td class="amount">${euros(lineAmount(code, conventioned))}</td>
      </tr>`).join('');

  const line = (label, amount) => `<p><span>${label}</span><span>${euros(amount)}</span></p>`;
  return paperHtml({
    title, doctor: { ...doctor, full_name: doctor?.full_name || 'Médecin', specialite: doctor?.specialite || 'Médecin' }, date: format(parseISO(invoice.invoice_date), 'dd/MM/yyyy'), subtitle: `N° ${invoice.invoice_number}`,
    who: [
      ['Patient', patientName], ['NISS', maskedNiss], [paid ? 'Payé par' : 'Mode de paiement prévu', PAYMENTS[invoice.payment_method] || 'non précisé', false],
      invoice.stagiaire_nom && ['Visite faite par', `Dr ${invoice.stagiaire_nom}, médecin assistant`],
      ['Attestation de soins', TYPES[invoice.type] || 'papier, remise à part', false],
    ].filter(Boolean),
    body: `
  <table>
    <thead><tr><th>Code</th><th>Description</th><th class="amount">Montant</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    ${line('Honoraires totaux', totals.total)}
    ${invoice.type === 'EFACT' ? line(`Part de la mutuelle${rateLabel} (tiers payant)`, totals.insurance)
    : line(`Remboursement estimé par la mutuelle${rateLabel}`, totals.reimbursed) + line('Reste à votre charge ensuite', totals.total - totals.reimbursed)}
    <p class="due"><span>${paid ? 'Payé par le patient' : 'À payer par le patient'}</span><span>${euros(totals.patient)}</span></p>
  </div>`,
    footer: `${paid ? 'Ce reçu prouve votre paiement.' : "Ce document n'est pas une preuve de paiement."} Le remboursement dépend de l'attestation de soins, pas de ce papier.`,
  });
}
