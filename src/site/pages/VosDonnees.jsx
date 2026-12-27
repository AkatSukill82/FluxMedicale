import React from 'react';
import { Link } from 'react-router-dom';
import { Cadre, LienTexte, TitrePage } from '../elements';
import { EDITEUR } from '../editeur';

const EN_PLACE = [
  ['Chacun voit ce qui le concerne', 'Le serveur vérifie chaque demande selon le rôle. Un médecin accède à ses dossiers et à ceux que ses collègues du cabinet partagent. Un patient peut refuser ce partage : un seul médecin garde alors son dossier. Un autre cabinet ne voit pas ce dossier. L\'administrateur gère les comptes, mais n\'ouvre un dossier que dans le cabinet où il travaille. Un médecin qui quitte le cabinet peut encore relire ce qu\'il a encodé, sans le changer. Le secrétariat voit et corrige l\'identité, les coordonnées et la mutuelle. Il voit le stock et les rendez-vous avec leur motif. Il voit aussi si un questionnaire est rempli, sans les réponses ni le reste du dossier médical. Si un médecin l\'autorise, il facture en son nom : il voit alors les prestations et les paiements des patients de ce médecin, leur mutuelle, le statut BIM et le dossier médical global. Une prestation peut laisser deviner un soin. Il ne reçoit jamais le certificat eHealth du médecin.'],
  ['Les fichiers des patients sont privés', 'Un document déposé dans un dossier ne s\'ouvre que par un lien temporaire, valable cinq minutes.'],
  ['Une session oubliée se ferme', 'Après 15 minutes sans activité, la session prend fin et les données gardées sur l\'appareil sont effacées. Une session laissée ouverte la veille ne se rouvre pas.'],
  ['Un second code à la connexion', 'Chaque personne peut ajouter un code à usage unique, donné par une application sur son téléphone.'],
  ['Un texte piégé reste un texte', 'Un programme caché dans une lettre, un fichier ou un champ ne s\'exécute pas : le navigateur le refuse. Une image venue d\'un autre site ne s\'affiche pas dans une lettre.'],
  ['Un journal des accès', 'L\'ouverture d\'un dossier, l\'impression et l\'export laissent une trace que personne ne peut modifier depuis l\'application. Il ne couvre pas encore chaque geste.'],
  ['Le médecin peut compter ses patients', 'Il cherche par exemple qui n\'a pas reçu un vaccin. Dans un cabinet, il peut inclure les patients de ses collègues, sauf ceux qui refusent le partage. Le calcul se fait dans son navigateur, rien n\'est envoyé à un tiers. L\'accord de chaque patient n\'est pas demandé, mais chacun peut s\'y opposer : il n\'est alors plus compté. Les noms ne s\'affichent qu\'à la demande, et c\'est noté. Le médecin peut télécharger une liste avec les noms : elle sort alors de FluxMed, sous sa responsabilité.'],
  ['Rien ne se perd par erreur', 'Un antécédent ou un document retiré du dossier est archivé avec un motif, pas effacé.'],
];

