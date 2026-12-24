/**
 * Questionnaires que le patient remplit avant la visite.
 *
 * `label` : ce que lit le cabinet, en français. `fr`, `nl`, `en` : la question puis l'exemple que
 * lit le patient. Le serveur garde la même liste, avec les longueurs, dans
 * base44/shared/questionnaires.ts ; un essai vérifie qu'elles concordent.
 *
 * Une réponse n'est gardée qu'avec l'identifiant de sa question : ne jamais donner un autre sens à
 * un identifiant existant, mais en ajouter un nouveau.
 */
export const LANGUAGES = [
  { id: 'fr', name: 'Français', label: 'en français' },
  { id: 'nl', name: 'Nederlands', label: 'en néerlandais' },
  { id: 'en', name: 'English', label: 'en anglais' },
];

const TEXT = 200;
const LONG = 1000;

const MEDICINES = {
  id: 'medicaments', label: 'Médicaments pris', max: LONG,
  fr: ['Quels médicaments prenez-vous ?', 'Aussi ceux sans ordonnance. Écrivez le nom, la dose et quand vous les prenez.'],
  nl: ['Welke geneesmiddelen neemt u?', 'Ook die zonder voorschrift. Schrijf de naam, de dosis en wanneer u ze neemt.'],
  en: ['Which medicines do you take?', 'Include those without a prescription. Write the name, the dose and when you take them.'],
};
const ALLERGIES = {
  id: 'allergies', label: 'Allergies', max: LONG,
  fr: ['Avez-vous des allergies ?', 'Médicament, aliment, latex, pollen. Dites aussi ce qui se passe.'],
  nl: ['Hebt u allergieën?', 'Geneesmiddel, voeding, latex, pollen. Schrijf ook wat er dan gebeurt.'],
  en: ['Do you have any allergies?', 'Medicine, food, latex, pollen. Also write what happens.'],
};

