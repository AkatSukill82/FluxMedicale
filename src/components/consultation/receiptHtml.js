import { format, parseISO } from 'date-fns';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { invoiceTotals, lineAmount } from './consultationPayload';

const euros = (cents) => `${((cents || 0) / 100).toFixed(2).replace('.', ',')} €`;

const TYPES = { EFACT: 'eFact', EATTEST: 'eAttest' };
const PAYMENTS = { CARD: 'Bancontact', CASH: 'Espèces', BANK: 'Virement', PAYCONIQ: 'Payconiq / QR' };

/** Reçu remis au patient. Toute valeur saisie est échappée. */
export function receiptHtml({ invoice, codes, conventioned, doctor, patientName, niss }) {
  const totals = invoiceTotals(codes, { conventioned, type: invoice.type });
  const digits = String(niss || '').replace(/\D/g, '');
  const maskedNiss = digits ? `***.**.***.${digits.slice(-2)}` : 'N/A';

  const rows = codes.map((code) => `
      <tr>
        <td class="code">${escapeHtml(code.code)}</td>
        <td>${escapeHtml(code.title_fr)}</td>
        <td class="amount">${euros(lineAmount(code, conventioned))}</td>
      </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Reçu ${escapeHtml(invoice.invoice_number)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; padding: 20mm; font-size: 11pt; color: #000; }
    .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 15px; margin-bottom: 20px; }
    .header h1 { font-size: 16pt; margin-bottom: 5px; }
    .title { text-align: center; margin-bottom: 20px; }
    .title h2 { font-size: 14pt; }
    .code { font-family: monospace; }
    .box { border: 1px solid #000; padding: 10px; margin-bottom: 15px; }
    p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin: 15px 0; }
    th { text-align: left; padding: 8px; border-bottom: 2px solid #000; font-size: 10pt; }
    td { padding: 8px; border-bottom: 1px solid #ddd; }
    .amount { text-align: right; }
    .totals { border-top: 2px solid #000; padding-top: 15px; }
    .row { display: flex; justify-content: space-between; margin: 5px 0; }
    .due { font-size: 14pt; font-weight: bold; border-top: 1px solid #000; padding-top: 10px; margin-top: 10px; }
    .footer { margin-top: 30px; padding-top: 15px; border-top: 1px solid #999; text-align: center; font-size: 9pt; }
    @media print { body { padding: 10mm; } }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(doctor?.full_name || 'Médecin')}</h1>
    <p>${escapeHtml(doctor?.specialite || 'Médecin généraliste')}</p>
    ${doctor?.numero_inami ? `<p class="code">N° INAMI : ${escapeHtml(doctor.numero_inami)}</p>` : ''}
  </div>
  <div class="title">
    <h2>Reçu</h2>
    <p>Date : ${format(parseISO(invoice.invoice_date), 'dd/MM/yyyy')}</p>
    <p class="code">N° ${escapeHtml(invoice.invoice_number)}</p>
  </div>
  <div class="box">
    <p><strong>Patient :</strong> ${escapeHtml(patientName)}</p>
    <p><strong>NISS :</strong> ${maskedNiss}</p>
  </div>
  <p><strong>Type :</strong> ${TYPES[invoice.type] || 'Papier'}</p>
  <p><strong>Paiement :</strong> ${PAYMENTS[invoice.payment_method] || 'N/A'}</p>
  <table>
    <thead><tr><th>Code</th><th>Description</th><th class="amount">Montant</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Honoraires totaux</span><span>${euros(totals.total)}</span></div>
    ${invoice.type === 'EFACT'
    ? `<div class="row"><span>Part de la mutuelle (tiers payant)</span><span>${euros(totals.insurance)}</span></div>`
    : `<div class="row"><span>Remboursement estimé par la mutuelle</span><span>${euros(totals.reimbursed)}</span></div>`}
    <div class="row due"><span>À charge du patient</span><span>${euros(totals.patient)}</span></div>
  </div>
  <div class="footer"><p>Conservez ce reçu pour vos remboursements.</p></div>
</body>
</html>`;
}
