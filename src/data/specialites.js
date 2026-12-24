/**
 * Les médecins de FluxMed : leur spécialité, et les codes INAMI de leur consultation au cabinet.
 *
 * `inami` : trois derniers chiffres du numéro INAMI (« code de compétence »), d'après
 * https://www.inami.fgov.be/SiteCollectionDocuments/codes_competences_medecins.pdf ; vide quand
 * l'INAMI ne reconnaît pas la discipline. `competences` : noms de la table des qualifications
 * (GROUPS de src/data/tarifs/specialistes.js). `code` et `accredited` : consultation du médecin
 * non accrédité et du médecin accrédité ; absents quand il n'y en a pas de propre à la spécialité.
 * tests/unit/specialites.test.js compare chaque code au libellé officiel.
 *
 * `name` est enregistré dans le compte (User.specialite) : ne pas le changer sans reprendre les comptes.
 */
const specialty = (name, inami, competences, code, accredited, label = name) => ({ name, label, inami: inami.split(' ').filter(Boolean), competences, code, accredited });

export const GENERAL_PRACTICE = 'Médecine Générale';

export const SPECIALTIES = [
  specialty('Anatomie pathologique', '087 870 875', []),
  specialty('Anesthésie-réanimation', '010 100 101 109 119', ['ANEST', 'ANEST_ALGO'], '105453', '105475'),
  specialty('Biologie clinique', '086 860 861 862 867 868', ['BIOLOGY', 'BIOLOGY_HEMATO', 'BIOLOGY_MICROBIO'], '105851', '105873'),
  specialty('Cardiologie', '073 730 734 737 738 739', ['CARDIO'], '102093', '102594'),
  specialty('Chirurgie', '014 140 145 149 153', ['CHIR'], '101275', '101290'),
  specialty('Chirurgie orthopédique', '048 480 481 489 494 496', ['ORTHO', 'ORTHOCHIR'], '105652', '105674'),
  specialty('Chirurgie plastique', '021 210 222', ['CHIR'], '105534', '105556'),
  specialty('Dermatologie', '055 550', ['DERMATO'], '102734', '102756'),
  specialty('Endocrino-diabétologie', '583 600', ['INTERN_ENDOC', 'ENDOC', 'INTERN'], '102255', '102874'),
  specialty('Gastro-entérologie', '065 650 653 659', ['GASTRO', 'GASTRO_ONCO'], '102115', '102616'),
  specialty('Génétique clinique', '081 810 811', ['GENETICA'], '106455', '106470'),
  specialty('Gériatrie', '018 180 182 184', ['GERIATRY'], '102896', '102911'),
  specialty('Gynécologie-obstétrique', '034 340 348', ['GYN'], '105571', '105593'),
  specialty('Hématologie', '598 599 603', ['INTERN_HEMATO', 'INTERN'], '102314', '102336'),
  specialty('Hématologie et oncologie pédiatriques', '698', ['CHILD_HEMATO_ONCO', 'CHILD'], '102351', '102373'),
  specialty('Médecine aiguë', '080 800', ['ACUTE'], '105770', '105792'),
  specialty("Médecine d'assurance et expertise", '', []),
  specialty("Médecine d'urgence", '090 900', ['URGENT'], '105814', '105836'),
  specialty('Médecine du sport', '', []),
  specialty('Médecine du travail', '', []),
  specialty('Médecine interne', '058 580 582 584 585 586 587 589 591 593 597', ['INTERN'], '102034', '102550'),
  specialty('Médecine légale', '', []),
  specialty('Médecine nucléaire', '097 970 978 983 985 987 988 989 994 995 996 997', ['NUCLEAR'], '105976', '105991'),
  specialty('Médecine physique et réadaptation', '083 830 831 834 836', ['PHYSIO', 'REVA'], '105416', '105431'),
  specialty('Néphrologie', '590 601 602', ['INTERN_NEFRO', 'INTERN'], '101592', '101614'),
  specialty('Neurochirurgie', '017 170 174 179 192', ['NEUROCHIR'], '105490', '105512'),
  specialty('Neurologie', '077 770 774 779', ['NEURO', 'NEURO_REVA'], '102174', '102675'),
  specialty('Neuropédiatrie', '691 696', ['CHILD_NEURO', 'CHILD', 'NEURO'], '103456', '103471'),
  specialty('Neuropsychiatrie', '760 764', ['NEUROPSY', 'NEURO', 'PSYCHIAT'], '102211', '102712'),
  specialty('Oncologie médicale', '066 660 668', ['ONCO'], '102270', '102292'),
  specialty('Ophtalmologie', '037 370 374 378 398', ['OPHTHALMO'], '105733', '105755'),
  specialty('Oto-rhino-laryngologie (ORL)', '041 410 414 422', ['OTHORHINO'], '105372', '105394'),
  specialty('Pédiatrie', '069 689 690 693 694 699', ['CHILD'], '102071', '102572'),
  specialty('Pneumologie', '062 620 623 624 628 629', ['PNEUMO', 'PNEUMO_ONCO'], '102130', '102631'),
  specialty('Psychiatrie', '078 780 784 788', ['PSYCHIAT'], '102196', '102690'),
  specialty('Psychiatrie infanto-juvénile', '', ['PSYCHIAT'], '102196', '102690'),
  specialty('Radiodiagnostic', '093 930 939', ['RX'], '105895', '105910'),
  specialty('Radiothérapie-oncologie', '096 960', ['RADIO_ONCO'], '105932', '105954'),
  specialty('Rhumatologie', '079 790 794 795 796 798 799', ['RHEUMA'], '102152', '102653'),
  specialty('Stomatologie', '052 520', ['STOMA'], '105696', '105711'),
  specialty('Urologie', '045 450 454', ['UROLOGY', 'UROLOGY_REVA'], '105615', '105630'),
];

