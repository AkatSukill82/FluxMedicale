import { jsPDF } from 'jspdf';
import { format, parseISO } from 'date-fns';
import { CERTIFICATE_LABELS } from './consultationPayload';

export { CERTIFICATE_LABELS };

const day = (value) => format(parseISO(value), 'dd/MM/yyyy');

/** Constat du certificat. Le diagnostic n'y figure jamais (secret médical). */
export function certificateStatement(type, { startDate, endDate } = {}) {
  switch (type) {
    case 'arret_travail':
      return `Son état de santé justifie une incapacité de travail du ${day(startDate)} au ${day(endDate)} inclus.`;
    case 'aptitude_sport':
      return 'À l\'examen de ce jour, je n\'ai pas constaté de contre-indication apparente à la pratique du sport.';
    case 'bonne_sante':
      return 'À l\'examen de ce jour, cette personne est en bonne santé apparente.';
    case 'aptitude_conduite':
      return 'À l\'examen de ce jour, je n\'ai pas constaté de contre-indication apparente à la conduite automobile.';
    case 'voyage':
      return 'À l\'examen de ce jour, je n\'ai pas constaté de contre-indication apparente au voyage.';
    default:
      return '';
  }
}

/** Construit le certificat à imprimer et à signer. Renvoie un fichier PDF. */
export function buildCertificatePdf({ type, startDate, endDate, notes, patientName, birthDate, doctor }) {
  const doc = new jsPDF();
  const width = doc.internal.pageSize.getWidth();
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
  write(`Je soussigné(e), ${doctor?.full_name || 'médecin'}, certifie avoir examiné ce jour ${patientName}${born}.`);
  y += 4;
  write(certificateStatement(type, { startDate, endDate }));
  y += 4;
  write(notes);

  y += 14;
  write(`Fait le ${today}.`);
  y += 10;
  write('Signature et cachet du médecin :', { bold: true });

  const slug = `certificat_${type}_${format(new Date(), 'yyyyMMdd')}.pdf`;
  return new File([doc.output('blob')], slug, { type: 'application/pdf' });
}
