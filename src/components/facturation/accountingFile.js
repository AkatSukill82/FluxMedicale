/**
 * Le fichier du comptable : calculs et feuilles Excel, sans réseau ni écran.
 *
 * Montants en centimes. L'argent reçu vient des paiements enregistrés (Payment). Quand la facture
 * dit autre chose, c'est elle qui compte, comme à l'écran, et l'écart devient une ligne visible :
 * les totaux des feuilles concordent donc toujours entre eux.
 *
 * Ni prestation, ni note, ni référence libre, ni numéro national n'entre dans ce module.
 */
import { differenceInCalendarDays, eachMonthOfInterval, endOfMonth, endOfQuarter, endOfYear, format, isValid, parseISO, startOfMonth, startOfQuarter, startOfYear, subMonths, subQuarters, subYears } from 'date-fns';
import { dateLocale } from '../../i18n/dateLocale.js';
import { tableSheet } from '../../lib/xlsx.js';
import { getBalance, getCollected, getDueDate, getInvoiceLabel, getPatientDue, isBillable } from './invoiceRules.js';

const toDay = (date) => format(date, 'yyyy-MM-dd');
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

/** Jour d'une date du serveur. Une heure complète est ramenée à l'heure d'ici. */
const dayOf = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = parseISO(String(value));
  return isValid(date) ? toDay(date) : '';
};

export const PERIODS = [
  { id: 'lastMonth', label: 'Mois dernier', range: (now) => [startOfMonth(subMonths(now, 1)), endOfMonth(subMonths(now, 1))] },
  { id: 'thisMonth', label: 'Mois en cours', range: (now) => [startOfMonth(now), endOfMonth(now)] },
  { id: 'lastQuarter', label: 'Trimestre dernier', range: (now) => [startOfQuarter(subQuarters(now, 1)), endOfQuarter(subQuarters(now, 1))] },
  { id: 'lastYear', label: 'Année dernière', range: (now) => [startOfYear(subYears(now, 1)), endOfYear(subYears(now, 1))] },
  { id: 'thisYear', label: 'Année en cours', range: (now) => [startOfYear(now), endOfYear(now)] },
];

/** @returns {{ start: string, end: string }} premier et dernier jour, « aaaa-mm-jj » */
export const periodDays = (id, now = new Date()) => {
  const [start, end] = PERIODS.find((period) => period.id === id).range(now).map(toDay);
  return { start, end };
};

// --- Médecins ---------------------------------------------------------------

/**
 * Médecin d'une facture : son adresse e-mail. D'anciennes factures portent le numéro INAMI.
 *
 * @param {{ email?: string, numero_inami?: string }[]} users
 */
export const doctorFinder = (users) => {
  const digits = (value) => String(value || '').replace(/\D/g, '');
  const byInami = new Map(users.filter((user) => digits(user.numero_inami)).map((user) => [digits(user.numero_inami), user.email?.toLowerCase()]));
  return (invoice) => {
    const provider = String(invoice?.provider_id || '').trim().toLowerCase();
    return byInami.get(digits(provider)) || provider;
  };
};

// --- Argent reçu ------------------------------------------------------------

/** Colonnes du livre des recettes. */
export const CHANNELS = [
  { id: 'cash', label: 'Espèces' }, { id: 'card', label: 'Carte' }, { id: 'transfer', label: 'Virement' }, { id: 'other', label: 'Autres' },
];
const MODES = {
  CASH: ['Espèces', 'cash'],
  CARD: ['Carte', 'card'],
  BANK: ['Virement', 'transfer'],
  BANK_TRANSFER: ['Virement', 'transfer'],
  PAYCONIQ: ['Virement', 'transfer'],
  DOMICILIATION: ['Domiciliation', 'transfer'],
  INSURANCE: ['Virement de la mutuelle', 'transfer'],
  CHECK: ['Chèque', 'other'],
  CREDIT_NOTE: ['Note de crédit', 'other'],
};
const modeOf = (method) => MODES[method] || ['Non précisé', 'other'];

