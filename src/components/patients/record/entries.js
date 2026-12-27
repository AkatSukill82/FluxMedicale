import { fold } from '../../measures/formula.js';
import { actOf, WOUND_FIELDS } from '../../nursing/acts.js';
import { tr } from '../../../i18n/translate.js';

/** Ce qui se lit au milieu du dossier, dans l'ordre des filtres. */
export const KINDS = [
  { key: 'consultation', label: 'Consultation', filter: 'Consultations' },
  { key: 'labo', label: 'Labo', filter: 'Labo' },
  { key: 'ordonnance', label: 'Ordonnance', filter: 'Ordonnances' },
  { key: 'document', label: 'Document', filter: 'Documents' },
  { key: 'soin', label: 'Soin infirmier', filter: 'Soins' },
];
export const kindOf = (key) => KINDS.find((kind) => kind.key === key);

/** Jour et heure locaux : un labo daté sans heure et une consultation du soir se rangent ensemble. */
const momentOf = (value) => {
  const date = value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
const dayOf = (date) => (date ? [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-') : '');

const entry = (kind, record, { date, title, author, fields }) => {
  const moment = momentOf(date);
  const written = fields.filter(([, text]) => String(text || '').trim()).map(([label, text]) => [label, String(text).trim()]);
  return {
    id: `${kind}:${record.id}`, kind, record, title: title?.trim() || '', author,
    time: moment?.getTime() ?? 0, day: dayOf(moment), fields: written,
    text: fold([title, ...written.map(([, text]) => text)].filter(Boolean).join('\n')),
  };
};

const STATES = { brouillon: 'Brouillon', signe: 'Finalisée', envoye: 'Envoi simulé', delivre: 'Délivrée', annule: 'Annulée', expire: 'Expirée' };
/** Ordonnance de l'ancien écran « Ordonnances électroniques », lue comme les autres. L'envoi y était simulé. */
const fromElectronic = ({ medicaments, statut, ...rest }) => ({
  ...rest, etat_electronique: STATES[statut] || STATES.brouillon,
  medicaments: (medicaments || []).map(({ nom, dosage, posologie, duree_jours, instructions }) => ({
    nom_produit: [nom, dosage && !nom?.includes(dosage) && dosage].filter(Boolean).join(' '), posologie, instructions, duree_traitement: duree_jours ? `${duree_jours} jours` : '',
  })),
});

/** Texte lisible d'un document mis en page. */
export const textOf = (html) => String(html || '')
  .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

const drugLine = (drug) => [drug.nom_produit || drug.product_name || drug.name, drug.posologie, drug.duree_traitement].filter(Boolean).join(', ');

/**
 * Tout ce qui a été fait pour un patient, du plus récent au plus ancien.
 *
 * @param {object} record  { consultations, reports, prescriptions, electronic (ordonnances électroniques simulées), documents (écrits dans l'app), files (reçus ou ajoutés), cares (soins infirmiers) }
 * @returns {{ id, kind, record, title, author, time, day, fields: [string, string][], text }[]}
 */
export function buildEntries({ consultations = [], reports = [], prescriptions = [], electronic = [], documents = [], files = [], cares = [] }) {
  return [
    ...consultations.map((c) => entry('consultation', c, {
      date: c.date_consultation, title: c.motif, author: c.medecin_email,
      fields: [['Anamnèse', c.anamnese], ['Examen clinique', c.examen_clinique], ['Diagnostic', c.diagnostic], ['Traitement et suivi', c.prescriptions]],
    })),
    ...reports.map((r) => entry('labo', r, {
      date: r.sample_date, title: r.laboratory_name, author: r.prescriber_email,
      fields: [['Résultats', (r.results || []).map(({ name, value, unit }) => [name, value, unit].filter(Boolean).join(' ')).join(', ')], ['Remarque', r.notes]],
    })),
    ...[...prescriptions, ...electronic.map(fromElectronic)].map((p) => entry('ordonnance', p, {
      date: p.date_prescription, title: (p.medicaments || []).map((drug) => drug.nom_produit || drug.product_name || drug.name).filter(Boolean).join(', '), author: p.medecin_email,
      fields: [['Médicaments', (p.medicaments || []).map(drugLine).join('\n')]],
    })),
    ...documents.map((d) => entry('document', d, { date: d.created_date, title: d.title, author: d.created_by, fields: [['Contenu', textOf(d.content_html)]] })),
    ...files.map((f) => entry('document', f, {
      date: f.document_date || f.created_date, title: f.title || f.file_name, author: f.medecin_email || f.created_by, fields: [['Description', f.description], ['Mots-clés', f.tags?.join(', ')]],
    })),
    ...cares.filter((care) => !care.retire_le).map((care) => entry('soin', care, {
      date: care.fait_le, title: (care.actes || []).map((act) => tr(actOf(act).label)).join(', '),
      fields: [...WOUND_FIELDS.map(([key, label]) => [label, care.plaie?.[key]]), ['Observations', care.observations]],
    })),
  ].sort((a, b) => b.time - a.time);
}
