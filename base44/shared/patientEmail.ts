/**
 * Rappel de rendez-vous par e-mail : à qui il peut partir, et ce qu'il dit.
 *
 * L'e-mail circule en clair et s'affiche sur un téléphone verrouillé : date, heure, nom et
 * téléphone du cabinet, jamais le motif, le type de consultation ni la spécialité.
 *
 * Mêmes règles et même texte que src/lib/patientEmailText.js, pour les rappels envoyés à la
 * main ; tests/unit/patientEmail.test.js compare les deux.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const TEXTS: Record<string, { locale: string; hello: string; phone: string; unnamed: string; closing: string; stop: string; subject: string; body: string; date: (day: string, time: string) => string; after: string }> = {
  fr: {
    locale: 'fr-BE', hello: 'Bonjour,', phone: 'Téléphone :', unnamed: 'Votre cabinet médical',
    closing: 'Ne répondez pas à ce message avec des informations médicales. En cas d\'urgence, appelez le 112.',
    stop: 'Vous ne voulez plus recevoir ces e-mails ? Dites-le au cabinet.',
    subject: 'Rappel de votre rendez-vous', body: 'Nous vous rappelons votre rendez-vous.',
    date: (day, time) => `Date : ${day} à ${time}`,
    after: 'Si cette heure ne vous convient plus, appelez le cabinet.',
  },
  nl: {
    locale: 'nl-BE', hello: 'Beste,', phone: 'Telefoon:', unnamed: 'Uw artsenpraktijk',
    closing: 'Stuur geen medische informatie als antwoord op dit bericht. Bel in een noodgeval 112.',
    stop: 'Wilt u deze e-mails niet meer krijgen? Laat het de praktijk weten.',
    subject: 'Herinnering aan uw afspraak', body: 'We herinneren u aan uw afspraak.',
    date: (day, time) => `Datum: ${day} om ${time}`,
    after: 'Past dit uur u niet meer? Bel dan de praktijk.',
  },
  en: {
    locale: 'en-GB', hello: 'Hello,', phone: 'Phone:', unnamed: 'Your medical practice',
    closing: 'Please do not reply to this message with medical information. In an emergency, call 112.',
    stop: 'If you no longer want these e-mails, please tell the practice.',
    subject: 'Reminder of your appointment', body: 'This is a reminder of your appointment.',
    date: (day, time) => `Date: ${day} at ${time}`,
    after: 'If this time no longer suits you, please call the practice.',
  },
};

/** « Cabinet de psychiatrie » dirait pourquoi la personne consulte : un tel nom ne sort pas. */
const TELLING_NAME = /allerg|patholog|anesth|reanim|biolog|cardio|chirurg|orthop|plasti|esthet|dermato|endocrin|diabet|gastro|geneti|geriat|gynaec|gynec|obstet|fertil|hemato|oncolog|cancer|kanker|aigue|urgen|spoed|expertis|sport|travail|arbeid|interne|internist|inwendig|legale|nucleai|physique|fysisch|revalid|readapt|nefro|nephro|neuro|psych|addict|verslav|oftalm|ophtalm|rhino|laryng|pediat|pneumo|radio|rhumat|reuma|stomat|sexo|douleur|pijn|palliat|memoire|geheugen|sommeil|slaap|\b(orl|nko|uro|hart|huid|oog|long(arts|zie)|nier|kinder|vrouwen|enfan|infan)/;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const neutralName = (name?: string): string => (name && !TELLING_NAME.test(plain(name)) ? name.trim() : '');

/** Date et heure rappelées, « 2026-12-25 09:00 », ou vide si elles sont illisibles. */
export const slotOf = (rdv: Row): string => {
  const time = /^(\d{1,2}):(\d{2})/.exec(rdv.heure_debut || '');
  return time && /^\d{4}-\d{2}-\d{2}/.test(rdv.date || '') ? `${rdv.date.slice(0, 10)} ${time[1].padStart(2, '0')}:${time[2]}` : '';
};

export const emailOf = (patient: Row): string | null =>
  (patient.telecom || []).find((t: Row) => t?.system === 'email' && t.value)?.value || null;

/** Accord du patient, adresse, opposition, dossier limité : une réponse qui manque vaut refus. */
export const mayRemind = (patient?: Row): boolean => {
  const consent = patient?.gdpr_consent;
  return !!patient && !!consent && !consent.revoked && consent.communication_consent === true
    && patient.statut !== 'Décédé'
    && !patient.processing_restricted
    && !(patient.objections || []).some((o: Row) => o.subject === 'Contact par e-mail')
    && !!emailOf(patient);
};

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function reminderEmail({ patient, slot, cabinet, phone }: { patient: Row; slot: string; cabinet?: string; phone?: string }) {
  const text = TEXTS[patient.langue] || TEXTS.fr;
  const name = neutralName(cabinet);
  const day = new Intl.DateTimeFormat(text.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${slot.slice(0, 10)}T00:00:00Z`));
  const paragraphs = [
    text.hello,
    [text.body, text.date(day, slot.slice(11)), text.after].join('\n'),
    [phone && `${text.phone} ${phone}`, name || text.unnamed].filter(Boolean).join('\n'),
    [text.closing, text.stop].join('\n'),
  ];
  return {
    to: emailOf(patient),
    subject: text.subject,
    ...(name && { from_name: name }),
    // Base44 lit `body` comme du HTML : sans balises, les lignes se suivraient.
    body: paragraphs.map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join('\n'),
    text: paragraphs.join('\n\n'),
  };
}

/** Base44 peut répondre sans erreur et dire pourtant que rien n'est parti. */
export const answerRefusal = (answer: Row | null | undefined): string | null =>
  (answer?.success === false || answer?.error || ['error', 'failed'].includes(answer?.status)
    ? String(answer!.error?.message || answer!.error || answer!.message || 'refus') : null);

/**
 * Ce refus vise-t-il l'app entière, et pas cette adresse ? Base44 n'écrit qu'à ses utilisateurs
 * inscrits, sauf avec une formule payante et un nom de domaine relié, et compte des crédits.
 */
export const isAccountRefusal = ({ status, message = '' }: { status?: number; message?: string }): boolean =>
  [402, 403].includes(status as number)
  || (!/\b(invalid|malformed)\b/i.test(message) && /\b(plan|upgrade|subscription|billing|credits?|quota|domain|registered|app users?|external|outside)\b/i.test(message));
