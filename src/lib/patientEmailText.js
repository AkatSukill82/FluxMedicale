import { usageRefusal } from './patientChoices.js';

/**
 * Ce que disent les e-mails aux patients, dans leur langue, et à qui ils peuvent partir.
 *
 * Un e-mail ordinaire circule en clair et s'affiche sur un téléphone verrouillé :
 * il ne dit ni pourquoi la personne consulte, ni ce qu'elle prend, ni ce que
 * contient un document. Le contenu se remet au cabinet.
 *
 * Le rappel de la veille part du serveur : base44/shared/patientEmail.ts reprend les mêmes
 * règles et le même texte ; tests/unit/patientEmail.test.js compare les deux.
 */
export const LANGUAGES = [['fr', 'Français'], ['nl', 'Néerlandais'], ['en', 'Anglais']];

const TEXTS = {
  fr: {
    locale: 'fr-BE', hello: 'Bonjour,', phone: 'Téléphone', unnamed: 'Votre cabinet médical',
    closing: 'Ne répondez pas à ce message avec des informations médicales. En cas d\'urgence, appelez le 112.',
    date: (day, time) => `Date : ${day} à ${time}`,
    remote: 'Il a lieu à distance. Le cabinet vous dira comment le rejoindre.',
    invoice: (label) => `Facture : ${label}`, amount: (sum) => `Reste à payer : ${sum}`, due: (day) => `Échéance : ${day}`,
    kinds: {
      document: ['Un document vous attend au cabinet', 'Un document est prêt pour vous. Vous pouvez venir le chercher au cabinet ou nous appeler pour convenir de la façon de vous le remettre.'],
      renouvellement: ['Votre demande au cabinet', 'Le médecin a répondu à votre demande. Appelez le cabinet ou passez-y pour la suite.'],
      rappel: ['Rappel de votre cabinet médical', 'Votre médecin souhaite vous revoir. Appelez le cabinet pour fixer un rendez-vous.'],
      rendezvous: ['Votre rendez-vous au cabinet', 'Votre rendez-vous est enregistré.'],
      rappel_rendezvous: ['Rappel de votre rendez-vous', 'Nous vous rappelons votre rendez-vous.', 'Si cette heure ne vous convient plus, appelez le cabinet.'],
      paiement: ['Rappel de paiement', 'Un montant reste à régler auprès du cabinet.'],
    },
  },
  nl: {
    locale: 'nl-BE', hello: 'Beste,', phone: 'Telefoon', unnamed: 'Uw artsenpraktijk',
    closing: 'Stuur geen medische informatie als antwoord op dit bericht. Bel in een noodgeval 112.',
    date: (day, time) => `Datum: ${day} om ${time}`,
    remote: 'De afspraak vindt op afstand plaats. De praktijk laat u weten hoe u deelneemt.',
    invoice: (label) => `Factuur: ${label}`, amount: (sum) => `Nog te betalen: ${sum}`, due: (day) => `Vervaldatum: ${day}`,
    kinds: {
      document: ['Er ligt een document voor u klaar', 'Er ligt een document voor u klaar. U kunt het in de praktijk komen ophalen, of ons bellen om af te spreken hoe u het krijgt.'],
      renouvellement: ['Uw vraag aan de praktijk', 'De arts heeft uw vraag beantwoord. Bel de praktijk of kom langs voor het vervolg.'],
      rappel: ['Herinnering van uw artsenpraktijk', 'Uw arts wil u graag terugzien. Bel de praktijk om een afspraak te maken.'],
      rendezvous: ['Uw afspraak in de praktijk', 'Uw afspraak is genoteerd.'],
      rappel_rendezvous: ['Herinnering aan uw afspraak', 'We herinneren u aan uw afspraak.', 'Past dit uur u niet meer? Bel dan de praktijk.'],
      paiement: ['Betalingsherinnering', 'Er staat nog een bedrag open bij de praktijk.'],
    },
  },
  en: {
    locale: 'en-GB', hello: 'Hello,', phone: 'Phone', unnamed: 'Your medical practice',
    closing: 'Please do not reply to this message with medical information. In an emergency, call 112.',
    date: (day, time) => `Date: ${day} at ${time}`,
    remote: 'It takes place remotely. The practice will tell you how to join.',
    invoice: (label) => `Invoice: ${label}`, amount: (sum) => `Still to pay: ${sum}`, due: (day) => `Due date: ${day}`,
    kinds: {
      document: ['A document is ready for you', 'A document is ready for you. You can collect it at the practice, or call us to agree on how to get it.'],
      renouvellement: ['Your request to the practice', 'The doctor has answered your request. Please call the practice or come by for the next step.'],
      rappel: ['Reminder from your medical practice', 'Your doctor would like to see you again. Please call the practice to make an appointment.'],
      rendezvous: ['Your appointment at the practice', 'Your appointment is booked.'],
      rappel_rendezvous: ['Reminder of your appointment', 'This is a reminder of your appointment.', 'If this time no longer suits you, please call the practice.'],
      paiement: ['Payment reminder', 'An amount is still to be paid to the practice.'],
    },
  },
};

