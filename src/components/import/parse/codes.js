/**
 * Codes KMEHR et leur texte français.
 *
 * Tables officielles du standard KMEHR (plateforme eHealth, CC0), lues le 24/12/2026 :
 * https://www.ehealth.fgov.be/standards/kmehr/en/tables
 * Un code absent d'ici est gardé tel quel, jamais interprété.
 */
export const LABELS = {
  'CD-PERIODICITY': {
    UH: 'par demi-heure', U: 'par heure', UT: 'par 2 heures', UD: 'par 3 heures', UV: 'par 4 heures', UQ: 'par 5 heures',
    UZ: 'par 6 heures', US: 'par 7 heures', UA: 'par 8 heures', UN: 'par 9 heures', UX: 'par 10 heures', UE: 'par 11 heures',
    UW: 'par 12 heures', D: 'par jour', DT: 'par 2 jours', O1: 'tous les 2 jours', DD: 'par 3 jours', DV: 'par 4 jours',
    DQ: 'par 5 jours', DZ: 'par 6 jours', W: 'par semaine', DA: 'par 8 jours', DN: 'par 9 jours', DX: 'par 10 jours',
    DE: 'par 11 jours', DW: 'par 12 jours', WT: 'par 2 semaines', WD: 'par 3 semaines', WV: 'par 4 semaines', M: 'par mois',
    WQ: 'par 5 semaines', WZ: 'par 6 semaines', WS: 'par 7 semaines', WA: 'par 8 semaines', MT: 'par 2 mois',
    WN: 'par 9 semaines', WX: 'par 10 semaines', WE: 'par 11 semaines', WW: 'par 12 semaines', MD: 'par 3 mois',
    MV: 'par 4 mois', MQ: 'par 5 mois', WP: 'par 24 semaines', JH2: 'par demi-année', MZ2: 'par 6 mois', MS: 'par 7 mois',
    MA: 'par 8 mois', MN: 'par 9 mois', MX: 'par 10 mois', ME: 'par 11 mois', J: 'par an', MC: 'par 18 mois',
    JT: 'par 2 années', JD: 'par 3 années', JV: 'par 4 années', JQ: 'par 5 années', JZ: 'par 6 années', ondemand: 'sur demande',
  },
  'CD-DAYPERIOD': {
    morning: 'matin', afternoon: 'après-midi', evening: 'soir', night: 'nuit', beforelunch: 'avant le repas du midi',
    beforebreakfast: 'avant le petit-déjeuner', beforedinner: 'avant le repas du soir', thehourofsleep: 'heure du coucher',
    betweenmeals: 'entre les repas', betweenlunchanddinner: 'entre le repas du midi et le repas du soir',
    betweenbreakfastandlunch: 'entre le petit-déjeuner et le repas du midi',
    betweendinnerandsleep: "entre le repas du soir et l'heure du coucher", aftermeal: 'après le repas',
    afterlunch: 'après le repas du midi', afterbreakfast: 'après le petit-déjeuner', afterdinner: 'après le repas du soir',
    duringbreakfast: 'pendant le petit-déjeuner', duringlunch: 'pendant le repas du midi', duringdinner: 'pendant le repas du soir',
  },
  'CD-WEEKDAY': {
    monday: 'lundi', tuesday: 'mardi', wednesday: 'mercredi', thursday: 'jeudi', friday: 'vendredi', saturday: 'samedi', sunday: 'dimanche',
  },
  'CD-TIMEUNIT': { a: 'an(s)', mo: 'mois', wk: 'semaine(s)', w: 'semaine(s)', d: 'jour(s)', hr: 'heure(s)', min: 'minute(s)', s: 'seconde(s)' },
  'CD-ADMINISTRATIONUNIT': {
    '00001': 'x 5 ml', '00002': 'amp.', '00003': 'applic.', '00004': 'caps.', '00005': 'compr.', '00006': 'dose', '00007': 'gouttes',
    '00008': 'flac.', '00009': 'implant', '00010': 'perfusion', '00011': 'inhalation', '00012': 'insert', '00013': 'gommes à mâcher',
    '00014': 'compresse(s)', '00015': 'lavement', '00016': 'ml', '00017': 'ov.', '00018': 'perle(s)', '00019': 'pastille',
    '00020': 'patch', '00021': 'patr.', '00022': 'stylo', '00023': 'puff(s)', '00024': 'éponge', '00025': 'stylo', '00026': 'suppo',
    '00027': 'tube', '00028': 'mèche', '00029': 'sac', '00030': 'sachet(s)', cm: 'cm', gm: 'g', internationalunits: 'unités internationales',
    iu: 'unités internationales', tbl: 'cuillère à soupe', tsp: 'cuillère à café', mg: 'mg', mmol: 'mmol',
    'effervescent-tablet': 'comprimé effervescent', micrograms: 'microgrammes', bandage: 'bandage', piece: 'pièce', box: 'vaporisateur',
    liter: 'litre', syringe: 'seringue', ampoule: 'ampoule', bottle: 'fiole', 'syringe-ampoule': 'ampoule de seringue',
  },
  'CD-VACCINEINDICATION': {
    poliomyelitis: 'poliomyélite', measles: 'rougeole', rubella: 'rubéole', mumps: 'oreillons', seasonalinfluenza: 'grippe saisonnière',
    hepatitisa: 'hépatite A', hepatitisb: 'hépatite B', rabies: 'rage', varicella: 'varicelle', rotavirus: 'rotavirus',
    papillomavirus: 'papillomavirus humain', yellowfever: 'fièvre jaune', tickborneencephalitis: 'encéphalite à tiques',
    ej: 'encéphalite japonaise', diphteria: 'diphtérie', tetanus: 'tétanos', pertussis: 'coqueluche', hib: 'Haemophilus influenzae b',
    meningitisc: 'méningocoque C', meningitis: 'méningocoques A, C, W et Y', meningitisb: 'méningocoque B',
    pneumonia7: 'pneumocoque (7 types)', pneumonia15: 'pneumocoque (15 types)', pneumonia20: 'pneumocoque (20 types)',
    pneumonia23: 'pneumocoque (23 types)', tuberculosis: 'tuberculose (BCG)', typhoid: 'fièvre typhoïde', pandemics: 'pandémie spécifique',
    herpeszoster: 'zona', cholera: 'choléra', covid19: 'COVID-19', monkeypox: 'mpox', ixchiq: 'chikungunya',
  },
  'CD-PATIENTWILL': {
    ntbr: 'Pas de réanimation', bloodtransfusionrefusal: 'Refus de transfusion sanguine', intubationrefusal: "Refus d'intubation",
    euthanasiarequest: "Demande d'euthanasie", vaccinationrefusal: 'Refus de vaccination', organdonationconsent: "Consentement au don d'organe",
    datareuseforclinicalresearchconsent: 'Accord pour la réutilisation de ses données en recherche clinique',
    datareuseforclinicaltrialsconsent: "Accord pour la réutilisation de ses données pour des essais cliniques",
    clinicaltrialparticipationconsent: 'Accord pour participer à des essais cliniques',
    omissionofmedicaldata: 'À la demande du patient, certaines données médicales ne figurent pas dans ce fichier',
  },
  'CD-PATIENTWILL-HOS': {
    hos0: "Pas de limites concernant l'hospitalisation", hos1: "Pas d'hospitalisation", hos2: 'Hospitalisation uniquement dans des situations spécifiques',
  },
  'CD-PATIENTWILL-RES': {
    dnr0: 'Pas de limitations thérapeutiques', dnr1: 'Pas de réanimation', dnr2: 'Pas de réanimation et ne pas étendre la thérapie en cours',
    dnr3: 'Pas de réanimation et diminuer progressivement la thérapie en cours',
  },
  'CD-CAREPATH': {
    '001': 'IC Diabète Type 2', 101: 'IC INAMI Diabète Type 2', '002': 'IC Insuffisance Rénale', 102: 'IC INAMI Insuffisance Rénale',
    '003': 'IC Insuffisance Cardiaque', 103: 'IC INAMI Insuffisance Cardiaque', '010': 'Plan Prévention Primaire',
  },
  'CD-PARAMETER': {
    weight: 'Poids', height: 'Taille', bmi: 'IMC', sbp: 'Tension systolique', dbp: 'Tension diastolique', pulsecharacter: 'Caractère du pouls',
    heartrate: 'Fréquence cardiaque', peakflow: 'Débit de pointe', gpa: 'GPA', headcircumference: 'Périmètre crânien',
    hipcircumference: 'Tour de hanches', apgar: 'Apgar', katz: 'Katz', belrai: 'BelRAI', bloodsugar: 'Glycémie',
  },
  'CD-CONTACT-PERSON': {
    father: 'père', mother: 'mère', child: 'enfant', spouse: 'conjoint(e)', husband: 'mari', partner: 'partenaire', brother: 'frère', sister: 'sœur',
    brotherinlaw: 'beau-frère', sisterinlaw: 'belle-sœur', tutor: 'tuteur', notary: 'notaire', lawyer: 'avocat', employer: 'employeur',
    grandparent: 'grand-parent', son: 'fils', daughter: 'fille', grandchild: 'petit-enfant', neighbour: 'voisin(e)', stepson: 'beau-fils',
    stepdaughter: 'belle-fille', stepfather: 'beau-père', stepmother: 'belle-mère',
  },
  'CD-ENCOUNTER': {
    consultation: 'consultation', consult: 'consultation', homevisit: 'visite à domicile', emergencyhomevisit: 'visite à domicile en urgence',
    resthomevisit: 'visite en maison de repos', telephonicconsultation: 'consultation par téléphone', hospital: 'hôpital', emergency: 'urgence',
    technical: 'acte technique', oneday: 'hospitalisation de jour', multidisciplinaryconsult: 'concertation multidisciplinaire',
  },
  'CD-LIFECYCLE': {
    active: 'actif', inactive: 'inactif', cancelled: 'annulé', completed: 'terminé', prescribed: 'prescrit', added: 'ajouté', planned: 'planifié',
    delivered: 'délivré', substituted: 'substitué', administrated: 'administré', reported: 'rapporté', corrected: 'corrigé', refused: 'refusé',
    switched: 'remplacé', suspended: 'suspendu', stopped: 'arrêté', aborted: 'interrompu', excluded: 'exclu', notpresent: 'absent',
    ordered: 'demandé', scheduled: 'programmé', todo: 'à faire', postponed: 'reporté', pending: 'en attente', expected: 'attendu',
    obtained: 'obtenu', proposed: 'proposé', retracted: 'retiré',
  },
  'CD-SEVERITY': {
    normal: 'normal', abnormal: 'anormal', veryabnormal: 'très anormal', veryhigh: 'très élevé', extremelyhigh: 'extrêmement élevé',
    high: 'élevé', low: 'bas', verylow: 'très bas', extremelylow: 'extrêmement bas', susceptible: 'sensible',
    susceptibleintermediate: 'sensibilité intermédiaire', susceptiblemoderate: 'sensibilité modérée', verysusceptible: 'très sensible', resistent: 'résistant',
  },
  'CD-CERTAINTY': { probable: 'probable', proven: 'prouvé', excluded: 'exclu', unprobable: 'improbable', undefined: 'non définie' },
  'CD-TEMPORALITY': {
    oneshot: 'une seule fois', acute: 'aigu', chronic: 'chronique', reactivation: 'réactivation', remission: 'rémission',
    subacute: 'subaigu', ifnecessary: 'si nécessaire',
  },
  'CD-INCAPACITY': {
    work: 'travail', swim: 'natation', sport: 'sport', school: 'école', schoolsports: 'sport à l\'école', travel: 'voyage', vote: 'vote',
    heavyphysicalactivity: 'activité physique lourde',
  },
  'CD-INCAPACITYREASON': {
    sickness: 'maladie', illness: 'maladie', accident: 'accident', family: 'raison familiale', other: 'autre', careencounter: 'soins',
    hospitalisation: 'hospitalisation', pregnancy: 'grossesse', workaccident: 'accident de travail', occupationaldisease: 'maladie professionnelle',
    traveltofromworkaccident: 'accident sur le chemin du travail',
  },
  'CD-HCPARTY': {
    persphysician: 'médecin', persnurse: 'infirmier', persmidwife: 'sage-femme', perspharmacist: 'pharmacien', persdentist: 'dentiste',
    persphysiotherapist: 'kinésithérapeute', perslogopedist: 'logopède', persdietician: 'diététicien', perspsychologist: 'psychologue',
    persclinicalpsychologist: 'psychologue clinicien', persoccupationaltherapist: 'ergothérapeute', perspodologist: 'podologue',
    persoptician: 'opticien', persaudiologist: 'audiologue', perssocialworker: 'travailleur social', persadministrative: 'personnel administratif',
    persparamedical: 'personnel paramédical', orghospital: 'hôpital', orglaboratory: 'laboratoire', orgpractice: 'cabinet', orgpharmacy: 'pharmacie',
    orgprimaryhealthcarecenter: 'maison médicale', guardpost: 'poste de garde', application: 'logiciel',
    deptcardiology: 'cardiologie', deptdermatology: 'dermatologie', deptgastroenterology: 'gastro-entérologie', deptgeneralpractice: 'médecine générale',
    deptgeriatry: 'gériatrie', deptgynecology: 'gynécologie', depthematology: 'hématologie', deptmedicine: 'médecine interne',
    deptnephrology: 'néphrologie', deptneurology: 'neurologie', deptnte: 'oto-rhino-laryngologie', deptoncology: 'oncologie',
    deptophtalmology: 'ophtalmologie', deptorthopedy: 'orthopédie', deptpediatry: 'pédiatrie', deptpneumology: 'pneumologie',
    deptpsychiatry: 'psychiatrie', deptradiology: 'radiologie', deptrheumatology: 'rhumatologie', deptsurgery: 'chirurgie', depturology: 'urologie',
    deptemergency: "services d'urgence", deptlaboratory: 'laboratoire', deptendocrinology: 'endocrinologie', deptdiabetology: 'diabétologie',
  },
  'CD-SEX': { male: 'homme', female: 'femme', unknown: 'inconnu', changed: 'changé', undefined: 'indéfini' },
  'CD-UNIT': { 'mm/h': 'mm/h', kg: 'kg', cm: 'cm', mmhg: 'mmHg', 'kg/m2': 'kg/m²', '%': '%', 'mg/dl': 'mg/dl', 'g/dl': 'g/dl', gm: 'g', bpm: '/min' },
};

