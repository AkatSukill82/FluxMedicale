/** Lignes précises des e-mails aux patients, dans leur langue. Le reste du texte est sur le serveur : base44/shared/patientEmail.ts. */
export const EMAIL_TEXTS = {
  fr: {
    locale: 'fr-BE',
    date: (day, time) => `Date : ${day} à ${time}`,
    remote: 'Il a lieu à distance.', remoteNoLink: 'Il a lieu à distance. Le cabinet vous donnera le lien.', secret: 'Ne transmettez ce lien à personne.',
    invoice: (label) => `Facture : ${label}`, amount: (sum) => `Reste à payer : ${sum}`, due: (day) => `Échéance : ${day}`,
    page: (address) => `Votre page de messages : ${address}`, video: (address) => `Lien de la vidéo : ${address}`,
  },
  nl: {
    locale: 'nl-BE',
    date: (day, time) => `Datum: ${day} om ${time}`,
    remote: 'De afspraak vindt op afstand plaats.', remoteNoLink: 'De afspraak vindt op afstand plaats. De praktijk geeft u de link.', secret: 'Geef deze link aan niemand door.',
    invoice: (label) => `Factuur: ${label}`, amount: (sum) => `Nog te betalen: ${sum}`, due: (day) => `Vervaldatum: ${day}`,
    page: (address) => `Uw berichtenpagina: ${address}`, video: (address) => `Link naar de video: ${address}`,
  },
  en: {
    locale: 'en-GB',
    date: (day, time) => `Date: ${day} at ${time}`,
    remote: 'It takes place remotely.', remoteNoLink: 'It takes place remotely. The practice will give you the link.', secret: 'Do not share this link with anyone.',
    invoice: (label) => `Invoice: ${label}`, amount: (sum) => `Still to pay: ${sum}`, due: (day) => `Due date: ${day}`,
    page: (address) => `Your messages page: ${address}`, video: (address) => `Video link: ${address}`,
  },
};
