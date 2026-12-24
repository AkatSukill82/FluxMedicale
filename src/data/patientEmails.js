/** E-mails aux patients, dans leur langue. Le dictionnaire de l'interface ne les touche pas : voir src/lib/patientEmailText.js. */
export const EMAIL_TEXTS = {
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
