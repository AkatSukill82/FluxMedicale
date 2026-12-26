import { jsPDF } from '@/lib/pdf';
import QRCode from 'qrcode';
import { tr } from '@/i18n/translate';
import { isSimulated } from '@/lib/integrationStatus';
import { fileUrlOf } from '@/lib/privateFiles';
import { realCnk } from '../medications/inventedCnk';
import { formatDate, formatDuration } from './drugSafety';
import { getPatientFullName, getPatientNISS } from './prescriptionService';
import { atTime } from '@/i18n/dateLocale';

const hexToRgb = (hex) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  return result
    ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)]
    : [30, 64, 175];
};

// Les polices intégrées à jsPDF ne connaissent que le jeu latin occidental :
// un « ≥ » ou un « → » s'imprimerait en caractères illisibles.
const pdfText = (value) => String(tr(value) ?? '')
  .replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/μ/g, 'µ')
  .replace(/[\u2018\u2019]/g, "'").replace(/\u202f/g, ' ');

/**
 * Charge une image du modèle ; null si elle est inaccessible (l'ordonnance reste imprimable).
 * Par une balise image et non par `fetch`, que la page réserve à Base44 : voir scripts/csp.mjs.
 */
async function loadImage(url) {
  if (!url) return null;
  try {
    const image = new Image();
    // Demande au serveur de fichiers le droit de relire l'image, comme le faisait `fetch`.
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } catch {
    return null;
  }
}

const drawImage = (doc, image, x, y, maxWidth, maxHeight) => {
  if (!image) return false;
  const ratio = Math.min(maxWidth / image.width, maxHeight / image.height);
  try {
    doc.addImage(image.dataUrl, x, y, image.width * ratio, image.height * ratio);
    return true;
  } catch {
    return false;
  }
};

/** Construit l'ordonnance imprimable. `notes` : mentions ajoutées après les médicaments. */
export async function buildPrescriptionPdf({ prescription, patient, template, doctor, notes = [] }) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - 2 * margin;
  const bottom = pageHeight - 35;
  const color = hexToRgb(template?.primary_color);
  // La signature est un fichier privé ; les anciens modèles n'ont que l'adresse publique
  const signatureUrl = await fileUrlOf({ file_uri: template?.signature_uri, file_url: template?.signature_url }).catch(() => null);
  const [logo, signature] = await Promise.all([loadImage(template?.logo_url), loadImage(signatureUrl)]);
  let y = 20;

  const ensureSpace = (height) => {
    if (y + height > bottom) {
      doc.addPage();
      y = 20;
    }
  };
  const write = (text, x, width, lineHeight) => {
    for (const line of doc.splitTextToSize(pdfText(text), width)) {
      ensureSpace(lineHeight);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  // ===== EN-TÊTE =====
  const headerX = drawImage(doc, logo, margin, y - 4, 32, 24) ? margin + 38 : margin;
  const headerWidth = pageWidth - margin - 45 - headerX;
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text(pdfText(formatDate(prescription.date_prescription, 'dd MMMM yyyy', 'Date non renseignée')), pageWidth - margin, y, { align: 'right' });

  doc.setTextColor(...color);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  write(template?.cabinet_name || doctor?.name || 'Médecin', headerX, headerWidth, 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  const inami = template?.inami_number || doctor?.inami;
  for (const line of [
    template?.header_text,
    template?.address,
    template?.phone && `Tél : ${template.phone}`,
    template?.email,
    inami && `INAMI : ${inami}`
  ].filter(Boolean)) write(line, headerX, headerWidth, 4.5);

  y = Math.max(y + 3, 48);
  doc.setDrawColor(...color);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);

  // ===== TITRE =====
  y += 12;
  doc.setFillColor(...color);
  doc.roundedRect(margin, y - 5, contentWidth, 12, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('PRESCRIPTION MÉDICALE', pageWidth / 2, y + 3, { align: 'center' });
  y += 18;

  // ===== PATIENT =====
  const field = (label, value) => {
    if (!value) return;
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    write(value, margin + 25, contentWidth - 25, 6);
  };
  field('Patient :', getPatientFullName(patient));
  field('NISS :', getPatientNISS(patient));
  field('Né(e) le :', formatDate(patient?.birthDate));

  // ===== MÉDICAMENTS =====
  y += 4;
  doc.setLineWidth(0.2);
  doc.setDrawColor(200, 200, 200);
  doc.line(margin, y, pageWidth - margin, y);
  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...color);
  doc.text('Médicaments prescrits', margin, y);
  y += 9;

  (prescription.medicaments || []).forEach((med, index) => {
    ensureSpace(24);
    doc.setFillColor(...color);
    doc.circle(margin + 3, y - 1.3, 3, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${index + 1}`, margin + 3, y - 0.3, { align: 'center' });

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    write(med.nom_produit || 'Médicament sans nom', margin + 12, contentWidth - 12, 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);
    const details = [
      med.posologie && `Posologie : ${med.posologie}`,
      med.duree_traitement && `Durée : ${formatDuration(med.duree_traitement)}`,
      med.quantite && `Quantité : ${med.quantite} conditionnement${med.quantite > 1 ? 's' : ''}`,
      med.instructions && `Instructions : ${med.instructions}`,
      realCnk(med.cnk) && `CNK : ${med.cnk}`
    ].filter(Boolean);
    details.forEach(line => write(line, margin + 12, contentWidth - 12, 5));
    y += 5;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  notes.forEach(note => {
    write(note, margin, contentWidth, 5);
    y += 2;
  });

  // ===== RECIP-E =====
  // En simulation, aucun RID n'est valable en pharmacie : on ne l'imprime pas.
  if (prescription.recip_e_rid && !isSimulated('recipE')) {
    ensureSpace(32);
    doc.setFillColor(240, 240, 240);
    doc.roundedRect(margin, y, contentWidth, 28, 2, 2, 'F');
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text('Prescription électronique Recip-e', margin + 5, y + 8);
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.text(`RID : ${prescription.recip_e_rid}`, margin + 5, y + 18);
    if (template?.show_qr_code !== false) {
      const qr = await QRCode.toDataURL(prescription.recip_e_rid, { margin: 1 });
      doc.addImage(qr, 'PNG', pageWidth - margin - 27, y + 2, 24, 24);
    }
    y += 34;
  }

  // ===== SIGNATURE =====
  ensureSpace(38);
  y = Math.max(y + 8, bottom - 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.text('Signature du médecin :', pageWidth - margin - 60, y);
  drawImage(doc, signature, pageWidth - margin - 60, y + 3, 55, 22);

  // ===== PIED DE PAGE (chaque page) =====
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    const footerY = pageHeight - 18;
    doc.setDrawColor(...color);
    doc.setLineWidth(0.5);
    doc.line(margin, footerY - 10, pageWidth - margin, footerY - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    if (template?.footer_text) {
      doc.text(doc.splitTextToSize(pdfText(template.footer_text), contentWidth).slice(0, 2), pageWidth / 2, footerY - 5, { align: 'center' });
    }
    doc.text(
      `Document généré le ${formatDate(new Date(), atTime('dd/MM/yyyy'))}${pages > 1 ? ` - page ${page}/${pages}` : ''}`,
      pageWidth / 2, footerY + 5, { align: 'center' }
    );
  }
  return doc;
}
