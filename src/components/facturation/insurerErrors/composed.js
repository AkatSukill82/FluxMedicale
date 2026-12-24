/**
 * Explication composée pour les codes sans texte écrit à la main.
 *
 * Structure d'un code (instructions INAMI, annexe 5.1) : 2 chiffres pour la partie du
 * fichier, 2 pour la donnée en cause, 2 caractères pour la sorte d'erreur.
 * On ne dit que ce que le code et son libellé officiel permettent de dire.
 */
export const PARTS = {
  10: "le début de l'envoi", 20: 'le début de la facture', 21: "la lecture de la carte d'identité à l'hôpital",
  30: "les journées d'hôpital et les forfaits", 40: 'les médicaments et produits', 50: 'les prestations',
  51: 'la confirmation de tarif', 52: "la lecture de la carte d'identité", 80: 'la fin de la facture', 90: "la fin de l'envoi",
};

const HOSPITAL_ID = "le numéro de l'hôpital";
const LINE = {
  '03': 'la sorte de prestation', '04': 'le code de prestation', '05': 'la date de début des soins', '06': 'la date de fin des soins',
  '07': 'le numéro de mutuelle du patient', '08': 'le numéro national du patient', '09': 'le sexe du patient', 10: "l'indication d'accouchement",
  11: 'le lien avec le compte bancaire', 12: "l'indication de nuit ou de week-end", 13: "le code du service de l'hôpital", 14: 'le lieu des soins',
  15: 'le numéro INAMI du médecin', 16: 'le rôle du médecin', 17: 'la prestation liée', 19: 'la part de la mutuelle',
  20: 'la date de la prescription', 22: 'le nombre de prestations', 23: 'la dérogation pour plusieurs prestations', 24: 'le numéro INAMI du prescripteur',
  26: 'le lien avec le prescripteur', 27: 'la part du patient', 28: 'la référence interne de la facture', 29: 'le numéro de la dent', 30: 'le supplément',
  32: 'la justification', 33: 'la raison du montant payé par le patient', 34: 'le membre traité', 35: 'le conventionnement', 36: "l'heure des soins",
  38: 'le numéro de celui qui a administré le sang', 39: "l'attestation d'administration de sang", 41: 'le numéro du bon ou du sac de sang',
  43: "le code de l'implant", 44: 'le nom du produit', 46: 'le plafond appliqué', 47: 'la valeur de base de la prestation', 48: "l'indication de transplantation",
  49: 'le numéro INAMI du deuxième soignant', 50: 'le pourcentage du forfait ou la lecture de la carte', 51: "le site de l'hôpital",
  52: 'le numéro de la prescription de renvoi', 53: 'le numéro de la course en ambulance', 54: "l'indication GPS ou le montant global de l'hôpital",
  55: "le code de notification de l'implant", 57: "le code d'enregistrement", 98: "l'indication de TVA",
};
const INVOICE = {
  '03': "l'autorisation de tiers payant", '04': "l'heure d'admission à l'hôpital", '05': "la date d'admission à l'hôpital", '06': "la date de sortie de l'hôpital",
  '07': 'le numéro de mutuelle du patient', '08': 'le numéro national du patient', '09': 'le sexe du patient', 10: 'la sorte de facture', 11: "l'indication de premier envoi ou de renvoi",
  13: "le code du service de l'hôpital", 14: 'le numéro INAMI de celui qui facture', 15: HOSPITAL_ID, 16: "l'indication de facture tardive", 17: 'la cause des soins',
  18: 'le numéro de la mutuelle qui reçoit la facture', 19: "le numéro d'admission", 20: "la date de l'accord de rééducation", 22: "l'heure de sortie de l'hôpital", 24: 'le numéro de la facture',
  26: 'la réduction sociale', 27: "le statut d'assuré (CT1/CT2)", 29: 'le numéro de la première facture', 32: 'la sorte de numéro du patient', 34: 'le numéro du premier envoi',
  37: 'le numéro de mutuelle de la première facture', 38: 'la référence de la mutuelle pour la première facture', 41: 'le mois de la première facture',
  42: 'le numéro de réponse de la mutuelle', 43: 'le numéro de réponse de la mutuelle', 44: 'le numéro de réponse de la mutuelle', 45: 'le numéro de réponse de la mutuelle',
  47: 'la date de la facture', 49: 'la référence de la mutuelle pour la première facture', 52: "le numéro d'admission de la mère",
  53: "le début de la période d'assurance", 54: "la fin de la période d'assurance", 55: 'la date de la réponse de la mutuelle',
  56: 'le maximum à facturer de cette année', 57: "le maximum à facturer de l'année passée", 58: "le maximum à facturer d'il y a deux ans",
};
const SENDING = {
  '03': 'le nombre de comptes bancaires', '04': 'la version du fichier', '05': 'le montant total', '07': "le numéro de l'envoi", '09': 'la sorte de support', 10: 'le format du décompte',
  13: "la sorte d'envoi", 14: 'le numéro INAMI de celui qui facture', 15: "le numéro d'accord entre la maison de repos et les mutuelles", 18: 'la profession de celui qui facture',
  22: "l'année de facturation", 23: 'le mois de facturation', 25: "la date de création de l'envoi", 27: "le numéro d'entreprise (BCE)", 31: 'le BIC du compte bancaire', 36: "l'IBAN du compte bancaire",
  43: 'le BIC du deuxième compte', 49: "l'IBAN du deuxième compte",
};
const DATA = {
  10: SENDING,
  20: INVOICE,
  21: {
    '03': 'l\'heure de lecture de la carte', '04': 'la date des soins', '05': 'la façon de lire la carte', '06': "le document d'identité", '07': "la raison d'utilisation d'une vignette",
    '08': "la raison d'un encodage à la main", '09': 'le numéro de la carte', 10: "l'indication d'urgence", 11: 'la date de lecture de la carte',
  },
  30: { ...LINE, '03': 'la sorte de journée', '04': "le code de la journée d'hôpital ou du forfait", 15: "le numéro de l'établissement", 22: 'le nombre de journées', 24: 'le montant indicatif du séjour', 32: "l'exception au tiers payant", 47: "la date de l'accord" },
  40: {
    ...LINE, '04': 'la catégorie du médicament', 12: 'la lecture de la carte', 15: "le numéro de l'établissement", 16: "l'indication de médicament gratuit", 22: "le nombre d'unités", 23: "l'unité du produit",
    32: "l'exception au tiers payant", 34: "l'exception pour un traitement préventif", 36: "l'indication de prescription en DCI", 37: 'la forme de la préparation magistrale', 38: "le numéro de l'office de tarification",
    39: 'la part théorique du patient', 40: 'le numéro du produit', 42: 'le nom du produit', 47: "la date de l'accord", 49: 'le numéro du pharmacien', 50: 'l\'année de naissance',
  },
  50: LINE,
  51: { ...LINE, 27: "le statut d'assuré (CT1/CT2)", 42: 'le numéro de confirmation du tarif', 43: 'le numéro de confirmation du tarif', 44: 'le numéro de confirmation du tarif', 45: 'le numéro de confirmation du tarif', 55: 'la date de confirmation du tarif' },
  52: {
    '03': "la raison d'un encodage à la main", '04': 'le code de prestation', '05': 'la date des soins', '06': 'la date de lecture de la carte', '08': 'le numéro national du patient', '09': 'la façon de lire la carte',
    10: "le document d'identité", 11: "la raison d'utilisation d'une vignette", 12: 'l\'heure de lecture de la carte', 15: 'le numéro INAMI du médecin', 16: 'le numéro de la carte',
    17: 'le numéro du document justificatif', 18: "le numéro de l'appareil", 19: "le numéro d'accord",
  },
  80: { ...INVOICE, 15: 'le total du deuxième compte', 19: 'le total de la mutuelle', 20: 'la date de la facture', 27: 'le total des parts patient', 30: 'le total des suppléments', 38: "l'acompte", 98: 'le code de contrôle de la facture' },
  90: { ...SENDING, 15: 'le total du deuxième compte', 19: 'le total de la mutuelle' },
};

