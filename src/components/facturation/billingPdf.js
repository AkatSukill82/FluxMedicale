/**
 * PDF simple (en-tête, tableau, totaux) pour les écrans de facturation.
 * jsPDF est chargé à la demande : il pèse lourd et sert rarement.
 */
export async function downloadBillingPdf({ filename, title, subtitle, info = [], head, body, totals = [] }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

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
    doc.text(`${label} : ${value || '-'}`, 14, y);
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
    doc.text(`${label} : ${value}`, 196, y, { align: 'right' });
    y += 6;
  });

  doc.save(`${String(filename).replace(/[^\w.-]+/g, '_')}.pdf`);
}

/** Montant pour le PDF : les polices standard de jsPDF n'ont pas toutes le signe euro. */
export const pdfAmount = (euros) => `${(Number(euros) || 0).toFixed(2).replace('.', ',')} EUR`;
