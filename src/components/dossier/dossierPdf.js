/**
 * Le dossier d'un patient en PDF : une page de garde, puis une rubrique par sujet.
 *
 * Les titres et les colonnes sont ceux que `parse/pdfRecord.js` reconnaît : un médecin qui reçoit ce PDF
 * dans FluxMed en retrouve l'historique, en français comme en néerlandais (un essai le vérifie).
 */
import { drawOnPaper, sizeIn } from '../drawings/drawingExport.js';
import { marksOf } from '../drawings/drawing.js';
import { modelOf } from '../drawings/models.js';
import { FAMILY_MEMBERS } from '../patients/historyTypes.js';
import { COLON } from '../../i18n/language.js';
import { formatInami } from '../../lib/inami.js';
import { paperName, physicianName } from '../../lib/names.js';
import { INK, LINE, plain as westernText, SOFT as GREY, TONES } from '../../lib/paper.js';

const MARGIN = 15;
const TONE = TONES.neutre;

const day = (value) => (/^\d{4}-\d\d-\d\d$/.test(value || '') ? value.split('-').reverse().join('/') : value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const clock = (value) => new Date(value).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
const recent = (field) => (a, b) => String(b[field] || '').localeCompare(String(a[field] || ''));
const joined = (...parts) => parts.flat().filter((part) => part || part === 0).join(', ');
const comma = (number) => String(number).replace('.', ',');
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const kept = (list) => (list || []).filter((record) => !record.deleted_at);

/**
 * @param {object} data  résultat de `prepareRecord`
 * @param {{ jsPDF: Function, autoTable: Function, say?: (text: string) => string }} lib  `say` traduit un libellé ;
 *   ce que le médecin a écrit reste tel quel
 * @returns document jsPDF
 */
export function dossierPdf({ patient, name, niss, records, medications, notes, allergies, doctor, now = new Date() }, { jsPDF, autoTable, say = (text) => text }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  // `say` traduit déjà les libellés : le reste ne doit pas l'être.
  doc.isVerbatim = true;
  const width = doc.internal.pageSize.getWidth() - 2 * MARGIN;
  // Le dernier dixième d'une page est réservé au pied : l'import prendrait une ligne répétée là pour un pied de page.
  const bottom = doc.internal.pageSize.getHeight() - 31;
  let y = 20;
  const room = (height) => { if (y + height > bottom) { doc.addPage(); y = 20; } };
  const write = (text, { size = 10, style = 'normal', color = INK, x = MARGIN, gap = 0 } = {}) => {
    const step = size * 0.46;
    doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
    doc.splitTextToSize(westernText(text), width - (x - MARGIN)).forEach((line) => {
      room(step);
      // Un changement de page remet la police par défaut du document : elle est redite à chaque ligne.
      doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
      doc.text(line, x, y);
      y += step;
    });
    y += gap;
  };
  const title = (text) => { y += 5; room(18); write(say(text), { size: 13, style: 'bold', color: TONE.ink, gap: 1.5 }); };
  const table = (heading, head, rows) => {
    if (!rows.length) return;
    title(heading);
    // Une colonne vide partout n'est pas dessinée.
    const used = head.map((_, i) => rows.some((row) => row[i]));
    const only = (cells) => cells.filter((_, i) => used[i]).map((value) => westernText(value));
    const names = only(head.map((label) => say(label)));
    autoTable(doc, {
      startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 31 }, head: [names], body: rows.map(only), theme: 'plain', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 9.5, textColor: INK, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 3 }, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: 'top' },
      headStyles: { fontStyle: 'bold', textColor: TONE.ink, fillColor: TONE.pale, fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 3;
  };
  const fields = (rows) => rows.filter(([, value]) => value).forEach(([label, value]) => write([say(label), value].join(COLON), { gap: 0.4 }));

  doc.setFillColor(...TONE.band).roundedRect(MARGIN - 4, 10, width + 8, 17, 4, 4, 'F');
  write(say(`Dossier de ${name}`), { size: 20, style: 'bold', gap: 6 });
  const address = patient.address?.[0];
  fields([
    ['Nom et prénom', name],
    ['Date de naissance', day(patient.birthDate)],
    ['Sexe', say({ male: 'masculin', female: 'féminin' }[patient.gender] || '')],
    ['Numéro national', niss],
    ['Adresse', address && joined((address.line || []).join(' '), [address.postalCode, address.city].filter(Boolean).join(' '))],
    ['Téléphone et e-mail', joined((patient.telecom || []).map((contact) => contact?.value))],
    ['Mutuelle', joined(patient.mutuelle, patient.numero_mutuelle)],
    ['Médecin traitant', physicianName(patient.attending_physician)],
    ['Groupe sanguin', patient.groupe_sanguin],
  ]);
  y += 2;
  write(say(`Exporté de FluxMed le ${day(now.toISOString())} par ${joined(paperName(doctor), doctor.numero_inami && say(`INAMI ${formatInami(doctor.numero_inami)}`))}. Document confidentiel, couvert par le secret médical.`), { size: 9, color: GREY });

  title('Allergies');
  if (allergies.length) allergies.forEach(({ label, reaction, begin }) => write(joined(label + (reaction ? ` (${reaction})` : ''), begin && say(`depuis le ${day(begin)}`)), { style: 'bold', gap: 0.6 }));
  else write(/^\s*aucune\b/i.test(patient.allergies || '') ? patient.allergies : say('Non renseignées dans le dossier'));

  const history = kept(records.MedicalHistory).filter((r) => r.type !== 'allergie');
  const historyRows = (list) => list.sort(recent('date_onset')).map((r) => [day(r.date_onset), joined(r.title, r.icd10_code && `(${r.icd10_code})`).replace(', (', ' ('), joined(r.type === 'antecedent_familial' && r.family_member !== 'autre' && say(FAMILY_MEMBERS[r.family_member] || ''), r.description, r.date_end && say(`terminé le ${day(r.date_end)}`), r.hospital, r.notes)]);
  const isCurrent = (r) => r.type === 'maladie_chronique' && r.is_active !== false;
  table('Problèmes actifs', ['Depuis', 'Problème', 'Remarque'], historyRows(history.filter(isCurrent)));
  table('Traitement en cours', ['Médicament', 'Posologie', 'Début', 'Remarque'], medications.filter((m) => !m.archived).map((m) => [m.name, joined(m.dosage, m.frequency, m.duration && say(`pendant ${m.duration}`)), day(m.startDate), m.notes]));
  table('Antécédents', ['Date', 'Antécédent', 'Remarque'], historyRows(history.filter((r) => !isCurrent(r) && !['chirurgie', 'antecedent_familial'].includes(r.type))));
  table('Antécédents chirurgicaux', ['Date', 'Intitulé', 'Remarque'], historyRows(history.filter((r) => r.type === 'chirurgie')));
  table('Antécédents familiaux', ['Date', 'Intitulé', 'Remarque'], historyRows(history.filter((r) => r.type === 'antecedent_familial')));
  table('Vaccins', ['Date', 'Vaccin', 'Lot', 'Remarque'], kept(records.Vaccination).sort(recent('vaccination_date')).map((r) => [day(r.vaccination_date), joined(r.vaccine_name, r.dose_number && say(`dose ${r.dose_number}`)), r.lot_number, joined(r.next_dose_date && say(`prochaine dose le ${day(r.next_dose_date)}`), r.notes)]));
  table('Anciens traitements', ['Médicament', 'Posologie', 'Début', 'Fin', 'Remarque'], medications.filter((m) => m.archived).map((m) => [m.name, joined(m.dosage, m.frequency), day(m.startDate), day(m.endDate), m.notes]));

  const visits = kept(records.Consultation).filter((r) => r.statut !== 'Brouillon' && r.date_consultation).sort(recent('date_consultation'));
  const seen = new Set(visits.map((r) => r.id));
  const measured = (r) => joined(
    r.systolic_bp && r.diastolic_bp && say(`tension ${r.systolic_bp}/${r.diastolic_bp} mmHg`), r.heart_rate && say(`pouls ${r.heart_rate}`), r.weight && say(`poids ${comma(r.weight)} kg`), r.height && say(`taille ${comma(r.height)} cm`),
    r.temperature && say(`température ${comma(r.temperature)}`), r.oxygen_saturation && say(`saturation ${r.oxygen_saturation} %`), r.glycemia && say(`glycémie ${r.glycemia} mg/dL`),
    (r.own_values || []).map((own) => `${own.name} ${own.text || [comma(own.value ?? ''), own.unit].filter(Boolean).join(' ')}`),
  );
  const vitals = kept(records.VitalSigns).filter((r) => r.measured_at);
  if (visits.length) {
    title('Consultations');
    visits.forEach((r) => {
      room(16);
      write(`${day(r.date_consultation)} ${clock(r.date_consultation)} ${r.motif || ''}`, { style: 'bold', gap: 0.4 });
      fields([
        ['Médecin', paperName({ full_name: r.author })], ['Anamnèse', r.anamnese], ['Examen', r.examen_clinique], ['Mesures', capital(vitals.filter((v) => v.consultation_id === r.id).map(measured).filter(Boolean).join('. '))], ['Diagnostic', r.diagnostic], ['Traitement', r.prescriptions],
      ]);
      y += 2.5;
    });
  }
  table('Paramètres', ['Date', 'Description'], vitals.filter((r) => !seen.has(r.consultation_id)).sort(recent('measured_at')).map((r) => [day(r.measured_at), capital(measured(r))]).filter(([, text]) => text));

  kept(records.LabResult).filter((r) => r.status !== 'archived').sort(recent('sample_date')).forEach((r, i) => {
    if (!i) title('Laboratoire');
    room(20);
    write(`${day(r.sample_date || r.result_date)} ${joined(r.laboratory_name, r.laboratory_code && say(`INAMI ${r.laboratory_code}`), r.order_number && say(`demande ${r.order_number}`))}`, { style: 'bold', gap: 1 });
    if (r.results?.length) {
      autoTable(doc, {
        startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 31 }, theme: 'plain', head: [['Analyse', 'Résultat', 'Unité', 'Normes', 'Remarque'].map((label) => say(label))],
        body: r.results.map((a) => [a.name || a.code, a.value ?? comma(a.numeric_value ?? ''), a.unit, a.reference_range || (a.reference_low != null && a.reference_high != null ? `${comma(a.reference_low)} - ${comma(a.reference_high)}` : a.reference_high != null ? `< ${comma(a.reference_high)}` : a.reference_low != null ? `> ${comma(a.reference_low)}` : ''), joined(a.flag && a.flag !== 'normal' && say('hors normes'), a.comment)].map(westernText)),
        styles: { font: 'helvetica', fontSize: 9, textColor: INK, cellPadding: { top: 1.2, bottom: 1.2, left: 2, right: 3 }, lineColor: LINE, lineWidth: { bottom: 0.2 } }, headStyles: { fontStyle: 'bold', textColor: TONE.ink, fillColor: TONE.pale },
      });
      y = doc.lastAutoTable.finalY + 2;
    }
    if (r.notes) write([say('Remarque'), r.notes].join(COLON), { size: 9, color: GREY });
    y += 3;
  });

  table('Ordonnances', ['Date', 'Description'], [...kept(records.Prescription), ...kept(records.EPrescription).filter((r) => r.statut !== 'brouillon')].sort(recent('date_prescription'))
    .map((r) => [day(r.date_prescription), (r.medicaments || []).map((m) => joined(m.nom_produit || m.nom, m.posologie, (m.duree_traitement && say(`pendant ${m.duree_traitement}`)) || (m.duree_jours && say(`pendant ${m.duree_jours} jours`)))).join('\n')]));
  table('Documents', ['Date', 'Titre', 'Remarque'], kept(records.PatientDocument).sort(recent('document_date')).map((r) => [day(r.document_date || r.created_date), r.title || r.file_name, joined(r.isSecret && say('confidentiel'), r.description)]));
  if (notes.length) {
    title('Rapports');
    [...notes].sort(recent('date')).forEach((note) => { room(14); write(joined(day(note.date), note.title), { style: 'bold', gap: 0.4 }); write(note.text, { gap: 2.5 }); });
  }
  const others = [['Volontés de soins', patient.care_wishes], ['Notes importantes', patient.notes_importantes], ['Antécédents notés sur la fiche', patient.antecedents_medicaux]].filter(([, value]) => value);
  if (others.length) { title('Remarques'); fields(others); }

  // En dernier, sous un titre que l'import passe : les légendes sont déjà dans l'examen de chaque consultation.
  const drawn = visits.flatMap((r) => (r.dessins || []).map((drawing) => ({ drawing, date: r.date_consultation })));
  drawn.forEach(({ drawing, date }, i) => {
    const { width: wide, height: tall } = sizeIn(drawing, 90, 95);
    doc.setFont('helvetica', 'normal').setFontSize(10);
    const words = marksOf(drawing).filter(({ texte }) => texte.trim()).flatMap(({ number, texte }) => doc.splitTextToSize(westernText(`${number}. ${texte}`), width - wide - 6));
    const height = Math.max(tall, words.length * 5);
    if (!i) { room(height + 24); title('Dessins'); }
    room(height + 10);
    write(joined(day(date), say(modelOf(drawing.modele).label)), { style: 'bold', gap: 1 });
    drawOnPaper(doc, drawing, MARGIN, y - 2, 90, 95);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...INK);
    words.forEach((line, at) => doc.text(line, MARGIN + wide + 6, y + 2 + at * 5));
    y += height + 5;
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GREY);
    doc.text(westernText(joined(name, patient.birthDate && say(`né(e) le ${day(patient.birthDate)}`))), MARGIN, 289);
    doc.text(say(`Page ${page} sur ${pages}`), MARGIN + width, 289, { align: 'right' });
  }
  doc.setProperties({ title: 'Dossier médical', creator: 'FluxMed' });
  return doc;
}
