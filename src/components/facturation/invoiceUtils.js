/**
 * Règles communes à la facturation.
 *
 * Tous les montants des entités Invoice, InvoiceLine, InvoiceBatch et Payment
 * sont en CENTIMES (entiers). L'utilisateur saisit et lit des euros ; la
 * conversion se fait uniquement ici, à la saisie et à l'affichage.
 */
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { PERMISSIONS, usePermissions } from '@/components/auth/RBACGuard';
import { isSimulated } from '@/lib/integrationStatus';
import { getCollected } from './invoiceRules';
import { loadSpecialistRates } from './specialistRates';
import { insuranceAfterEdit } from './tarifs';

export * from './invoiceRules';

/** Statuts liés à la transmission : ils pilotent la file d'envoi. */
const TRANSMISSION_STATUSES = ['PENDING', 'NOT_SENT', 'ERROR', 'ERROR_CORRECTED', 'REJECTED'];
const ELECTRONIC_TYPES = ['EFACT', 'EATTEST'];

const TYPE_LABELS = { EFACT: 'eFact', EATTEST: 'eAttest', PAPER: 'Papier', STANDARD: 'Facture' };
const STATUS_LABELS = {
  DRAFT: 'Brouillon',
  PENDING: 'À transmettre',
  NOT_SENT: 'Non transmise',
  ERROR: 'En erreur',
  ERROR_CORRECTED: 'Erreur corrigée',
  PARTIAL: 'Partielle',
  SENT: 'Transmise',
  ACCEPTED: 'Acceptée',
  REJECTED: 'Refusée',
  PAID: 'Payée',
  CANCELLED: 'Annulée',
  CREDIT_NOTE: 'Note de crédit',
};

export const invoiceTypeLabel = (type) => TYPE_LABELS[type] || type || '-';
export const invoiceStatusLabel = (status) => STATUS_LABELS[status] || status || '-';

/**
 * Type proposé d'office. Tant que MyCareNet n'est pas relié, pas de tiers payant :
 * la part de la mutuelle ne serait réclamée par personne.
 */
export const defaultInvoiceType = (tiersPayant = true) => (
  tiersPayant && !isSimulated('myCareNet') ? 'EFACT' : 'EATTEST'
);

// --- Montants ---------------------------------------------------------------

export { formatCents } from '@/lib/money';