/** Nom courant de la donnée en cause, ou null si la case n'est pas utilisée. */
export function dataName(code) {
  const zone = code.slice(2, 4);
  if (zone === '01') return 'une ligne du fichier';
  return DATA[code.slice(0, 2)]?.[zone] || null;
}

/** Sans accents ni majuscules : en JavaScript, `\b` ne reconnaît pas la fin de « autorisé ». */
export const plain = (text) => text.replace(/≠/g, ' different ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[’']/g, ' ').toLowerCase();

/** À qui s'adresse surtout le code, quand ce n'est pas un médecin généraliste. */
const AUDIENCES = [
  [/infirmi|aide soignant|soins \(?in\)?directs|soins directs/, 'les infirmiers'],
  [/dentaire|dentiste|\bdent\b|\bctd\b/, 'les dentistes'],
  [/\bkine/, 'les kinésithérapeutes'],
  [/\bsang\b|implant|transplantation|capteur/, 'les hôpitaux et les centres spécialisés'],
  [/biologie clinique|laboratoire/, 'les laboratoires'],
  [/numero de course|\bgps\b/, 'le transport en ambulance'],
  [/accreditation cin/, 'les maisons de repos'],
  [/interne place|\bmaf\b|carenet 72|\btype 21\b|enregistrements 21\b|\bet21\b/, 'les hôpitaux'],
  [/hospitali|hopital|admission|sortie|reeducation|sejour|chambre|721 ?bis|global prospectif|54b|oncologique|norme plafond|valeur de base|ct doit|mammaire/, 'les hôpitaux'],
];
const PART_AUDIENCES = { 21: 'les hôpitaux', 30: 'les hôpitaux, les maisons de repos et les forfaits', 40: 'les pharmacies et les hôpitaux' };

