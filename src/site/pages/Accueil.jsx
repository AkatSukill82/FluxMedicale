import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Cadre, SeConnecter, Tablette } from '../elements';
import dossier from '../images/dossier.webp';
import tableau from '../images/tableau-de-bord.webp';
import consultation from '../images/consultation.webp';
import medicaments from '../images/medicaments.webp';
import dossierTel from '../images/dossier-tel.webp';
import tableauTel from '../images/tableau-de-bord-tel.webp';
import consultationTel from '../images/consultation-tel.webp';
import medicamentsTel from '../images/medicaments-tel.webp';

/** La journée d'un cabinet, à la façon de l'agenda de l'application. */
const JOURNEE = [
  {
    heure: '08:00', couleur: 'bg-blue-50', titre: 'L\'accueil va droit au patient',
    texte: 'Chercher un patient, en créer un, lire sa carte eID. Rien d\'autre ne s\'affiche avant que vous en ayez besoin.',
    image: tableau, telephone: tableauTel, alt: 'Accueil de FluxMed : recherche d\'un patient, lecture de la carte eID et nouveau patient',
  },
  {
    heure: '08:30', couleur: 'bg-green-50', titre: 'La carte d\'identité ouvre le dossier',
    texte: 'Sur un ordinateur Windows avec lecteur, il suffit d\'insérer la carte eID : le dossier s\'ouvre, ou FluxMed propose de le créer. Sans code PIN, et avec l\'accord du patient. La saisie à la main reste toujours possible.',
  },
  {
    heure: '09:00', couleur: 'bg-orange-50', titre: 'La consultation tient sur un écran',
    texte: 'Motif, examen, diagnostic et traitement sont devant vous. L\'ordonnance, le certificat et l\'attestation s\'ajoutent au même endroit, puis s\'impriment à la fin, pendant que le patient remet son manteau.',
    image: consultation, telephone: consultationTel, alt: 'Fenêtre de consultation de FluxMed, patient fictif',
  },
  {
    heure: '12:30', couleur: 'bg-yellow-50', titre: 'Les demandes de médicaments, une par une',
    texte: 'Chaque demande montre qui et quoi. Vous acceptez, et l\'ordonnance est prête à imprimer, ou vous refusez en donnant le motif. Rien ne se renouvelle tout seul.',
    image: medicaments, telephone: medicamentsTel, alt: "L'onglet Médicaments d'un patient dans FluxMed : une demande à décider, puis le traitement, patient fictif",
  },
  {
    heure: '14:00', couleur: 'bg-sky-50', titre: 'En visite, les dossiers voyagent avec vous',
    texte: 'Avant de partir, vous téléchargez les dossiers sur la tablette. Ils restent lisibles sans réseau, tant que l\'application est ouverte.',
  },
];

const minutes = (heure) => {
  const [h, m] = heure.split(':').map(Number);
  return h * 60 + m;
};
const enHeures = (heure) => heure.replace(/^0(?=\d)/, '').replace(':', '\u00a0h\u00a0');

/** La ligne jaune de l'agenda : elle se place à l'heure du visiteur. */
function useMaintenant() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now.getHours() * 60 + now.getMinutes();
}

function LigneMaintenant({ minute }) {
  const heure = enHeures(`${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`);
  return (
    <li className="grid grid-cols-[4rem_1fr] items-center gap-3 sm:grid-cols-[7rem_1fr] sm:gap-6">
      <time className="text-right text-sm font-extrabold text-yellow-700 sm:text-base">{heure}</time>
      <span className="flex items-center" aria-label="Maintenant">
        <span className="h-3.5 w-3.5 rounded-full bg-yellow-400" />
        <span className="h-1 flex-1 rounded-full bg-yellow-400" />
      </span>
    </li>
  );
}

function RendezVous({ heure, couleur, titre, texte, image, telephone, alt }) {
  return (
    <li className="grid grid-cols-[4rem_1fr] gap-3 sm:grid-cols-[7rem_1fr] sm:gap-6">
      <time className="border-t-2 border-border pt-2 text-right text-base font-extrabold text-muted-foreground sm:text-2xl">{enHeures(heure)}</time>
      <div className="border-t-2 border-border pt-3">
        <article className={cn('rounded-3xl p-5 sm:p-8', couleur, image && 'lg:grid lg:grid-cols-[1fr_1.45fr] lg:items-center lg:gap-10')}>
          <div>
            <h3 className="text-2xl font-extrabold leading-tight sm:text-3xl">{titre}</h3>
            <p className="mt-3 max-w-[54ch] text-lg leading-relaxed text-slate-700">{texte}</p>
          </div>
          {image && <Tablette src={image} telephone={telephone} alt={alt} className="mt-6 lg:mt-0" />}
        </article>
      </div>
    </li>
  );
}

