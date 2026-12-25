/**
 * Le dossier d'un patient en PDF : une page de garde, puis une rubrique par sujet.
 *
 * Les titres et les colonnes sont ceux que `parse/pdfRecord.js` reconnaît : un médecin qui reçoit ce PDF
 * dans FluxMed en retrouve l'historique, en français comme en néerlandais (un essai le vérifie).
 */
const MARGIN = 15;
const INK = [36, 32, 56];
const GREY = [105, 99, 122];

/** Les polices d'un PDF simple ne connaissent que l'alphabet occidental : le reste est écrit autrement, jamais perdu en carrés. */
const REPLACED = { 'μ': 'µ', '≥': '>=', '≤': '<=', '→': '->', '⁶': '6', '⁹': '9', '−': '-', '\u202f': ' ', '\u00a0': ' ', '\u2011': '-', '₂': '2', '✓': 'oui', '\t': '  ' };
export const westernText = (value) => String(value ?? '').replace(/[^\n\x20-\x7E\u00A1-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]/gu, (char) => {
  if (char in REPLACED) return REPLACED[char];
  const bare = char.normalize('NFD').replace(/\p{M}/gu, '');
  return /^[\x20-\x7E]+$/.test(bare) ? bare : /\p{M}|\p{C}/u.test(char) ? '' : '?';
});

