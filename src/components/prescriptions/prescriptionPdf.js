import QRCode from 'qrcode';
import { atTime } from '@/i18n/dateLocale';
import { isSimulated } from '@/lib/integrationStatus';
import { createPaper, INK, LINE, loadImage, plain, say, SOFT, toneOf, TONES, WIDTH, X } from '@/lib/paper';
import { fileUrlOf } from '@/lib/privateFiles';
import { realCnk } from '../medications/inventedCnk';
import { stepLines } from '../medications/posology';
import { mentionTexts } from '../trajectories/trajectories';
import { formatDate, formatDuration } from './drugSafety';
import { getPatientFullName, getPatientNISS } from './prescriptionService';

/** Couleur d'un modèle que le médecin n'a jamais changée. */
const UNTOUCHED = '#1e40af';

/** Une carte par médicament : ce qui se lit d'abord en grand, le reste en petites colonnes. */
function drawDrug(paper, med, number) {
  const { doc, tone, split, font, box } = paper;
  const [left, wide] = [X + 17, WIDTH - 24];
  const name = split(plain(med.nom_produit) || say('Médicament sans nom'), wide, 12.5, 'bold');
  // Une dose par paliers : une ligne par palier.
  const posology = med.posologie ? (stepLines(med.posologie) || [med.posologie]).flatMap((text) => split(plain(text), wide, 11.5)) : [];
  const advice = med.instructions ? split(plain(med.instructions), wide, 10) : [];
  const facts = [
    med.duree_traitement && [say('Durée'), say(formatDuration(med.duree_traitement))],
    med.quantite && [say('Quantité'), say(`${med.quantite} conditionnement${med.quantite > 1 ? 's' : ''}`)],
    realCnk(med.cnk) && ['CNK', plain(med.cnk)],
  ].filter(Boolean);
  const height = 5 + name.length * 5.8 + posology.length * 5.5 + (advice.length ? 1 + advice.length * 4.8 : 0) + (facts.length ? 11.5 : 0) + 3.5;

  paper.room(height + 3);
  const top = paper.y;
  box(X, top, WIDTH, height, { line: LINE, radius: 3.5 });
  box(X + 5, top + 5, 8, 8, { fill: tone.band, radius: 2.4 });
  font(10.5, 'bold', tone.ink);
  doc.text(`${number}`, X + 9, top + 10.3, { align: 'center' });

  let y = top + 9.6;
  const lines = (list, size, style, color, step) => list.forEach((line) => { font(size, style, color); doc.text(line, left, y); y += step; });
  lines(name, 12.5, 'bold', INK, 5.8);
  lines(posology, 11.5, 'normal', INK, 5.5);
  if (advice.length) { y += 1; lines(advice, 10, 'normal', SOFT, 4.8); }
  facts.forEach(([label, value], i) => {
    const x = left + i * 50;
    font(8, 'normal', SOFT);
    doc.text(label, x, y + 2);
    font(10, 'bold');
    doc.text(value, x, y + 6.8);
  });
  paper.y = top + height + 3;
}

/** Construit l'ordonnance imprimable. `notes` : mentions ajoutées après les médicaments. */
export async function buildPrescriptionPdf({ prescription, patient, template, doctor, notes = [] }) {
  // La signature est un fichier privé ; les anciens modèles n'ont que l'adresse publique
  const signatureUrl = await fileUrlOf({ file_uri: template?.signature_uri, file_url: template?.signature_url }).catch(() => null);
  const [logo, signature] = await Promise.all([loadImage(template?.logo_url), loadImage(signatureUrl)]);
  const inami = template?.inami_number || doctor?.inami;
  const isChosen = template?.primary_color && template.primary_color.toLowerCase() !== UNTOUCHED;

  const paper = createPaper({
    tone: (isChosen && toneOf(template.primary_color)) || TONES.ordonnance,
    title: say('Prescription médicale'),
    date: say(formatDate(prescription.date_prescription, 'dd MMMM yyyy', 'Date non renseignée')),
    logo,
    from: {
      name: template?.cabinet_name || doctor?.name || say('Médecin'),
      lines: [
        plain(template?.header_text), plain(template?.address), template?.phone && say(`Tél : ${template.phone}`), plain(template?.email), inami && say(`INAMI : ${inami}`),
      ].filter(Boolean),
    },
    who: [[say('Patient'), plain(getPatientFullName(patient))], [say('Né(e) le'), formatDate(patient?.birthDate)], ['NISS', plain(getPatientNISS(patient))]],
    footer: [plain(template?.footer_text), say(`Document généré le ${formatDate(new Date(), atTime('dd/MM/yyyy'))}`)].filter(Boolean).join('\n'),
  });
  const { doc, tone, box, font } = paper;

  (prescription.medicaments || []).forEach((med, index) => drawDrug(paper, med, index + 1));
  paper.space(2);
  mentionTexts(prescription.trajectory_mentions).forEach((text) => paper.write(say(text), { size: 12, style: 'bold', gap: 1.5 }));
  notes.forEach((note) => paper.write(say(note), { size: 10, gap: 1.5 }));

  // En simulation, aucun RID n'est valable en pharmacie : on ne l'imprime pas.
  if (prescription.recip_e_rid && !isSimulated('recipE')) {
    paper.room(32);
    box(X, paper.y, WIDTH, 28, { fill: tone.pale });
    font(9, 'normal', SOFT);
    doc.text(say('Prescription électronique Recip-e'), X + 6, paper.y + 10);
    font(13, 'bold');
    doc.text(`RID : ${prescription.recip_e_rid}`, X + 6, paper.y + 18);
    if (template?.show_qr_code !== false) {
      const qr = await QRCode.toDataURL(prescription.recip_e_rid, { margin: 1 });
      doc.addImage(qr, 'PNG', X + WIDTH - 27, paper.y + 2, 24, 24);
    }
    paper.space(32);
  }

  paper.signature({ name: doctor?.name, image: signature, isLast: true });
  return paper.finish();
}
