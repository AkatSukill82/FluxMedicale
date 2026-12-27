import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { usePractice } from '@/components/cabinet/usePractice';
import ChapterIVPage from '@/components/chapterIV/ChapterIVPage';
import ChapterIVRequestDetail from '@/components/chapterIV/ChapterIVRequestDetail';
import EPrescriptionsPanel from '@/components/eprescription/EPrescriptionsPanel';
import MedicamentsPanel from '@/components/medications/MedicamentsPanel';
import CreatePrescriptionModal from '@/components/prescriptions/CreatePrescriptionModal';
import { normalizeText } from '@/components/prescriptions/drugSafety';
import PrescriptionRemindersDashboard from '@/components/prescriptions/PrescriptionRemindersDashboard';
import PrescriptionsList from '@/components/prescriptions/PrescriptionsList';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';
import RenewalReview from '@/components/prescriptions/RenewalReview';
import { useCanPrescribe } from '@/components/prescriptions/useCanPrescribe';
import { getAgreementDaysLeft, useMedicationTasks } from '@/components/prescriptions/useMedicationRequests';
import OfficeRequestReview from '@/components/secretariat/OfficeRequestReview';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import ServiceNotice from '../components/services/ServiceNotice';
import { Task, TaskList, ToolPage } from '../components/TaskList';

const RECENT = 25;
const RECENT_TASKS = 6;
// « En attente » et « En pause » restent à suivre : seules les ordonnances terminées ou arrêtées sont rangées.
const isFinished = (p) => p.tracking_status === 'COMPLETED' || p.tracking_status === 'DISCONTINUED';

/** Ouverts de temps en temps : rangés dans un menu. La clé sert aussi d'adresse (`?vue=`). */
const TOOLS = {
  medicaments: { label: 'Chercher un médicament', Panel: MedicamentsPanel },
  chapitre4: { label: 'Demandes Chapitre IV', Panel: ChapterIVPage },
  rappels: { label: 'Rappels de traitement', Panel: PrescriptionRemindersDashboard },
  electroniques: { label: 'Ordonnances électroniques', Panel: EPrescriptionsPanel },
};

/** Transmise par le secrétariat, avec les mots du patient : l'ordonnance reste entièrement à faire. */
const isOfficeRequest = (record) => !!record.transmise_par_id;

const drugNames = (record) => (record.medications || []).map((m) => m.nom_produit).filter(Boolean).join(', ') || 'médicament non précisé';

