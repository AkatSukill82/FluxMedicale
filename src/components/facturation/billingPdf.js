/**
 * PDF simple (en-tête, tableau, totaux) pour les écrans de facturation.
 * jsPDF est chargé à la demande : il pèse lourd et sert rarement.
 */
import { tr } from '@/i18n/translate';
import { COLON } from '@/i18n/language';
import { recordPatientsExport } from '@/lib/auditLog';

/** `patientIds` : patients nommés dans le PDF ; la sortie se lit dans l'historique de leur dossier. */
export async function downloadBillingPdf({ filename, patientIds, title, subtitle, info = [], head, body, totals = [] }) {
  const { autoTable, jsPDF } = await import('@/lib/pdf');

  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(title, 14, 20);
  doc.setFontSize(10);
  let y = 28;
  if (subtitle) {
    doc.text(subtitle, 14, y);
    y += 8;
  }
  info.forEach(([label, value]) => {
    doc.text(`${tr(label)}${COLON}${value || '-'}`, 14, y);
    y += 6;
  });

  autoTable(doc, {
    startY: y + 2,
    head: [head],
    body,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  y = doc.lastAutoTable.finalY + 10;
  totals.forEach(([label, value]) => {
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${tr(label)}${COLON}${value}`, 196, y, { align: 'right' });
    y += 6;
  });

  recordPatientsExport(patientIds, { action: 'EXPORT_FACTURE_PDF', resourceType: 'Facture', details: JSON.stringify({ fichier: filename }) });
  doc.save(`${String(filename).replace(/[^\w.-]+/g, '_')}.pdf`);
}

/** Montant pour le PDF : les polices standard de jsPDF n'ont pas toutes le signe euro. */
export const pdfAmount = (euros) => `${(Number(euros) || 0).toFixed(2).replace('.', ',')} EUR`;