// Premier motif trouvé dans le libellé officiel (sans accents) : [motif, titre, pourquoi, erreur du fichier ?]
// {x} : la donnée en cause ; {X} : la même, avec une majuscule.
const KINDS = [
  [/^chiffres? de controle/, 'Fichier abîmé ou mal calculé', 'Le code de contrôle du fichier ne correspond pas à son contenu.', true],
  [/^(type d enregistrement|numero d ordre|enregistrement de type \d+ (non|et))/, 'Fichier mal assemblé', "Les lignes du fichier ne se suivent pas dans l'ordre prévu, ou l'une d'elles manque.", true],
  [/^contenu (de la )?zone.*different/, 'Case remplie à tort', 'Une case du fichier qui doit rester vide a été remplie.', true],
  [/^contenu different/, 'Deux valeurs différentes : {x}', 'La même facture donne deux valeurs différentes pour {x}.', true],
  [/signe|premiere position|montant signe/, 'Montant mal écrit', "Un signe plus ou moins manque ou se contredit : {x}.", true],
  [/non numerique|format errone|premiers? chiffres?|dernier chiffre|positions?|structure du|parties? \w.* differentes?/, 'Donnée illisible : {x}', "Dans le fichier, {x} n'a pas la forme prévue.", true],
  [/check digit|check-digit/, 'Faute de frappe : {x}', 'Les chiffres de contrôle ne correspondent pas : {x} contient une erreur.', false],
  [/inconnu|pas trouve|pas connu|n existe pas/, 'Inconnu de la mutuelle : {x}', 'La mutuelle ne trouve pas {x} dans ses fichiers.', false],
  [/perime|cloture|sanction/, 'Donnée qui n\'est plus valable : {x}', "Pour la mutuelle, {x} n'est plus valable.", false],
  [/pour (laquelle|lequel) .*(accord|demande|notification)/, 'Accord manquant : {x}', "Un accord, une demande ou une notification au médecin-conseil est nécessaire pour {x}. La mutuelle ne l'a pas.", false],
  [/doit etre egale? a (0|zero)|\bpresente?s? .*\babsente?/, 'Information en trop : {x}', "La facture donne {x} alors que ce n'est pas prévu dans ce cas.", false],
  [/\b(absente?s?|fait defaut|manque|manquant|egale? a (0|zero))\b/, 'Information manquante : {x}', 'Il manque {x}, ou la donnée est incomplète.', false],
  [/\b(presente?s?|rempli)\b/, 'Information en trop : {x}', "La facture donne {x} alors que ce n'est pas prévu dans ce cas.", false],
  [/\b(posterieure?|anterieure?|precede)\b/, 'Dates qui se contredisent', '{X} ne va pas avec une autre date de la facture.', false],
  [/\bnon (autorise|permis)/, 'Valeur refusée : {x}', "La valeur envoyée pour {x} n'est pas admise.", false],
  [/incompatible|incorrect|errone|different|pas egal|[=<>]/, 'Donnée qui ne va pas : {x}', '{X} ne va pas avec le reste de la facture ou avec le dossier de la mutuelle.', false],
];

