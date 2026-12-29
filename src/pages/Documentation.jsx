import React, { useState } from 'react';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Stethoscope,
  Users,
  UserRound,
  Mail,
  Calendar,
  CreditCard,
  MessageSquare,
  Bell,
  FlaskConical,
  LifeBuoy,
  ShieldCheck,
  Pill,
  CheckCircle,
  ChevronDown,
  Download,
  Keyboard,
  Link2,
  Loader2
} from 'lucide-react';
import TemplatesPanel from '@/components/documents/TemplatesPanel';
import ModelesConsultationPanel from '@/components/automation/ModelesConsultationPanel';
import RapportsMedicauxPanel from '@/components/reports/RapportsMedicauxPanel';
import ParcoursPatientPanel from '@/components/pathway/ParcoursPatientPanel';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { contentsWithEdits, withEdits } from '@/components/releases/releases';
import { useReleaseEdits } from '@/components/releases/useReleaseEdits';
import { CONTENTS } from '@/data/contents';
import VERSIONS from '@/data/versions.json';
import { statusSuffix } from '@/lib/integrationStatus';
import { createPageUrl } from '@/utils';
import { tr } from '@/i18n/translate';

/** Ce qui ne se devine pas à l'écran, en quelques phrases. */
const HOW_TO = [
  { title: 'Utiliser un modèle de consultation', text: 'Dans une consultation, ouvrez ⋯ puis « Utiliser un modèle ». Vous voyez vos modèles, puis ceux de votre spécialité. La recherche passe par toutes les spécialités. Pour adapter un modèle : ⋯ à côté de son nom, puis « Copier et adapter ».' },
  { title: 'Faire remplir un questionnaire', text: 'Ouvrez ⋯ sur le rendez-vous ou la fiche du patient, choisissez le questionnaire et donnez le code au patient. Il répond sur une tablette qui n\'est pas connectée à FluxMed. Le code vaut deux heures, une seule fois. Vous lisez ses réponses dans la consultation. Elles sont à vérifier : rien ne change seul dans les allergies ou les traitements.' },
  { title: 'Envoyer un rappel la veille du rendez-vous', text: 'L\'administrateur allume ce rappel dans Utilisateurs, onglet « Services externes ». Il faut d\'abord, dans Base44, une formule payante et un nom de domaine relié. L\'agenda dit ensuite si le rappel est parti, ou pourquoi il ne partira pas.' },
  { title: 'Relier un agenda externe', text: 'Dans l\'agenda, ouvrez ⋯ puis « Relier un agenda externe ». Collez le lien .ics de Google, Outlook, Apple ou d\'un autre outil : ses rendez-vous s\'affichent dans FluxMed et se relisent toutes les cinq minutes tant que l\'agenda est ouvert. Leur heure se change là-bas. Dans l\'autre sens, « Créer le lien » montre vos heures prises, sans aucun nom.' },
  { title: 'Créer un patient au secrétariat', text: 'Le secrétariat touche « Nouveau patient » ou lit la carte eID. Il corrige ensuite l\'identité, les coordonnées et la mutuelle. Il n\'a pas besoin d\'autorisation, et ne voit rien de médical. Tout le cabinet voit ce dossier.' },
  { title: 'Mettre mon logo et ma signature sur mes papiers', text: 'Ouvrez Paramètres, onglet « Mon profil », puis « Papiers imprimés ». Signez à l\'écran ou ajoutez une photo de votre signature. Sans signature, la place reste vide pour signer à la main.' },
  { title: 'Laisser le secrétariat facturer', text: 'Le médecin ouvre Paramètres, onglet « Cabinet », et allume le nom de la personne. Elle trouve alors « Facturation » dans son menu et dans la fiche du patient. Tout est au nom du médecin, qui voit qui a encodé. Ne donnez jamais le mot de passe de votre certificat eHealth : personne n\'en a besoin. Pour une ordonnance, le secrétariat touche « Demande d\'ordonnance », et le médecin décide.' },
  { title: 'Comprendre un prix refusé', text: 'Le serveur compare chaque prix au tarif officiel, quand le secrétariat facture et avant l\'envoi à la mutuelle. Un médecin conventionné garde ce tarif. Les autres fixent leur prix, sauf pour un patient BIM, et la mutuelle paie au plus son remboursement officiel. Votre conventionnement se note dans Paramètres. Si FluxMed ne connaît pas un code, il le dit et ne bloque rien.' },
  { title: 'Ranger les résultats du laboratoire', text: 'Ouvrez la Messagerie, onglet « Résultats labo », puis « Ajouter des fichiers ». Si le numéro national, ou le nom et la naissance, correspondent à un seul dossier, le résultat y va tout seul, avec le nom du laboratoire. Sinon il attend sous « À vérifier » et vous choisissez le dossier. Un PDF se relit toujours avant. Un Medidoc s\'affiche comme un texte, sans courbe ni alerte. L\'eHealthBox n\'est pas encore connectée : les fichiers s\'ajoutent à la main.' },
  { title: 'Changer la langue', text: 'Touchez vos initiales en bas du menu (sur téléphone, « Plus »), puis choisissez la langue. Les prochaines lettres et notes sont écrites dans cette langue. Ce qui est déjà dans un dossier ne change pas.' },
];
/** Raccourcis réellement gérés par l'application (palette et page Patients). */
const SHORTCUTS = [
  { key: 'Ctrl + K', action: 'Chercher un patient ou une page' },
  { key: 'Alt + N', action: 'Nouvelle consultation (dossier patient ouvert)' },
  { key: 'Ctrl + Entrée', action: 'Terminer la consultation ou enregistrer l\'ordonnance' },
  { key: 'Tab', action: 'Aller au prochain champ [à remplir] d\'un modèle' },
  { key: 'Entrée', action: 'Ajouter le premier médicament trouvé' },
  { key: 'Alt + E', action: 'Lire la carte eID (page Patients)' },
  { key: 'Alt + F', action: 'Nouvelle attestation (dossier patient ouvert)' },
  { key: 'Alt + P', action: 'Ordonnance (dossier patient ouvert)' },
  { key: 'Alt + V', action: 'Vaccin (dossier patient ouvert)' },
  { key: 'Echap', action: 'Fermer les fenêtres de dialogue' }
];

