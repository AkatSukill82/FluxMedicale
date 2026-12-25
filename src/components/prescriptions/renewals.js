import { addMonths, differenceInCalendarDays, format } from 'date-fns';
import { getDrugName, normalizeText, ongoingMedicines, parseDurationDays, toDate } from './drugSafety.js';

/** En dessous de quatre semaines, c'est une cure : elle se prescrit à nouveau, elle ne se renouvelle pas. */
const LONG_TERM_DAYS = 28;

/** Mois entre deux renouvellements d'une ordonnance récurrente. */
export const RENEWAL_MONTHS = { monthly: 1, bimonthly: 2, quarterly: 3, biannual: 6, annual: 12 };

/** Pourquoi une ordonnance récurrente ne se renouvelle plus telle quelle, ou null. */
export function renewalRefusal(prescription, now = new Date()) {
  if (prescription.max_renewals && (prescription.renewal_count || 0) >= prescription.max_renewals) {
    return 'Nombre maximum de renouvellements atteint';
  }
  const end = toDate(prescription.recurring_end_date);
  return end && differenceInCalendarDays(end, now) < 0 ? 'La période de renouvellement est terminée' : null;
}

/**
 * Traitement de fond, prêt à renouveler : chaque médicament avec sa dernière posologie. `renews`
 * retient l'ordonnance récurrente d'où il vient.
 *
 * @param {object[]} prescriptions  la plus récente d'abord
 */
export function renewableMedicines(prescriptions = [], now = new Date()) {
  const seen = new Set();
  return prescriptions.flatMap((prescription) => {
    if (prescription.is_recurring && renewalRefusal(prescription, now)) return [];
    const medicines = ongoingMedicines(prescription, now);
    return medicines.filter((medicine) => {
      const days = parseDurationDays(medicine.duree_traitement ?? medicine.duree_jours);
      const key = normalizeText(getDrugName(medicine));
      if (!key || seen.has(key) || (!prescription.is_recurring && days !== null && days < LONG_TERM_DAYS)) return false;
      seen.add(key);
      return true;
    }).map((medicine) => ({
      product_name: getDrugName(medicine),
      ...(medicine.cnk && { cnk: String(medicine.cnk) }),
      frequency: medicine.posologie || '',
      duration: medicine.duree_traitement || '',
      instructions: medicine.instructions || '',
      quantity: medicine.quantite || 1,
      source: 'renewal',
      ...(prescription.is_recurring && {
        renews: {
          id: prescription.id,
          size: medicines.length,
          count: prescription.renewal_count || 0,
          months: RENEWAL_MONTHS[prescription.recurring_frequency] || 1,
        },
      }),
    }));
  });
}

/** Nom sans la posologie écrite à la suite, comme « Metformine 850 mg, 1 matin et soir ». Une virgule de dosage (2,5 mg) ne coupe rien. */
const nameOnly = (medicine) => normalizeText(getDrugName(medicine).split(/,(?!\d)|[;:]|\s[-–—]\s/)[0]);

/** Traitement en cours, sans ce qu'on est en train de renouveler : le même médicament n'est pas un doublon de lui-même. */
export function withoutRenewed(current, prescribed = []) {
  const renewed = new Set(prescribed.filter((m) => m.source === 'renewal').map(nameOnly));
  return renewed.size ? current.filter((m) => !renewed.has(nameOnly(m))) : current;
}

/**
 * Ordonnances récurrentes dont tout vient d'être represcrit : leur échéance avance. Si un seul de
 * leurs médicaments manque, elles restent « à renouveler ».
 */
export function renewalUpdates(medications, now = new Date()) {
  const origins = new Map();
  medications.forEach(({ renews }) => {
    if (renews) origins.set(renews.id, { ...renews, found: (origins.get(renews.id)?.found || 0) + 1 });
  });
  return [...origins.values()].filter(({ found, size }) => found === size).map(({ id, count, months }) => ({
    id,
    changes: { renewal_count: count + 1, next_renewal_date: format(addMonths(now, months), 'yyyy-MM-dd'), renewal_reminder_sent: false },
  }));
}