export const REMARKS = {
  noted: 'Noté reçu sur la facture',
  undated: 'À vérifier : date inconnue, celle de la facture est utilisée',
  mismatch: 'À vérifier : la facture indique un autre montant reçu',
  refund: 'Remboursement',
  cancelled: 'Facture annulée',
  unlinked: 'À vérifier : sans facture',
};

/** Tout l'argent reçu pour une facture, quelle que soit la date. La somme est le montant reçu de la facture. */
const movementsOf = (invoice, payments) => {
  const line = (day, amount, method, remark) => ({ day, amount, mode: modeOf(method)[0], channel: modeOf(method)[1], remark });
  const lines = payments.filter((payment) => payment.amount).map((payment) => {
    const isRefund = payment.payment_type === 'REFUND';
    return line(dayOf(payment.payment_date) || dayOf(payment.created_date), isRefund ? -Math.abs(payment.amount) : payment.amount, payment.payment_method, isRefund ? REMARKS.refund : '');
  });
  if (!isBillable(invoice) && invoice.status !== 'CANCELLED') return lines;

  const recorded = sum(lines, 'amount');
  const beforeRefunds = sum(lines.filter(({ remark }) => remark !== REMARKS.refund), 'amount');
  const collected = getCollected(invoice);
  // Le remboursement n'est noté que dans les paiements : il compte.
  const gap = collected === beforeRefunds ? 0 : collected - recorded;
  if (gap < 0 && lines.length) {
    const last = lines.reduce((latest, item) => (item.day >= latest.day ? item : latest));
    lines.push({ ...last, amount: gap, remark: REMARKS.mismatch });
  } else if (gap) {
    const paidDay = dayOf(invoice.paid_at);
    lines.push(line(paidDay || dayOf(invoice.invoice_date), gap, invoice.payment_method, paidDay ? REMARKS.noted : REMARKS.undated));
  }
  return lines;
};

// --- Calculs ----------------------------------------------------------------

/** Part que la mutuelle paie elle-même au médecin : seulement en tiers payant. */
const insurerShare = (invoice) => {
  const total = invoice.total_amount || 0;
  if (invoice.type !== 'EFACT') return 0;
  const patient = invoice.patient_contribution ?? total - (invoice.insurance_contribution || 0);
  return total - Math.min(total, Math.max(0, patient));
};

const cents = (euros) => Math.round((Number(euros) || 0) * 100);

/**
 * Tout ce que contient le fichier pour une période.
 *
 * @param {object} options
 * @param {object[]} options.invoices     toutes les factures lisibles, sans tri
 * @param {object[]} options.payments     tous les paiements lisibles
 * @param {object[]} [options.thirdParty] factures suivies dans « Tiers payant » (montants en euros)
 * @param {{ start: string, end: string }} options.period
 * @param {string | null} [options.doctor]  adresse du médecin, ou `null` pour tous
 * @param {(invoice: object) => string} [options.doctorOf]
 * @param {Date} [options.now]
 */