/** Langue des e-mails au patient : le français si la fiche n'en dit rien. */
export const languageOf = (patient) => (TEXTS[patient?.langue] ? patient.langue : 'fr');

/** « Cabinet de psychiatrie » dirait pourquoi la personne consulte : un tel nom ne sort pas. */
const TELLING_NAME = /allerg|patholog|anesth|reanim|biolog|cardio|chirurg|orthop|plasti|esthet|dermato|endocrin|diabet|gastro|geneti|geriat|gynaec|gynec|obstet|fertil|hemato|oncolog|cancer|kanker|aigue|urgen|spoed|expertis|sport|travail|arbeid|interne|internist|inwendig|legale|nucleai|physique|fysisch|revalid|readapt|nefro|nephro|neuro|psych|addict|verslav|oftalm|ophtalm|rhino|laryng|pediat|pneumo|radio|rhumat|reuma|stomat|sexo|douleur|pijn|palliat|memoire|geheugen|sommeil|slaap|\b(orl|nko|uro|hart|huid|oog|long(arts|zie)|nier|kinder|vrouwen|enfan|infan)/;
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Nom du cabinet s'il ne révèle aucune spécialité, sinon vide. */
export const neutralName = (name) => (name && !TELLING_NAME.test(plain(name)) ? name.trim() : '');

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
 * @param {{ slot?: string, isRemote?: boolean, invoice?: string, amount?: string, due?: string }} details
 *   `slot` : voir `slotOf` ; le reste est déjà mis en forme
 */
export function detailLines({ slot, isRemote, invoice, amount, due }, language = 'fr') {
  const text = TEXTS[language];
  const day = slot && new Intl.DateTimeFormat(text.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${slot.slice(0, 10)}T00:00:00Z`));
  return [
    slot && text.date(day, slot.slice(11)), isRemote && text.remote,
    invoice && text.invoice(invoice), amount && text.amount(amount), due && text.due(due),
  ].filter(Boolean);
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Demande d'envoi pour Base44, dans la langue du patient. Le nom et le téléphone du cabinet sont facultatifs. */
export function composeEmail({ patient, kind, details = {}, cabinet, phone }) {
  const language = languageOf(patient);
  const text = TEXTS[language];
  if (!text.kinds[kind]) throw new Error(`Type d'e-mail inconnu : ${kind}`);
  const [subject, body, after] = text.kinds[kind];
  const name = neutralName(cabinet);
  const colon = language === 'fr' ? ' :' : ':';
  const paragraphs = [
    text.hello,
    [body, ...detailLines(details, language), after].filter(Boolean).join('\n'),
    [phone && `${text.phone}${colon} ${phone}`, name || text.unnamed].filter(Boolean).join('\n'),
    text.closing,
  ];
  return {
    to: emailOf(patient),
    subject,
    ...(name && { from_name: name }),
    // Base44 lit `body` comme du HTML : sans balises, les lignes se suivraient.
    body: paragraphs.map((part) => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join('\n'),
    text: paragraphs.join('\n\n'),
  };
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

/** Base44 peut répondre sans erreur et dire pourtant que rien n'est parti. */
export const answerRefusal = (answer) => (answer?.success === false || answer?.error || ['error', 'failed'].includes(answer?.status)
  ? String(answer.error?.message || answer.error || answer.message || 'refus') : null);

/**
 * Ce refus vise-t-il l'app entière, et pas cette adresse ? Base44 n'écrit qu'à ses utilisateurs
 * inscrits, sauf avec une formule payante et un nom de domaine relié, et compte des crédits.
 */
export const isAccountRefusal = ({ status, message }) => [402, 403].includes(status)
  || (!/\b(invalid|malformed)\b/i.test(message || '') && /\b(plan|upgrade|subscription|billing|credits?|quota|domain|registered|app users?|external|outside)\b/i.test(message || ''));

export const ACCOUNT_ADVICE = "Base44 n'écrit aux patients qu'avec une formule payante, un nom de domaine relié à l'app et des crédits restants.";
