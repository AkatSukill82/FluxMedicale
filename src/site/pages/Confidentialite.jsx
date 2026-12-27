import React from 'react';
import { Cadre, LienTexte, TitrePage } from '../elements';
import { EDITEUR } from '../editeur';

const STOCKAGE = [
  ['base44_access_token', 'Garder votre session ouverte', 'Jusqu\'à la déconnexion', 'Application'],
  ['base44_app_id', 'Reconnaître l\'application', 'Jusqu\'à l\'effacement par le navigateur', 'Ce site et l\'application'],
  ['fluxmed_seance', 'Reprendre votre séance sans redonner le code', '12 heures au plus, ou jusqu\'à la déconnexion', 'Application'],
  ['fluxmed_appareil', 'Vous prévenir si votre compte s\'ouvre sur un autre appareil', 'Jusqu\'à l\'effacement par le navigateur, même après la déconnexion', 'Application'],
  ['fluxmed_last_activity', 'Fermer une session oubliée', 'Jusqu\'à la déconnexion', 'Application'],
  ['fluxmed_connexion, fluxmed_retour', 'Refuser une connexion que vous n\'avez pas demandée, et revenir à la bonne page', 'Fermeture de l\'onglet', 'Application'],
  ['Brouillon de consultation', 'Ne pas perdre une saisie en cours', 'Jusqu\'à l\'enregistrement ou la déconnexion', 'Application, par un médecin connecté'],
  ['fluxmed_compte', 'Effacer les données de la personne précédente si une autre se connecte', 'Jusqu\'à la déconnexion', 'Application'],
  ['Copie des dossiers pour les visites', 'Lire les dossiers sans réseau, si le médecin prépare une visite', 'Jusqu\'à la déconnexion. Une consultation pas encore envoyée reste jusqu\'à la connexion suivante', 'Application, par un médecin connecté'],
  ['Coordonnées du médecin', 'Préremplir les documents', 'Jusqu\'à la déconnexion', 'Application, par un médecin connecté'],
  ['fluxmed.messages', 'Retrouver vos messages', 'Jusqu\'à la fermeture de l\'onglet. Si vous touchez « Garder sur ce téléphone » : jusqu\'à « Ne plus garder »', 'Page de messages du patient'],
  ['Langue, menu replié et réglages d\'affichage', 'Retenir vos préférences', 'Jusqu\'à l\'effacement par le navigateur', 'Application'],
];

const Titre = ({ children }) => <h2 className="text-2xl font-black">{children}</h2>;
const aCompleter = (value) => value || <span className="text-yellow-700">à compléter par l&apos;éditeur</span>;

