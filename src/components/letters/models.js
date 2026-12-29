import { escapeHtml } from '../../lib/escapeHtml.js';
import { LANG } from '../../i18n/language.js';
import { joinPhrases, tr } from '../../i18n/translate.js';
import { labelOf, MACROS } from './macros.js';

// Une lettre s'écrit dans la langue de l'interface : chaque paragraphe est traduit ici, avant d'être modifié.
const m = (key) => `<span data-macro="${key}" data-nom="${labelOf(key)}">${labelOf(key)}</span>`;
const p = (text = '', style = '') => `<p${style && ` style="${style}"`}>${tr(text)}</p>`;
const row = (cells, tag = 'td') => `<tr>${cells.map((cell) => `<${tag}>${p(cell)}</${tag}>`).join('')}</tr>`;
const table = (rows, className = '') => `<table${className && ` class="${className}"`}><tbody>${rows.join('')}</tbody></table>`;

/** Fenêtre d'une enveloppe belge à droite : l'adresse commence au milieu de la page. */
const ADDRESS = p(`${m('patient.destinataire')}<br>${m('patient.adresse')}`, 'margin-left: 8.75cm');
const DATE = p(joinPhrases([m('medecin.ville'), m('date.jour')], LANG === 'nl' ? ', ' : ', le '));
const HELLO = p(`${m('patient.appel')},`);
const SIGNATURE = p() + p(m('medecin.signature')) + p(m('medecin.nom'));
const OPENING = ADDRESS + p() + DATE;
const subject = (text) => p(`<strong>${tr(text)}</strong>`);
const CONCERNS = subject(`Concerne : ${m('patient.nom_complet')}, ${m('patient.ne')} le ${m('patient.naissance')}`);

const SECTIONS = [['motif', 'Motif'], ['anamnese', 'Anamnèse'], ['examen', 'Examen'], ['mesures', 'Mesures'], ['diagnostic', 'Diagnostic'], ['traitement', 'Traitement et suivi']];
/** Rapport d'un spécialiste. `parts` : le HTML de chaque rubrique ; une rubrique vide n'est pas écrite. */
const report = (parts) => p(m('patient.medecin_traitant'), 'margin-left: 8.75cm') + p() + DATE + CONCERNS
  + p('Cher confrère, chère consœur,')
  + p(`J’ai reçu ${m('patient.nom_complet')} en consultation le ${parts.date}.`)
  + SECTIONS.filter(([key]) => parts[key]).map(([key, title]) => p(`<strong>${tr(title)}</strong><br>${parts[key]}`)).join('')
  + p('Je reste à votre disposition et vous prie d’agréer mes salutations confraternelles.')
  + p() + p(m('medecin.signature')) + p(`${m('medecin.nom')}<br>${m('medecin.specialite')}`);

/**
 * Lettres prêtes à compléter. `needs` : droits nécessaires pour ses macros.
 * `reason` : pourquoi les patients la reçoivent, pour respecter ceux qui refusent les rappels.
 */