export default function PrescriptionsPage() {
  const queryClient = useQueryClient();
  const canPrescribe = useCanPrescribe();
  const { user, shared, nameOf: doctorName } = usePractice();
  const [onlyMine, setOnlyMine] = useState(true);
  const { tasks: allTasks, isLoading: isLoadingTasks, isError: isTasksError, refetch: refetchTasks } = useMedicationTasks();
  const [searchParams] = useSearchParams();
  const [tool, setTool] = useState(() => (searchParams.get('vue') in TOOLS ? searchParams.get('vue') : null));
  const [renewal, setRenewal] = useState(null);
  const [officeRequest, setOfficeRequest] = useState(null);
  const [agreement, setAgreement] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [showFinished, setShowFinished] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);

  const { data: prescriptions = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['allPrescriptions'],
    queryFn: () => base44.entities.Prescription.list('-date_prescription', 200),
  });
  const { data: patients = [] } = useQuery({
    // Clé propre : ['patients'] contient ailleurs une liste limitée
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000),
  });
  const patientsMap = useMemo(() => Object.fromEntries(patients.map((p) => [p.id, p])), [patients]);
  const nameOf = (patientId) => (patientsMap[patientId] ? getPatientFullName(patientsMap[patientId]) : 'Patient inconnu');

  const completeReminder = useMutation({
    mutationFn: (id) => base44.entities.PrescriptionReminder.update(id, { status: 'completed' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['allPrescriptionReminders'] });
      queryClient.invalidateQueries({ queryKey: ['prescriptionReminders'] });
      toast.success('Rappel fait');
    },
    onError: (error) => toast.error("Le rappel n'a pas été mis à jour", { description: plainError(error) }),
  });

  if (tool) {
    const { label, Panel } = TOOLS[tool];
    return <ToolPage title={label} backLabel="Retour aux ordonnances" onBack={() => setTool(null)}><Panel /></ToolPage>;
  }

  const words = normalizeText(search);
  // À plusieurs, chacun voit d'abord ce qu'il a prescrit. Une demande sans médecin connu reste
  // visible de tous : personne ne doit croire qu'un autre s'en occupe.
  const isMine = (email) => !shared || !onlyMine || !email || email === user.email;
  const ownerOf = ({ kind, record }) => ({
    chapterIV: record.prescriber_email, expiring: record.prescriber_email, reminder: record.medecin_email,
  })[kind] || record.medecin_email || prescriptions.find((p) => p.id === record.original_prescription_id)?.medecin_email;
  const tasks = allTasks.filter((task) => isMine(ownerOf(task)));

  // Une recherche regarde partout, même dans les ordonnances terminées.
  const visible = prescriptions.filter((p) => isMine(p.medecin_email) && (words
    ? normalizeText(nameOf(p.patient_id)).includes(words) || p.medicaments?.some((m) => normalizeText(m.nom_produit).includes(words))
    : isFinished(p) === showFinished));

  const renderTask = ({ kind, record }) => {
    const patientName = nameOf(record.patient_id);
    const key = `${kind}-${record.id}`;
    if (isOfficeRequest(record)) {
      return (
        <Task
          key={key} title={patientName} detail={`Demandé au secrétariat : ${drugNames(record)}`} disabled={!canPrescribe} action="Décider" onAction={() => setOfficeRequest(record)}
          badge={record.priority === 'URGENT' && <Badge className="bg-red-600 text-white">Urgent</Badge>}
        />
      );
    }
    if (kind === 'renewal' || kind === 'missing') {
      return (
        <Task
          key={key} title={patientName} disabled={!canPrescribe}
          detail={kind === 'renewal' ? `À renouveler : ${drugNames(record)}` : `Renouvellement accepté, ordonnance à créer : ${drugNames(record)}`}
          badge={record.priority === 'URGENT' && <Badge className="bg-red-600 text-white">Urgent</Badge>}
          action={kind === 'renewal' ? 'Décider' : 'Créer'} onAction={() => setRenewal(record)}
        />
      );
    }
    if (kind === 'reminder') {
      return (
        <Task
          key={key} title={patientName} detail={`Rappel : ${record.medication_name}${record.notes ? `, ${record.notes}` : ''}`}
          action="Fait" disabled={completeReminder.isPending} onAction={() => completeReminder.mutate(record.id)}
        />
      );
    }
    const daysLeft = getAgreementDaysLeft(record);
    return (
      <Task
        key={key} title={patientName} action="Ouvrir" onAction={() => setAgreement(record)}
        detail={kind === 'chapterIV'
          ? `Demande Chapitre IV à terminer : ${record.medication_name}`
          : `Accord Chapitre IV : ${record.medication_name}, expire ${daysLeft === 0 ? "aujourd'hui" : `dans ${daysLeft} j`}`}
      />
    );
  };

  return (
    <Page className="space-y-6">
      <PageHeader title="Ordonnances">
        {shared && (
          <div role="group" aria-label="Médecins affichés" className="flex rounded-full bg-secondary p-1">
            {[[true, 'Les miennes'], [false, 'Tout le cabinet']].map(([value, label]) => (
              <button
                key={label} type="button" aria-pressed={onlyMine === value} onClick={() => setOnlyMine(value)}
                className={cn('min-h-8 rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors [@media(pointer:coarse)]:min-h-10', onlyMine === value && 'bg-card text-foreground shadow-md')}
              >{label}</button>
            ))}
          </div>
        )}
        {canPrescribe && <Button onClick={() => setIsCreating(true)}><Plus /> Nouvelle ordonnance</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Autres outils"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.entries(TOOLS).map(([id, { label }]) => <DropdownMenuItem key={id} onSelect={() => setTool(id)}>{label}</DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { refetch(); refetchTasks(); }}>Actualiser</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <ServiceNotice services={['recipE', 'chapterIV', 'connexion']} />

      <section className="space-y-2.5">
        <h2 className="text-lg font-semibold">À traiter</h2>
        {isTasksError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
            <p className="flex-1">Une partie des demandes n&apos;a pas pu être chargée.</p>
            <Button variant="outline" size="sm" onClick={refetchTasks}>Réessayer</Button>
          </div>
        )}
        {isLoadingTasks ? <Loader2 className="animate-spin" /> : (tasks.length > 0 || !isTasksError) && (
          <TaskList empty="Rien à traiter.">{(showAllTasks ? tasks : tasks.slice(0, RECENT_TASKS)).map(renderTask)}</TaskList>
        )}
        {!showAllTasks && tasks.length > RECENT_TASKS && (
          <Button variant="outline" size="sm" onClick={() => setShowAllTasks(true)}>Voir les {tasks.length} demandes</Button>
        )}
      </section>

      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-lg font-semibold">{words ? 'Ordonnances trouvées' : 'Ordonnances récentes'}</h2>
          {!words && (
            <div role="group" aria-label="Ordonnances affichées" className="flex rounded-full bg-secondary p-1">
              {[[false, 'En cours'], [true, 'Terminées']].map(([value, label]) => (
                <button
                  key={label} type="button" aria-pressed={showFinished === value} onClick={() => setShowFinished(value)}
                  className={cn('min-h-7 rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors [@media(pointer:coarse)]:min-h-10', showFinished === value && 'bg-card text-foreground shadow-md')}
                >{label}</button>
              ))}
            </div>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Patient ou médicament"
              aria-label="Chercher une ordonnance" className="rounded-full border-0 bg-secondary pl-10"
            />
          </div>
        </div>
        {isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
            <p className="flex-1">Les ordonnances n&apos;ont pas pu être chargées.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : isLoading ? <Loader2 className="animate-spin" /> : visible.length === 0 ? (
          <p className="text-muted-foreground">{words ? 'Aucune ordonnance trouvée.' : showFinished ? 'Aucune ordonnance terminée.' : 'Aucune ordonnance en cours.'}</p>
        ) : (
          <PrescriptionsList prescriptions={showAll ? visible : visible.slice(0, RECENT)} patientsMap={patientsMap} onRefresh={refetch} doctorName={onlyMine || !shared ? undefined : doctorName} />
        )}
        {!showAll && visible.length > RECENT && <Button variant="outline" onClick={() => setShowAll(true)}>Voir les {visible.length} ordonnances</Button>}
      </section>

      {officeRequest && <OfficeRequestReview key={officeRequest.id} request={officeRequest} patient={patientsMap[officeRequest.patient_id]} onClose={() => setOfficeRequest(null)} />}
      {renewal && <RenewalReview key={renewal.id} request={renewal} patient={patientsMap[renewal.patient_id]} onClose={() => setRenewal(null)} />}
      {agreement && (
        <ChapterIVRequestDetail
          isOpen request={agreement} patientName={nameOf(agreement.patient_id)} birthDate={patientsMap[agreement.patient_id]?.birthDate}
          onClose={() => setAgreement(null)} onRefresh={refetchTasks}
        />
      )}
      {/* Démontée à la fermeture, pour ne jamais garder le patient ou les médicaments de l'ordonnance précédente */}
      {isCreating && <CreatePrescriptionModal isOpen onClose={() => setIsCreating(false)} />}
    </Page>
  );
}
