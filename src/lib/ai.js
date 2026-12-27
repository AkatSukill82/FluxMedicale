import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { EXTERNAL_SERVICES, getCabinetFeatures } from '@/lib/cabinetFeatures';
import { usageRefusal } from '@/lib/patientChoices';
import { signedUrl, uploadPrivateFile } from '@/lib/privateFiles';
import { LANG } from '@/i18n/language';

/**
 * Seul point d'appel de l'IA.
 *
 * Tout ce qui part d'ici quitte le dossier du patient. Quatre garanties :
 * le cabinet a activé le service, le patient a donné son accord, l'identité
 * est retirée du texte, et chaque envoi laisse d'abord une trace (qui, quand,
 * pourquoi, jamais le contenu). Sans trace, rien ne part.
 *
 * Le modèle, et donc le fournisseur et son pays, est celui réglé dans Base44.
 */

/** Le service est éteint dans ce cabinet : à afficher tel quel, ce n'est pas une panne. */
export class AiDisabledError extends Error {
  constructor(feature) {
    super(`« ${EXTERNAL_SERVICES[feature].label} » n'est pas activé dans ce cabinet.`);
    this.name = 'AiDisabledError';
  }
}

/** Le patient ne veut pas de cet usage, ou n'a pas donné l'accord nécessaire. */
export class AiRefusedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AiRefusedError';
  }
}

/** Pourquoi un texte tiré du dossier de ce patient ne peut pas partir, ou null. */
export const aiTextRefusal = (patient) => usageRefusal(patient, 'ia')
  || (patient && patient.gdpr_consent?.ai_text_consent !== true
    ? "Le patient n'a pas donné son accord pour l'IA sur du texte (fiche administrative, accords du patient)."
    : null);

/** Pourquoi une photo, une voix ou un scan de ce patient ne peut pas partir, ou null. */
export const aiFileRefusal = (patient) => usageRefusal(patient, 'ia')
  || (patient && patient.gdpr_consent?.ai_media_consent !== true
    ? "Le patient n'a pas donné son accord pour l'IA sur photo ou voix (fiche administrative, accords du patient)."
    : null);

/** Pourquoi toute la visite de ce patient ne peut pas être enregistrée, ou null. L'accord pour une dictée ne suffit pas. */
export const aiListeningRefusal = (patient) => usageRefusal(patient, 'ia')
  || (patient?.gdpr_consent?.ai_listening_consent !== true || patient.gdpr_consent.revoked
    ? "Le patient n'a pas donné son accord pour l'écoute de la consultation (fiche administrative, accords du patient)."
    : null);

/** Refus prévu (service éteint, choix du patient) : son message s'affiche tel quel. */
export const isAiRefusal = (error) => error instanceof AiDisabledError || error instanceof AiRefusedError;

const refuse = (reason) => {
  if (reason) throw new AiRefusedError(reason);
};

const NISS = /(?<!\d)\d{2}[.\s-]?\d{2}[.\s-]?\d{2}[.\s-]?\d{3}[.\s-]?\d{2}(?!\d)/g;
const EMAIL = /[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}/gi;
// Une date (12/03/2024) a la même allure qu'un numéro : elle est exclue.
const PHONE = /(?<![\d/.,])(?!(?:0[1-9])[./-](?:0?[1-9]|1[0-2])[./-](?:\d{4}|\d{2})(?![\d./-]))(?:\+32|0032|0)\s?\d{1,3}(?:[\s./-]?\d{2,3}){2,4}(?!\d)/g;
/** Particules de noms : trop fréquentes dans un texte pour être retirées seules. */
const PARTICLES = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'da', 'di', 'el', 'al', 'ben',
  'van', 'den', 'der', 'ten', 'ter', 'het', 'von', 'dos', 'san']);

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lettres sans accent ni majuscule, une pour une : les positions restent celles du texte. */
const flatten = (text) => [...text.normalize('NFC')]
  .map((c) => {
    const [base] = c.normalize('NFD').toLowerCase();
    return base.length === c.length ? base : c;
  }).join('');
