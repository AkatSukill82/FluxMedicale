/**
 * Numéro INAMI d'un médecin : X-XXXXX-XX-XXX. « 10 » à « 19 » pour un médecin, un numéro d'ordre,
 * deux chiffres de contrôle, puis trois chiffres qui disent la qualification.
 * https://www.inami.fgov.be/SiteCollectionDocuments/instructions_facturation_electronique_corr2.pdf (annexe 16)
 */

/** Contrôle : modulo 97, ou 89 pour les médecins inscrits depuis le 1er avril 2019. */
const MODULI = [97, 89];

export const inamiDigits = (value) => String(value || '').replace(/\D/g, '');

export function formatInami(value) {
  const digits = inamiDigits(value);
  return digits.length === 11 ? digits.replace(/^(\d)(\d{5})(\d{2})(\d{3})$/, '$1-$2-$3-$4') : value || '';
}

/**
 * @returns {{ error?: string, warning?: string }}  `error` : ce n'est pas le numéro d'un médecin.
 *   `warning` : le contrôle ne tombe pas juste. On prévient sans bloquer, car l'INAMI a déjà changé
 *   son calcul.
 */
export function checkInami(value) {
  const digits = inamiDigits(value);
  if (digits.length !== 11) return { error: 'Le numéro INAMI compte 11 chiffres.' };
  if (digits[0] !== '1') return { error: "Le numéro INAMI d'un médecin commence par 1." };
  const [number, control] = [Number(digits.slice(0, 6)), Number(digits.slice(6, 8))];
  return MODULI.some((modulus) => modulus - (number % modulus) === control)
    ? {}
    : { warning: 'Relisez ce numéro : les chiffres de contrôle ne correspondent pas.' };
}