export const QUESTIONNAIRES = {
  avant_visite: {
    label: 'Avant la visite',
    content: 'Motif, changements, médicaments, allergies',
    fr: 'Avant votre visite',
    nl: 'Voor uw bezoek',
    en: 'Before your visit',
    questions: [
      {
        id: 'motif', label: 'Motif', max: LONG, required: true,
        fr: ['Pourquoi venez-vous ?', 'Écrivez ce qui vous gêne ou ce que vous demandez.'],
        nl: ['Waarom komt u?', 'Schrijf waar u last van hebt of wat u nodig hebt.'],
        en: ['Why are you coming?', 'Write what is bothering you or what you need.'],
      },
      {
        id: 'depuis', label: 'Depuis quand', max: TEXT,
        fr: ['Depuis quand ?', 'Par exemple : trois jours, un mois.'],
        nl: ['Sinds wanneer?', 'Bijvoorbeeld: drie dagen, een maand.'],
        en: ['Since when?', 'For example: three days, one month.'],
      },
      {
        id: 'changement', label: 'Changé depuis la dernière visite', max: LONG,
        fr: ["Qu'est-ce qui a changé depuis votre dernière visite ?", 'Maladie, hôpital, autre médecin, examen.'],
        nl: ['Wat is er veranderd sinds uw vorige bezoek?', 'Ziekte, ziekenhuis, andere arts, onderzoek.'],
        en: ['What has changed since your last visit?', 'Illness, hospital, another doctor, a test.'],
      },
      MEDICINES,
      ALLERGIES,
      {
        id: 'autre', label: 'Autre chose à dire', max: LONG,
        fr: ['Voulez-vous dire autre chose au médecin ?'],
        nl: ['Wilt u de arts nog iets anders vertellen?'],
        en: ['Is there anything else you want to tell the doctor?'],
      },
    ],
  },

  premiere_visite: {
    label: 'Première visite',
    content: 'Antécédents, opérations, traitements, famille',
    fr: 'Votre première visite',
    nl: 'Uw eerste bezoek',
    en: 'Your first visit',
    questions: [
      {
        id: 'maladies', label: 'Maladies', max: LONG,
        fr: ['Quelles maladies avez-vous, ou avez-vous eues ?', 'Par exemple : tension, diabète, asthme, dépression, cancer.'],
        nl: ['Welke ziekten hebt u, of hebt u gehad?', 'Bijvoorbeeld: hoge bloeddruk, diabetes, astma, depressie, kanker.'],
        en: ['Which illnesses do you have, or have you had?', 'For example: high blood pressure, diabetes, asthma, depression, cancer.'],
      },
      {
        id: 'operations', label: 'Opérations', max: LONG,
        fr: ['Avez-vous déjà eu une opération ?', "Écrivez l'opération et l'année, même à peu près."],
        nl: ['Bent u ooit geopereerd?', 'Schrijf de operatie en het jaar, ook als u het niet precies weet.'],
        en: ['Have you ever had an operation?', 'Write the operation and the year, even roughly.'],
      },
      MEDICINES,
      ALLERGIES,
      {
        id: 'tabac', label: 'Tabac',
        fr: ['Fumez-vous ?'], nl: ['Rookt u?'], en: ['Do you smoke?'],
        choices: [
          { id: 'jamais', label: "N'a jamais fumé", fr: 'Non, jamais', nl: 'Nee, nooit', en: 'No, never' },
          { id: 'avant', label: 'Ne fume plus', fr: 'Plus maintenant', nl: 'Niet meer', en: 'Not any more' },
          { id: 'oui', label: 'Fume', fr: 'Oui', nl: 'Ja', en: 'Yes' },
        ],
      },
      {
        id: 'alcool', label: 'Alcool',
        fr: ["Buvez-vous de l'alcool ?"], nl: ['Drinkt u alcohol?'], en: ['Do you drink alcohol?'],
        choices: [
          { id: 'non', label: 'Non', fr: 'Non', nl: 'Nee', en: 'No' },
          { id: 'parfois', label: 'De temps en temps', fr: 'De temps en temps', nl: 'Af en toe', en: 'Now and then' },
          { id: 'semaine', label: 'Chaque semaine', fr: 'Chaque semaine', nl: 'Elke week', en: 'Every week' },
          { id: 'jour', label: 'Chaque jour', fr: 'Chaque jour', nl: 'Elke dag', en: 'Every day' },
        ],
      },
      {
        id: 'famille', label: 'Maladies dans la famille', max: LONG,
        fr: ['Y a-t-il des maladies dans votre famille ?', 'Parents, frères, sœurs, enfants. Par exemple : cœur, diabète, cancer.'],
        nl: ['Zijn er ziekten in uw familie?', 'Ouders, broers, zussen, kinderen. Bijvoorbeeld: hart, diabetes, kanker.'],
        en: ['Are there any illnesses in your family?', 'Parents, brothers, sisters, children. For example: heart, diabetes, cancer.'],
      },
      {
        id: 'contact', label: 'Personne à prévenir', max: TEXT,
        fr: ['Qui prévenir en cas de problème ?', 'Nom, lien avec vous et numéro de téléphone.'],
        nl: ['Wie mogen we verwittigen bij een probleem?', 'Naam, band met u en telefoonnummer.'],
        en: ['Who should we contact if there is a problem?', 'Name, relationship to you and phone number.'],
      },
    ],
  },

  sport: {
    label: 'Sport',
    content: "Pratique, gêne à l'effort, blessures, matériel",
    fr: 'Vous et le sport',
    nl: 'U en sport',
    en: 'You and sport',
    questions: [
      {
        id: 'sport', label: 'Sport', max: TEXT, required: true,
        fr: ['Quel sport faites-vous ?', 'Écrivez aussi le niveau : loisir, club, compétition.'],
        nl: ['Welke sport doet u?', 'Schrijf ook het niveau: ontspanning, club, competitie.'],
        en: ['Which sport do you do?', 'Also write the level: leisure, club, competition.'],
      },
      {
        id: 'frequence', label: 'Fréquence', max: TEXT,
        fr: ['Combien de fois par semaine ?', 'Et combien de temps à chaque fois.'],
        nl: ['Hoeveel keer per week?', 'En hoe lang telkens.'],
        en: ['How many times a week?', 'And how long each time.'],
      },
      {
        id: 'effort', label: "Douleur, malaise ou souffle court à l'effort",
        fr: ["Pendant l'effort, avez-vous déjà eu mal à la poitrine, un malaise ou trop de mal à respirer ?"],
        nl: ['Had u tijdens het sporten ooit pijn in de borst, werd u onwel of kreeg u te weinig adem?'],
        en: ['During exercise, have you ever had chest pain, felt faint or been too short of breath?'],
        choices: [
          { id: 'non', label: 'Non', fr: 'Non', nl: 'Nee', en: 'No' },
          { id: 'oui', label: 'Oui', fr: 'Oui', nl: 'Ja', en: 'Yes' },
          { id: 'inconnu', label: 'Ne sait pas', fr: 'Je ne sais pas', nl: 'Ik weet het niet', en: "I don't know" },
        ],
      },
      {
        id: 'effort_detail', label: "Ce qui s'est passé à l'effort", max: LONG,
        fr: ["Si oui, que s'est-il passé ?", 'Quand, et pendant quel effort.'],
        nl: ['Zo ja, wat is er gebeurd?', 'Wanneer, en bij welke inspanning.'],
        en: ['If so, what happened?', 'When, and during which activity.'],
      },
      {
        id: 'blessures', label: 'Blessures', max: LONG,
        fr: ['Avez-vous eu des blessures ?', 'Où, et en quelle année.'],
        nl: ['Hebt u blessures gehad?', 'Waar, en in welk jaar.'],
        en: ['Have you had any injuries?', 'Where, and in which year.'],
      },
      {
        id: 'coeur_famille', label: 'Cœur, dans la famille', max: LONG,
        fr: ['Y a-t-il des problèmes de cœur dans votre famille proche ?', "Parents, frères, sœurs. Dites aussi si quelqu'un est mort brusquement avant 50 ans."],
        nl: ['Zijn er hartproblemen in uw naaste familie?', 'Ouders, broers, zussen. Schrijf ook of iemand plots gestorven is voor de leeftijd van 50 jaar.'],
        en: ['Are there heart problems in your close family?', 'Parents, brothers, sisters. Also write if someone died suddenly before the age of 50.'],
      },
      {
        id: 'materiel', label: 'Matériel médical', max: TEXT,
        fr: ['Portez-vous du matériel médical ?', 'Par exemple : pacemaker, pompe à insuline, attelle, semelles.'],
        nl: ['Draagt u medisch materiaal?', 'Bijvoorbeeld: pacemaker, insulinepomp, brace, steunzolen.'],
        en: ['Do you wear any medical device?', 'For example: pacemaker, insulin pump, brace, insoles.'],
      },
    ],
  },
};