/** Nom d'un élément, pour l'écran et pour les textes repris. */
export const ITEM_LABELS = {
  healthcareelement: 'Élément de santé', problem: 'Problème', healthissue: 'Problème de santé', diagnosis: 'Diagnostic', complaint: 'Plainte',
  allergy: 'Allergie', adr: 'Réaction indésirable à un médicament', risk: 'Facteur de risque', socialrisk: 'Facteur de risque social',
  familyrisk: 'Antécédent familial', professionalrisk: 'Facteur de risque professionnel', habit: 'Habitude de vie', treatment: 'Traitement non médicamenteux',
  medication: 'Médicament', vaccine: 'Vaccin', parameter: 'Paramètre', patientwill: 'Volonté du patient', ntbr: 'Volonté du patient',
  bloodtransfusionrefusal: 'Volonté du patient', insurancystatus: 'Assurabilité', memberinsurancystatus: 'Assurabilité', gmdmanager: 'Gestionnaire du DMG',
  contactperson: 'Personne de contact', contacthcparty: 'Intervenant', careplansubscription: 'Trajet de soins', transactionreason: 'Motif',
  encounterdatetime: 'Date du contact', encountertype: 'Type de contact', encounterlocation: 'Lieu du contact', encounterresponsible: 'Responsable du contact',
  encounternumber: 'Numéro du contact', acts: 'Acte', healthcareapproach: 'Approche de soins', incapacity: 'Incapacité', clinical: 'Examen clinique',
  technical: 'Examen technique', lab: 'Analyse', conclusion: 'Conclusion', evolution: 'Évolution', actionplan: 'Plan', referrer: 'Référent',
  requestedrecipient: 'Destinataire', autonomy: 'Autonomie', emergencyevaluation: "Évaluation de l'urgence", admissiontype: "Type d'admission",
  dischargedatetime: 'Date de sortie', specimendatetime: 'Date du prélèvement', requestor: 'Demandeur', requestnumber: 'Numéro de demande',
  requestdatetime: 'Date de la demande', certificate: 'Certificat', result: 'Résultat', outcome: 'Résultat', complementaryproduct: 'Produit complémentaire',
};

