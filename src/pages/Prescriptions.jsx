import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Plus,
  Search,
  Archive,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Loader2,
  ClipboardList,
  FileText,
  Send
} from 'lucide-react';
import { getDaysUntilTreatmentEnd, normalizeText } from '@/components/prescriptions/drugSafety';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';
import { useCanPrescribe } from '@/components/prescriptions/useCanPrescribe';
import PrescriptionsList from '@/components/prescriptions/PrescriptionsList';
import PrescriptionRemindersDashboard from '@/components/prescriptions/PrescriptionRemindersDashboard';
import CreatePrescriptionModal from '@/components/prescriptions/CreatePrescriptionModal';
import EPrescriptionsPanel from '@/components/eprescription/EPrescriptionsPanel';
import PrescriptionRenewalsPanel from '@/components/prescriptions/PrescriptionRenewalsPanel';
import ChapterIVPage from '@/components/chapterIV/ChapterIVPage';
import PageHeader from '../components/PageHeader';
import { REQUEST_KINDS, useMedicationRequests } from '@/components/prescriptions/useMedicationRequests';

// « En attente » et « En pause » restent à suivre : seules les ordonnances
// terminées ou arrêtées sont archivées.
const isArchivedPrescription = (p) => p.tracking_status === 'COMPLETED' || p.tracking_status === 'DISCONTINUED';

const REQUEST_PANELS = {
  renouvellements: PrescriptionRenewalsPanel,
  chapitre4: ChapterIVPage,
  rappels: PrescriptionRemindersDashboard,
};

/** Les deux espaces de la page : ce qui attend une décision, et les ordonnances déjà faites. */
function SpaceTrigger({ value, icon: Icon, title, hint, count }) {
  return (
    <TabsTrigger
      value={value}
      className="min-h-[5rem] justify-start gap-3 whitespace-normal rounded-xl px-3 py-3 text-left sm:gap-4 sm:px-5"
    >
      <Icon className="hidden h-8 w-8 shrink-0 sm:block" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-extrabold leading-tight sm:text-xl">{title}</span>
        <span className="hidden text-sm font-medium sm:block">{hint}</span>
      </span>
      {count !== undefined && <span className="tabular text-2xl font-extrabold sm:text-3xl">{count}</span>}
    </TabsTrigger>
  );
}

