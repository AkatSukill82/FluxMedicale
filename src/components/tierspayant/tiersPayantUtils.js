/**
 * Règles communes au tiers payant.
 *
 * Attention : contrairement à Invoice, les montants de TiersPayantFacture et
 * TiersPayantLot sont en EUROS. Ils sont arrondis au centime à chaque calcul.
 */
import { differenceInCalendarDays, format, parseISO, isValid } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { downloadBillingPdf, pdfAmount } from '@/components/facturation/billingPdf';
import { formatCents, formatDateSafe } from '@/components/facturation/invoiceUtils';

export const OVERDUE_DAYS = 60;

export const STATUT_LABELS = {
  brouillon: 'Brouillon',
  envoyee: 'Envoyée',
  acceptee: 'Acceptée',
  payee: 'Payée',
  partielle: 'Paiement partiel',
  refusee: 'Refusée',
  contestee: 'Contestée',
};

export const toCents = (euros) => Math.round((Number(euros) || 0) * 100);
export const round2 = (euros) => toCents(euros) / 100;
export const formatEuros = (euros) => formatCents(toCents(euros));

/** « 12,50 » ou « 12.50 » → 12.5 ; null si ce n'est pas un nombre. */
export const parseEuros = (value) => {
  const n = parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? round2(n) : null;
};

export const todayStr = () => format(new Date(), 'yyyy-MM-dd');

export const getExpected = (facture) => round2(facture?.montant_a_recevoir_mutuelle);
export const getReceived = (facture) => round2(facture?.montant_paye);
/** Reste attendu de la mutuelle, jamais négatif. */
export const getRemaining = (facture) =>
  Math.max(0, toCents(getExpected(facture)) - toCents(getReceived(facture))) / 100;

/** Factures dont la mutuelle doit encore quelque chose. */
export const isAwaitingPayment = (facture) =>
  ['envoyee', 'acceptee', 'partielle'].includes(facture?.statut);

/** Jours écoulés depuis l'envoi (ou, à défaut, la facturation). */
export const getWaitingDays = (facture) => {
  const reference = facture?.date_envoi || facture?.date_facturation;
  const date = reference ? parseISO(String(reference)) : null;
  return date && isValid(date) ? differenceInCalendarDays(new Date(), date) : null;
};

export const isLate = (facture) =>
  isAwaitingPayment(facture) && (getWaitingDays(facture) ?? 0) >= OVERDUE_DAYS;

const appendNote = (notes, line) => `${notes || ''}\n[${format(new Date(), 'dd/MM/yyyy')}] ${line}`.trim();

/** Relit la facture : une autre saisie a pu la modifier depuis l'affichage. */
const readFacture = async (id) => {
  const [facture] = await base44.entities.TiersPayantFacture.filter({ id });
  if (!facture) throw new Error('Cette facture n\'existe plus.');
  return facture;
};

export const addNote = async (id, line) => {
  const facture = await readFacture(id);
  return base44.entities.TiersPayantFacture.update(id, { notes: appendNote(facture.notes, line) });
};

/**
 * Enregistre un versement de la mutuelle. Il s'ajoute aux précédents : le
 * second versement d'une facture partielle ne remplace pas le premier.
 */
export const recordPayment = async (id, { amount, date, reference, note }) => {
  const facture = await readFacture(id);
  if (!isAwaitingPayment(facture)) throw new Error('Cette facture n\'attend plus de paiement.');

  const received = (toCents(getReceived(facture)) + toCents(amount)) / 100;
  const gap = (toCents(received) - toCents(getExpected(facture))) / 100;
  const statut = gap >= 0 ? 'payee' : 'partielle';
  const line = [
    `Paiement mutuelle : ${formatEuros(amount)}`,
    reference && `Réf. ${reference}`,
    gap !== 0 && `Écart ${gap > 0 ? '+' : ''}${formatEuros(gap)}`,
    note?.trim(),
  ].filter(Boolean).join(' — ');

  await base44.entities.TiersPayantFacture.update(id, {
    statut,
    date_paiement: date,
    date_reponse_mutuelle: todayStr(),
    montant_paye: received,
    ecart_paiement: gap,
    ...(reference ? { reference_paiement: reference } : {}),
    notes: appendNote(facture.notes, line),
  });
  return { statut, received, gap };
};

export const recordRefusal = async (id, motif) => {
  const facture = await readFacture(id);
  return base44.entities.TiersPayantFacture.update(id, {
    statut: 'refusee',
    motif_refus: motif,
    date_reponse_mutuelle: todayStr(),
    notes: appendNote(facture.notes, `Refus de la mutuelle : ${motif}`),
  });
};

export const downloadFacturePdf = (facture) =>
  downloadBillingPdf({
    filename: `tiers-payant_${facture.numero_facture || facture.id}`,
    patientIds: [facture.patient_id],
    title: `Facture tiers payant ${facture.numero_facture || ''}`.trim(),
    info: [
      ['Patient', facture.patient_name],
      ['NISS', facture.patient_niss],
      ['Mutuelle', [facture.mutuelle_code, facture.mutuelle_nom].filter(Boolean).join(' - ')],
      ['N° affiliation', facture.numero_affiliation],
      ['Date des soins', formatDateSafe(facture.date_soins)],
      ['Statut', STATUT_LABELS[facture.statut] || facture.statut],
    ],
    head: ['Code', 'Libellé', 'Honoraire', 'Remb. INAMI', 'Ticket mod.'],
    body: (facture.prestations || []).map((p) => [
      p.code_nomenclature || '-',
      p.libelle || '-',
      pdfAmount(p.honoraire),
      pdfAmount(p.remboursement_inami),
      pdfAmount(p.ticket_moderateur),
    ]),
    right: [2, 3, 4],
    totals: [
      ['Total honoraires', pdfAmount(facture.montant_total_honoraires)],
      ['Part patient', pdfAmount(facture.montant_patient)],
      ['À recevoir de la mutuelle', pdfAmount(facture.montant_a_recevoir_mutuelle)],
    ],
  });

export const downloadLotPdf = (lot, factures) =>
  downloadBillingPdf({
    filename: `lot_${lot.numero_lot || lot.id}`,
    patientIds: factures.map((f) => f.patient_id),
    title: `Lot tiers payant ${lot.numero_lot || ''}`.trim(),
    info: [
      ['Mutuelle', [lot.mutuelle_code, lot.mutuelle_nom].filter(Boolean).join(' - ')],
      ['Date de création', formatDateSafe(lot.date_creation)],
      ['Période', `${formatDateSafe(lot.periode_debut)} - ${formatDateSafe(lot.periode_fin)}`],
    ],
    head: ['N° facture', 'Patient', 'Date des soins', 'À recevoir'],
    body: factures.map((f) => [
      f.numero_facture || '-',
      f.patient_name || '-',
      formatDateSafe(f.date_soins),
      pdfAmount(f.montant_a_recevoir_mutuelle),
    ]),
    right: [3],
    totals: [['Total', pdfAmount(lot.montant_total)]],
  });