const GAP = "[\\s'’.-]*";
/** « Van den Berghe » s'écrit aussi « Vandenberghe » : un nom long est cherché avec ou sans séparateur. */
const LONG_NAME = 7;
const namePattern = (name) => {
  const letters = flatten(name).split(/[\s'’.-]+/).filter(Boolean);
  const joined = letters.join('');
  return joined.length >= LONG_NAME && /^\p{L}+$/u.test(joined)
    ? [...joined].map(escapeRegExp).join(GAP)
    : letters.map(escapeRegExp).join(GAP);
};
const MONTHS = [
  ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'],
  ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'],
  ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
];

/** Écritures courantes d'une date AAAA-MM-JJ. */
const dateForms = (iso) => {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-');
  if (!d) return [];
  const [day, month] = [Number(d), Number(m)];
  return ['/', '-', '.'].flatMap((s) => [
    [d, m, y].join(s), [day, month, y].join(s), [d, m, y.slice(2)].join(s),
  ]).concat([y, m, d].join('-'), MONTHS.flatMap((names) => {
    const name = names[month - 1];
    return [`${day} ${name} ${y}`, `${d} ${name} ${y}`, `${name} ${day}, ${y}`, ...(day === 1 ? [`1er ${name} ${y}`] : [])];
  }));
};

/** Tout ce qui, dans la fiche, désigne la personne, en motifs de recherche. */
const identityOf = (patient) => {
  if (!patient) return [];
  const names = (patient.name || [])
    .flatMap((n) => [n?.family, ...(n?.given || []), n?.text])
    .flatMap((n) => [n, ...String(n || '').split(/[\s-]+/)]);
  // Le code postal seul reste : « 1000 » est aussi une dose.
  const address = (patient.address || []).flatMap((a) => [
    ...(a?.line || []), a?.text, a?.city, a?.postalCode && a?.city && `${a.postalCode} ${a.city}`,
  ]);
  const telecom = (patient.telecom || []).map((c) => c?.value);
  const identifiers = (patient.identifier || []).map((i) => i?.value);
  const clean = (values) => values
    .map((value) => String(value || '').trim())
    .filter((value) => value.length > 1 && !PARTICLES.has(value.toLowerCase()));
  return [
    ...clean(names).map(namePattern),
    ...clean([...address, ...telecom, ...identifiers, ...dateForms(patient.birthDate)])
      .map((value) => escapeRegExp(flatten(value))),
  ].filter(Boolean).sort((a, b) => b.length - a.length);
};

/**
 * Retire d'un texte ce qui identifie le patient, quels que soient les accents, les
 * majuscules et les tirets. C'est une pseudonymisation : un surnom, une faute de
 * frappe ou un récit très particulier peuvent encore permettre de le reconnaître.
 */
export function removeIdentity(text, patient) {
  const source = String(text ?? '').normalize('NFC');
  let result = source;
  const words = [...new Set(identityOf(patient))];
  if (words.length > 0) {
    // Cherché dans le texte aplati, remplacé dans l'original aux mêmes positions.
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
    let last = 0;
    result = '';
    for (const match of flatten(source).matchAll(pattern)) {
      result += `${source.slice(last, match.index)}[patient]`;
      last = match.index + match[0].length;
    }
    result += source.slice(last);
  }
  return result
    .replace(NISS, '[numéro]')
    .replace(EMAIL, '[e-mail]')
    .replace(PHONE, '[téléphone]');
}

/** Langue demandée à l'IA dans les consignes : celle de l'interface. */
export const IN_LANGUAGE = { nl: 'en néerlandais', en: 'en anglais' }[LANG] || 'en français';

async function requireFeature(feature) {
  const features = await getCabinetFeatures();
  if (!features[feature]) throw new AiDisabledError(feature);
}

/**
 * L'appel lui-même passe par la fonction serveur `aiAsk` : les crédits d'intégration
 * du cabinet ne se consomment pas depuis une page, hors de l'app.
 */
async function invokeAi({ prompt, schema, fileUrls }) {
  let response;
  try {
    response = await base44.functions.invoke('aiAsk', {
      prompt,
      ...(schema && { schemaJson: JSON.stringify(schema) }),
      ...(fileUrls?.length > 0 && { fileUrls }),
    });
  } catch (error) {
    throw new Error(error?.response?.data?.error || "L'IA n'a pas répondu.");
  }
  return response?.data?.answer;
}

/** Écrite avant l'envoi : si la réponse échoue, le contenu est quand même parti. */
async function trace(purpose, patient, kind, files) {
  const isWritten = await recordAudit({
    action: 'IA_ENVOI',
    target_entity: 'Patient',
    target_id: patient?.id,
    patient_id: patient?.id,
    access_action: 'EXPORT',
    resource_type: 'IA',
    details: JSON.stringify({ usage: purpose, type: kind, ...(files && { fichiers: files }) }),
  });
  if (!isWritten) refuse("Cet envoi n'a pas pu être noté dans l'historique du dossier. Rien n'est parti vers l'IA. Réessayez.");
}

/**
 * Envoie un texte à l'IA, identité retirée.
 *
 * @param {object} request
 * @param {string} request.purpose  usage inscrit au journal, ex. « résumé de document »
 * @param {string} request.prompt   consigne et contenu
 * @param {object} [request.patient] fiche complète, pour savoir quoi retirer
 * @param {object} [request.schema] schéma JSON de la réponse attendue
 */
export async function askAi({ purpose, prompt, patient, schema }) {
  await requireFeature('ai_text_enabled');
  refuse(aiTextRefusal(patient));
  await trace(purpose, patient, 'texte');
  return invokeAi({ prompt: removeIdentity(prompt, patient), schema });
}

/** Lève une erreur si aucun fichier de ce patient ne peut partir. À appeler avant d'enregistrer une voix. */
export async function requireFileConsent(patient, refusalOf = aiFileRefusal) {
  await requireFeature('ai_media_enabled');
  refuse(refusalOf(patient));
}

/**
 * Envoie un fichier (photo, voix, scan) à l'IA. Il part avec l'identité qu'il
 * contient : d'où un réglage distinct, éteint par défaut.
 *
 * @param {File[]} [request.files]      à déposer dans le stockage privé, une fois l'accord vérifié.
 *   Leurs identifiants vont au journal : aucun autre enregistrement ne les garde.
 * @param {string[]} [request.fileUrls] adresses signées de fichiers déjà classés dans le dossier
 * @param {(patient: object) => string | null} [request.refusalOf] accord à vérifier, celui des photos et des dictées par défaut
 */
export async function askAiAboutFile({ purpose, prompt, patient, schema, files = [], fileUrls = [], refusalOf = aiFileRefusal }) {
  await requireFileConsent(patient, refusalOf);
  const uploaded = await Promise.all(files.map((file) => uploadPrivateFile(file)));
  await trace(purpose, patient, 'fichier', uploaded.length > 0 ? uploaded : undefined);
  return invokeAi({
    prompt: removeIdentity(prompt, patient),
    fileUrls: [...fileUrls, ...await Promise.all(uploaded.map((uri) => signedUrl(uri)))],
    schema,
  });
}