function Journee() {
  const maintenant = useMaintenant();
  const suivant = JOURNEE.findIndex((etape) => minutes(etape.heure) > maintenant);
  const position = suivant === -1 ? JOURNEE.length : suivant;
  return (
    <ol className="space-y-6 sm:space-y-8">
      {JOURNEE.flatMap((etape, index) => [
        index === position && <LigneMaintenant key="maintenant" minute={maintenant} />,
        <RendezVous key={etape.heure} {...etape} />,
      ])}
      {position === JOURNEE.length && <LigneMaintenant minute={maintenant} />}
    </ol>
  );
}

export default function Accueil() {
  return (
    <>
      <section className="fond-app">
        <Cadre className="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-10 lg:py-20">
          <div>
            <h1 className="text-[clamp(2.5rem,4.6vw,3.7rem)] font-black leading-[1.02] tracking-[-0.03em]">
              Le dossier du patient sous les yeux, pas dans les menus.
            </h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-slate-700 sm:text-xl">
              Dossier, agenda, ordonnances et factures d&apos;un cabinet médical belge, pour généralistes et spécialistes,
              dessinés d&apos;abord pour la tablette.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <SeConnecter className="min-h-14 px-8 text-lg" />
              <a href="#journee" className="inline-flex min-h-12 items-center font-bold text-primary underline decoration-2 underline-offset-4 hover:decoration-4">
                Voir une journée au cabinet
              </a>
            </div>
            <p className="mt-5 text-base text-slate-700">Accès réservé aux comptes invités par un cabinet.</p>
          </div>
          <Tablette
            src={dossier}
            telephone={dossierTel}
            alt="Dossier d'un patient fictif : son nom, ses allergies en rouge et ses dernières consultations"
            priority
          />
        </Cadre>
      </section>

      <section id="journee" className="scroll-mt-20 py-16 sm:py-24">
        <Cadre>
          <h2 className="max-w-[20ch] text-4xl font-black leading-tight tracking-[-0.02em] sm:text-5xl">Une journée au cabinet avec FluxMed</h2>
          <p className="mb-12 mt-4 max-w-[60ch] text-lg leading-relaxed text-muted-foreground">
            Les écrans ci-dessous sont ceux de l&apos;application. Les patients sont inventés.
          </p>
          <Journee />
        </Cadre>
      </section>

      <section className="bg-blue-900 py-16 text-blue-100 sm:py-24">
        <Cadre className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className="text-3xl font-black leading-tight text-white sm:text-4xl">Ce qui protège déjà les dossiers</h2>
            <ul className="mt-7 space-y-5 text-lg leading-relaxed">
              <li>Un dossier s&apos;ouvre dans le cabinet qui suit le patient. Un autre cabinet ne le voit pas, un administrateur d&apos;ailleurs non plus. Un médecin qui part peut seulement relire ce qu&apos;il a encodé. Un patient peut refuser le partage entre médecins. Le secrétariat ne voit que l&apos;identité, les coordonnées, les rendez-vous avec leur motif et si un questionnaire est rempli, jamais les réponses. Il voit les prestations d&apos;un médecin seulement si celui-ci l&apos;autorise à facturer.</li>
              <li>La session se ferme après 15 minutes sans activité, et les données gardées sur l&apos;appareil sont effacées.</li>
              <li>L&apos;intelligence artificielle, Google Agenda et les statistiques sont éteints tant que le cabinet ne les allume pas.</li>
              <li>Ni publicité, ni mesure d&apos;audience de notre part, sur ce site comme dans l&apos;application.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-3xl font-black leading-tight text-white sm:text-4xl">Ce qui manque avant de soigner avec</h2>
            <ul className="mt-7 space-y-5 text-lg leading-relaxed">
              <li>Les liaisons avec Recip-e, MyCareNet et eHealthBox. Aujourd&apos;hui, rien n&apos;est envoyé.</li>
              <li>L&apos;enregistrement du logiciel auprès de la plateforme eHealth.</li>
              <li>Un accord écrit sur le lieu d&apos;hébergement des données de santé.</li>
            </ul>
            <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-lg">
              <Link to="/vos-donnees" className="inline-flex min-h-11 items-center font-bold text-white underline decoration-2 underline-offset-4 hover:decoration-4">Tout sur vos données</Link>
              <Link to="/etat-des-services" className="inline-flex min-h-11 items-center font-bold text-white underline decoration-2 underline-offset-4 hover:decoration-4">L&apos;état service par service</Link>
            </p>
          </div>
        </Cadre>
      </section>

      <section className="py-16 sm:py-24">
        <Cadre className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="max-w-[30ch] text-3xl font-black leading-tight sm:text-4xl">Votre cabinet a déjà un compte&nbsp;? La journée vous attend.</h2>
          <SeConnecter className="min-h-14 px-8 text-lg" />
        </Cadre>
      </section>
    </>
  );
}
