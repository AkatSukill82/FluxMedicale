import { EMAIL_TEXTS } from '../data/patientEmails.js';
import { usageRefusal } from './patientChoices.js';

/**
 * Ce que disent les e-mails aux patients, dans leur langue, et à qui ils peuvent partir.
 *
 * Un e-mail ordinaire circule en clair et s'affiche sur un téléphone verrouillé :
 * il ne dit ni pourquoi la personne consulte, ni ce qu'elle prend, ni ce que
 * contient un document. Le contenu se remet au cabinet.
 *
 * Le serveur compose l'e-mail et refait ces contrôles : base44/shared/patientEmail.ts. Ici, ce que
 * l'écran montre avant l'envoi ; tests/unit/patientEmail.test.js compare les deux.
 */
export const LANGUAGES = [['fr', 'Français'], ['nl', 'Néerlandais'], ['en', 'Anglais']];

/** Langue des e-mails au patient : le français si la fiche n'en dit rien. */
export const languageOf = (patient) => (EMAIL_TEXTS[patient?.langue] ? patient.langue : 'fr');

/** « Cabinet de psychiatrie » dirait pourquoi la personne consulte : un tel nom ne sort pas. */
const TELLING_NAME = /allerg|patholog|anesth|reanim|biolog|cardio|chirurg|orthop|plasti|esthet|dermato|endocrin|diabet|gastro|geneti|geriat|gynaec|gynec|obstet|fertil|hemato|oncolog|cancer|kanker|aigue|urgen|spoed|expertis|sport|travail|arbeid|interne|internist|inwendig|legale|nucleai|physique|fysisch|revalid|readapt|nefro|nephro|neuro|psych|addict|verslav|oftalm|ophtalm|rhino|laryng|pediat|pneumo|radio|rhumat|reuma|stomat|sexo|douleur|pijn|palliat|memoire|geheugen|sommeil|slaap|\b(orl|nko|uro|hart|huid|oog|long(arts|zie)|nier|kinder|vrouwen|enfan|infan)/;
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Nom du cabinet s'il ne révèle aucune spécialité, sinon vide. */
export const neutralName = (name) => (name && !TELLING_NAME.test(plain(name)) ? name.trim() : '');

/** Lien vidéo qui ne révèle aucune spécialité, sinon vide. Chaque mot de l'adresse est lu à part. */
export function neutralLink(link) {
  let words = link;
  try { words = decodeURIComponent(link); } catch { /* adresse mal codée : lue telle quelle */ }
  return TELLING_NAME.test(plain(words).replace(/[^a-z]+/g, ' ')) ? '' : link;
}

/** Date et heure d'un rendez-vous, « 2026-12-25 09:00 », ou vide si elles sont illisibles. */
export const slotOf = (rdv) => {
  const time = /^(\d{1,2}):(\d{2})/.exec(rdv?.heure_debut || '');
  return time && /^\d{4}-\d{2}-\d{2}/.test(rdv.date || '') ? `${rdv.date.slice(0, 10)} ${time[1].padStart(2, '0')}:${time[2]}` : '';
};

/** Le rappel est-il parti pour cette date et cette heure ? Un rendez-vous déplacé en demande un nouveau. */
export const isReminded = (rdv) => rdv.rappel_envoye === true && (!rdv.rappel_pour || rdv.rappel_pour === slotOf(rdv));

/**
 * Lignes précises d'un e-mail, sans donnée de santé.
 *
 * @param {{ slot?: string, isRemote?: boolean, video?: string, page?: string, invoice?: string, amount?: string, due?: string }} details
 *   `slot` : voir `slotOf` ; le reste est déjà mis en forme
 */
export function detailLines({ slot, isRemote, video, page, invoice, amount, due }, language = 'fr') {
  const text = EMAIL_TEXTS[language];
  const day = slot && new Intl.DateTimeFormat(text.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${slot.slice(0, 10)}T00:00:00Z`));
  return [
    slot && text.date(day, slot.slice(11)), isRemote && (video ? text.remote : text.remoteNoLink), video && text.video(video), video && text.secret, page && text.page(page),
    invoice && text.invoice(invoice), amount && text.amount(amount), due && text.due(due),
  ].filter(Boolean);
}

/** Le patient a-t-il accepté d'être contacté par e-mail ? L'absence de réponse vaut refus. */
export const acceptsEmail = (patient) => {
  const consent = patient?.gdpr_consent;
  return Boolean(consent && !consent.revoked && consent.communication_consent === true);
};

export const emailOf = (patient) =>
  (patient?.telecom || []).find((t) => t?.system === 'email' && t.value)?.value || null;

/**
 * Pourquoi l'e-mail ne peut pas partir, ou null s'il peut partir. À afficher à
 * côté du bouton, désactivé dans ce cas.
 */
export const emailRefusal = (patient) => {
  const refusal = usageRefusal(patient, 'email');
  if (refusal) return refusal;
  if (!emailOf(patient)) return "Le patient n'a pas d'adresse e-mail dans sa fiche.";
  if (!acceptsEmail(patient)) return "Le patient n'a pas accepté d'être contacté par e-mail (fiche administrative, accords du patient).";
  return null;
};

/** Même question pour le rappel de la veille, que personne ne relit avant son départ. */
export const reminderRefusal = (patient) => (patient?.statut === 'Décédé' ? 'Le patient est noté décédé.' : emailRefusal(patient));

export const ACCOUNT_ADVICE = "Base44 n'écrit aux patients qu'avec une formule payante, un nom de domaine relié à l'app et des crédits restants.";