/** « 25,50 » ou « 25.50 » (euros) → 2550 (centimes). Renvoie 0 si illisible. */
export const eurosToCents = (value) => {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/** Centimes → valeur de champ de saisie en euros (« 25.50 »). */
export const centsToInput = (cents) => ((Number(cents) || 0) / 100).toFixed(2);

/** Le patient a-t-il réglé sa part ? Une facture gratuite n'a rien à prouver. */
export const isPatientPaid = (invoice) => {
  const share = invoice?.patient_contribution ?? invoice?.total_amount ?? 0;
  return share > 0 && getCollected(invoice) >= share;
};

/** Attestation électronique qui attend son envoi à la mutuelle. */
export const isAwaitingTransmission = (invoice) =>
  invoice?.status === 'PENDING' && ELECTRONIC_TYPES.includes(invoice.type);

/**
 * Répartit un nouveau total entre mutuelle et patient en conservant la
 * proportion existante, sauf si les tarifs officiels donnent la part exacte de la mutuelle.
 * La part patient est obtenue par différence pour que la somme des deux parts soit toujours
 * exactement le total.
 */
export const splitShares = (invoice, newTotal, officialInsurance = null) => {
  if (officialInsurance !== null) {
    return { insurance_contribution: officialInsurance, patient_contribution: newTotal - officialInsurance };
  }
  const total = invoice?.total_amount || 0;
  const insurance = invoice?.insurance_contribution || 0;
  const ratio = total > 0 ? Math.min(1, Math.max(0, insurance / total)) : 0;
  const insurance_contribution = Math.round(newTotal * ratio);
  return { insurance_contribution, patient_contribution: newTotal - insurance_contribution };
};

// --- Statuts ----------------------------------------------------------------

/**
 * Statut après encaissement. Un paiement, même complet, sur une attestation
 * encore à envoyer (ou en erreur) ne doit pas la faire sortir de la file
 * d'envoi : le solde se lit dans amount_paid / amount_due.
 */
export const statusAfterPayment = (invoice, balance) => {
  const awaitingTransmission = ELECTRONIC_TYPES.includes(invoice?.type)
    && TRANSMISSION_STATUSES.includes(invoice?.status);
  if (awaitingTransmission) return invoice.status;
  return balance <= 0 ? 'PAID' : 'PARTIAL';
};

// --- Numéros ----------------------------------------------------------------

/** Suffixe unique : horodatage à la milliseconde + aléa cryptographique. */
const uniqueSuffix = () => {
  const random = crypto.getRandomValues(new Uint16Array(1))[0].toString(36).padStart(4, '0');
  return `${Date.now().toString(36)}${random}`.toUpperCase();
};

/** Numéro unique, sans être séquentiel : le client ne peut pas garantir une suite. */
export const generateInvoiceNumber = (prefix = 'FAC') =>
  `${prefix}-${format(new Date(), 'yyyyMMdd')}-${uniqueSuffix()}`;

// --- Lignes -----------------------------------------------------------------

/**
 * Lignes d'une facture, en centimes, quelle que soit leur origine.
 *
 * - Les anciennes InvoiceLine de la facturation rapide ont été écrites en
 *   euros : on le détecte en comparant leur somme au total de la facture.
 * - Les lignes sans code INAMI n'existent que dans invoice.invoice_lines.
 */
export const resolveInvoiceLines = (entityLines, invoice) => {
  const embedded = invoice?.invoice_lines || [];
  const rows = entityLines || [];
  if (embedded.length > rows.length) {
    const remaining = [...rows];
    return embedded.map((line) => {
      // Chaque InvoiceLine n'est associée qu'une fois, même si un code est répété.
      const index = remaining.findIndex((r) => r.nomenclature_code && r.nomenclature_code === line.nomenclature_code);
      const [match] = index >= 0 ? remaining.splice(index, 1) : [];
      return {
        id: match?.id || null,
        nomenclature_code: line.nomenclature_code || '',
        nomenclature_label: line.description || '',
        quantity: line.quantity || 1,
        unit_price: line.unit_price || 0,
        amount: line.amount || 0,
        date_prestation: match?.date_prestation || invoice.invoice_date,
      };
    });
  }

  const total = invoice?.total_amount || 0;
  const sum = rows.reduce((acc, l) => acc + (l.amount || 0), 0);
  const inEuros = sum > 0 && Math.abs(sum * 100 - total) < Math.abs(sum - total);
  const factor = inEuros ? 100 : 1;
  return rows.map((line) => ({
    id: line.id,
    nomenclature_code: line.nomenclature_code || '',
    nomenclature_label: line.nomenclature_label || '',
    quantity: line.quantity || 1,
    unit_price: Math.round((line.unit_price || 0) * factor),
    amount: Math.round((line.amount || 0) * factor),
    date_prestation: line.date_prestation || invoice?.invoice_date,
  }));
};

/** Représentation embarquée dans Invoice.invoice_lines. */
export const toEmbeddedLines = (lines) =>
  lines.map((line, index) => ({
    id: `line-${index}`,
    description: line.nomenclature_label || '',
    nomenclature_code: line.nomenclature_code || '',
    quantity: line.quantity,
    unit_price: line.unit_price,
    amount: line.amount,
    vat_rate: 0,
  }));

/** Crée les InvoiceLine ; le code INAMI y est obligatoire. */
export const createInvoiceLines = async (invoice, lines, date) => {
  for (const line of lines.filter((l) => l.nomenclature_code)) {
    await base44.entities.InvoiceLine.create({
      invoice_id: invoice.id,
      // Au nom du même médecin que la facture : un assistant atteste pour son maître de stage.
      ...(invoice.medecin_id && { medecin_id: invoice.medecin_id }),
      nomenclature_code: line.nomenclature_code,
      nomenclature_label: line.nomenclature_label || '',
      quantity: line.quantity,
      unit_price: line.unit_price,
      amount: line.amount,
      date_prestation: line.date_prestation || date,
    });
  }
};

/**
 * Enregistre les lignes modifiées puis la facture. Les suppressions viennent en
 * dernier : une erreur en cours de route ne fait donc jamais perdre de ligne.
 */
export const saveInvoiceWithLines = async ({ invoice, lines, previousLines = [], changes = {} }) => {
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  // Sans les tarifs des spécialistes, leur part reste simplement au prorata.
  if (invoice.insurance_contribution > 0) await loadSpecialistRates().catch(() => {});
  const officialInsurance = invoice.insurance_contribution > 0
    ? insuranceAfterEdit(
      resolveInvoiceLines(previousLines, invoice), lines, invoice.insurance_contribution,
      previousLines[0]?.date_prestation || invoice.invoice_date,
    )
    : null;

  for (const line of lines) {
    if (!line.nomenclature_code) continue;
    const payload = {
      nomenclature_code: line.nomenclature_code,
      nomenclature_label: line.nomenclature_label || '',
      quantity: line.quantity,
      unit_price: line.unit_price,
      amount: line.amount,
      date_prestation: line.date_prestation || invoice.invoice_date,
    };
    if (line.id) {
      await base44.entities.InvoiceLine.update(line.id, payload);
    } else {
      const created = await base44.entities.InvoiceLine.create({ invoice_id: invoice.id, ...(invoice.medecin_id && { medecin_id: invoice.medecin_id }), ...payload });
      // Mémorisé sur le brouillon : une nouvelle tentative ne recrée pas la ligne.
      line.id = created.id;
    }
  }

  const amountPaid = changes.amount_paid ?? invoice.amount_paid ?? 0;
  const updated = await base44.entities.Invoice.update(invoice.id, {
    ...changes,
    ...splitShares(invoice, total, officialInsurance),
    invoice_lines: toEmbeddedLines(lines),
    subtotal: total,
    total_amount: total,
    amount_due: Math.max(0, total - amountPaid),
  });

  const kept = new Set(lines.filter((l) => l.nomenclature_code).map((l) => l.id));
  for (const line of previousLines) {
    if (line.id && !kept.has(line.id)) await base44.entities.InvoiceLine.delete(line.id);
  }
  return updated;
};

/** Le serveur n'a pas pu vérifier ces codes : absents de la liste officielle, ou année pas encore publiée. */
export const warnUnverified = (codes) => toast.warning(`Prix non vérifié : ${codes.length > 1 ? 'codes' : 'code'} ${codes.join(', ')}`, {
  description: 'Absent des tarifs officiels connus de FluxMed à cette date. Vérifiez le prix.', duration: 12000,
});

// --- Cache et droits --------------------------------------------------------

/** Toutes les requêtes qui lisent des factures ou des paiements. */
const BILLING_KEYS = [
  'facturation_data', 'invoices', 'patientInvoices', 'dashboard_invoices', 'invoiceLines',
  'invoice_batches', 'invoices-export', 'payments', 'payments-export', 'paymentTracking',
  'revenueOverview', 'overdueInvoices', 'unpaidInvoices', 'mycarenet_tracking_invoices',
];

export const invalidateBilling = (queryClient) =>
  Promise.all(BILLING_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));

/** Droits de facturation de l'utilisateur connecté (aucun tant qu'il est inconnu). */
export const useBillingAccess = () => {
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const { hasPermission } = usePermissions(user);
  return {
    user,
    canCreate: hasPermission(PERMISSIONS.CREATE_INVOICES),
    canEdit: hasPermission(PERMISSIONS.EDIT_INVOICES),
    canSend: hasPermission(PERMISSIONS.SEND_INVOICES),
    canExport: hasPermission(PERMISSIONS.EXPORT_DATA),
  };
};