export function buildAccounting({ invoices, payments, thirdParty = [], period, doctor = null, doctorOf = doctorFinder([]), now = new Date() }) {
  const { start, end } = period;
  const isInside = (day) => day >= start && day <= end;
  const isWanted = (address) => !doctor || address === doctor;

  const byId = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const paymentsOf = new Map();
  const unlinked = [];
  payments.forEach((payment) => {
    const invoice = byId.get(payment.invoice_id);
    if (!invoice) unlinked.push(payment);
    else paymentsOf.set(invoice.id, [...(paymentsOf.get(invoice.id) || []), payment]);
  });
  const credited = new Set(invoices.map((invoice) => invoice.credit_note_for).filter(Boolean));

  const wanted = invoices.filter((invoice) => isWanted(doctorOf(invoice)))
    .sort((a, b) => dayOf(a.invoice_date).localeCompare(dayOf(b.invoice_date)) || getInvoiceLabel(a).localeCompare(getInvoiceLabel(b)));

  const bills = [];
  const cancellations = [];
  const receipts = [];
  wanted.forEach((invoice) => {
    const day = dayOf(invoice.invoice_date);
    const isIncluded = isInside(day);
    const base = { invoice, day, number: getInvoiceLabel(invoice), doctor: doctorOf(invoice), patient: invoice.patient_id || invoice.id };
    const movements = movementsOf(invoice, paymentsOf.get(invoice.id) || []);
    const received = sum(movements, 'amount');
    const total = invoice.total_amount || 0;

    let origin = 'cancelled';
    if (isBillable(invoice)) {
      origin = isIncluded ? 'period' : 'other';
      if (isIncluded) {
        const due = total - received;
        // Un remboursement noté seulement dans les paiements s'ajoute à ce que doit le patient.
        const patientDue = getPatientDue(invoice) + due - getBalance(invoice);
        bills.push({
          ...base, total, vat: invoice.vat_amount || 0, insurer: insurerShare(invoice), patientShare: total - insurerShare(invoice),
          received, due, patientDue, insurerDue: due - patientDue,
          mode: [...new Set(movements.filter(({ amount }) => amount > 0).map(({ mode }) => mode))].join(', '),
          paidOn: due <= 0 && received ? movements.map((movement) => movement.day).sort().at(-1) : '',
          dueOn: getDueDate(invoice) ? toDay(getDueDate(invoice)) : '',
        });
      }
    } else if (invoice.status !== 'DRAFT' && isIncluded) {
      const isNote = invoice.status === 'CREDIT_NOTE';
      const original = byId.get(invoice.credit_note_for);
      cancellations.push({
        ...base, kind: isNote ? 'Note de crédit' : 'Facture annulée', amount: total, received,
        // Une facture annulée sans note de crédit ne compte pas : rien ne la compense.
        effect: isNote || credited.has(invoice.id) ? total : 0,
        original: original ? getInvoiceLabel(original) : '',
      });
    }
    if (invoice.status === 'DRAFT') origin = 'unlinked';
    movements.forEach((movement) => receipts.push({
      ...base, ...movement, invoiceDay: day, origin,
      remark: movement.remark || (origin === 'cancelled' ? REMARKS.cancelled : origin === 'unlinked' ? REMARKS.unlinked : ''),
    }));
  });

  unlinked.filter((payment) => payment.amount && isWanted(String(payment.created_by || payment.reconciled_by || '').toLowerCase()))
    .forEach((payment) => {
      const [movement] = movementsOf({ status: 'DRAFT' }, [payment]);
      receipts.push({
        ...movement, invoice: null, number: '', invoiceDay: '', doctor: '',
        patient: payment.patient_id || payment.id, origin: 'unlinked', remark: REMARKS.unlinked,
      });
    });

  const inside = receipts.filter(({ day }) => isInside(day)).sort((a, b) => a.day.localeCompare(b.day) || a.number.localeCompare(b.number));
  const split = (rows) => Object.fromEntries(CHANNELS.map(({ id }) => [id, sum(rows.filter(({ channel }) => channel === id), 'amount')]));
  const days = [...new Set(inside.map(({ day }) => day))].map((day) => {
    const rows = inside.filter((receipt) => receipt.day === day);
    return { day, ...split(rows), total: sum(rows, 'amount') };
  });

  const months = eachMonthOfInterval({ start: parseISO(start), end: parseISO(end) }).map((date) => {
    const key = format(date, 'yyyy-MM');
    const issued = bills.filter(({ day }) => day.startsWith(key));
    return { label: format(date, 'MMMM yyyy', { locale: dateLocale }), count: issued.length, billed: sum(issued, 'total'), received: sum(inside.filter(({ day }) => day.startsWith(key)), 'amount') };
  });

  const third = thirdParty.filter((record) => record.statut !== 'brouillon' && isWanted(String(record.medecin_email || record.created_by || '').toLowerCase()))
    .filter((record) => isInside(dayOf(record.date_facturation || record.date_soins)) || (record.montant_paye && isInside(dayOf(record.date_paiement))))
    .map((record) => {
      const careDay = dayOf(record.date_soins);
      const isRefused = record.statut === 'refusee';
      const expected = cents(record.montant_a_recevoir_mutuelle);
      const received = cents(record.montant_paye);
      const same = byId.get(record.invoice_id) || wanted.find((invoice) => isBillable(invoice) && invoice.patient_id === record.patient_id && dayOf(invoice.invoice_date) === careDay);
      return {
        day: dayOf(record.date_facturation) || careDay, number: record.numero_facture || record.id.slice(0, 8), patient: record.patient_id || record.id,
        name: record.patient_name, doctor: String(record.medecin_email || record.created_by || '').toLowerCase(),
        total: cents(record.montant_total_honoraires), insurer: expected, patientShare: cents(record.montant_patient),
        received, receivedOn: received ? dayOf(record.date_paiement) : '', due: isRefused ? 0 : Math.max(0, expected - received),
        remark: isRefused ? 'Refusée par la mutuelle' : '', same: same ? getInvoiceLabel(same) : '',
      };
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.number.localeCompare(b.number));

  const from = (rows, origin) => sum(rows.filter((receipt) => receipt.origin === origin), 'amount');
  const totals = {
    count: bills.length,
    billed: sum(bills, 'total'),
    cancelled: sum(cancellations, 'effect'),
    vat: sum(bills, 'vat'),
    insurer: sum(bills, 'insurer'),
    patient: sum(bills, 'patientShare'),
    received: sum(bills, 'received'),
    due: sum(bills, 'due'),
    cashedIn: sum(inside, 'amount'),
    channels: split(inside),
    fromPeriod: from(inside, 'period'),
    fromOther: from(inside, 'other'),
    fromCancelled: from(inside, 'cancelled'),
    fromUnlinked: from(inside, 'unlinked'),
    outside: from(receipts.filter(({ day }) => !isInside(day)), 'period'),
    toCheck: inside.filter(({ remark }) => remark.startsWith('À vérifier')).length,
  };
  return {
    period, now, bills, cancellations, receipts: inside, days, months, thirdParty: third, totals,
    doctors: [...new Set([...bills, ...cancellations, ...inside, ...third].map((row) => row.doctor).filter(Boolean))],
    isEmpty: !bills.length && !cancellations.length && !inside.length && !third.length,
  };
}

/** Patients présents dans le fichier, chacun une fois. */
export const accountingPatients = ({ bills, cancellations, receipts, thirdParty }) => [...new Set([bills, cancellations, receipts, thirdParty].flat().map(({ patient }) => patient))];

// --- Feuilles ---------------------------------------------------------------

const TYPE_LABELS = { EFACT: 'Tiers payant', EATTEST: 'Attestation', PAPER: 'Attestation papier', STANDARD: 'Facture' };
const statusOf = ({ due, received, total }) => {
  if (due <= 0) return total === 0 ? 'Gratuite' : 'Payée';
  return received > 0 ? 'Payée en partie' : 'Pas encore payée';
};
const frenchDay = (day) => format(parseISO(day), 'dd/MM/yyyy');

/**
 * Nom montré pour un patient. Sans les noms : « Patient 1 », « Patient 2 »…, numérotés dans l'ordre
 * des lignes, donc des dates. L'ordre alphabétique aiderait à deviner qui est qui.
 */
const patientLabels = (accounting, names) => {
  const numbers = new Map();
  const label = ({ patient, invoice, name }) => {
    if (names) return names.get(patient) || invoice?.patient_name || name || 'Nom inconnu';
    if (!numbers.has(patient)) numbers.set(patient, `Patient ${numbers.size + 1}`);
    return numbers.get(patient);
  };
  [accounting.bills, accounting.cancellations, accounting.receipts, accounting.thirdParty].forEach((rows) => rows.forEach(label));
  return label;
};

/**
 * Feuilles du classeur, prêtes pour `writeXlsx`.
 *
 * @param {ReturnType<typeof buildAccounting>} accounting
 * @param {object} options
 * @param {Map<string, string> | null} options.names  nom de chaque patient ; `null` : sans les noms
 * @param {{ email: string, name: string, inami?: string, iban?: string }[]} options.doctors  médecins du fichier
 */
export function accountingSheets(accounting, { names, doctors }) {
  const { period, now, bills, cancellations, receipts, days, months, thirdParty, totals } = accounting;
  const patient = patientLabels(accounting, names);
  const hasVat = bills.some(({ vat }) => vat);
  // Une colonne « Médecin » seulement quand il y en a plusieurs.
  const several = doctors.length > 1;
  const doctorName = new Map(doctors.map(({ email, name }) => [email, name]));
  const column = (header, type, get, options) => ({ header, type, get, ...options });
  const amount = (header, get) => column(header, 'money', get, { total: true });
  const sheet = (name, columns, rows, empty) => {
    const kept = columns.filter(Boolean);
    return tableSheet({ name, columns: kept, rows: rows.map((row) => kept.map(({ get }) => get(row))), empty });
  };
  const date = (header, get) => column(header, 'date', (row) => get(row) || null);
  const doctorColumn = several && column('Médecin', 'text', (row) => doctorName.get(row.doctor) || row.doctor);

  const sheets = [
    sheet('Factures', [
      date('Date', (row) => row.day),
      column('Numéro', 'text', (row) => row.number),
      column('Patient', 'text', patient),
      doctorColumn,
      column('Type', 'text', (row) => TYPE_LABELS[row.invoice.type] || 'Facture'),
      amount('Total', (row) => row.total),
      hasVat && amount('Dont TVA', (row) => row.vat),
      amount('Part patient', (row) => row.patientShare),
      amount('Part mutuelle', (row) => row.insurer),
      amount('Reçu', (row) => row.received),
      amount('Reste', (row) => row.due),
      column('Mode de paiement', 'text', (row) => row.mode),
      date('Payée le', (row) => row.paidOn),
      column('Statut', 'text', statusOf),
    ], bills, 'Aucune facture sur cette période.'),
    sheet('Recettes par jour', [
      date('Jour', (row) => row.day),
      ...CHANNELS.map(({ id, label }) => amount(label, (row) => row[id])),
      amount('Total', (row) => row.total),
    ], days, 'Aucun argent reçu sur cette période.'),
    sheet('Paiements', [
      date('Date', (row) => row.day),
      amount('Montant', (row) => row.amount),
      column('Mode de paiement', 'text', (row) => row.mode),
      column('Facture', 'text', (row) => row.number),
      date('Date de la facture', (row) => row.invoiceDay),
      column('Patient', 'text', patient),
      doctorColumn,
      column('Remarque', 'text', (row) => row.remark || (row.origin === 'other' ? "Facture d'une autre période" : '')),
    ], receipts, 'Aucun paiement sur cette période.'),
    sheet('À recevoir', [
      date('Date', (row) => row.day),
      column('Numéro', 'text', (row) => row.number),
      column('Patient', 'text', patient),
      doctorColumn,
      amount('Total', (row) => row.total),
      amount('Reçu', (row) => row.received),
      amount('Reste', (row) => row.due),
      amount('Dû par le patient', (row) => row.patientDue),
      amount('Dû par la mutuelle', (row) => row.insurerDue),
      date('Échéance', (row) => row.dueOn),
      column('Jours de retard', 'integer', (row) => (row.dueOn ? Math.max(0, differenceInCalendarDays(now, parseISO(row.dueOn))) : 0)),
    ], bills.filter(({ due }) => due !== 0), 'Tout est payé.'),
  ];
  if (cancellations.length) {
    sheets.push(sheet('Annulations', [
      date('Date', (row) => row.day),
      column('Numéro', 'text', (row) => row.number),
      column('Patient', 'text', patient),
      doctorColumn,
      column('Nature', 'text', (row) => row.kind),
      column('Pour la facture', 'text', (row) => row.original),
      column('Montant', 'money', (row) => row.amount),
      amount('Compté dans le total', (row) => row.effect),
      amount('Argent déjà reçu', (row) => row.received),
    ], cancellations));
  }
  if (thirdParty.length) {
    sheets.push(sheet('Tiers payant', [
      date('Date', (row) => row.day),
      column('Numéro', 'text', (row) => row.number),
      column('Patient', 'text', patient),
      doctorColumn,
      amount('Honoraires', (row) => row.total),
      amount('Part patient', (row) => row.patientShare),
      amount('Part mutuelle', (row) => row.insurer),
      amount('Reçu de la mutuelle', (row) => row.received),
      date('Reçu le', (row) => row.receivedOn),
      amount('Reste mutuelle', (row) => row.due),
      column('Facture du même jour', 'text', (row) => row.same),
      column('Remarque', 'text', (row) => row.remark),
    ], thirdParty));
  }

  const text = (value, style) => ({ value, type: 'text', style });
  const money = (value, style) => ({ value, type: 'money', style });
  const line = (label, value) => [label, value];
  const heading = (...cells) => cells.map((value, i) => ({ value, type: i ? 'money' : 'text', style: 'header' }));
  const [only] = doctors;
  const summary = [
    [text('Pour le comptable', 'title')],
    [text(names ? 'Avec les noms des patients. Document confidentiel.' : 'Sans les noms des patients.', 'note')],
    [],
    ...(several ? [line('Médecins', doctors.map(({ name }) => name).join(', '))] : [
      line('Médecin', only?.name),
      only?.inami && line('Numéro INAMI', only.inami),
      only?.iban && line('IBAN', only.iban),
    ]),
    line('Période', `du ${frenchDay(period.start)} au ${frenchDay(period.end)}`),
    line('Fichier créé le', { value: toDay(now), type: 'date' }),
    [],
    heading('Factures de la période', 'Montant'),
    line('Nombre de factures', totals.count),
    line('Total des factures', money(totals.billed)),
    cancellations.length > 0 && line('Annulations et notes de crédit', money(totals.cancelled)),
    cancellations.length > 0 && [text('Total facturé', 'total'), money(totals.billed + totals.cancelled, 'total')],
    hasVat && line('Dont TVA', money(totals.vat)),
    line('Part des patients', money(totals.patient)),
    line('Part des mutuelles (tiers payant)', money(totals.insurer)),
    line('Reçu à ce jour', money(totals.received)),
    line('Reste à recevoir', money(totals.due)),
    [],
    heading('Argent reçu pendant la période', 'Montant'),
    ...CHANNELS.map(({ id, label }) => line(label, money(totals.channels[id]))),
    [text('Total reçu', 'total'), money(totals.cashedIn, 'total')],
    [],
    heading('Pourquoi ces deux montants reçus diffèrent', 'Montant'),
    line('Argent reçu pendant la période', money(totals.cashedIn)),
    line("Pour des factures d'une autre période", money(-totals.fromOther)),
    totals.fromCancelled !== 0 && line('Pour des factures annulées', money(-totals.fromCancelled)),
    totals.fromUnlinked !== 0 && line('Sans facture', money(-totals.fromUnlinked)),
    line('Reçu en dehors de la période, pour ses factures', money(totals.outside)),
    [text('Reçu à ce jour pour les factures de la période', 'total'), money(totals.received, 'total')],
    [],
    [text('Par mois', 'header'), ...['Factures', 'Facturé', 'Reçu dans le mois'].map((value, i) => ({ value, type: i ? 'money' : 'integer', style: 'header' }))],
    ...months.map(({ label, count, billed, received }) => [label, count, money(billed), money(received)]),
    [text('Total', 'total'), { value: totals.count, type: 'integer', style: 'total' }, money(totals.billed, 'total'), money(totals.cashedIn, 'total')],
    [],
    [text("La part des mutuelles est ce qu'elles paient directement au médecin.", 'note')],
    totals.toCheck > 0 && [text(`${totals.toCheck} ${totals.toCheck > 1 ? 'paiements sont marqués' : 'paiement est marqué'} « À vérifier » dans la feuille Paiements.`, 'note')],
    thirdParty.length > 0 && [text('Les factures de la feuille « Tiers payant » ne sont pas comptées ici. Elles peuvent faire double emploi avec une facture du même jour.', 'note')],
  ].filter(Boolean);
  return [{ name: 'Résumé', rows: summary, portrait: true }, ...sheets];
}
