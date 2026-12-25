import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { EXTERNAL_SERVICES, getCabinetFeatures } from '@/lib/cabinetFeatures';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { ClipboardList, Loader2, Pencil, Plus, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { cn } from '@/lib/utils';
import { fetchAll } from './fetchAll';
import { fields, paragraphs, printDoc } from './printDoc';
import { showDate, today } from './rightsRequests';

const TODO = 'À compléter';

/**
 * Lignes de départ. Seul ce que FluxMed fait réellement est écrit ; hébergeur,
 * contrats, pays et mesures sont inconnus d'ici et restent à compléter.
 */
const STARTERS = [
  {
    name: 'Dossier patient',
    purpose: 'Soigner le patient et assurer la continuité des soins',
    legal_basis: 'RGPD, art. 6.1.c et 9.2.h',
    data_categories: ['Identité et coordonnées', 'Numéro national', 'Liens de famille, personne de confiance', 'Données de santé'],
    data_subjects: ['Patients', 'Proches des patients'],
    retention: 'Au moins 30 ans et au plus 50 ans après le dernier contact (loi du 22 avril 2019, art. 35)',
  },
  {
    name: 'Partage des dossiers dans le cabinet',
    purpose: 'Soigner le patient à plusieurs médecins ; le secrétariat gère les rendez-vous, crée les patients et tient à jour leurs coordonnées',
    data_categories: ['Dossier patient, pour les médecins du cabinet', 'Identité, coordonnées, mutuelle, famille et rendez-vous avec leur motif, pour le secrétariat', "Choix du patient, date et personne qui l'a noté"],
    data_subjects: ['Patients'],
  },
  {
    name: 'Rappels et dépistages',
    purpose: "Rappeler les patients pour un contrôle, un vaccin ou un dépistage, proposé selon l'âge et le sexe ou choisi par le médecin après une analyse de ses patients",
    data_categories: ['Identité et coordonnées', 'Vaccins, dépistages et tâches de suivi'],
    data_subjects: ['Patients'],
  },
  {
    name: 'Analyse des patients',
    purpose: 'Compter et retrouver des patients selon des critères choisis par le médecin, pour suivre la qualité des soins et proposer un contrôle, un vaccin ou un dépistage. Ni recherche scientifique, ni envoi à un tiers',
    data_categories: ['Identité, âge, sexe, commune et mutuelle', 'Vaccins, antécédents, diagnostics, médicaments, allergies, résultats de laboratoire, mesures et dépistages', 'Statut BIM et dossier médical global', 'Liste avec les noms, si le médecin la télécharge'],
    data_subjects: ["Patients, sauf ceux qui s'y opposent ou dont le dossier est limité"],
    retention: "Résultat : non gardé, recalculé à chaque ouverture. Critères : jusqu'à leur suppression par le médecin. Rappels : avec le dossier. Liste téléchargée : à effacer après usage",
  },
  {
    name: 'Reprise de dossiers d\'un autre logiciel',
    purpose: 'Reprendre les dossiers des patients suivis au cabinet lors d\'un changement de logiciel',
    data_categories: ['Dossier patient', 'Fichier d\'origine : ne pas le garder après contrôle'],
    data_subjects: ['Patients'],
  },
  {
    name: 'Dossiers reçus et transmis',
    purpose: 'Ajouter au dossier ce qu\'un confrère, un hôpital ou un laboratoire envoie, et remettre une copie du dossier au patient ou au médecin qu\'il choisit',
    data_categories: ['Dossier médical, sauf les notes et fichiers privés, les SumEHR, les demandes d\'imagerie, les factures, les rendez-vous et ce qui est marqué confidentiel et non choisi', 'Proches notés dans la fiche : nom, lien, téléphone (SMF seulement)', 'Laboratoire : nom, numéro INAMI et numéro de la demande', 'Destinataire : nom et numéro INAMI', 'Fichier reçu : lu sur l\'appareil du médecin, gardé dans les documents du patient si c\'est un PDF'],
    data_subjects: ['Patients', 'Proches des patients', 'Médecins et laboratoires'],
    recipients: ['Le patient, ou le médecin qu\'il choisit', 'eHealthBox : pas encore reliée, envoi simulé'],
    retention: 'Fiches ajoutées : avec le dossier. Fichiers exportés : à effacer de l\'ordinateur après leur remise',
  },
  {
    name: 'Facturation',
    purpose: 'Facturer les prestations et suivre les paiements',
    data_categories: ['Identité et coordonnées', 'Numéro national', 'Prestations et codes INAMI', 'Montants', "Droit à l'intervention majorée (BIM) et dossier médical global"],
    data_subjects: ['Patients'],
  },
  {
    name: 'Facturation par le secrétariat',
    purpose: 'Facturer et noter les paiements au nom du médecin qui l\'autorise, et lui transmettre une demande d\'ordonnance',
    data_categories: ['Identité, mutuelle, statut BIM et dossier médical global', 'Prestations, montants et paiements des factures de ce médecin : 90 jours, un an si elles attendent encore quelque chose, toutes les années dans la fiche du patient', "Texte de la demande d'ordonnance", 'Autorisation : médecin, personne, dates'],
    data_subjects: ['Patients', 'Médecins et secrétariat'],
    recipients: ['Secrétariat autorisé par le médecin, à lier au secret par écrit'],
    retention: "Autorisation retirée : aussi longtemps que les factures faites grâce à elle. Demande d'ordonnance : avec le dossier",
  },
  {
    name: 'Fichier pour le comptable',
    purpose: 'Tenir la comptabilité du médecin',
    data_categories: ['Factures, paiements, dates et montants', 'Nom du patient, seulement si le médecin le choisit', 'Ni prestation, ni diagnostic, ni numéro national'],
    data_subjects: ['Patients'],
    retention: 'Fichier téléchargé : à effacer de l\'appareil après l\'envoi. Copie du comptable : à fixer avec lui',
  },
  {
    name: 'Lettres aux patients',
    purpose: 'Écrire à un patient, ou la même lettre à un groupe de patients choisis par le cabinet',
    data_categories: ['Identité et coordonnées', 'Rendez-vous, factures ou données de santé, seulement si la lettre les demande et si la personne qui écrit peut les lire', 'Nom, numéro INAMI et numéro de compte du médecin'],
    data_subjects: ['Patients', 'Médecins du cabinet'],
    retention: 'Lettre type : jusqu\'à sa suppression. Copie dans un dossier : avec le dossier. Fichier téléchargé : à effacer après usage',
  },
  {
    name: 'Agenda',
    purpose: 'Fixer et suivre les rendez-vous',
    data_categories: ['Identité et coordonnées', 'Date, heure et motif du rendez-vous'],
    data_subjects: ['Patients'],
  },
  {
    name: 'Agendas externes reliés',
    purpose: "Montrer dans FluxMed les rendez-vous tenus dans un autre agenda, et montrer dans cet agenda les heures prises dans FluxMed",
    data_categories: ['Reçu : début, fin et titre, avec souvent le nom du patient et parfois le motif', 'Montré dehors : « Rendez-vous » ou « Absent », début et fin', 'Adresse du lien, jamais affichée'],
    data_subjects: ['Patients', 'Médecins du cabinet'],
    recipients: ["Éditeur de l'agenda choisi par le cabinet"],
    retention: 'Lien : effacé dès qu\'il est retiré. Rendez-vous externe sans dossier relié ni patient venu : 30 jours après sa date. Les autres : comme l\'agenda',
  },
  {
    name: 'Questionnaire avant la visite',
    purpose: "Préparer la visite avec ce que le patient déclare lui-même, sur une tablette du cabinet. Aucun tri, aucun score",
    legal_basis: 'RGPD, art. 6.1.c et 9.2.h',
    data_categories: ['Motif, antécédents, médicaments, allergies, habitudes et maladies dans la famille, selon le questionnaire', 'Personne à prévenir', "Date de naissance, pour vérifier que c'est le bon patient", 'Le secrétariat voit seulement si le questionnaire est rempli'],
    data_subjects: ['Patients', 'Proches des patients'],
    retention: "Réponses : avec le dossier. Questionnaire jamais rempli : effacé peu après la fin du code. Rien n'est gardé dans la tablette",
  },
  {
    name: 'Messagerie interne',
    purpose: "Échanger des informations entre les membres du cabinet",
    data_categories: ['Messages et pièces jointes, avec parfois des données de santé'],
    data_subjects: ['Patients', 'Membres du cabinet'],
  },
  {
    name: 'Retours des utilisateurs',
    purpose: "Corriger et améliorer l'application à partir des problèmes et des idées signalés. Un agent IA (Claude, d'Anthropic) lit les textes, sans le nom de la personne",
    data_categories: ['Nom et adresse de la personne qui écrit', 'Texte du retour, page, version, taille de fenêtre et navigateur', 'Aucun nom de patient demandé ; numéro national, e-mail et téléphone retirés avant l\'envoi'],
    data_subjects: ['Membres du cabinet'],
  },
  {
    name: 'Pannes notées par l\'application',
    purpose: "Corriger les pannes même si personne ne les signale. L'agent IA (Claude, d'Anthropic) lit la même liste",
    data_categories: ['Page, action, code d\'erreur, version et navigateur', 'Ni le nom de la personne, ni celui d\'un patient, ni le contenu d\'un dossier'],
    data_subjects: ['Aucune personne identifiée'],
  },
  {
    name: 'Journal des accès',
    purpose: "Savoir qui a fait quoi dans l'application et protéger les dossiers",
    data_categories: ['Adresse de connexion', 'Adresse IP', 'Date, heure et action', 'Début et fin de chaque séance, et empreinte de l\'appareil : 90 jours après la fin'],
    retention: "Tant que le dossier existe. Une fois le dossier effacé : 10 ans au total, sans texte ni nom",
    data_subjects: ['Membres du cabinet', 'Patients'],
  },
];

const starterFor = ({ label, description, register }) => ({
  name: `Service externe : ${label}`,
  purpose: description,
  data_subjects: ['Patients'],
  ...register,
});

const TEXT_FIELDS = [
  { key: 'name', label: 'Nom du traitement', required: true },
  { key: 'purpose', label: 'Finalité', required: true, long: true },
  { key: 'legal_basis', label: 'Base légale (RGPD, art. 6 et 9)', required: true },
  { key: 'data_categories', label: 'Catégories de données, une par ligne', list: true, long: true },
  { key: 'data_subjects', label: 'Personnes concernées, une catégorie par ligne', list: true, long: true },
  { key: 'recipients', label: 'Destinataires et sous-traitants, un par ligne', list: true, long: true },
  { key: 'retention', label: 'Durée de conservation' },
  { key: 'security_measures', label: 'Mesures de sécurité', long: true },
  { key: 'transfer_safeguards', label: "Garanties en cas de transfert hors de l'Union européenne" },
];

const FLAGS = [
  { key: 'transfer_outside_eu', label: "Des données partent hors de l'Union européenne" },
  { key: 'dpia_required', label: "Une analyse d'impact est nécessaire" },
];

const REQUIRED_TO_VALIDATE = ['data_categories', 'data_subjects', 'recipients', 'retention', 'security_measures'];

const toForm = (activity) => ({
  ...Object.fromEntries(TEXT_FIELDS.map(({ key, list }) => [key, list ? (activity?.[key] || []).join('\n') : activity?.[key] || ''])),
  ...Object.fromEntries(FLAGS.map(({ key }) => [key, activity?.[key] === true])),
  validated: activity?.status === 'VALIDE',
});

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

const shown = (activity, { key, list }) => (list ? (activity[key] || []).join(', ') : activity[key]) || TODO;

// Une case non cochée d'une fiche non relue ne dit pas « non » : personne n'a répondu.
const shownFlag = (activity, key) => (activity.status !== 'VALIDE' && !activity[key] ? 'À vérifier' : activity[key] ? 'Oui' : 'Non');

const statusText = (activity) => (activity.status === 'VALIDE'
  ? `Relu le ${showDate(activity.reviewed_at)}${activity.reviewed_by ? ` par ${activity.reviewed_by}` : ''}`
  : TODO);

function ActivityDialog({ activity, onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => toForm(activity));
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const incomplete = REQUIRED_TO_VALIDATE.some((key) => !form[key].trim())
    || [form.purpose, form.legal_basis].some((value) => value.trim() === TODO);
  const missingRequired = TEXT_FIELDS.some(({ key, required }) => required && !form[key].trim());

  const save = useMutation({
    mutationFn: async () => {
      const validated = form.validated && !incomplete;
      const user = validated ? await base44.auth.me() : null;
      const record = {
        ...Object.fromEntries(TEXT_FIELDS.map(({ key, list }) => [key, list ? lines(form[key]) : form[key].trim()])),
        ...Object.fromEntries(FLAGS.map(({ key }) => [key, form[key]])),
        status: validated ? 'VALIDE' : 'A_COMPLETER',
        ...(validated && { reviewed_at: today(), reviewed_by: user.email }),
      };
      const saved = activity
        ? await base44.entities.ProcessingActivity.update(activity.id, record)
        : await base44.entities.ProcessingActivity.create(record);
      await recordAudit({
        action: activity ? 'REGISTRE_TRAITEMENT_MODIFIE' : 'REGISTRE_TRAITEMENT_AJOUTE',
        target_entity: 'ProcessingActivity',
        target_id: activity?.id || saved.id,
        details: JSON.stringify({ traitement: record.name, etat: record.status }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['processingActivities'] });
      toast.success('Traitement enregistré');
      onClose();
    },
    onError: (error) => {
      console.error('Registre des traitements :', error);
      toast.error("Le traitement n'a pas été enregistré");
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{activity ? 'Modifier le traitement' : 'Nouveau traitement'}</DialogTitle>
          <DialogDescription>Décrivez ce que le cabinet fait vraiment de ces données.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {TEXT_FIELDS.map(({ key, label, long }) => {
            const Field = long ? Textarea : Input;
            return (
              <div key={key} className="space-y-2">
                <Label htmlFor={`activity-${key}`}>{label}</Label>
                <Field
                  id={`activity-${key}`}
                  value={form[key]}
                  onChange={(e) => set(key)(e.target.value)}
                  {...(long && { rows: 3 })}
                />
              </div>
            );
          })}
          {FLAGS.map(({ key, label }) => (
            <Label key={key} htmlFor={`activity-${key}`} className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox id={`activity-${key}`} checked={form[key]} onCheckedChange={(v) => set(key)(v === true)} />
              {label}
            </Label>
          ))}
          <div className="rounded-2xl bg-muted p-4">
            <Label htmlFor="activity-validated" className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox
                id="activity-validated"
                checked={form.validated && !incomplete}
                disabled={incomplete}
                onCheckedChange={(v) => set('validated')(v === true)}
              />
              J'ai relu cette fiche, elle est exacte
            </Label>
            {incomplete && (
              <p className="text-sm text-muted-foreground">
                Remplissez d'abord la finalité, la base légale, les données, les personnes, les destinataires, la durée et les mesures.
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
          <Button onClick={() => save.mutate()} disabled={missingRequired || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />}
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Registre des activités de traitement (RGPD, art. 30), tenu par l'administrateur. */
export default function ProcessingRegister() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // { activity } ; activity absent pour un ajout

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['processingActivities'],
    queryFn: () => fetchAll('ProcessingActivity', {}, 'name'),
  });
  const activities = data?.records || [];

  const addStarters = useMutation({
    mutationFn: async () => {
      const [{ records }, features] = await Promise.all([
        fetchAll('ProcessingActivity', {}, 'name'),
        getCabinetFeatures(),
      ]);
      const existing = new Set(records.map((a) => a.name));
      const missing = [
        ...STARTERS,
        ...Object.keys(EXTERNAL_SERVICES).filter((key) => features[key]).map((key) => starterFor(EXTERNAL_SERVICES[key])),
      ].filter(({ name }) => !existing.has(name));
      if (missing.length) {
        await base44.entities.ProcessingActivity.bulkCreate(
          missing.map((line) => ({ legal_basis: TODO, ...line, status: 'A_COMPLETER' })));
        await recordAudit({
          action: 'REGISTRE_TRAITEMENT_AJOUTE',
          target_entity: 'ProcessingActivity',
          details: JSON.stringify({ lignes_de_depart: missing.length }),
        });
      }
      return missing.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: ['processingActivities'] });
      if (count) toast.success(`${count} ligne${count > 1 ? 's' : ''} à compléter`);
      else toast.info('Les lignes de départ sont déjà dans le registre');
    },
    onError: (error) => {
      console.error('Lignes de départ du registre :', error);
      toast.error("Les lignes de départ n'ont pas été créées");
    },
  });

  const print = () => printDoc({
    title: 'Registre des activités de traitement',
    body: paragraphs([`Imprimé le ${showDate(today())}`, !data.complete && 'Registre incomplet : tout n\'a pas pu être lu.'])
      + activities.map((activity) => `<article><h2>${escapeHtml(activity.name)}</h2>${fields([
        ['État', statusText(activity)],
        ...TEXT_FIELDS.slice(1).map((field) => [field.label.replace(/, une? .*$/, ''), shown(activity, field)]),
        ...FLAGS.map(({ key, label }) => [label, shownFlag(activity, key)]),
      ])}</article>`).join(''),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <ClipboardList className="h-6 w-6 text-blue-600" />
          Registre des traitements
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">
          Le cabinet tient la liste de ce qu'il fait des données personnelles (RGPD, art. 30). Les lignes de départ
          restent « À compléter » tant qu'une personne ne les a pas relues.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setEditing({})}><Plus /> Ajouter un traitement</Button>
          <Button variant="outline" onClick={() => addStarters.mutate()} disabled={addStarters.isPending || !data}>
            {addStarters.isPending ? <Loader2 className="animate-spin" /> : <ClipboardList />}
            Créer les lignes de départ
          </Button>
          <Button variant="outline" onClick={print} disabled={!activities.length}><Printer /> Imprimer</Button>
        </div>

        {isLoading && <p className="text-sm">Chargement</p>}
        {isError && (
          <div role="alert" className="text-sm text-red-700">
            Le registre n'a pas pu être chargé.
            <Button variant="outline" className="ml-3" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}
        {data && !data.complete && <p role="alert" className="text-sm text-red-700">La liste est incomplète.</p>}
        {data && !activities.length && <p className="text-sm">Le registre est vide.</p>}

        <ul className="space-y-3">
          {activities.map((activity) => (
            <li key={activity.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-muted p-4">
              <div className="min-w-0 flex-1 basis-60 space-y-1">
                <p className="font-semibold">{activity.name}</p>
                <p className="break-words text-sm">{activity.purpose}</p>
                <p className="break-words text-sm text-muted-foreground">
                  Base légale : {activity.legal_basis}. Conservation : {activity.retention || TODO}.
                </p>
                <span className={cn('inline-block rounded-full px-3 py-1 text-sm font-semibold',
                  activity.status === 'VALIDE' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800')}
                >
                  {statusText(activity)}
                </span>
              </div>
              <Button variant="outline" onClick={() => setEditing({ activity })}><Pencil /> Modifier</Button>
            </li>
          ))}
        </ul>

        {editing && <ActivityDialog activity={editing.activity} onClose={() => setEditing(null)} />}
      </CardContent>
    </Card>
  );
}