export default function Confidentialite() {
  return (
    <>
      <TitrePage isText intro="Cette page parle du site public. Les dossiers encodés dans l'application sont sous la responsabilité de chaque médecin.">
        Confidentialité et cookies
      </TitrePage>
      <Cadre isText className="space-y-12 pb-24 text-lg leading-relaxed">
        <section>
          <Titre>Qui est responsable</Titre>
          <p className="mt-4">Responsable du traitement : {aCompleter(EDITEUR.denomination)}.</p>
          <p className="mt-2">Contact pour vos données : {aCompleter(EDITEUR.dpo || EDITEUR.email)}.</p>
        </section>
        <section>
          <Titre>Ce que ce site enregistre</Titre>
          <p className="mt-4">
            Le site n&apos;a ni formulaire, ni compte à créer, ni mesure d&apos;audience. Le questionnaire que le patient
            remplit au cabinet est une page à part, qui dit elle-même à quoi servent les réponses. Comme pour tout site, l&apos;hébergeur
            reçoit votre adresse IP, la date et la page demandée, pour faire fonctionner le site et le protéger
            (intérêt légitime, article 6, § 1, f du RGPD). Durée de conservation : à confirmer avec l&apos;hébergeur.
          </p>
          <p className="mt-4">
            La page de rendez-vous d&apos;un médecin est aussi à part. Votre nom, votre téléphone et le motif, si vous en
            écrivez un, vont dans l&apos;agenda de son cabinet, qui en est responsable : c&apos;est à lui que vous demandez de
            les voir ou de les effacer. Base44 les héberge. Cloudflare vérifie que vous n&apos;êtes pas un robot : il reçoit
            votre adresse IP et des informations sur votre navigateur. FluxMed garde une empreinte de cette adresse, pour
            limiter les abus, et l&apos;efface à la première réservation faite plus d&apos;un jour après.
          </p>
          <p className="mt-4">
            La page de messages est aussi à part. Elle s&apos;ouvre avec le lien donné par votre médecin et votre date de
            naissance. Vos messages vont dans votre dossier médical, pour vous soigner. Votre cabinet en est responsable :
            demandez-lui une copie, une correction, ou d&apos;arrêter. Ses médecins et son administrateur peuvent les lire,
            pas l&apos;accueil. Ils restent de 30 à 50 ans après votre dernier contact : en principe, ils ne s&apos;effacent
            pas avant. Base44 les héberge. Une consultation vidéo s&apos;ouvre sur un autre site, choisi par votre médecin,
            qui a ses propres règles.
          </p>
          {EDITEUR.email && (
            <p className="mt-4">
              Si vous nous écrivez, nous gardons votre message le temps de vous répondre. N&apos;y mettez aucun nom de
              patient ni information médicale.
            </p>
          )}
        </section>
        <section>
          <Titre>Cookies et stockage dans votre navigateur</Titre>
          <p className="mt-4">
            Il n&apos;y a ni publicité, ni réseau social, et nous ne suivons personne. Base44, qui héberge le site, peut
            déposer deux cookies qui notent d&apos;où vient le visiteur (base44_referrer_id et base44_referrer_origin) :
            FluxMed ne les lit pas et les efface dès l&apos;ouverture. Un visiteur du site ne laisse que la deuxième
            ligne du tableau. « fluxmed.messages » sert au patient qui ouvre sa page de messages. Les autres servent aux médecins
            connectés, pour le travail qu&apos;ils demandent à l&apos;application. C&apos;est pourquoi aucun bandeau ne vous demande d&apos;accord. Votre adresse e-mail et votre mot de passe partent chez Base44, qui héberge FluxMed et garde les comptes. Si vous choisissez « Continuer avec Google », Google apprend que vous vous connectez à FluxMed.
          </p>
          <div className="mt-6 overflow-x-auto rounded-3xl bg-sidebar p-5 sm:p-7" tabIndex={0} role="region" aria-label="Éléments gardés dans le navigateur">
            <table className="w-full min-w-[42rem] text-left text-base">
              <thead><tr>{['Nom', 'But', 'Durée', 'Utilisé par'].map((h) => <th key={h} scope="col" className="pb-3 pr-6 font-extrabold">{h}</th>)}</tr></thead>
              <tbody>
                {STOCKAGE.map(([nom, ...reste]) => (
                  <tr key={nom} className="border-t border-border align-top">
                    <th scope="row" className="py-3 pr-6 font-bold">{nom}</th>
                    {reste.map((cellule) => <td key={cellule} className="py-3 pr-6">{cellule}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <Titre>Vos droits</Titre>
          <p className="mt-4">
            Vous pouvez demander à voir vos données, à les corriger, à les effacer, à en limiter l&apos;usage ou à vous y
            opposer. La réponse vient dans le mois. En cas de désaccord, adressez-vous à l&apos;Autorité de protection
            des données, rue de la Presse 35, 1000 Bruxelles, <LienTexte href="https://www.autoriteprotectiondonnees.be" rel="noopener noreferrer">autoriteprotectiondonnees.be</LienTexte>.
          </p>
        </section>
      </Cadre>
    </>
  );
}
