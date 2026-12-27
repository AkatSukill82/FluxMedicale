import { fusedOrGone } from './patientDoor.ts';

/** Messages entre un patient et son médecin : ce que le serveur accepte, et à qui la conversation reste ouverte. */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export const MAX_TEXT = { patient: 1000, medecin: 2000 };
/** Ce qu'un patient peut écrire en 24 heures : au-delà, il lui faut un appel. */
export const MAX_PER_DAY = 20;
/** Dates fausses à la suite, puis en tout depuis que le lien est donné. */
export const MAX_ATTEMPTS = 5;
export const MAX_ERRORS = 20;
/** Derniers messages montrés au patient. Le médecin les lit tous. */
export const SHOWN = 100;
const LINK_DAYS = 180;

export const linkEnd = (): string => new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();

/** 256 bits tirés au hasard : le lien ne se devine pas. La date de naissance protège s'il est lu par un autre. */
export const newLink = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const isLink = (code: unknown): code is string => typeof code === 'string' && /^[\w-]{43}$/.test(code);

const isCount = (value: unknown, max: number): boolean => Number.isInteger(value) && (value as number) >= 0 && (value as number) < max;
/** Lien échu, ou trop d'erreurs : seul un nouveau lien rouvre la page. */
export const isBlocked = (chat: Row): boolean =>
  !(Date.parse(chat.expires_at) > Date.now()) || !isCount(chat.attempts, MAX_ATTEMPTS) || !isCount(chat.errors, MAX_ERRORS);

export async function hashLink(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`messages:${code}`));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Pourquoi aucun message ne passe pour ce patient, ou ''. Même mot que `OBJECTIONS` dans src/lib/patientChoices.js. */
export const chatRefusal = (patient: Row): string => {
  if (fusedOrGone(patient)) return 'Ce dossier ne reçoit plus de message.';
  if (patient.processing_restricted) return "Le patient a demandé de limiter l'usage de son dossier.";
  if ((patient.objections || []).some((o: Row) => o.subject === 'Messages en ligne')) return "Le patient s'est opposé aux messages en ligne.";
  return '';
};

/** Adresse d'une salle vidéo qui peut s'ouvrir chez un patient, ou ''. Même règle dans src/lib/videoLink.js. */
export function videoLink(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') ? url.href : '';
  } catch {
    return '';
  }
}
