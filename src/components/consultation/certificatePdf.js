import { jsPDF } from 'jspdf';
import { format, parseISO } from 'date-fns';
import { CERTIFICATE_LABELS } from './consultationPayload';

export { CERTIFICATE_LABELS };

const day = (value) => format(parseISO(value), 'dd/MM/yyyy');

/** « ce jour », ou la date de la visite quand le certificat est établi plus tard. */
const examDay = (examDate, today, on) => (
  !examDate || examDate === format(new Date(), 'yyyy-MM-dd') ? today : `${on} ${day(examDate)}`
);

/** Constat du certificat. Le diagnostic n'y figure jamais (secret médical). */
export function certificateStatement(type, { startDate, endDate, examDate } = {}) {
  const exam = `À l'examen ${examDay(examDate, 'de ce jour', 'du')}`;
  switch (type) {
    case 'arret_travail':
      return `Son état de santé justifie une incapacité de travail du ${day(startDate)} au ${day(endDate)} inclus.`;
    case 'aptitude_sport':
      return `${exam}, je n'ai pas constaté de contre-indication apparente à la pratique du sport.`;
    case 'bonne_sante':
      return `${exam}, cette personne est en bonne santé apparente.`;
    case 'aptitude_conduite':
      return `${exam}, je n'ai pas constaté de contre-indication apparente à la conduite automobile.`;
    case 'voyage':
      return `${exam}, je n'ai pas constaté de contre-indication apparente au voyage.`;
    default:
      return '';
  }
}

/** Écrit le certificat à imprimer et à signer sur la page courante du document. */
export function writeCertificate(doc, { type, startDate, endDate, examDate, notes, patientName, birthDate, doctor }) {
  const width = doc.internal.pageSize.getWidth();
  // La page peut suivre une ordonnance, dont le pied de page est gris.
  doc.setTextColor(0, 0, 0);
  const left = 20;
  let y = 22;

  const write = (text, { size = 11, bold = false, gap = 6 } = {}) => {
    if (!text) return;
    doc.setFontSize(size);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    for (const line of doc.splitTextToSize(String(text), width - left * 2)) {
      if (y > 275) {
        doc.addPage();
        y = 22;
      }
      doc.text(line, left, y);
      y += gap;
    }
  };

  write(doctor?.full_name, { size: 14, bold: true });
  write(doctor?.numero_inami && `N° INAMI : ${doctor.numero_inami}`, { size: 10, gap: 5 });
  write(doctor?.adresse_cabinet, { size: 10, gap: 5 });
  write(doctor?.telephone_cabinet && `Tél. : ${doctor.telephone_cabinet}`, { size: 10, gap: 5 });

  y += 12;
  write(CERTIFICATE_LABELS[type] || CERTIFICATE_LABELS.personnalise, { size: 16, bold: true, gap: 8 });
  y += 6;

  const today = format(new Date(), 'dd/MM/yyyy');
  const born = birthDate ? `, né(e) le ${day(birthDate.slice(0, 10))}` : '';
  write(`Je soussigné(e), ${doctor?.full_name || 'médecin'}, certifie avoir examiné ${examDay(examDate, 'ce jour', 'le')} ${patientName}${born}.`);
  y += 4;
  write(certificateStatement(type, { startDate, endDate, examDate }));
  y += 4;
  write(notes);

  y += 14;
  write(`Fait le ${today}.`);
  y += 10;
  write('Signature et cachet du médecin :', { bold: true });
}

/** Certificat seul, en fichier PDF. */
export function buildCertificatePdf(certificate) {
  const doc = new jsPDF();
  writeCertificate(doc, certificate);
  const slug = `certificat_${certificate.type}_${format(new Date(), 'yyyyMMdd')}.pdf`;
  return new File([doc.output('blob')], slug, { type: 'application/pdf' });
}