const day = (value) => (/^\d{4}-\d\d-\d\d$/.test(value || '') ? value.split('-').reverse().join('/') : value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const clock = (value) => new Date(value).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
const recent = (field) => (a, b) => String(b[field] || '').localeCompare(String(a[field] || ''));
const joined = (...parts) => parts.flat().filter((part) => part || part === 0).join(', ');
const comma = (number) => String(number).replace('.', ',');
const kept = (list) => (list || []).filter((record) => !record.deleted_at);

/**
 * @param {object} data  résultat de `prepareRecord`
 * @param {{ jsPDF: Function, autoTable: Function, say?: (text: string) => string }} lib  `say` traduit un libellé ;
 *   ce que le médecin a écrit reste tel quel
 * @returns document jsPDF
 */
export function dossierPdf({ patient, name, niss, records, medications, notes, allergies, doctor, now = new Date() }, { jsPDF, autoTable, say = (text) => text }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth() - 2 * MARGIN;
  const bottom = doc.internal.pageSize.getHeight() - 18;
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
  const title = (text) => { y += 5; room(18); write(say(text), { size: 13, style: 'bold', gap: 1.5 }); };
  const table = (heading, head, rows) => {
    if (!rows.length) return;
    title(heading);
    // Une colonne vide partout n'est pas dessinée.
    const used = head.map((_, i) => rows.some((row) => row[i]));
    const only = (cells) => cells.filter((_, i) => used[i]).map((value) => westernText(value));
    const names = only(head.map((label) => say(label)));
    autoTable(doc, {
      startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 20 }, head: [names], body: rows.map(only), theme: 'plain', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 9.5, textColor: INK, cellPadding: { top: 1.4, bottom: 1.4, left: 0, right: 4 }, lineColor: [226, 222, 233], lineWidth: { bottom: 0.2 }, valign: 'top' },
      headStyles: { fontStyle: 'normal', textColor: GREY, fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 3;
  };
  const fields = (rows) => rows.filter(([, value]) => value).forEach(([label, value]) => write([say(label), value].join(' : '), { gap: 0.4 }));

  write(say(`Dossier de ${name}`), { size: 20, style: 'bold', gap: 2 });
  const address = patient.address?.[0];
  fields([
    ['Nom et prénom', name],
    ['Date de naissance', day(patient.birthDate)],
    ['Sexe', say({ male: 'masculin', female: 'féminin' }[patient.gender] || '')],
    ['Numéro national', niss],
    ['Adresse', address && joined((address.line || []).join(' '), [address.postalCode, address.city].filter(Boolean).join(' '))],
    ['Téléphone et e-mail', joined((patient.telecom || []).map((contact) => contact?.value))],
    ['Mutuelle', joined(patient.mutuelle, patient.numero_mutuelle)],
    ['Médecin traitant', patient.attending_physician],
    ['Groupe sanguin', patient.groupe_sanguin],
  ]);
  y += 2;
  write(say(`Exporté de FluxMed le ${day(now.toISOString())} par ${joined(doctor.full_name, doctor.numero_inami && `INAMI ${doctor.numero_inami}`)}. Document confidentiel, couvert par le secret médical.`), { size: 9, color: GREY });

  title('Allergies');
  if (allergies.length) allergies.forEach(({ label, reaction, begin }) => write(joined(label + (reaction ? ` (${reaction})` : ''), begin && say(`depuis le ${day(begin)}`)), { style: 'bold', gap: 0.6 }));
  else write(/^\s*aucune\b/i.test(patient.allergies || '') ? patient.allergies : say('Non renseignées dans le dossier'));

  const history = kept(records.MedicalHistory).filter((r) => r.type !== 'allergie');
  const historyRows = (list) => list.sort(recent('date_onset')).map((r) => [day(r.date_onset), joined(r.title, r.icd10_code && `(${r.icd10_code})`).replace(', (', ' ('), joined(r.description, r.date_end && say(`terminé le ${day(r.date_end)}`), r.hospital, r.notes)]);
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
    r.systolic_bp && r.diastolic_bp && say(`tension ${r.systolic_bp}/${r.diastolic_bp} mmHg`), r.heart_rate && say(`pouls ${r.heart_rate}`), r.weight && say(`poids ${r.weight} kg`), r.height && say(`taille ${r.height} cm`),
    r.temperature && say(`température ${r.temperature}`), r.oxygen_saturation && say(`saturation ${r.oxygen_saturation} %`), r.glycemia && say(`glycémie ${r.glycemia} mg/dL`),
    (r.own_values || []).map((own) => `${own.name} ${own.text || [own.value, own.unit].filter((v) => v !== undefined && v !== '').join(' ')}`),
  );
  const vitals = kept(records.VitalSigns).filter((r) => r.measured_at);
  if (visits.length) {
    title('Consultations');
    visits.forEach((r) => {
      room(16);
      write(`${day(r.date_consultation)} ${clock(r.date_consultation)} ${r.motif || ''}`, { style: 'bold', gap: 0.4 });
      fields([
        ['Médecin', r.author], ['Anamnèse', r.anamnese], ['Examen', joined(r.examen_clinique, vitals.filter((v) => v.consultation_id === r.id).map(measured))], ['Diagnostic', r.diagnostic], ['Traitement', r.prescriptions],
      ]);
      y += 2.5;
    });
  }
  table('Paramètres', ['Date', 'Description'], vitals.filter((r) => !seen.has(r.consultation_id)).sort(recent('measured_at')).map((r) => [day(r.measured_at), measured(r)]).filter(([, text]) => text));

  kept(records.LabResult).filter((r) => r.status !== 'archived').sort(recent('sample_date')).forEach((r, i) => {
    if (!i) title('Laboratoire');
    room(20);
    write(`${day(r.sample_date || r.result_date)} ${joined(r.laboratory_name, r.laboratory_code && `INAMI ${r.laboratory_code}`, r.order_number && say(`demande ${r.order_number}`))}`, { style: 'bold', gap: 1 });
    if (r.results?.length) {
      autoTable(doc, {
        startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 20 }, theme: 'plain', head: [['Analyse', 'Résultat', 'Unité', 'Normes', 'Remarque'].map((label) => say(label))],
        body: r.results.map((a) => [a.name || a.code, a.value ?? comma(a.numeric_value ?? ''), a.unit, a.reference_range || (a.reference_low != null && a.reference_high != null ? `${comma(a.reference_low)} - ${comma(a.reference_high)}` : a.reference_high != null ? `< ${comma(a.reference_high)}` : a.reference_low != null ? `> ${comma(a.reference_low)}` : ''), joined(a.flag && a.flag !== 'normal' && say('hors normes'), a.comment)].map(westernText)),
        styles: { font: 'helvetica', fontSize: 9, textColor: INK, cellPadding: { top: 1, bottom: 1, left: 0, right: 4 } }, headStyles: { fontStyle: 'normal', textColor: GREY },
      });
      y = doc.lastAutoTable.finalY + 2;
    }
    if (r.notes) write([say('Remarque'), r.notes].join(' : '), { size: 9, color: GREY });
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
