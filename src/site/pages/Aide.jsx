import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Cadre, LienTexte, SeConnecter, TitrePage } from '../elements';
import { EDITEUR } from '../editeur';

const LienPage = (props) => <Link className="font-bold text-primary underline decoration-2 underline-offset-4 hover:decoration-4" {...props} />;

const QUESTIONS = [
  ['Comment se connecter ?', <>Cliquez sur « Se connecter » en haut de la page, puis entrez votre adresse e-mail et votre mot de passe. Si vous avez activé la double authentification, préparez le code de votre téléphone.</>],
  ['J\'ai reçu une invitation. Que faire ?', <>Ouvrez la page <LienTexte href="/premiere-connexion">Première connexion</LienTexte>, entrez l&apos;adresse qui a reçu l&apos;invitation et choisissez un mot de passe. Un code à 6 chiffres arrive par e-mail pour confirmer votre adresse.</>],
  ['J\'ai oublié mon mot de passe.', <>Demandez un lien sur la page <LienTexte href="/mot-de-passe-oublie">Mot de passe oublié</LienTexte>. Il arrive par e-mail et ne fonctionne qu&apos;une fois.</>],
  ['Je n\'ai pas de compte. Comment en obtenir un ?', <>L&apos;administrateur de votre cabinet vous invite depuis FluxMed, à la page Utilisateurs. Il choisit votre rôle : médecin ou secrétariat.</>],
  ['Sur quels appareils FluxMed fonctionne-t-il ?', <>Dans un navigateur récent, sur tablette, ordinateur ou téléphone. Il n&apos;y a rien à installer, sauf pour lire une carte eID.</>],
  ['Que faut-il pour lire une carte eID ?', <>Un ordinateur Windows, un lecteur de cartes et un petit programme à télécharger une fois dans FluxMed, à la page Paramètres. Ensuite, il suffit d&apos;insérer la carte. Sans ce programme, le bouton « Lire la carte eID » fonctionne avec le logiciel <LienTexte href="https://web-eid.eu" rel="noopener noreferrer">Web eID</LienTexte> et son extension de navigateur. Sur tablette, encodez l&apos;identité à la main.</>],
  ['Le texte est trop petit ou trop grand. Où le changer ?', <>Dans FluxMed, à la page Paramètres, sous Affichage. Le réglage vaut pour l&apos;appareil que vous utilisez.</>],
  ['Puis-je l\'utiliser avec de vrais patients ?', <>Non. FluxMed est une version de démonstration : utilisez des patients inventés. La page <LienPage to="/vos-donnees">Vos données</LienPage> explique ce qui manque encore.</>],
  ['Les ordonnances partent-elles par Recip-e ?', <>Non, aucune. La page <LienPage to="/etat-des-services">État des services</LienPage> donne la situation de chaque liaison.</>],
  ['Puis-je reprendre les patients de mon logiciel actuel ?', <>Oui, à partir d&apos;un export KMEHR (SMF, PMF ou SumEHR), d&apos;un export FHIR ou d&apos;un tableau CSV. Chaque médecin le fait depuis FluxMed, à la page Patients, sous « ⋯ ». Les patients déjà présents sont reconnus et leur fiche n&apos;est pas remplacée. Cette reprise n&apos;a pas encore été essayée avec les exports réels des autres logiciels.</>],
  ['Puis-je récupérer mes données ?', <>Oui. Chaque dossier s&apos;exporte en PDF et en SMF ou PMF, les formats belges que lisent les autres logiciels médicaux. Le SMF contient aussi les pièces jointes, jusqu&apos;à 20 Mo. Les fichiers SMF ont été vérifiés avec le schéma officiel de la plateforme eHealth, mais pas encore repris dans un autre logiciel.</>],
  ['Combien coûte FluxMed ?', <>Aucun prix n&apos;est fixé et rien n&apos;est en vente sur ce site.</>],
];

export default function Aide() {
  return (
    <>
      <TitrePage isText>Questions fréquentes</TitrePage>
      <Cadre isText className="pb-24">
        <div className="border-t-2 border-border">
          {QUESTIONS.map(([question, reponse]) => (
            <details key={question} className="group border-b border-border">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-xl font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {question}
                <ChevronDown className="h-6 w-6 shrink-0 text-primary transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="max-w-[66ch] pb-6 text-lg leading-relaxed text-muted-foreground">{reponse}</p>
            </details>
          ))}
        </div>
        {EDITEUR.email && (
          <p className="mt-10 max-w-[66ch] text-lg leading-relaxed">
            Votre question n&apos;est pas ici, ou vous voulez une démonstration ? Écrivez à <LienTexte href={`mailto:${EDITEUR.email}`}>{EDITEUR.email}</LienTexte>, sans aucune information sur un patient.
          </p>
        )}
        <SeConnecter className="mt-10 min-h-14 px-8 text-lg" />
      </Cadre>
    </>
  );
}