export default function PrescriptionsPage() {
  const canPrescribe = useCanPrescribe();
  const requests = useMedicationRequests();
  const [searchParams] = useSearchParams();
  const requestedView = searchParams.get('vue');
  const [space, setSpace] = useState('demandes');
  const [requestKind, setRequestKind] = useState(requestedView in REQUEST_PANELS ? requestedView : 'renouvellements');
  const [activeTab, setActiveTab] = useState('actives');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Charger toutes les prescriptions
  const { data: prescriptions = [], isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['allPrescriptions'],
    queryFn: () => base44.entities.Prescription.list('-date_prescription', 200)
  });

  // Charger les patients pour affichage
  const { data: patients = [] } = useQuery({
    // Clé propre : ['patients'] contient ailleurs une liste limitée
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  // Map patients par ID
  const patientsMap = patients.reduce((acc, p) => {
    acc[p.id] = p;
    return acc;
  }, {});

  const endingSoon = prescriptions.filter(p => {
    if (isArchivedPrescription(p)) return false;
    const daysLeft = getDaysUntilTreatmentEnd(p);
    return daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
  }).length;

  // Filtrage
  const filteredPrescriptions = prescriptions.filter(p => {
    const patient = patientsMap[p.patient_id];
    const search = normalizeText(searchTerm);

    const matchSearch = !search ||
      (patient && normalizeText(getPatientFullName(patient)).includes(search)) ||
      p.medicaments?.some(m => normalizeText(m.nom_produit).includes(search));
    
    let matchStatus = true;
    if (filterStatus === 'active') {
      matchStatus = p.tracking_status === 'ACTIVE' || !p.tracking_status;
    } else if (filterStatus === 'pending') {
      matchStatus = p.tracking_status === 'PENDING' || p.tracking_status === 'ON_HOLD';
    } else if (filterStatus === 'completed') {
      matchStatus = p.tracking_status === 'COMPLETED';
    } else if (filterStatus === 'discontinued') {
      matchStatus = p.tracking_status === 'DISCONTINUED';
    }

    return matchSearch && matchStatus;
  });

  // Séparer actives et archivées
  const activePrescriptions = filteredPrescriptions.filter(p => !isArchivedPrescription(p));
  const archivedPrescriptions = filteredPrescriptions.filter(isArchivedPrescription);

  // Un filtre de statut peut vider l'onglet affiché : passer à celui qui contient les résultats
  const handleStatusFilter = (status) => {
    setFilterStatus(status);
    if (status === 'completed' || status === 'discontinued') setActiveTab('archivees');
    else if (status !== 'all') setActiveTab('actives');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pb-6 pt-2 lg:px-8">
      <PageHeader title="Prescriptions">
        <Button
          variant="outline"
          size="icon"
          aria-label="Actualiser"
          title="Actualiser"
          onClick={() => { refetch(); requests.refetch(); }}
          disabled={isFetching}
        >
          <RefreshCw className={cn(isFetching && 'animate-spin')} />
        </Button>
        {canPrescribe && (
          <Button onClick={() => setShowCreateModal(true)}>
            <Plus />
            Nouvelle ordonnance
          </Button>
        )}
      </PageHeader>

      <Tabs value={space} onValueChange={setSpace}>
        <TabsList className="grid grid-cols-2 items-stretch gap-3">
          <SpaceTrigger
            value="demandes"
            icon={ClipboardList}
            title="Demandes à traiter"
            hint="Ce qui attend votre décision"
            count={requests.isLoading ? undefined : requests.total}
          />
          <SpaceTrigger
            value="ordonnances"
            icon={FileText}
            title="Ordonnances"
            hint="Actives et archivées"
            count={isLoading ? undefined : prescriptions.length}
          />
        </TabsList>

        <TabsContent value="demandes">
          {requests.isError && (
            <p role="alert" className="mb-4 flex items-center gap-3 rounded-lg bg-red-100 px-4 py-3 text-red-800">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              Une partie des demandes n&apos;a pas pu être chargée : les nombres sont incomplets. Touchez « Actualiser ».
            </p>
          )}
          <Tabs value={requestKind} onValueChange={setRequestKind}>
            <TabsList className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-3">
              {REQUEST_KINDS.map(({ key, label, icon: Icon, active, tile }) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className={cn(
                    'tuile min-h-[4rem] justify-start gap-3 whitespace-normal rounded-xl px-4 py-3 text-left data-[state=active]:ring-[3px] data-[state=active]:ring-foreground data-[state=active]:ring-offset-2 sm:flex-col sm:items-start sm:gap-1 lg:flex-row lg:items-center lg:gap-4',
                    tile, active
                  )}
                >
                  <span className="flex items-center gap-3 sm:w-full sm:justify-between lg:w-auto">
                    <Icon className="h-8 w-8 shrink-0" />
                    <span className="tabular text-3xl font-extrabold">{requests.isLoading ? '…' : requests.counts[key]}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-lg font-extrabold leading-tight">{label}</span>
                    <span className="block text-sm font-semibold">{requests.isLoading ? 'Chargement…' : requests.details[key]}</span>
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
            {REQUEST_KINDS.map(({ key }) => {
              const Panel = REQUEST_PANELS[key];
              return <TabsContent key={key} value={key}><Panel /></TabsContent>;
            })}
          </Tabs>
        </TabsContent>

        <TabsContent value="ordonnances" className="space-y-5">
          {isError && (
            <p role="alert" className="flex items-center gap-3 rounded-lg bg-red-100 px-4 py-3 text-red-800">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              Les ordonnances n&apos;ont pas pu être chargées. Les listes ci-dessous sont incomplètes : touchez « Actualiser ».
            </p>
          )}
          {endingSoon > 0 && (
            <p className="flex items-center gap-3 rounded-lg bg-amber-100 px-4 py-3 font-semibold text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              {endingSoon > 1 ? `${endingSoon} traitements se terminent` : '1 traitement se termine'} dans les 7 jours.
            </p>
          )}
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="actives"><CheckCircle className="h-5 w-5" /> Actives <span className="tabular font-extrabold">{activePrescriptions.length}</span></TabsTrigger>
              <TabsTrigger value="archivees"><Archive className="h-5 w-5" /> Archivées <span className="tabular font-extrabold">{archivedPrescriptions.length}</span></TabsTrigger>
              <TabsTrigger value="eprescriptions"><Send className="h-5 w-5" /> e-Prescriptions</TabsTrigger>
            </TabsList>

            {activeTab !== 'eprescriptions' && (
              <div className="mt-4 flex flex-wrap gap-3">
                <div className="relative min-w-[15rem] flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" />
                  <Input
                    type="search"
                    aria-label="Rechercher une ordonnance"
                    placeholder="Patient ou médicament"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-12"
                  />
                </div>
                <Select value={filterStatus} onValueChange={handleStatusFilter}>
                  <SelectTrigger className="w-full sm:w-60" aria-label="Filtrer par statut">
                    <SelectValue placeholder="Statut" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous les statuts</SelectItem>
                    <SelectItem value="active">Actives</SelectItem>
                    <SelectItem value="pending">En attente / en pause</SelectItem>
                    <SelectItem value="completed">Terminées</SelectItem>
                    <SelectItem value="discontinued">Arrêtées</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {isLoading ? (
              <p role="status" className="flex items-center justify-center gap-3 py-16"><Loader2 className="h-6 w-6 animate-spin" /> Chargement…</p>
            ) : (
              <>
                <TabsContent value="actives">
                  <PrescriptionsList
                    prescriptions={activePrescriptions}
                    patientsMap={patientsMap}
                    onRefresh={refetch}
                  />
                </TabsContent>
                <TabsContent value="archivees">
                  <PrescriptionsList
                    prescriptions={archivedPrescriptions}
                    patientsMap={patientsMap}
                    onRefresh={refetch}
                    isArchived
                  />
                </TabsContent>
                <TabsContent value="eprescriptions">
                  <EPrescriptionsPanel />
                </TabsContent>
              </>
            )}
          </Tabs>
        </TabsContent>
      </Tabs>

      {/* Modal création : démontée à la fermeture, pour ne jamais conserver
          le patient ou les médicaments de la prescription précédente */}
      {showCreateModal && (
        <CreatePrescriptionModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}