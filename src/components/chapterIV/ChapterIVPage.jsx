import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { formatDate, normalizeText } from '@/components/prescriptions/drugSafety';
import { agreementExpiresWithin as expiresWithin, chapterIVQuery, getAgreementDaysLeft as getDaysLeft } from '@/components/prescriptions/useMedicationRequests';
import { cn } from '@/lib/utils';
import { getPatientFullName } from '@/components/prescriptions/prescriptionService';
import { useCanPrescribe } from '@/components/prescriptions/useCanPrescribe';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Shield,
  Plus,
  Search,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Pill,
  FileText,
  Eye,
  Loader2
} from 'lucide-react';
import ChapterIVRequestForm from '@/components/chapterIV/ChapterIVRequestForm';
import ChapterIVRequestDetail from '@/components/chapterIV/ChapterIVRequestDetail';

const STATUS_CONFIG = {
  DRAFT: { label: 'Brouillon', color: 'bg-white text-slate-700', icon: FileText },
  PENDING: { label: 'En préparation', color: 'bg-yellow-100 text-yellow-700', icon: Clock },
  SUBMITTED: { label: 'Soumise', color: 'bg-white text-blue-700', icon: RefreshCw },
  APPROVED: { label: 'Approuvée', color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  REJECTED: { label: 'Refusée', color: 'bg-red-100 text-red-700', icon: XCircle },
  EXPIRED: { label: 'Expirée', color: 'bg-orange-100 text-orange-700', icon: AlertTriangle },
  CANCELLED: { label: 'Annulée', color: 'bg-white text-slate-500', icon: XCircle }
};

// Filtres regroupant plusieurs statuts
const matchesStatus = (request, filter) => {
  if (filter === 'all') return true;
  if (filter === 'open') return request.status === 'SUBMITTED' || request.status === 'PENDING';
  if (filter === 'expiring') return expiresWithin(request, 30);
  return request.status === filter;
};

export default function ChapitreIV() {
  const canPrescribe = useCanPrescribe();
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [renewed, setRenewed] = useState(null);

  const { data: requests = [], isLoading, isError, refetch } = useQuery(chapterIVQuery);

  // Charger les patients
  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'prescriptions'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const patientOf = (request) => patients.find((p) => p.id === request.patient_id);
  const getPatientName = (patientId) => {
    const patient = patients.find(p => p.id === patientId);
    return patient ? getPatientFullName(patient) : 'Patient inconnu';
  };

  // Filtrer les demandes
  const filteredRequests = requests.filter(req => {
    if (!matchesStatus(req, statusFilter)) return false;
    const search = normalizeText(searchTerm);
    return !search || [getPatientName(req.patient_id), req.medication_name, req.patient_niss, req.mycarenet_reference]
      .some(value => normalizeText(value).includes(search));
  });

  // Un bouton par filtre, avec son nombre ; les statuts vides restent masqués.
  const filters = [
    { key: 'all', label: 'Toutes' },
    { key: 'open', label: 'En attente' },
    { key: 'expiring', label: 'À renouveler' },
    { key: 'APPROVED', label: 'Approuvées' },
    { key: 'REJECTED', label: 'Refusées' },
    { key: 'DRAFT', label: 'Brouillons' },
    { key: 'EXPIRED', label: 'Expirées' },
    { key: 'CANCELLED', label: 'Annulées' },
  ].map((f) => ({ ...f, count: requests.filter((r) => matchesStatus(r, f.key)).length }))
    .filter((f) => f.count > 0 || f.key === 'all' || f.key === statusFilter);

  // Demandes à renouveler
  const renewalNeeded = requests
    .filter(r => expiresWithin(r, 60))
    .sort((a, b) => getDaysLeft(a) - getDaysLeft(b));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[15rem] flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-primary" />
          <Input
            type="search"
            aria-label="Rechercher une demande"
            placeholder="Patient, médicament, NISS ou référence"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-12"
          />
        </div>
        {canPrescribe && (
          <Button onClick={() => setShowNewRequest(true)}>
            <Plus /> Nouvelle demande
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par statut">
        {filters.map(({ key, label, count }) => (
          <button
            key={key}
            type="button"
            aria-pressed={statusFilter === key}
            onClick={() => setStatusFilter(key)}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-[1.375rem] bg-blue-100 px-4 text-sm font-semibold text-blue-900 transition-colors hover:bg-blue-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              statusFilter === key && 'bg-primary text-primary-foreground hover:bg-primary'
            )}
          >
            {label} <span className="tabular font-extrabold">{count}</span>
          </button>
        ))}
      </div>

      <IntegrationStatusBanner service="chapterIV" />

      {renewalNeeded.length > 0 && (
        <section className="rounded-3xl bg-amber-100 p-5">
          <h2 className="flex items-center gap-3 text-lg font-extrabold">
            <AlertTriangle className="h-6 w-6 shrink-0 text-amber-700" />
            {renewalNeeded.length > 1 ? `${renewalNeeded.length} accords expirent` : '1 accord expire'} dans les 60 jours
          </h2>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {renewalNeeded.map((r) => (
              <li key={r.id} className="rounded-lg bg-white/80 px-4 py-2.5">
                <span className="block break-words font-bold">{r.medication_name}</span>
                <span className="block text-sm">{getPatientName(r.patient_id)}, le {formatDate(r.approval_end_date)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Liste des demandes */}
      {isLoading ? (
        <p role="status" className="flex items-center justify-center gap-3 py-12"><Loader2 className="h-6 w-6 animate-spin" /> Chargement…</p>
      ) : isError ? (
        <div role="alert" className="space-y-3 rounded-3xl bg-blue-100 px-6 py-10 text-center">
          <p>Les demandes n&apos;ont pas pu être chargées.</p>
          <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : filteredRequests.length === 0 ? (
        <p className="flex flex-col items-center gap-3 rounded-3xl bg-blue-100 px-6 py-12 text-center text-lg font-bold text-blue-900">
          <Shield className="h-12 w-12" /> Aucune demande Chapitre IV trouvée
        </p>
      ) : (
        <ul className="grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredRequests.map((request) => {
            const statusConfig = STATUS_CONFIG[request.status] || STATUS_CONFIG.PENDING;
            const StatusIcon = statusConfig.icon;
            const daysRemaining = getDaysLeft(request);

            return (
              <li key={request.id} className="flex flex-col gap-4 rounded-3xl bg-blue-100 p-4 lg:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words text-xl font-extrabold">{getPatientName(request.patient_id)}</h2>
                  <Badge className={cn('gap-1.5 border-transparent', statusConfig.color)}>
                    <StatusIcon className="h-4 w-4" /> {statusConfig.label}
                  </Badge>
                </div>

                <div className="flex flex-1 gap-3 rounded-xl bg-white p-4">
                  <Pill className="h-7 w-7 shrink-0 text-primary" />
                  <div className="min-w-0 space-y-1">
                    <p className="break-words text-lg font-extrabold leading-snug">{request.medication_name || 'Médicament non précisé'}</p>
                    {request.paragraph && <p>Paragraphe {request.paragraph}</p>}
                    {request.submitted_at && <p className="text-sm text-muted-foreground">Soumise le {formatDate(request.submitted_at)}</p>}
                    {request.mycarenet_reference && <p className="break-all text-sm text-muted-foreground">Réf. {request.mycarenet_reference}</p>}
                    {request.status === 'APPROVED' && request.approval_end_date && (
                      <p className="text-sm font-semibold text-green-800">
                        Valable du {formatDate(request.approval_start_date, 'dd/MM/yyyy', '?')} au {formatDate(request.approval_end_date, 'dd/MM/yyyy', '?')}
                      </p>
                    )}
                    {expiresWithin(request, 30) && (
                      <p className="flex items-center gap-2 font-bold text-red-700">
                        <AlertTriangle className="h-5 w-5 shrink-0" />
                        {daysRemaining === 0 ? "Expire aujourd'hui" : `Expire dans ${daysRemaining} j`}
                      </p>
                    )}
                    {request.status === 'REJECTED' && request.rejection_reason && (
                      <p className="break-words font-semibold text-red-700">Motif du refus : {request.rejection_reason}</p>
                    )}
                  </div>
                </div>

                <Button variant="outline" size="lg" className="w-full border-transparent" onClick={() => setSelectedRequest(request)}>
                  <Eye /> Voir la demande
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Info réglementaire */}
      <Alert className="bg-blue-50 border-blue-200">
        <FileText className="w-4 h-4 text-blue-600" />
        <AlertDescription className="text-blue-800 text-sm">
          <strong>Réglementation belge:</strong> Le médecin-conseil dispose de 10 jours ouvrables pour répondre. 
          En l'absence de réponse, l'accord est considéré comme tacite (Art. 6 de l'AR du 3 juillet 1996).
          Les demandes de renouvellement doivent être introduites au moins 30 jours avant l'expiration.
        </AlertDescription>
      </Alert>

      {/* Modal nouvelle demande */}
      {(showNewRequest || renewed) && (
        <ChapterIVRequestForm
          isOpen
          onClose={() => { setShowNewRequest(false); setRenewed(null); }}
          patient={renewed && patientOf(renewed)}
          patients={patients}
          medication={renewed && { product_name: renewed.medication_name, cnk: renewed.medication_cnk }}
          renewalOf={renewed}
        />
      )}

      {selectedRequest && (
        <ChapterIVRequestDetail
          isOpen
          onClose={() => setSelectedRequest(null)}
          request={selectedRequest}
          patientName={getPatientName(selectedRequest.patient_id)}
          birthDate={patientOf(selectedRequest)?.birthDate}
          onRenew={canPrescribe && patientOf(selectedRequest) && !requests.some((r) => r.renewal_of === selectedRequest.id && !['REJECTED', 'CANCELLED'].includes(r.status))
            ? () => { setRenewed(selectedRequest); setSelectedRequest(null); } : undefined}
        />
      )}
    </div>
  );
}