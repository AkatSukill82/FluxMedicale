/**
 * E-mails aux patients : à qui ils peuvent partir, et ce qu'ils disent, dans leur langue.
 *
 * Tout le texte se compose ici. Un écran ne donne que le type d'e-mail et ses détails : personne ne peut
 * donc faire partir un autre texte au nom du cabinet.
 *
 * L'e-mail circule en clair et s'affiche sur un téléphone verrouillé : date, heure, nom et téléphone du
 * cabinet, jamais le motif, le type de consultation ni la spécialité.
 *
 * L'app montre les mêmes lignes et le même refus avant l'envoi (src/lib/patientEmailText.js) ;
 * tests/unit/patientEmail.test.js compare les deux.
 */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

// deno-lint-ignore no-explicit-any
const TEXTS: Record<string, any> = {
  fr: {
    locale: 'fr-BE', hello: 'Bonjour,', phone: 'Téléphone', unnamed: 'Votre cabinet médical',
    closing: 'Ne répondez pas à ce message avec des informations médicales. En cas d\'urgence, appelez le 112.',
    stop: 'Vous ne voulez plus recevoir ces e-mails ? Dites-le au cabinet.',
    date: (day: string, time: string) => `Date : ${day} à ${time}`,
    remote: 'Il a lieu à distance.', remoteNoLink: 'Il a lieu à distance. Le cabinet vous donnera le lien.', secret: 'Ne transmettez ce lien à personne.',
    invoice: (label: string) => `Facture : ${label}`, amount: (sum: string) => `Reste à payer : ${sum}`, due: (day: string) => `Échéance : ${day}`,
    page: (address: string) => `Votre page de messages : ${address}`, video: (address: string) => `Lien de la vidéo : ${address}`,
    kinds: {
      message: ['Un message de votre cabinet', 'Votre médecin vous a écrit. Ouvrez votre page de messages avec le lien reçu au cabinet. Votre date de naissance vous sera demandée.'],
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
    stop: 'Wilt u deze e-mails niet meer krijgen? Laat het de praktijk weten.',
    date: (day: string, time: string) => `Datum: ${day} om ${time}`,
    remote: 'De afspraak vindt op afstand plaats.', remoteNoLink: 'De afspraak vindt op afstand plaats. De praktijk geeft u de link.', secret: 'Geef deze link aan niemand door.',
    invoice: (label: string) => `Factuur: ${label}`, amount: (sum: string) => `Nog te betalen: ${sum}`, due: (day: string) => `Vervaldatum: ${day}`,
    page: (address: string) => `Uw berichtenpagina: ${address}`, video: (address: string) => `Link naar de video: ${address}`,
    kinds: {
      message: ['Een bericht van uw praktijk', 'Uw arts heeft u geschreven. Open uw berichtenpagina met de link die u in de praktijk kreeg. Uw geboortedatum wordt gevraagd.'],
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
    stop: 'If you no longer want these e-mails, please tell the practice.',
    date: (day: string, time: string) => `Date: ${day} at ${time}`,
    remote: 'It takes place remotely.', remoteNoLink: 'It takes place remotely. The practice will give you the link.', secret: 'Do not share this link with anyone.',
    invoice: (label: string) => `Invoice: ${label}`, amount: (sum: string) => `Still to pay: ${sum}`, due: (day: string) => `Due date: ${day}`,
    page: (address: string) => `Your messages page: ${address}`, video: (address: string) => `Video link: ${address}`,
    kinds: {
      message: ['A message from your practice', 'Your doctor has written to you. Open your messages page with the link you received at the practice. You will be asked for your date of birth.'],
      document: ['A document is ready for you', 'A document is ready for you. You can collect it at the practice, or call us to agree on how to get it.'],
      renouvellement: ['Your request to the practice', 'The doctor has answered your request. Please call the practice or come by for the next step.'],
      rappel: ['Reminder from your medical practice', 'Your doctor would like to see you again. Please call the practice to make an appointment.'],
      rendezvous: ['Your appointment at the practice', 'Your appointment is booked.'],
      rappel_rendezvous: ['Reminder of your appointment', 'This is a reminder of your appointment.', 'If this time no longer suits you, please call the practice.'],
      paiement: ['Payment reminder', 'An amount is still to be paid to the practice.'],
    },
  },
};

/** « Cabinet de psychiatrie » dirait pourquoi la personne consulte : un tel nom ne sort pas. */
const TELLING_NAME = /allerg|patholog|anesth|reanim|biolog|cardio|chirurg|orthop|plasti|esthet|dermato|endocrin|diabet|gastro|geneti|geriat|gynaec|gynec|obstet|fertil|hemato|oncolog|cancer|kanker|aigue|urgen|spoed|expertis|sport|travail|arbeid|interne|internist|inwendig|legale|nucleai|physique|fysisch|revalid|readapt|nefro|nephro|neuro|psych|addict|verslav|oftalm|ophtalm|rhino|laryng|pediat|pneumo|radio|rhumat|reuma|stomat|sexo|douleur|pijn|palliat|memoire|geheugen|sommeil|slaap|\b(orl|nko|uro|hart|huid|oog|long(arts|zie)|nier|kinder|vrouwen|enfan|infan)/;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const neutralName = (name?: string): string => (name && !TELLING_NAME.test(plain(name)) ? name.trim() : '');

/** Lien vidéo qui ne révèle aucune spécialité, sinon vide. Chaque mot de l'adresse est lu à part. */
export function neutralLink(link: string): string {
  let words = link;
  try { words = decodeURIComponent(link); } catch { /* adresse mal codée : lue telle quelle */ }
  return TELLING_NAME.test(plain(words).replace(/[^a-z]+/g, ' ')) ? '' : link;
}

/** Date et heure rappelées, « 2026-12-25 09:00 », ou vide si elles sont illisibles. */
export const slotOf = (rdv: Row): string => {
  const time = /^(\d{1,2}):(\d{2})/.exec(rdv.heure_debut || '');
  return time && /^\d{4}-\d{2}-\d{2}/.test(rdv.date || '') ? `${rdv.date.slice(0, 10)} ${time[1].padStart(2, '0')}:${time[2]}` : '';
};

export const emailOf = (patient: Row): string | null =>
  (patient.telecom || []).find((t: Row) => t?.system === 'email' && t.value)?.value || null;

/** Pourquoi rien ne part vers ce patient, ou null. Une réponse qui manque vaut refus. */
export const emailRefusal = (patient: Row): string | null => {
  if (patient.processing_restricted) return "Le patient a demandé de limiter l'usage de son dossier. Il sert aux soins uniquement.";
  if ((patient.objections || []).some((o: Row) => o.subject === 'Contact par e-mail')) return "Le patient s'est opposé à cet usage de ses données (contact par e-mail).";
  if (!emailOf(patient)) return "Le patient n'a pas d'adresse e-mail dans sa fiche.";
  const consent = patient.gdpr_consent;
  if (!consent || consent.revoked || consent.communication_consent !== true) return "Le patient n'a pas accepté d'être contacté par e-mail (fiche administrative, accords du patient).";
  return null;
};

export const reminderRefusal = (patient: Row): string | null => (patient.statut === 'Décédé' ? 'Le patient est noté décédé.' : emailRefusal(patient));

export const mayRemind = (patient?: Row): boolean => !!patient && reminderRefusal(patient) === null;

type Details = { slot?: string; isRemote?: boolean; video?: string; page?: string; invoice?: string; amount?: string; due?: string };

/** Lignes précises d'un e-mail, sans donnée de santé. */
export function detailLines({ slot, isRemote, video, page, invoice, amount, due }: Details, language = 'fr'): string[] {
  const text = TEXTS[language];
  const day = slot && new Intl.DateTimeFormat(text.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${slot.slice(0, 10)}T00:00:00Z`));
  return [
    slot && text.date(day, slot.slice(11)), isRemote && (video ? text.remote : text.remoteNoLink), video && text.video(video), video && text.secret, page && text.page(page),
    invoice && text.invoice(invoice), amount && text.amount(amount), due && text.due(due),
  ].filter(Boolean);
}

export const isKind = (kind: unknown): kind is string => typeof kind === 'string' && Object.hasOwn(TEXTS.fr.kinds, kind);

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Demande d'envoi pour Base44, dans la langue du patient : le français si la fiche n'en dit rien. */
export function composeEmail({ patient, kind, details = {}, cabinet, phone }: { patient: Row; kind: string; details?: Details; cabinet?: string; phone?: string }) {
  const language = Object.hasOwn(TEXTS, patient.langue || '') ? patient.langue : 'fr';
  const text = TEXTS[language];
  const [subject, body, after] = text.kinds[kind];
  const name = neutralName(cabinet);
  const colon = language === 'fr' ? ' :' : ':';
  const paragraphs = [
    text.hello,
    [body, ...detailLines(details, language), after].filter(Boolean).join('\n'),
    [phone && `${text.phone}${colon} ${phone}`, name || text.unnamed].filter(Boolean).join('\n'),
    [text.closing, text.stop].join('\n'),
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

/**
 * Nom et téléphone à donner au patient : ceux du cabinet où il est suivi ; un médecin installé seul n'a que
 * son téléphone.
 */
export function senderOf(home: string | undefined, doctor: Row | undefined, cabinets: Row[], config?: Row): { cabinet?: string; phone?: string } {
  const own = cabinets.find(({ id }) => id === home);
  if (own) return { cabinet: own.nom, phone: own.telephone || doctor?.telephone_cabinet || config?.contact?.phone };
  // Plusieurs cabinets dans l'app : le nom général n'est pas forcément le sien.
  if (cabinets.length) return { phone: doctor?.telephone_cabinet };
  return { cabinet: config?.cabinet_name, phone: config?.contact?.phone || doctor?.telephone_cabinet };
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
