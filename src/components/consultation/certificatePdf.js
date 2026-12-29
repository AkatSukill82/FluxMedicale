import { format, parseISO } from 'date-fns';
import { paperName } from '@/lib/names';
import { createPaper, letterhead, plain, say, TONES } from '@/lib/paper';
import { jsPDF } from '@/lib/pdf';
import { CERTIFICATE_LABELS } from './consultationPayload';

export { CERTIFICATE_LABELS };

const day = (value) => format(parseISO(value), 'dd/MM/yyyy');

/** « ce jour », ou la date de la visite quand le certificat est établi plus tard. */
const isToday = (examDate) => !examDate || examDate === format(new Date(), 'yyyy-MM-dd');

/** Constat du certificat. Le diagnostic n'y figure jamais (secret médical). */
export function certificateStatement(type, { startDate, endDate, examDate } = {}) {
  const exam = isToday(examDate) ? "À l'examen de ce jour" : `À l'examen du ${day(examDate)}`;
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

/** Sorties, demandées par l'employeur ; rien n'est écrit si le médecin n'a rien choisi. */
const OUTINGS = { oui: 'Sorties autorisées.', non: 'Sorties non autorisées.' };

/** Écrit le certificat à imprimer et à signer sur la page courante du document. */
export function writeCertificate(doc, { type, startDate, endDate, examDate, outings, notes, patientName, birthDate, doctor }) {
  const born = birthDate ? day(birthDate.slice(0, 10)) : '';
  const paper = createPaper({
    doc, tone: TONES.certificat, title: say(CERTIFICATE_LABELS[type] || CERTIFICATE_LABELS.personnalise), from: letterhead(doctor),
    who: [[say('Patient'), plain(patientName)], [say('Né(e) le'), born]],
  });
  const body = { size: 12, gap: 4 };
  paper.write(say(`Je soussigné(e), ${paperName(doctor) || 'médecin'}, certifie avoir examiné ${isToday(examDate) ? 'ce jour' : `le ${day(examDate)}`} ${patientName}${born && `, né(e) le ${born}`}.`), body);

  // La période se lit d'un coup d'œil ; la phrase en dessous fait foi.
  if (type === 'arret_travail') {
    paper.tiles([[say('Du'), day(startDate)], [say("Jusqu'au"), day(endDate)], ...(OUTINGS[outings] ? [[say('Sorties'), say(outings === 'oui' ? 'Autorisées' : 'Non autorisées')]] : [])]);
  }
  paper.write(say(certificateStatement(type, { startDate, endDate, examDate })), { ...body, style: 'bold' });
  if (type === 'arret_travail') paper.write(say(OUTINGS[outings] || ''), body);
  paper.write(plain(notes), body);
  paper.signature({ doctor, note: say(`Fait le ${format(new Date(), 'dd/MM/yyyy')}.`) });
  paper.finish();
}

/** Certificat seul, en fichier PDF. */
export function buildCertificatePdf(certificate) {
  const doc = new jsPDF();
  writeCertificate(doc, certificate);
  const slug = `certificat_${certificate.type}_${format(new Date(), 'yyyyMMdd')}.pdf`;
  return new File([doc.output('blob')], slug, { type: 'application/pdf' });
}
