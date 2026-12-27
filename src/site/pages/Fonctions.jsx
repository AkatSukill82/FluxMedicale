import React from 'react';
import { Link } from 'react-router-dom';
import { Cadre, SeConnecter, Tablette, TitrePage } from '../elements';
import agenda from '../images/agenda.webp';
import facturation from '../images/facturation.webp';
import agendaTel from '../images/agenda-tel.webp';
import facturationTel from '../images/facturation-tel.webp';

const MOMENTS = [
  {
    titre: 'Avant la consultation',
    image: agenda, telephone: agendaTel, alt: 'Agenda de la semaine dans FluxMed, patients fictifs',
    points: [
      ['Agenda du cabinet', 'La semaine ou le jour, avec les congés et les indisponibilités de chaque médecin. Un rendez-vous se déplace en le glissant.'],
      ['Agenda externe', 'Votre secrétariat garde Google, Outlook, Apple ou un autre agenda qui donne un lien .ics : ses rendez-vous s\'affichent dans FluxMed. Dans l\'autre sens, seules vos heures prises se voient, jamais un nom. Google ne relit ce lien que quelques fois par jour.'],
      ['Carte eID', 'Sur un ordinateur Windows, insérer la carte ouvre le dossier, sans code PIN. Les doublons sont signalés.'],
      ['Reprise d\'un autre logiciel', 'Les fichiers KMEHR (SMF, PMF, SumEHR), les fichiers FHIR et les tableaux CSV sont lus et comparés aux dossiers existants. Vous voyez ce qui sera repris avant d\'enregistrer. Pas encore essayé avec les exports réels des autres logiciels.'],
      ['Dossier reçu ou exporté', 'Un dossier reçu en SMF ou en PDF, ou un résultat de laboratoire en XML, rejoint celui du patient. Un PDF est relu ligne par ligne avec vous ; une page scannée reste une image. Chaque dossier s\'exporte en PDF et en SMF. L\'eHealthBox n\'est pas encore reliée.'],
      ['Secrétariat', 'Un accès à part pour encoder les rendez-vous et les nouveaux patients, corriger leurs coordonnées et préparer la consultation : le médecin la trouve déjà commencée. La secrétaire médicale facture aussi, au nom d\'un médecin qui l\'autorise. Le secrétariat ne lit pas le dossier médical.'],
      ['Infirmières', 'Elles voient les soins demandés par les médecins, notent ce qu\'elles ont fait et lisent le dossier partagé. Le médecin relit ce qu\'elles lui signalent.'],
    ],
  },
  {
    titre: 'Pendant la consultation',
    points: [
      ['Dossier du patient', 'Allergies en rouge sous le nom, antécédents, traitement en cours, derniers résultats de laboratoire et consultations. Les membres d\'une famille sont reliés entre eux. Partagé entre les médecins du cabinet.'],
      ['Consultation sur un écran', 'Tout se note au même endroit et s\'enregistre à tout moment. La saisie en cours est gardée si la connexion tombe.'],
      ['Ordonnances et certificats', 'Rédigés avec vos modèles, puis imprimés. L\'ordonnance électronique, obligatoire au cabinet, n\'est pas encore reliée. Les interactions connues avec le traitement en cours et les allergies notées sont signalées ; un médicament non reconnu est indiqué comme non vérifié.'],
      ['Laboratoire', 'Les résultats s\'encodent à la main, avec la courbe de chaque analyse. Leur réception automatique n\'est pas encore reliée.'],
      ['Vaccins et documents', 'Suivi des doses et classement des documents reçus.'],
    ],
  },
  {
    titre: 'Après la consultation',
    image: facturation, telephone: facturationTel, alt: 'Écran de facturation de FluxMed, factures fictives',
    points: [
      ['Demandes de médicaments', "Une liste courte à traiter. Vous acceptez ou vous refusez, dans le dossier du patient."],
      ['Factures', 'L\'attestation se prépare pendant la consultation. La part du patient tient compte du tarif BIM et du dossier médical global. Il reste à noter qui a payé. Le comptable reçoit un fichier Excel, avec ou sans les noms des patients, jamais les soins.'],
      ['Lettres', 'Un texte mis en page comme dans Word, avec tableaux et images. Pour un groupe, chaque patient reçoit sa lettre, avec son nom et votre numéro de compte déjà remplis. Elles s\'impriment ou se téléchargent en fichier Word.'],
      ['Refus de la mutuelle', 'Entrez le code reçu : FluxMed explique la raison du refus et ce qu\'il faut corriger. La liste officielle des codes de l\'INAMI est comprise.'],
      ['Patients à rappeler', 'Une liste, pour vos patients ou pour tout le cabinet : contrôles prévus, vaccins à compléter et dépistages des cancers.'],
      ['Garde et stock', 'Les services de garde, les produits du cabinet et ce qui va manquer.'],
    ],
  },
];

export default function Fonctions() {
  return (
    <>
      <TitrePage intro="Rangées comme se déroule une journée, pas comme un catalogue de modules.">Ce que FluxMed fait pour le cabinet</TitrePage>
      <Cadre className="space-y-16 pb-20 sm:space-y-24">
        {MOMENTS.map(({ titre, points, image, telephone, alt }) => (
          <section key={titre}>
            <h2 className="text-3xl font-black sm:text-4xl">{titre}</h2>
            {image && <Tablette src={image} telephone={telephone} alt={alt} className="mt-7" />}
            <dl className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
              {points.map(([nom, texte]) => (
                <div key={nom}>
                  <dt className="text-xl font-extrabold">{nom}</dt>
                  <dd className="mt-2 text-lg leading-relaxed text-muted-foreground">{texte}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <section className="rounded-3xl bg-yellow-50 p-6 text-yellow-900 sm:p-10">
          <h2 className="text-2xl font-black sm:text-3xl">Ce que FluxMed ne fait pas encore</h2>
          <p className="mt-4 max-w-[68ch] text-lg leading-relaxed">
            Il n&apos;envoie ni ordonnance électronique, ni attestation aux mutualités, ni message par eHealthBox.
            Il ne remplace pas un logiciel enregistré et ne doit pas servir à choisir un traitement.
          </p>
          <Link to="/etat-des-services" className="mt-5 inline-flex min-h-11 items-center text-lg font-bold underline decoration-2 underline-offset-4 hover:decoration-4">Voir l&apos;état des services</Link>
        </section>

        <SeConnecter className="min-h-14 px-8 text-lg" />
      </Cadre>
    </>
  );
}
