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
import { jsPDF } from '@/lib/pdf';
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
import { LOCALE } from '@/i18n/language';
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
      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 20;
      let yPos = margin;

      // Fonction helper pour ajouter du texte avec retour à la ligne
      const addText = (text, x, y, fontSize, fontStyle = 'normal', maxWidth = pageWidth - 2 * margin) => {
        doc.setFontSize(fontSize);
        doc.setFont('helvetica', fontStyle);
        const lines = doc.splitTextToSize(text, maxWidth);
        doc.text(lines, x, y);
        return y + (lines.length * fontSize * 0.4);
      };

      // Fonction pour vérifier si on doit créer une nouvelle page
      const checkNewPage = (requiredSpace) => {
        if (yPos + requiredSpace > pageHeight - margin) {
          doc.addPage();
          yPos = margin;
          return true;
        }
        return false;
      };

      // === PAGE DE COUVERTURE ===
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageWidth, 80, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(32);
      doc.setFont('helvetica', 'bold');
      doc.text('FluxMed', pageWidth / 2, 40, { align: 'center' });
      
      doc.setFontSize(14);
      doc.setFont('helvetica', 'normal');
      doc.text('Logiciel de Gestion de Cabinet Médical', pageWidth / 2, 55, { align: 'center' });
      doc.text('Guide d\'utilisation', pageWidth / 2, 65, { align: 'center' });

      doc.setTextColor(0, 0, 0);
      yPos = 100;
      
      yPos = addText('Bienvenue dans FluxMed', margin, yPos, 18, 'bold');
      yPos += 5;
      yPos = addText(
        'FluxMed est un logiciel de gestion de cabinet pour les médecins belges, généralistes et spécialistes. ' +
        'Il réunit la gestion des patients, l\'agenda, la facturation, les prescriptions et les documents.',
        margin, yPos, 11
      );
      yPos += 10;

      yPos = addText('Sécurité et état des services', margin, yPos, 14, 'bold');
      yPos += 3;
      const conformityItems = [
        '• Accès limité selon le rôle (administrateur, médecin, secrétariat)',
        '• Double authentification par application (TOTP), vérifiée par le serveur avant d\'ouvrir un dossier',
        '• Entrée dans un cabinet seulement avec l\'accord d\'un de ses médecins',
        '• Dossiers gardés au moins 30 ans après le dernier contact, puis effacés si un médecin le décide',
        '• Journal d\'audit, et registres à compléter par le cabinet (page Audit)',
        '• Services eHealth (MyCareNet, Recip-e, eHealthBox, hubs) : simulés à ce stade, rien n\'est transmis'
      ];
      conformityItems.forEach(item => {
        yPos = addText(item, margin + 5, yPos, 10);
        yPos += 1;
      });

      // === MODULES ===
      doc.addPage();
      yPos = margin;
      
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageWidth, 25, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('Modules & Fonctionnalités', pageWidth / 2, 17, { align: 'center' });
      doc.setTextColor(0, 0, 0);
      yPos = 35;

      modules.forEach((module, index) => {
        checkNewPage(50);
        
        // Titre du module
        doc.setFillColor(240, 240, 240);
        doc.rect(margin, yPos - 5, pageWidth - 2 * margin, 10, 'F');
        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.text(`${index + 1}. ${module.title}`, margin + 3, yPos + 2);
        yPos += 10;

        // Fonctionnalités
        doc.setFont('helvetica', 'normal');
        module.features.forEach(feature => {
          checkNewPage(8);
          yPos = addText(`• ${feature}`, margin + 5, yPos, 9);
          yPos += 1;
        });
        yPos += 8;
      });

      // === NOUVEAUTÉS ===
      checkNewPage(80);
      yPos = addText(`Nouveautés de la version ${latest?.number || ''}`, margin, yPos, 14, 'bold') + 3;
      novelties.forEach((text) => {
        checkNewPage(16);
        yPos = addText(`• ${text}`, margin, yPos, 10) + 2;
      });
      yPos += 6;

      // === COMMENT FAIRE ===
      checkNewPage(80);
      yPos = addText('Comment faire', margin, yPos, 14, 'bold') + 3;
      HOW_TO.forEach(({ title, text }) => {
        checkNewPage(32);
        yPos = addText(title, margin, yPos, 11, 'bold') + 1;
        yPos = addText(text, margin, yPos, 10) + 4;
      });
      yPos += 2;

      // === INTÉGRATIONS ===
      checkNewPage(80);
      doc.setFillColor(37, 99, 235);
      doc.rect(margin, yPos - 2, pageWidth - 2 * margin, 12, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('Liaisons avec d\'autres services', margin + 5, yPos + 6);
      doc.setTextColor(0, 0, 0);
      yPos += 18;

      integrations.forEach(integration => {
        checkNewPage(12);
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.text(integration.name, margin, yPos);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(integration.description, margin + 55, yPos);
        yPos += 7;
      });

      // === RACCOURCIS CLAVIER ===
      doc.addPage();
      yPos = margin;
      
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageWidth, 25, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('Raccourcis Clavier', pageWidth / 2, 17, { align: 'center' });
      doc.setTextColor(0, 0, 0);
      yPos = 35;


      SHORTCUTS.forEach(shortcut => {
        doc.setFillColor(245, 245, 245);
        doc.rect(margin, yPos - 3, 50, 8, 'F');
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(shortcut.key, margin + 25, yPos + 2, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.text(shortcut.action, margin + 55, yPos + 2);
        yPos += 12;
      });

      yPos += 10;

      // === SUPPORT ===
      doc.setFillColor(240, 253, 244);
      doc.rect(margin, yPos, pageWidth - 2 * margin, 40, 'F');
      doc.setDrawColor(34, 197, 94);
      doc.rect(margin, yPos, pageWidth - 2 * margin, 40, 'S');
      
      yPos += 8;
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('Support & Assistance', margin + 5, yPos);
      yPos += 8;
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text('Pour toute question ou assistance technique :', margin + 5, yPos);
      yPos += 6;
      doc.text('• Consultez la documentation en ligne dans l\'application', margin + 5, yPos);
      yPos += 5;

      doc.text('• Contactez l\'administrateur de votre cabinet', margin + 5, yPos);

      // === FOOTER ===
      const totalPages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(
          `FluxMed - Guide Utilisateur | Page ${i} / ${totalPages} | Généré le ${new Date().toLocaleDateString(LOCALE)}`,
          pageWidth / 2,
          pageHeight - 10,
          { align: 'center' }
        );
      }

      // Téléchargement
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