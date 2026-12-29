import QRCode from 'qrcode';
import { atTime } from '@/i18n/dateLocale';
import { longDate } from '@/lib/longDate';
import { isSimulated } from '@/lib/integrationStatus';
import { createPaper, INK, letterhead, LINE, plain, say, SIGNATURE_ROOM, SOFT, toneOf, TONES, WIDTH, X } from '@/lib/paper';
import { headName } from '@/lib/names';
import { realCnk } from '../medications/inventedCnk';
import { stepLines } from '../medications/posology';
import { mentionTexts } from '../trajectories/trajectories';
import { formatDate, formatDuration } from './drugSafety';
import { getPatientFullName, getPatientNISS } from './prescriptionService';

/** Couleur d'un modèle que le médecin n'a jamais changée. */
const UNTOUCHED = '#1e40af';

/** Sous cette largeur, le nom d'un médicament se couperait trop : la durée et la quantité passent en dessous. */
const NAME_WIDTH = 74;

/** Une carte par médicament : ce qui se lit d'abord en grand, la durée et la quantité à droite. Rend sa hauteur et de quoi la dessiner. */
function drugCard(paper, med, number) {
  const { doc, tone, split, font, box } = paper;
  const left = X + 17;
  const facts = [
    med.duree_traitement && [say('Durée'), say(formatDuration(med.duree_traitement))],
    med.quantite && [say('Quantité'), say(`${med.quantite} conditionnement${med.quantite > 1 ? 's' : ''}`)],
    realCnk(med.cnk) && ['CNK', plain(med.cnk)],
  ].filter(Boolean).map(([label, value]) => { font(10, 'bold'); return { label, value, width: Math.max(16, doc.getTextWidth(value)) + 6 }; });
  const taken = facts.reduce((sum, { width }) => sum + width, 0);
  const isBeside = WIDTH - 24 - taken >= NAME_WIDTH;
  const wide = WIDTH - 24 - (isBeside ? taken : 0);
  const name = split(plain(med.nom_produit) || say('Médicament sans nom'), wide, 12.5, 'bold');
  // Une dose par paliers : une ligne par palier.
  const posology = med.posologie ? (stepLines(med.posologie) || [med.posologie]).flatMap((text) => split(plain(text), wide, 11.5)) : [];
  const advice = med.instructions ? split(plain(med.instructions), wide, 10) : [];
  const height = Math.max(18, 5 + name.length * 5.8 + posology.length * 5.5 + (advice.length ? 1 + advice.length * 4.8 : 0) + (facts.length && !isBeside ? 11.5 : 0) + 3.5);

  const draw = () => {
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
    let x = isBeside ? X + WIDTH - 7 - taken + 6 : left;
    facts.forEach(({ label, value, width }) => {
      const at = isBeside ? top + 7.6 : y + 2;
      font(8, 'normal', SOFT);
      doc.text(label, x, at);
      font(10, 'bold');
      doc.text(value, x, at + 4.8);
      x += width;
    });
    paper.y = top + height + 3;
  };
  return { height: height + 3, draw };
}

/**
 * Construit l'ordonnance imprimable.
 *
 * @param {object} doctor  compte du prescripteur, passé par `withPictures`
 * @param {string[]} [notes]  mentions ajoutées après les médicaments
 */
export async function buildPrescriptionPdf({ prescription, patient, template, doctor, notes = [] }) {
  const head = letterhead({
    ...doctor,
    numero_inami: doctor?.numero_inami || template?.inami_number,
    adresse_cabinet: template?.address || doctor?.adresse_cabinet,
    telephone_cabinet: template?.phone || doctor?.telephone_cabinet,
  });
  const isChosen = template?.primary_color && template.primary_color.toLowerCase() !== UNTOUCHED;

  const paper = createPaper({
    tone: (isChosen && toneOf(template.primary_color)) || TONES.ordonnance,
    title: say('Prescription médicale'),
    date: longDate(prescription.date_prescription) || say('Date non renseignée'),
    from: {
      ...head,
      name: headName(template, doctor) || say('Médecin'),
      lines: [...plain(template?.header_text).split('\n'), ...head.lines, plain(template?.email)].filter(Boolean),
    },
    who: [[say('Patient'), plain(getPatientFullName(patient))], [say('Né(e) le'), formatDate(patient?.birthDate)], ['NISS', plain(getPatientNISS(patient))]],
    footer: [plain(template?.footer_text), say(`Document généré le ${formatDate(new Date(), atTime('dd/MM/yyyy'))}`)].filter(Boolean).join('\n'),
  });
  const { doc, tone, box, font } = paper;

  const cards = (prescription.medicaments || []).map((med, index) => drugCard(paper, med, index + 1));
  cards.forEach(({ height, draw }, index) => {
    // Le dernier médicament suit la signature : elle n'est jamais seule sur une page.
    paper.room(height + (index === cards.length - 1 ? SIGNATURE_ROOM : 0));
    draw();
  });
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

  paper.signature({ doctor });
  return paper.finish();
}