export const TRANSACTION_LABELS = {
  clinicalsummary: 'Résumé clinique', sumehr: 'SumEHR', contactreport: 'Contact', contact: 'Contact', labresult: 'Résultat de laboratoire',
  result: 'Résultat', note: 'Courrier', pharmaceuticalprescription: 'Ordonnance', prescription: 'Ordonnance', referral: 'Lettre de référence',
  dischargereport: 'Rapport de sortie', admission: 'Admission', request: 'Demande', radiologyreport: 'Rapport de radiologie', vaccination: 'Vaccination',
  medicationscheme: 'Schéma de médication', medicationschemeelement: 'Médicament du schéma de médication', treatmentsuspension: 'Suspension de traitement',
  diarynote: 'Note du journal', nursing: 'Soins infirmiers', telemonitoring: 'Télésurveillance', medicaladvisoragreement: 'Accord du médecin-conseil',
};

export const FIELD_LABELS = {
  beginmoment: 'Début', endmoment: 'Fin', recorddatetime: 'Encodé le', deathdate: 'Décès', deathlocation: 'Lieu du décès', birthlocation: 'Lieu de naissance',
  usuallanguage: 'Langue', nationality: 'Nationalité', profession: 'Profession', civilstate: 'État civil', batch: 'Lot', route: 'Voie',
  instructionforpatient: 'Consigne', instructionforoverdosing: 'Consigne en cas de surdosage', localisation: 'Localisation', site: 'Site',
  strength: 'Dosage', quantity: 'Quantité', duration: 'Durée', frequency: 'Fréquence', posology: 'Posologie', urgency: 'Urgence', severity: 'Gravité',
  certainty: 'Certitude', temporality: 'Évolution', cost: 'Coût', deliverydate: 'Date de délivrance', renewal: 'Renouvellement', siscard: 'Carte SIS',
  cg1: 'CG1', cg2: 'CG2', membership: 'Affiliation', percentage: 'Pourcentage', outofhomeallowed: 'Sortie autorisée', location: 'Lieu', presentation: 'Forme', incapacity: 'Pour', incapacityreason: 'Raison', country: 'Pays', city: 'Ville', zip: 'Code postal', address: 'Adresse', author: 'Auteur',
  redactor: 'Rédacteur', expirationdate: 'Expire le', insurance: 'Mutualité', refscope: 'Référence pour', minref: 'Minimum', maxref: 'Maximum',
};

/** Un code d'indication vers les types de vaccin de l'app, du plus précis au plus courant. */
export const VACCINE_TYPES = [
  ['covid19', 'COVID'], ['seasonalinfluenza', 'GRIPPE'], ['papillomavirus', 'HPV'], ['pneumonia', 'PNEUMOCOQUE'],
  ['hepatitisb', 'HEPATITE_B'], ['tetanus', 'TETANOS'],
];

export const label = (scheme, code) => LABELS[scheme]?.[code];