const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const fill = (template, name) => template.replaceAll('{x}', name).replaceAll('{X}', upper(name));

const TECHNICAL = "C'est une erreur technique du fichier : rien à corriger dans l'attestation. Envoyez ce code au support du logiciel.";
const UNCLEAR = 'Lisez le libellé officiel ci-dessous. Si rien ne vous paraît faux, appelez la mutuelle avec ce code et le numéro de la facture.';

/** @param twin explication écrite pour la même erreur dans la partie « prestations », si elle existe */
export function compose({ code, removed, fr }, twin) {
  if (/^Réservé/i.test(fr)) {
    return {
      titre: 'Code réservé, pas encore utilisé',
      pourquoi: "L'INAMI garde ce numéro pour plus tard. Il ne décrit aucune erreur pour le moment.",
      quoiFaire: 'Vous ne devriez pas le recevoir. Vérifiez que le code est bien recopié, puis appelez la mutuelle.',
      qui: 'A',
    };
  }
  const label = plain(fr);
  // Une centaine de codes « lieu de prestation » disent tous la même chose : ce soin se facture ailleurs qu'au cabinet.
  if (/^5014/.test(code) && /^lieu (de prestation incompatible avec (le )?\(pseudo-\)code|doit etre)/.test(label)) {
    return {
      titre: "Code réservé à un autre type d'établissement",
      pourquoi: "Cette prestation ne se facture que depuis un établissement précis (hôpital, centre reconnu, laboratoire...).",
      quoiFaire: 'Vérifiez le code de prestation. Si ce n\'est pas le bon, corrigez-le, puis renvoyez.',
      qui: 'M',
      ou: 'attestation',
    };
  }
  const isOldCard = /carte sis/.test(label);
  const name = isOldCard ? "l'ancienne carte SIS" : dataName(code) || 'une donnée de la facture';
  const kind = KINDS.find(([pattern]) => pattern.test(label));
  const technical = !!kind?.[3];
  const reader = PART_AUDIENCES[code.slice(0, 2)] || AUDIENCES.find(([pattern]) => pattern.test(label))?.[1];
  const parts = {
    titre: twin?.titre || (kind ? fill(kind[1], name) : `Refus lié à : ${name}`),
    pourquoi: twin?.pourquoi || (kind ? fill(kind[2], name) : `La mutuelle a trouvé un problème avec ${name}. Le libellé officiel donne le détail.`),
    quoiFaire: technical ? TECHNICAL : UNCLEAR,
    qui: technical ? 'L' : 'S',
  };
  if (reader) {
    parts.pourquoi += ` Ce code vise surtout ${reader}.`;
    if (!technical) {
      parts.quoiFaire = 'Un médecin généraliste ne devrait pas le recevoir pour une consultation. Envoyez-le au support du logiciel.';
      parts.qui = 'L';
    }
  }
  if (removed) parts.pourquoi += " Ce code n'est plus utilisé : seul un ancien décompte peut encore le citer.";
  return parts;
}
