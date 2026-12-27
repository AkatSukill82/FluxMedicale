import { format, isValid, parseISO } from 'date-fns';

const day = (value) => { const date = parseISO(value || ''); return isValid(date) ? format(date, 'dd/MM/yyyy') : ''; };

/** Demande Chapitre IV à signer et à remettre au médecin-conseil. Tout vient de la demande enregistrée. */
export async function chapterIVPdf({ request, patientName, birthDate, doctor }) {
  const { createPaper, letterhead, plain, say, TONES } = await import('@/lib/paper');
  const paper = createPaper({
    tone: TONES.ordonnance, title: say('Demande de remboursement, Chapitre IV'), subtitle: say('À l’attention du médecin-conseil de la mutuelle'), from: letterhead(doctor),
    who: [[say('Patient'), plain(patientName)], [say('Né(e) le'), day(birthDate)], [say('NISS'), plain(request.patient_niss)]].filter(([, value]) => value),
    footer: say('Quand le paragraphe demande un formulaire de l’INAMI (annexe), joignez-le à cette demande.'),
  });
  paper.facts([
    [say('Médicament'), plain(request.medication_name)], [say('Code CNK'), plain(request.medication_cnk)], [say('Paragraphe'), plain(request.paragraph)],
    [say('Mutuelle'), plain(request.oa_name)],
  ].filter(([, value]) => value));
  paper.note(say('Situation visée'), request.diagnosis_description);
  paper.note(say('Le médecin atteste'), String(request.justification || '').replaceAll('✓', '-'));
  if (request.attachments?.length) paper.note(say('Pièces jointes'), request.attachments.map(({ name }) => name).join('\n'));
  paper.signature({ name: doctor?.full_name, note: say(`Fait le ${format(new Date(), 'dd/MM/yyyy')}.`) });
  return paper.finish();
}

/** À appeler pendant le clic : plus tard, le navigateur bloquerait la nouvelle page. */
export function openPrintTab() {
  const tab = window.open('', '_blank');
  return {
    close: () => tab?.close(),
    /** @returns {boolean} faux : la page est bloquée, le PDF a été téléchargé */
    show(doc, name) {
      if (!tab) { doc.save(name); return false; }
      doc.autoPrint();
      const url = URL.createObjectURL(doc.output('blob'));
      tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
      return true;
    },
  };
}
