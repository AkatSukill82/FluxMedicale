/**
 * Codes techniques de la plateforme eHealth, par laquelle passent eAttest, l'assurabilité et eFact.
 * Source officielle : « SOA – Error Guide », version 1.0 du 10/06/2021, plateforme eHealth, reprise dans les
 * manuels MyCareNet eAttest v3 et MemberData. Les libellés sont en anglais dans la source.
 *
 * Les codes de refus propres à eAttest et à l'assurabilité ne sont pas publics : eHealth et MyCareNet
 * renvoient vers des documents réservés du Collège intermutualiste. Ils ne figurent donc pas ici.
 *
 * Une ligne : [code, libellé officiel, titre, pourquoi, quoi faire, qui].
 */
export const PLATFORM_SOURCE = {
  label: 'SOA Error Guide, plateforme eHealth, 10/06/2021',
  url: 'https://ehealth.fgov.be/ehealthplatform/file/cc73d96153bbd5448a56f19d925d05b1379c7f21/87806e457c558c9ebf51b745184ea126c572a83c/soa---error-guide-v1.0-dd-10062021.pdf',
};

const MESSAGE = "Le message envoyé par le logiciel n'a pas la forme prévue. Votre attestation n'est pas en cause.";
const SUPPORT = 'Renvoyer ne changera rien. Envoyez ce code au support du logiciel.';

export default [
  ['SOA-00001', 'Service error', 'Erreur sans détail', 'La plateforme eHealth a rencontré un problème et ne dit pas lequel.', SUPPORT, 'L'],
  ['SOA-01001', 'Service call not authenticated', "Vous n'êtes pas reconnu", "La plateforme eHealth n'a pas pu vérifier votre identité. Le certificat ou la session a peut-être expiré, ou l'heure de l'ordinateur est fausse.", "Vérifiez l'heure de l'ordinateur et reconnectez-vous à eHealth. Si le code revient, contactez le support du logiciel.", 'M'],
  ['SOA-01002', 'Service call not authorized', "Vous n'avez pas accès à ce service", "La plateforme eHealth vous reconnaît, mais refuse l'accès. Pour certains services, il faut aussi un lien thérapeutique avec le patient.", "Vérifiez le lien thérapeutique avec le patient. Réessayez après 10 minutes, puis contactez le support du logiciel.", 'M'],
  ['SOA-01003', 'Too many requests', 'Trop de demandes à la fois', "Le logiciel a envoyé trop de demandes en peu de temps.", 'Attendez quelques minutes, puis réessayez.', 'L'],
  ['SOA-01004', 'Too many failed requests', "Trop d'essais ratés", 'Trop de demandes ont échoué à la suite.', 'Attendez 10 minutes avant de réessayer. Si cela continue, contactez le support du logiciel.', 'L'],
  ['SOA-02001', 'Service not available', 'Service indisponible', "Le service eHealth ou MyCareNet est en panne. Votre attestation n'est pas en cause.", 'Réessayez après 10 minutes. Si la panne dure, contactez le support du logiciel.', 'L'],
  ['SOA-02002', 'Service temporarily unavailable', 'Service indisponible pour un moment', "Le service eHealth ou MyCareNet est en panne passagère. Votre attestation n'est pas en cause.", 'Réessayez après 10 minutes.', 'L'],
  ['SOA-03001', 'Malformed message', 'Message mal construit', MESSAGE, SUPPORT, 'L'],
  ['SOA-03002', 'Message must be SOAP', 'Message mal construit', MESSAGE, SUPPORT, 'L'],
  ['SOA-03003', 'Message must contain SOAP body', 'Message vide', MESSAGE, SUPPORT, 'L'],
  ['SOA-03004', 'WS-I compliance failure', 'Message mal construit', MESSAGE, SUPPORT, 'L'],
  ['SOA-03005', 'WSDL compliance failure', 'Message mal construit', MESSAGE, SUPPORT, 'L'],
  ['SOA-03006', 'XSD compliance failure', 'Message mal construit', MESSAGE, SUPPORT, 'L'],
  ['SOA-03007', 'Message content validation failure', 'Donnée refusée dans le message', "Une donnée du message n'a pas la bonne forme, ou deux données se contredisent.", "Vérifiez le numéro national, les dates et les codes. S'ils sont justes, envoyez ce code au support du logiciel.", 'S'],
  ['SOA-03008', 'Message size too large', 'Message trop lourd', 'Le message dépasse la taille permise.', SUPPORT, 'L'],
];
