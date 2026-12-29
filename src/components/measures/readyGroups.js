/**
 * Groupes de mesures prêts à l'emploi : des valeurs à encoder ou à choisir, sans aucun calcul. Une formule médicale
 * livrée par FluxMed pourrait en faire un dispositif médical (règlement UE 2017/745, règle 11) :
 * c'est le médecin qui écrit les siennes. Katz (scales.js) sert à demander un forfait, pas à soigner.
 *
 * `specialties` : noms de src/data/specialites.js à qui le groupe est proposé dans la consultation ; vide pour ceux
 * qui servent à tous. Le même nom garde partout la même unité : il fait une seule courbe.
 */
const YES_NO = ['Oui', 'Non'];
const GRADES = ['I', 'II', 'III', 'IV'];
const STRIP = ['Non', 'Traces', '+', '++', '+++'];
const TYMPANOGRAM = ['A', 'As', 'Ad', 'B', 'C'];

const GROUPS = [
  ['Sport', ['Médecine du sport'], [['Pli biceps', 'mm'], ['Pli triceps', 'mm'], ['Pli sous-scapulaire', 'mm'], ['Pli supra-iliaque', 'mm'], ['Masse grasse', '%'], ['Fréquence maximale mesurée', '/min'], ['VO2max', 'ml/min/kg']]],
  ['Tours', [], [['Tour de taille', 'cm'], ['Tour de hanches', 'cm'], ['Tour de mollet', 'cm']]],
  ['Souffle', ['Pneumologie'], [['Débit de pointe', 'L/min'], ['VEMS', 'L'], ['CVF', 'L']]],
  ['Suivi du diabète', ['Endocrino-diabétologie', 'Médecine interne'], [['Tour de taille', 'cm'], ['Examen des pieds', '', ['Normal', 'Pas normal']], ['Tabac', '', ['N\'a jamais fumé', 'A arrêté', 'Fume']]]],
  ['Cœur', ['Cardiologie'], [
    ['Fraction d\'éjection', '%'], ['Pression pulmonaire systolique', 'mmHg'], ['Oreillette gauche', 'mm'], ['Septum', 'mm'], ['Intervalle PR', 'ms'], ['Durée du QRS', 'ms'], ['QT corrigé', 'ms'],
    ['Rythme', '', ['Sinusal', 'Fibrillation auriculaire', 'Stimulé', 'Autre']], ['Classe NYHA', '', GRADES],
  ]],
  ['Yeux', ['Ophtalmologie'], [
    ['Acuité, œil droit', 'sur 10'], ['Acuité, œil gauche', 'sur 10'], ['Tension, œil droit', 'mmHg'], ['Tension, œil gauche', 'mmHg'], ['Cornée, œil droit', 'µm'], ['Cornée, œil gauche', 'µm'],
    ['Sphère, œil droit', 'D'], ['Cylindre, œil droit', 'D'], ['Axe, œil droit', '°'], ['Sphère, œil gauche', 'D'], ['Cylindre, œil gauche', 'D'], ['Axe, œil gauche', '°'], ['Addition de près', 'D'],
  ]],
  ['Audition', ['Oto-rhino-laryngologie (ORL)'], [
    ['Perte, oreille droite', 'dB'], ['Perte, oreille gauche', 'dB'], ['Parole comprise, oreille droite', '%'], ['Parole comprise, oreille gauche', '%'],
    ['Tympanogramme droit', '', TYMPANOGRAM], ['Tympanogramme gauche', '', TYMPANOGRAM],
  ]],
  ['Gynécologie', ['Gynécologie-obstétrique'], [['Endomètre', 'mm'], ['Ovaire droit', 'mm'], ['Ovaire gauche', 'mm'], ['Follicules à droite', ''], ['Follicules à gauche', '']]],
  ['Visite de grossesse', ['Gynécologie-obstétrique'], [
    ['Hauteur utérine', 'cm'], ['Cœur du bébé', '/min'], ['Poids estimé du bébé', 'g'], ['Longueur du col', 'mm'],
    ['Présentation du bébé', '', ['Tête', 'Siège', 'Transverse']], ['Le bébé bouge', '', YES_NO], ['Protéines dans les urines', '', STRIP], ['Sucre dans les urines', '', STRIP],
  ]],
  ['Vessie et prostate', ['Urologie'], [['PSA', 'ng/mL'], ['Volume de la prostate', 'mL'], ['Débit urinaire maximum', 'mL/s'], ['Résidu après miction', 'mL'], ['Score IPSS', 'sur 35']]],
  ['Poumons', ['Pneumologie'], [['VEMS par rapport à la valeur prédite', '%'], ['Diffusion du CO', '%'], ['Monoxyde d\'azote expiré', 'ppb'], ['Marche de 6 minutes', 'm'], ['Paquets-années', '']]],
  ['Digestion', ['Gastro-entérologie'], [['Élasticité du foie', 'kPa'], ['Calprotectine', 'µg/g'], ['Selles par jour', ''], ['Échelle de Bristol', '', ['1', '2', '3', '4', '5', '6', '7']]]],
  ['Reins', ['Néphrologie'], [['Poids sec', 'kg'], ['Urines sur 24 heures', 'mL'], ['Protéines sur 24 heures', 'g']]],
  ['Neurologie', ['Neurologie', 'Neuropsychiatrie', 'Neurochirurgie', 'Neuropédiatrie'], [['Score EDSS', 'sur 10'], ['Score MMSE', 'sur 30'], ['Score MoCA', 'sur 30'], ['Crises par mois', ''], ['Jours de migraine par mois', '']]],
  ['Rhumatismes', ['Rhumatologie'], [['Articulations douloureuses', 'sur 28'], ['Articulations gonflées', 'sur 28'], ['Raideur du matin', 'min'], ['Score DAS28', ''], ['T-score, hanche', ''], ['T-score, colonne', '']]],
  ['Peau', ['Dermatologie', 'Chirurgie plastique'], [['Score PASI', 'sur 72'], ['Score DLQI', 'sur 30'], ['Score SCORAD', 'sur 103'], ['Surface touchée', '%'], ['Diamètre de la lésion', 'mm']]],
  ['Glycémie et thyroïde', ['Endocrino-diabétologie'], [['Temps dans la cible', '%'], ['Hypoglycémies par semaine', ''], ['Insuline par jour', 'UI'], ['Volume de la thyroïde', 'mL'], ['Plus grand nodule', 'mm']]],
  ['Mouvements', ['Chirurgie orthopédique', 'Médecine physique et réadaptation', 'Médecine du sport'], [
    ['Flexion, genou droit', '°'], ['Flexion, genou gauche', '°'], ['Extension, genou droit', '°'], ['Extension, genou gauche', '°'], ['Flexion, hanche droite', '°'], ['Flexion, hanche gauche', '°'],
    ['Élévation, épaule droite', '°'], ['Élévation, épaule gauche', '°'], ['Force, main droite', 'kg'], ['Force, main gauche', 'kg'],
  ]],
  ['Personne âgée', ['Gériatrie'], [['Score MMSE', 'sur 30'], ['Score GDS', 'sur 15'], ['Score MNA', 'sur 30'], ['Se lever et marcher', 's'], ['Vitesse de marche', 'm/s'], ['Chutes sur 12 mois', '']]],
  ['Naissance', ['Pédiatrie', 'Neuropédiatrie'], [['Poids de naissance', 'g'], ['Taille de naissance', 'cm'], ['Tour de tête à la naissance', 'cm'], ['Bilirubine à la peau', 'mg/dL'], ['Alimentation', '', ['Sein', 'Biberon', 'Les deux']]]],
  ['Humeur et sommeil', ['Psychiatrie', 'Neuropsychiatrie', 'Psychiatrie infanto-juvénile'], [['Score PHQ-9', 'sur 27'], ['Score GAD-7', 'sur 21'], ['Score MADRS', 'sur 60'], ['Heures de sommeil', 'h']]],
  ['Avant l\'anesthésie', ['Anesthésie-réanimation'], [['Classe ASA', '', [...GRADES, 'V']], ['Classe de Mallampati', '', GRADES], ['Ouverture de la bouche', 'mm'], ['À jeun depuis', 'h']]],
  ['Bouche', ['Stomatologie'], [['Ouverture de la bouche', 'mm'], ['Plus grande poche', 'mm']]],
  ['Urgence', ["Médecine d'urgence", 'Médecine aiguë'], [['Score de Glasgow', 'sur 15'], ['Pupilles', '', ['Égales', 'Pas égales']], ['Recoloration de la peau', 's']]],
  ['Plaie', ['Chirurgie', 'Chirurgie plastique'], [['Longueur de la plaie', 'cm'], ['Largeur de la plaie', 'cm'], ['Profondeur de la plaie', 'cm'], ['Drain sur 24 heures', 'mL']]],
  ['Cancer', ['Oncologie médicale', 'Hématologie', 'Hématologie et oncologie pédiatriques', 'Radiothérapie-oncologie'], [['Score ECOG', '', ['0', '1', '2', '3', '4']], ['Score de Karnofsky', '%'], ['Cycle de chimiothérapie', '']]],
  ['Rayons', ['Radiothérapie-oncologie'], [['Dose reçue', 'Gy'], ['Séances faites', '']]],
];

export const READY_GROUPS = GROUPS.map(([group, specialties, list]) => ({
  group, specialties, measures: list.map(([name, unit, options]) => ({ name, unit, ...(options && { options }) })),
}));
