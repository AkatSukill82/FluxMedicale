import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { plainError } from '@/lib/plainError';
import { AlertTriangle, CheckCircle, Clock, FileText, Loader2, Plus, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { toast } from 'sonner';
import ChapterIVRequestForm from '../../chapterIV/ChapterIVRequestForm';
import ChapterIVRequestDetail from '../../chapterIV/ChapterIVRequestDetail';
import { useI18n } from '../../i18n/i18nContext';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';
import { LookIcon } from '../record/look';

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? format(date, 'dd/MM/yyyy') : '—';
};

const STATUS_COLORS = {
  DRAFT: { color: 'bg-slate-100 text-slate-800', icon: FileText },
  PENDING: { color: 'bg-yellow-100 text-yellow-800', icon: Clock },
  SUBMITTED: { color: 'bg-blue-100 text-blue-800', icon: RefreshCw },
  APPROVED: { color: 'bg-green-100 text-green-800', icon: CheckCircle },
  REJECTED: { color: 'bg-red-100 text-red-800', icon: XCircle },
  EXPIRED: { color: 'bg-orange-100 text-orange-800', icon: AlertTriangle },
  CANCELLED: { color: 'bg-slate-100 text-slate-600', icon: XCircle }
};

export default function ChapitreIVTab({ patient }) {
  const { t } = useI18n();
  
  const STATUS_CONFIG = {
    DRAFT: { label: t('chapter4.status.draft'), ...STATUS_COLORS.DRAFT },
    PENDING: { label: t('chapter4.status.pending'), ...STATUS_COLORS.PENDING },
    SUBMITTED: { label: t('chapter4.status.submitted'), ...STATUS_COLORS.SUBMITTED },
    APPROVED: { label: t('chapter4.status.approved'), ...STATUS_COLORS.APPROVED },
    REJECTED: { label: t('chapter4.status.rejected'), ...STATUS_COLORS.REJECTED },
    EXPIRED: { label: t('chapter4.status.expired'), ...STATUS_COLORS.EXPIRED },
    CANCELLED: { label: t('chapter4.status.cancelled'), ...STATUS_COLORS.CANCELLED }
  };
  const queryClient = useQueryClient();
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [renewingRequestId, setRenewingRequestId] = useState(null);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS);

  const { data: allRequests = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['chapter4-patient', patient?.id],
    queryFn: () => base44.entities.ChapterIVRequest.filter({ patient_id: patient.id }, '-created_date'),
    enabled: !!patient?.id
  });

  const patientName = (() => {
    const n = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0];
    return n ? `${(n.given || []).join(' ')} ${n.family || ''}`.trim() : 'Patient';
  })();

  // Renouvellement
  const renewMutation = useMutation({
    mutationFn: async (request) => {
      const currentUser = await base44.auth.me();
      return base44.entities.ChapterIVRequest.create({
        patient_id: request.patient_id,
        patient_niss: request.patient_niss,
        request_type: request.request_type || 'medication',
        medication_cnk: request.medication_cnk,
        medication_name: request.medication_name,
        paragraph: request.paragraph,
        diagnosis_code: request.diagnosis_code,
        diagnosis_description: request.diagnosis_description,
        justification: `Renouvellement de l'accord précédent (Réf: ${request.mycarenet_reference || request.id}).\n\nJustification initiale:\n${request.justification || ''}`,
        prescriber_email: currentUser.email,
        prescriber_nihii: request.prescriber_nihii,
        duration_requested: request.duration_requested || 12,
        status: 'DRAFT',
        renewal_of: request.id
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chapter4-patient'] });
      toast.success(t('chapter4.renewalCreated'));
    },
    onError: (error) => toast.error("La demande n'a pas été renouvelée", { description: plainError(error) }),
    onSettled: () => setRenewingRequestId(null)
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  return (
    <section aria-labelledby="chapitre-iv" className="rounded-xl bg-card p-3.5">
      <div className="flex items-center gap-3">
        <LookIcon look="chapitre" />
        <div className="min-w-0 flex-1">
          <h2 id="chapitre-iv" className="text-base font-semibold leading-tight">{t('chapter4.title')}</h2>
          {isError ? <p className="text-sm text-orange-900">Impossible de charger les demandes.</p> : allRequests.length === 0 && <p className="text-sm leading-snug text-muted-foreground">{t('chapter4.noRequests')}</p>}
        </div>
        {canEdit && <Button variant="secondary" size="sm" onClick={() => setShowRequestForm(true)}><Plus /> {t('chapter4.newRequest')}</Button>}
      </div>

      {allRequests.length > 0 && (
        <ul className="mt-2.5 space-y-2">
          {allRequests.map((request) => {
            const status = STATUS_CONFIG[request.status] || STATUS_CONFIG.PENDING;
            const StatusIcon = status.icon;
            const daysRemaining = request.approval_end_date ? differenceInDays(new Date(request.approval_end_date), new Date()) : null;
            const isExpiringSoon = daysRemaining !== null && daysRemaining <= 30 && daysRemaining > 0;
            // Un renouvellement déjà en cours ne doit pas être créé une seconde fois
            const hasRenewal = allRequests.some((r) => r.renewal_of === request.id && !['REJECTED', 'CANCELLED'].includes(r.status));
            const canRenew = canEdit && !hasRenewal && request.status === 'APPROVED' && daysRemaining !== null && daysRemaining <= 60;
            const facts = [
              request.paragraph && [t('chapter4.paragraph'), `§ ${request.paragraph}`],
              request.diagnosis_code && [t('chapter4.diagnostic'), request.diagnosis_code],
              request.submitted_at && [t('chapter4.submittedOn'), formatDate(request.submitted_at)],
              request.mycarenet_reference && [t('chapter4.ref'), request.mycarenet_reference],
              request.status === 'APPROVED' && request.approval_start_date && request.approval_end_date && [t('chapter4.validity'), `${formatDate(request.approval_start_date)} - ${formatDate(request.approval_end_date)}`],
            ].filter(Boolean);
            return (
              <li key={request.id} className="flex items-center gap-2 rounded-lg bg-green-50/70 pr-2.5">
                <button type="button" onClick={() => setSelectedRequest(request)} className="min-w-0 flex-1 rounded-lg p-3 text-left hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex flex-wrap items-center gap-2">
                    <span translate="no" className="break-words font-semibold">{request.medication_name || t('chapter4.medicationUnspecified')}</span>
                    <Badge className={status.color}><StatusIcon className="mr-1 h-3.5 w-3.5" />{status.label}</Badge>
                    {isExpiringSoon && <Badge className="bg-orange-100 text-orange-800">{t('chapter4.expiresIn')} {daysRemaining}{t('chapter4.days')}</Badge>}
                    {request.renewal_of && <Badge variant="outline">{t('chapter4.renewal')}</Badge>}
                  </span>
                  {facts.length > 0 && (
                    <span className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      {facts.map(([label, value]) => <span key={label}><span className="text-muted-foreground">{label}</span> <span translate="no" className="tabular">{value}</span></span>)}
                    </span>
                  )}
                  {request.status === 'REJECTED' && request.rejection_reason && <span translate="no" className="mt-1.5 block break-words text-sm text-red-700">{request.rejection_reason}</span>}
                </button>
                {canRenew && (
                  <Button variant="outline" size="sm" disabled={renewMutation.isPending} onClick={() => { setRenewingRequestId(request.id); renewMutation.mutate(request); }}>
                    {renewMutation.isPending && renewingRequestId === request.id ? <Loader2 className="animate-spin" /> : <RotateCcw />} {t('chapter4.renew')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal nouvelle demande */}
      {showRequestForm && (
        <ChapterIVRequestForm
          isOpen={showRequestForm}
          onClose={() => setShowRequestForm(false)}
          patient={patient}
          medication={{ product_name: '', cnk: '', chapter_iv: { paragraph: '' } }}
          onSuccess={() => refetch()}
        />
      )}

      {/* Modal détail */}
      {selectedRequest && (
        <ChapterIVRequestDetail
          isOpen={!!selectedRequest}
          onClose={() => setSelectedRequest(null)}
          request={selectedRequest}
          patientName={patientName}
          onRefresh={() => refetch()}
        />
      )}
    </section>
  );
}
