import { base44 } from '@/api/base44Client';
import { inamiDigits } from '@/lib/inami';
import { isLoginName } from '@/lib/names';
import { findSpecialty } from '../../data/specialites.js';

const isDoctor = (user) => ['admin', 'editor'].includes(user?.role);

/** Sans nom, numéro ni spécialité, ses ordonnances et ses tarifs ne peuvent pas être justes. */
export const needsIdentity = (user) => isDoctor(user) && (!inamiDigits(user.numero_inami) || !user.specialite || isLoginName(user));

export const identityOf = (user) => ({
  numero_inami: user?.numero_inami || '',
  specialite: user?.specialite || '',
  accredite: user?.accredite === true,
});

/** Seul l'administrateur corrige un numéro déjà enregistré. Le serveur le vérifie aussi. */
export const isNumberLocked = (user) => user?.role !== 'admin' && !!inamiDigits(user?.numero_inami);

/** Enregistre le numéro INAMI s'il a changé. @returns le numéro tel que le serveur l'a gardé */
export async function saveInami(before, after, userId) {
  if (!inamiDigits(after) || inamiDigits(before) === inamiDigits(after)) return before;
  const { data } = await base44.functions.invoke('cabinet', { action: 'set_inami', numero_inami: after, ...(userId && { user_id: userId }) });
  return data.numero_inami;
}

/** Enregistre le numéro de compte s'il a changé. Le serveur seul l'écrit, sur le compte de la personne connectée. */
export async function saveAccount(before, { iban = '', bic = '' }) {
  if ((before?.iban || '') === iban && (before?.bic || '') === bic) return;
  await base44.functions.invoke('cabinet', { action: 'set_account', iban, bic });
}

/** Code de la consultation au cabinet de ce médecin, ou undefined si l'INAMI n'en a pas pour lui. */
export const usualCode = ({ specialite, accredite }) => findSpecialty(specialite)?.[accredite ? 'accredited' : 'code'];
