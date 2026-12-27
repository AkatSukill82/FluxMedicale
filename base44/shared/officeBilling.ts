/**
 * Facturer pour un médecin : son autorisation, et ce qu'une facture doit encore.
 *
 * Le secrétariat n'a pas de certificat eHealth et ne reçoit jamais celui du médecin : eHealth interdit de
 * communiquer le mot de passe d'un certificat personnel à un tiers (« Veilig gebruik van eHealth-certificaten »,
 * v2, 4.9.1). Le médecin autorise donc une personne, et tout ce qu'elle encode est à son nom à lui. Voir
 * docs/certificat-secretariat.md.
 *
 * Les règles de calcul doublent celles de src/components/facturation/invoiceRules.js et invoiceUtils.js, que
 * le serveur ne peut pas importer ; tests/unit/officeBilling.test.js vérifie qu'elles concordent.
 */
import { isDoctor } from './auth.ts';
import { isMember } from './practice.ts';
import { isOffice, mayBill } from './staff.ts';

// deno-lint-ignore no-explicit-any
type Db = any;
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Le secrétariat d'un cabinet, secrétaire médicale ou non. */
export const isSecretary = (user: Row | null): boolean => isMember(user) && isOffice(user);
/** Celle qui peut recevoir l'autorisation d'un médecin. */
export const isBiller = (user: Row | null): boolean => isMember(user) && mayBill(user);

const worksWith = (doctor: Row | null, secretary: Row): boolean =>
  !!doctor && isDoctor(doctor) && isMember(doctor) && doctor.cabinet_id === secretary.cabinet_id;

/** Médecins qui autorisent cette personne, relus à chaque demande : un départ ou un retrait compte aussitôt. */
export async function doctorsFor(db: Db, secretary: Row): Promise<Row[]> {
  if (!isBiller(secretary)) return [];
  const mandates: Row[] = await db.BillingMandate.filter({ secretaire_id: secretary.id, cabinet_id: secretary.cabinet_id, statut: 'active' }, 'debut', 200);
  if (!mandates.length) return [];
  const people: Row[] = await db.User.filter({ id: { $in: [...new Set(mandates.map((m) => m.medecin_id))] } }, 'full_name', 200);
  return people.filter((doctor) => worksWith(doctor, secretary));
}

/** Recopie les autorisations dans le compte du secrétariat : ses menus s'y fient, jamais le serveur. */
async function refreshAccount(db: Db, secretaryId: string): Promise<void> {
  const secretary = await db.User.get(secretaryId).catch(() => null);
  if (secretary) await db.User.update(secretaryId, { facture_pour: (await doctorsFor(db, secretary)).map((doctor) => doctor.id) });
}

const ended = (by: string) => ({ statut: 'retiree', fin: new Date().toISOString(), retire_par: by });

export async function setMandate(db: Db, doctor: Row, secretary: Row, isOn: boolean): Promise<void> {
  const active: Row[] = await db.BillingMandate.filter({ medecin_id: doctor.id, secretaire_id: secretary.id, statut: 'active' }, 'debut', 50);
  if (isOn) {
    // Une autorisation d'un cabinet précédent ne vaut plus ici.
    for (const old of active.filter((m) => m.cabinet_id !== doctor.cabinet_id)) await db.BillingMandate.update(old.id, ended(doctor.email));
    if (!active.some((m) => m.cabinet_id === doctor.cabinet_id)) {
      await db.BillingMandate.create({
        cabinet_id: doctor.cabinet_id, medecin_id: doctor.id, medecin_email: doctor.email,
        secretaire_id: secretary.id, secretaire_email: secretary.email, statut: 'active', debut: new Date().toISOString(),
      });
    }
  } else for (const mandate of active) await db.BillingMandate.update(mandate.id, ended(doctor.email));
  await refreshAccount(db, secretary.id);
}

/** Qui quitte le cabinet ne facture plus pour personne, et plus personne pour lui. */
export async function endMandates(db: Db, person: Row, by: string): Promise<void> {
  const active: Row[] = await db.BillingMandate.filter({ $or: [{ medecin_id: person.id }, { secretaire_id: person.id }], statut: 'active' }, 'debut', 500);
  for (const mandate of active) await db.BillingMandate.update(mandate.id, ended(by));
  for (const id of new Set(active.map((m) => m.secretaire_id))) await refreshAccount(db, id);
}

/** Médecin d'une facture : celui au nom de qui elle est faite, sinon son auteur (anciennes factures). */
export const doctorIdOf = (invoice: Row): string => invoice.medecin_id || invoice.created_by_id || '';

const VOID = ['DRAFT', 'CANCELLED', 'CREDIT_NOTE'];
const TO_SEND = ['PENDING', 'NOT_SENT', 'ERROR', 'ERROR_CORRECTED', 'REJECTED'];
export const ELECTRONIC = ['EFACT', 'EATTEST'];

const collected = (invoice: Row): number => {
  const total = invoice.total_amount || 0;
  return invoice.status === 'PAID' ? total : Math.min(invoice.amount_paid || 0, Math.max(total, 0));
};

export const balanceOf = (invoice: Row): number => Math.max(0, (invoice.total_amount || 0) - collected(invoice));

/** Ce que le patient doit encore, en centimes. En tiers payant, la part de la mutuelle ne lui est pas réclamée. */
export const patientDueOf = (invoice: Row): number => {
  if (VOID.includes(invoice.status)) return 0;
  const share = invoice.type === 'EFACT' ? invoice.patient_contribution ?? invoice.total_amount ?? 0 : invoice.total_amount || 0;
  return Math.min(balanceOf(invoice), Math.max(0, share - collected(invoice)));
};

/** Refusée, en tout ou en partie, par la mutuelle. « PARTIAL » sert aussi à un paiement incomplet, qui n'est pas un refus. */
export const isRefused = (invoice: Row): boolean => ['ERROR', 'REJECTED', 'PARTIAL'].includes(invoice.status)
  && !(invoice.status === 'PARTIAL' && (invoice.amount_paid || 0) > 0 && !invoice.oa_error_code && !invoice.oa_response);

/** Un paiement ne fait pas sortir une attestation de la file d'envoi à la mutuelle. */
export const statusOncePaid = (invoice: Row, balance: number): string => {
  if (ELECTRONIC.includes(invoice.type) && TO_SEND.includes(invoice.status)) return invoice.status;
  return balance <= 0 ? 'PAID' : 'PARTIAL';
};