const ETEINT = [
  ['Intelligence artificielle', 'Éteinte par défaut. Si le cabinet l\'allume, il faut encore l\'accord du patient. Chaque envoi est noté avant de partir. Le nom, le numéro national et les coordonnées notés dans la fiche sont retirés du texte avant l\'envoi, autant que possible : un surnom ou une faute de frappe peut passer. Une photo, une voix ou un scan ne peuvent pas être rendus anonymes : ils ont leur propre réglage et leur propre accord.'],
  ['Google Agenda', 'Éteint par défaut. S\'il est allumé, Google reçoit la date et l\'heure, sous le titre « Rendez-vous ».'],
  ['Rendez-vous en ligne', 'Éteints par défaut. L\'administrateur allume le service, puis chaque médecin ouvre sa page. Le patient y laisse son nom, son téléphone et, s\'il veut, un motif. La page montre les heures libres, jamais qui a pris les autres, et ne dit pas si une personne est déjà patiente. Cloudflare reçoit l\'adresse IP du visiteur et des informations sur son navigateur, pour écarter les robots.'],
  ['Messages avec les patients', 'Éteints par défaut. Le patient ouvre la page avec un lien secret et sa date de naissance. C\'est moins sûr qu\'itsme ou l\'eID : les sujets délicats se parlent au cabinet.'],
  ['Consultation vidéo', 'FluxMed n\'a pas sa propre vidéo. L\'image et le son passent par l\'outil choisi par le médecin. Si le patient accepte les e-mails, le lien peut partir par e-mail, qui n\'est pas chiffré.'],
  ['Agendas externes', 'Rien n\'est relié tant que le cabinet ne colle pas un lien. FluxMed lit alors le titre, le début et la fin de cet agenda, et rien d\'autre. Dans l\'autre sens, seules les heures prises se voient, jamais un nom ni un motif. Si le cabinet écrit des noms de patients dans Google ou Outlook, c\'est à lui de vérifier le contrat avec cet éditeur.'],
  ['Statistiques épidémiologiques', 'Éteintes par défaut. Si le cabinet les allume, le médecin peut y ajouter ses consultations du jour, seulement pour les patients qui ont accepté l\'usage de leurs données pour la recherche. Sont repris la tranche d\'âge, le sexe, des symptômes d\'une liste fermée, la semaine et, si elle est notée, la région. Ni nom, ni numéro national. Dans une petite patientèle, une personne peut rester reconnaissable.'],
  ['Copie d\'un dossier', 'Un médecin peut exporter le dossier d\'un patient en PDF ou en SMF, pour le lui remettre ou, avec son accord, pour un autre soignant. Ce qui est marqué confidentiel n\'y est que s\'il le choisit. Chaque export est noté dans l\'historique du dossier.'],
  ['Lettres et fichier du comptable', 'Créés sur votre appareil, à votre demande. Le comptable ne voit les noms des patients que si vous le choisissez. Une sortie avec des noms est notée dans l\'historique de chaque dossier concerné.'],
  ['E-mails aux patients', 'Envoyés avec l\'accord du patient. Ils ne disent ni pourquoi il consulte, ni ce que contient un document.'],
];

const RESTE = [
  'Obtenir un accord écrit sur l\'hébergement des données de santé et leur lieu de conservation. Sans lui, aucun vrai dossier ne doit être encodé.',
  'Désigner un délégué à la protection des données et faire l\'analyse d\'impact exigée pour les données de santé.',
  'Enregistrer le logiciel auprès de la plateforme eHealth et trancher la question du marquage CE.',
  'Faire contrôler la sécurité par un tiers indépendant.',
];

function Liste({ items }) {
  return (
    <dl className="mt-8 grid gap-x-12 gap-y-9 md:grid-cols-2">
      {items.map(([titre, texte]) => (
        <div key={titre}>
          <dt className="text-xl font-extrabold">{titre}</dt>
          <dd className="mt-2 text-lg leading-relaxed text-muted-foreground">{texte}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function VosDonnees() {
  return (
    <>
      <TitrePage intro="Un dossier médical ne supporte pas les promesses vagues. Cette page dit ce qui est en place, ce qui est éteint et ce qui manque encore.">
        Ce que deviennent les données de vos patients
      </TitrePage>
      <Cadre className="space-y-16 pb-24 sm:space-y-20">
        <section>
          <h2 className="text-3xl font-black">En place aujourd&apos;hui</h2>
          <Liste items={EN_PLACE} />
        </section>
        <section className="rounded-3xl bg-sidebar p-6 sm:p-10">
          <h2 className="text-3xl font-black">Ce qui sort du dossier, et quand</h2>
          <Liste items={ETEINT} />
        </section>
        <section>
          <h2 className="text-3xl font-black">Ce qui reste à faire</h2>
          <ul className="mt-6 max-w-[70ch] list-disc space-y-4 pl-6 text-lg leading-relaxed marker:text-primary">
            {RESTE.map((ligne) => <li key={ligne}>{ligne}</li>)}
          </ul>
        </section>
        <section>
          <h2 className="text-3xl font-black">Vous êtes patient&nbsp;?</h2>
          <p className="mt-4 max-w-[68ch] text-lg leading-relaxed text-muted-foreground">
            Votre médecin est responsable de votre dossier. C&apos;est à lui que vous demandez de le consulter,
            d&apos;en recevoir une copie ou de le corriger. Si sa réponse ne vous convient pas, vous pouvez
            vous adresser à l&apos;<LienTexte href="https://www.autoriteprotectiondonnees.be" rel="noopener noreferrer">Autorité de protection des données</LienTexte>.
          </p>
        </section>
        <p className="text-lg text-muted-foreground">
          {EDITEUR.email
            ? <>Une faille ou un doute ? Écrivez à <LienTexte href={`mailto:${EDITEUR.email}`}>{EDITEUR.email}</LienTexte>.</>
            : <>Pour ce site lui-même, lisez la page <Link to="/confidentialite" className="font-bold text-primary underline decoration-2 underline-offset-4">Confidentialité et cookies</Link>.</>}
        </p>
      </Cadre>
    </>
  );
}