const ICONS = {
  patients: Users, consultation: Stethoscope, ordonnances: Pill, labo: FlaskConical, agenda: Calendar,
  medecins: UserRound, rappels: Bell, facturation: CreditCard, lettres: Mail, cabinet: MessageSquare, aide: LifeBuoy, confidentialite: ShieldCheck,
};

function Section({ title, children }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="divide-y rounded-2xl border bg-card">{children}</ul>
    </section>
  );
}

/** Une ligne qui s'ouvre au toucher : la page reste courte. */
function Fold({ title, icon: Icon, children }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {Icon && <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0 flex-1">{title}</span>
          <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="max-w-[80ch] px-4 pb-4 pt-1">{children}</div>
      </details>
    </li>
  );
}

export default function DocumentationPage() {
  const [generating, setGenerating] = useState(false);

  const { edits } = useReleaseEdits();
  const visible = (lines) => lines.filter((line) => !line.isHidden);
  const modules = contentsWithEdits(CONTENTS, edits).map(({ id, title, items }) => ({
    title, icon: ICONS[id] || CheckCircle, features: visible(items).map((line) => tr(line.text) + statusSuffix(line.service)),
  }));
  const latest = withEdits(VERSIONS, edits).find((version) => !version.isHidden);
  const novelties = latest ? visible(latest.items).map((line) => line.text) : [];

  const integrations = [
    { name: "MyCareNet", description: `${tr('Facturation électronique INAMI')}${statusSuffix('myCareNet')}` },
    { name: "Recip-e", description: `${tr('Prescription électronique')}${statusSuffix('recipE')}` },
    { name: "eHealthBox", description: `${tr('Messagerie entre prestataires')}${statusSuffix('ehealthBox')}` },
    { name: "RSW / Vitalink / CoZo", description: `${tr('Réseaux santé régionaux')}${statusSuffix('hub')}` },
    { name: "SAM v2", description: `${tr('Base de données médicaments AFMPS')}${statusSuffix('sam')}` },
    { name: "Google Agenda", description: "Envoi de la date et de l'heure des rendez-vous (éteint par défaut)" },
    { name: "eID", description: "Lecture de la carte d'identité, sur ordinateur Windows" },
    { name: "itsme", description: `${tr('Authentification et signature')}${statusSuffix('itsme')}` }
  ];

  const generatePDF = async () => {
    setGenerating(true);
    
    try {
      const { createPaper, plain, say, TONES } = await import('@/lib/paper');
      const paper = createPaper({
        tone: TONES.neutre, title: say("Guide d'utilisation"), subtitle: say('FluxMed, logiciel pour les cabinets médicaux en Belgique'), footer: say(`FluxMed, version ${latest?.number || ''}`),
      });
      const point = (text) => paper.write(`- ${plain(text)}`, { size: 10, gap: 1.2 });
      const titled = (title, text) => { paper.room(16); paper.write(say(title), { size: 10.5, style: 'bold', gap: 0.6 }); paper.write(say(text).replace(/…/g, '« … »'), { size: 10, gap: 3 }); };

      paper.write(say("FluxMed réunit les dossiers des patients, l'agenda, la facturation, les ordonnances et les documents du cabinet."), { gap: 3 });
      paper.section(say('Sécurité'));
      [
        'Accès limité selon le rôle : administrateur, médecin, infirmière, secrétariat',
        "Un code de votre téléphone est demandé, en plus du mot de passe, avant d'ouvrir un dossier",
        "Entrée dans un cabinet seulement avec l'accord d'un de ses médecins",
        'Dossiers gardés au moins 30 ans après le dernier contact, puis effacés si un médecin le décide',
        'Chaque accès à un dossier est inscrit dans un journal',
        "Services eHealth (MyCareNet, Recip-e, eHealthBox, hubs) : simulés pour l'instant, rien n'est transmis",
      ].forEach((text) => point(say(text)));

      modules.forEach(({ title, features }) => { paper.section(say(title)); features.forEach(point); });

      paper.section(say('Comment faire'));
      HOW_TO.forEach(({ title, text }) => titled(title, text));

      if (novelties.length) {
        paper.section(say(`Nouveau dans la version ${latest.number}`));
        novelties.forEach((text) => point(say(text)));
      }

      paper.section(say("Liaisons avec d'autres services"));
      paper.table([say('Service'), say('À quoi il sert')], integrations.map(({ name, description }) => [plain(name), plain(say(description))]));
      paper.section(say('Raccourcis du clavier'));
      paper.table([say('Touches'), say('Ce qui se passe')], SHORTCUTS.map(({ key, action }) => [say(key), say(action)]));
      paper.note(say("Besoin d'aide ?"), say("Touchez « Feedback » en haut de l'écran, ou demandez à l'administrateur de votre cabinet."));
      const doc = paper.finish();

      doc.save('FluxMed_Guide_Utilisateur.pdf');
      
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      toast.error('Le PDF n\'a pas pu être généré');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Page className="space-y-5">
      <PageHeader title="Documentation" />
      <Tabs defaultValue="main">
        <TabsList>
          <TabsTrigger value="main">Aide</TabsTrigger>
          <TabsTrigger value="modeles-doc">Modèles de documents</TabsTrigger>
          <TabsTrigger value="modeles-consult">Modèles de consultation</TabsTrigger>
          <TabsTrigger value="rapports">Rapports médicaux</TabsTrigger>
          <TabsTrigger value="parcours">Parcours de soins</TabsTrigger>
        </TabsList>

        <TabsContent value="main">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-6 gap-y-7 xl:grid-cols-2">
            <Section title="Comment faire">
              {HOW_TO.map(({ title, text }) => <Fold key={title} title={title}><p>{text}</p></Fold>)}
            </Section>

            <Section title="Ce que fait FluxMed">
              {modules.map(({ title, icon, features }) => (
                <Fold key={title} title={title} icon={icon}>
                  <ul className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
                    {features.map((feature) => <li key={feature}>{feature}</li>)}
                  </ul>
                </Fold>
              ))}
              <Fold title="Liaisons avec d'autres services" icon={Link2}>
                <dl className="space-y-2">
                  {integrations.map(({ name, description }) => (
                    <div key={name}><dt className="font-medium">{name}</dt><dd className="text-muted-foreground">{description}</dd></div>
                  ))}
                </dl>
              </Fold>
              <Fold title="Raccourcis clavier" icon={Keyboard}>
                <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
                  {SHORTCUTS.map(({ key, action }) => (
                    <React.Fragment key={key}>
                      <dt><kbd className="rounded-lg bg-secondary px-2 py-1 text-sm font-medium">{key}</kbd></dt><dd>{action}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </Fold>
            </Section>

            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={generatePDF} disabled={generating}>
                {generating ? <Loader2 className="animate-spin" /> : <Download />} Tout télécharger en PDF
              </Button>
              <Button asChild variant="ghost">
                <Link to={createPageUrl('Nouveautes')}>Nouveautés de la version {latest?.number}</Link>
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="modeles-doc">
          <TemplatesPanel />
        </TabsContent>

        <TabsContent value="modeles-consult">
          <ModelesConsultationPanel />
        </TabsContent>

        <TabsContent value="rapports">
          <RapportsMedicauxPanel />
        </TabsContent>

        <TabsContent value="parcours">
          <ParcoursPatientPanel />
        </TabsContent>
      </Tabs>
    </Page>
  );
}