export const MODELS = [
  { key: 'vierge', name: 'Page blanche', hint: 'Sans texte', title: 'Nouvelle lettre', html: '<p></p>' },
  { key: 'simple', name: 'Lettre à un patient', hint: 'Adresse, date et formule de politesse prêtes', title: 'Lettre à un patient', html: OPENING + HELLO + p('Votre texte ici.') + p('Je vous prie d’agréer mes salutations distinguées.') + SIGNATURE },
  {
    key: 'grippe', name: 'Vaccin contre la grippe', hint: 'Invitation pour un groupe', title: 'Vaccin contre la grippe', reason: 'rappels',
    html: OPENING + subject('Votre vaccin contre la grippe') + HELLO
      + p('La saison de la grippe approche. Le vaccin est conseillé chaque année à partir de 65 ans, pendant la grossesse et en cas de maladie chronique.')
      + p(`Pour prendre rendez-vous, appelez le ${m('medecin.telephone')}. Si vous avez déjà été vacciné(e) ailleurs, dites-le-nous : nous le noterons dans votre dossier.`)
      + p('Si vous ne souhaitez plus recevoir ce type de rappel, il suffit de nous le dire.')
      + p('Cordialement,') + SIGNATURE,
  },
  {
    key: 'rendezvous', name: 'Rendez-vous', hint: 'Avec la date et l’heure du prochain', title: 'Votre rendez-vous',
    html: OPENING + subject('Votre rendez-vous') + HELLO
      + p(`Vous avez rendez-vous le <strong>${m('rdv.date')}</strong> à <strong>${m('rdv.heure')}</strong>.`)
      + table([row(['Où', m('medecin.adresse')]), row(['À prendre avec vous', 'Votre carte d’identité et la liste de vos médicaments'])])
      + p(`En cas d’empêchement, prévenez-nous au moins 24 heures à l’avance au ${m('medecin.telephone')}.`)
      + p('Cordialement,') + SIGNATURE,
  },
  {
    key: 'paiement', name: 'Rappel de paiement', hint: 'Montant, factures et numéro de compte', title: 'Rappel de paiement', needs: 'billing',
    html: OPENING + subject('Rappel de paiement') + HELLO
      + p('Sauf erreur de notre part, le montant ci-dessous n’a pas encore été payé.')
      + table([row(['Factures', 'Montant à payer'], 'th'), row([m('facture.liste'), `<strong>${m('facture.du')}</strong>`])])
      + p(`Merci de verser ce montant avant le ${m('date.echeance')} :`)
      + table([row(['Compte', m('medecin.iban')]), row(['Au nom de', m('medecin.nom')]), row(['Communication', m('facture.numeros')])])
      + p('Si vous avez payé entre-temps, ne tenez pas compte de cette lettre. En cas de difficulté, parlez-nous-en : nous chercherons une solution.')
      + p('Cordialement,') + SIGNATURE,
  },
  {
    key: 'absence', name: 'Fermeture du cabinet', hint: 'Congé ou changement d’horaire', title: 'Fermeture du cabinet',
    html: OPENING + subject('Fermeture du cabinet') + HELLO
      + p('Le cabinet sera fermé du … au … inclus.')
      + p('Pendant cette période, vous pouvez vous adresser à : …')
      + p('Le soir, le week-end et les jours fériés, appelez le médecin de garde au 1733. En cas d’urgence vitale, appelez le 112.')
      + p('Pensez à demander vos ordonnances avant la fermeture.')
      + p('Cordialement,') + SIGNATURE,
  },
  {
    key: 'confrere', name: 'Lettre à un confrère', hint: 'Antécédents, traitements et allergies repris du dossier', title: 'Lettre à un confrère', needs: 'medical',
    html: p('Dr …<br>Service …<br>Adresse …', 'margin-left: 8.75cm') + p() + DATE
      + CONCERNS
      + p('Cher confrère, chère consœur,')
      + p(`Je vous adresse ${m('patient.nom_complet')} pour : …`)
      + table([row(['Antécédents', m('dossier.problemes')]), row(['Traitements en cours', m('dossier.traitements')]), row(['Allergies', m('dossier.allergies')])])
      + p('Histoire et examen : …') + p('Je vous remercie de votre avis et vous prie d’agréer mes salutations confraternelles.') + SIGNATURE,
  },
  {
    key: 'rapport', name: 'Rapport au médecin traitant', hint: 'Rempli avec la dernière consultation du patient', title: 'Rapport au médecin traitant', needs: 'medical',
    html: report(Object.fromEntries(['date', 'motif', 'anamnese', 'examen', 'diagnostic', 'traitement'].map((key) => [key, m(`consultation.${key}`)]))),
  },
];

const written = (text) => escapeHtml((text || '').trim()).replace(/\r?\n/g, '<br>');
/**
 * Le même rapport, avec le texte d'une consultation précise : le médecin peut le corriger avant de l'envoyer.
 *
 * @param {object} consultation
 * @param {string} mesures  celles de la consultation, une par ligne
 */
export const reportOf = (consultation, mesures = '') => report({
  date: written(MACROS['consultation.date'].value({ data: { consultation } })),
  motif: written(consultation.motif), anamnese: written(consultation.anamnese), mesures: written(mesures),
  examen: written(consultation.examen_clinique), diagnostic: written(consultation.diagnostic), traitement: written(consultation.prescriptions),
});

/** « Dr … » : une place laissée par le modèle, que personne n'a encore remplie. */
export const hasBlanks = (html) => /(^|\s)…/.test(html.replace(/<[^>]+>/g, ' '));

export const modelOf = (key) => MODELS.find((model) => model.key === key) || MODELS[0];
/** Modèles que cette personne peut remplir. */
export const modelsFor = (rights) => MODELS.filter(({ needs }) => !needs || rights[needs]);
