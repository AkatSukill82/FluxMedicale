/**
 * Facture, lot ou relevé en PDF : à qui, le détail, puis les montants.
 * jsPDF est chargé à la demande : il pèse lourd et sert rarement.
 */
import { formatCents } from '@/lib/money';
import { recordPatientsExport } from '@/lib/auditLog';

/**
 * @param {string[]} patientIds  patients nommés dans le PDF ; la sortie se lit dans l'historique de leur dossier
 * @param {object} [doctor]  compte du médecin, pour l'en-tête
 * @param {number[]} [right]  colonnes de chiffres
 * @param {number} [strong]  le montant qui compte, parmi `totals` ; le dernier d'office
 */
export async function downloadBillingPdf({ filename, patientIds, title, subtitle, doctor, info = [], head, body, right, totals = [], strong }) {
  const { createPaper, letterhead, say } = await import('@/lib/paper');
  const paper = createPaper({
    title: say(title), subtitle: subtitle && say(subtitle), from: letterhead(doctor), who: info.filter(([, value]) => value).map(([label, value]) => [say(label), say(value)]), footer: say(title),
  });
  paper.table(head.map(say), body.map((row) => row.map(say)), { right });
  paper.totals(totals.map(([label, value]) => [say(label), say(value)]), strong);
  recordPatientsExport(patientIds, { action: 'EXPORT_FACTURE_PDF', resourceType: 'Facture', details: JSON.stringify({ fichier: filename }) });
  paper.finish().save(`${String(filename).replace(/[^\w.-]+/g, '_')}.pdf`);
}

/** Montant écrit comme à l'écran. */
export const pdfAmount = (euros) => formatCents(Math.round((Number(euros) || 0) * 100));