/** Toute la liste, dans l'ordre où on la propose. « Autre » garde la valeur des anciens comptes. */
export const ALL_SPECIALTIES = [
  specialty(GENERAL_PRACTICE, '001 002 003 004 005 006 008', ['GENERALISTE'], '101032', '101076', 'Médecine générale'),
  ...SPECIALTIES,
  specialty('Autre', '', ['SPEC'], '102012', '102535', 'Autre spécialité'),
];

/** Spécialité que donnent les trois derniers chiffres du numéro INAMI, ou null s'ils n'en disent rien. */
export const specialtyFromInami = (digits) => ALL_SPECIALTIES.find((s) => s.inami.includes(digits.slice(8))) || null;
export const findSpecialty = (name) => ALL_SPECIALTIES.find((s) => s.name === name) || null;
/** Reçoit des patients envoyés par un généraliste. Une spécialité inconnue ne dit rien. */
export const isSpecialist = (user) => !!findSpecialty(user?.specialite) && user.specialite !== GENERAL_PRACTICE;

/** Noms en français des compétences qui peuvent attester un code, sans répétition. */
export function competenceLabels(competences) {
  const names = (competence) => {
    if (competence === 'GENERALISTE') return ['médecine générale'];
    const main = SPECIALTIES.filter((s) => s.competences[0] === competence);
    return (main.length ? main : SPECIALTIES.filter((s) => s.competences.includes(competence))).map((s) => s.label.toLowerCase());
  };
  return [...new Set(competences.flatMap(names))];
}

/**
 * Ce code est-il pour ce médecin ?
 *
 * @param {string[] | null} competences  voir competencesOf (tarifs.js)
 * @param {string} name  spécialité du médecin
 * @returns {'own' | 'open' | 'other'}  « own » : propre à sa spécialité, ou code personnel ;
 *   « open » : à tout médecin ou à tout spécialiste, ou spécialité que l'INAMI ne connaît pas ;
 *   « other » : l'INAMI le prévoit pour d'autres
 */
export function fitOf(competences, name) {
  if (!competences) return 'own';
  const own = findSpecialty(name)?.competences || [];
  if (competences.some((c) => own.includes(c))) return 'own';
  if (!own.length) return 'open';
  return competences.includes('MEDECIN') || (competences.includes('SPEC') && name !== GENERAL_PRACTICE) ? 'open' : 'other';
}
