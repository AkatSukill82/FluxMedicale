import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { plainError } from '@/lib/plainError';
import { Plus, Clock, CheckCircle, XCircle, AlertTriangle,
  RefreshCw, Pill, FileText, ChevronRight,
  RotateCcw, Loader2
} from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { toast } from 'sonner';
import ChapterIVRequestForm from '../../chapterIV/ChapterIVRequestForm';
import ChapterIVRequestDetail from '../../chapterIV/ChapterIVRequestDetail';
import { useI18n } from '../../i18n/i18nContext';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';

const formatDate = (value, options) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? format(date, 'dd/MM/yyyy', options) : '—';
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
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  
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
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t('chapter4.title')}</h2>
        {canEdit && (
          <Button variant="outline" size="sm" onClick={() => setShowRequestForm(true)}><Plus /> {t('chapter4.newRequest')}</Button>
        )}
      </div>

      {/* Liste */}
      {isError ? (
        <p className="text-red-600">Impossible de charger les demandes.</p>
      ) : allRequests.length === 0 ? (
        <p className="text-muted-foreground">{t('chapter4.noRequests')}</p>
      ) : (
        <div className="space-y-2.5">
          {allRequests.map(request => {
            const statusConfig = STATUS_CONFIG[request.status] || STATUS_CONFIG.PENDING;
            const StatusIcon = statusConfig.icon;
            const approvalEndDate = request.approval_end_date ? new Date(request.approval_end_date) : null;
            const daysRemaining = approvalEndDate ? differenceInDays(approvalEndDate, new Date()) : null;
            const isExpiringSoon = daysRemaining !== null && daysRemaining <= 30 && daysRemaining > 0;
            // Un renouvellement déjà en cours ne doit pas être créé une seconde fois
            const hasRenewal = allRequests.some(r =>
              r.renewal_of === request.id && !['REJECTED', 'CANCELLED'].includes(r.status));
            const canRenew = canEdit && !hasRenewal
              && request.status === 'APPROVED' && daysRemaining !== null && daysRemaining <= 60;

            return (
              <Card key={request.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 cursor-pointer" onClick={() => setSelectedRequest(request)}>
                      {/* Médicament et statut */}
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <Pill className="w-4 h-4 text-purple-500" />
                        <span className="font-semibold">{request.medication_name || t('chapter4.medicationUnspecified')}</span>
                        <Badge className={statusConfig.color}>
                          <StatusIcon className="w-3 h-3 mr-1" />
                          {statusConfig.label}
                        </Badge>
                        {isExpiringSoon && (
                          <Badge className="bg-orange-100 text-orange-800">
                            <AlertTriangle className="w-3 h-3 mr-1" />
                            {t('chapter4.expiresIn')} {daysRemaining}{t('chapter4.days')}
                          </Badge>
                        )}
                        {request.renewal_of && (
                          <Badge variant="outline" className="text-xs">{t('chapter4.renewal')}</Badge>
                        )}
                      </div>

                      {/* Détails */}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-slate-600">
                        {request.paragraph && (
                          <div>
                            <span className="text-slate-400">{t('chapter4.paragraph')}:</span> § {request.paragraph}
                          </div>
                        )}
                        {request.diagnosis_code && (
                          <div>
                            <span className="text-slate-400">{t('chapter4.diagnostic')}:</span> {request.diagnosis_code}
                          </div>
                        )}
                        {request.submitted_at && (
                          <div>
                            <span className="text-slate-400">{t('chapter4.submittedOn')}:</span>{' '}
                            {formatDate(request.submitted_at, { locale: dateLocale })}
                          </div>
                        )}
                        {request.mycarenet_reference && (
                          <div>
                            <span className="text-slate-400">{t('chapter4.ref')}:</span>{' '}
                            <span className="font-mono text-xs">{request.mycarenet_reference}</span>
                          </div>
                        )}
                      </div>

                      {/* Validité */}
                      {request.status === 'APPROVED' && request.approval_start_date && request.approval_end_date && (
                        <div className="mt-2 p-2 bg-green-50 rounded text-sm flex items-center gap-2">
                          <CheckCircle className="w-4 h-4 text-green-600" />
                          <span>
                            {t('chapter4.validity')}: {formatDate(request.approval_start_date)} → {formatDate(request.approval_end_date)}
                          </span>
                        </div>
                      )}

                      {/* Refus */}
                      {request.status === 'REJECTED' && request.rejection_reason && (
                        <div className="mt-2 p-2 bg-red-50 rounded text-sm text-red-800 flex items-start gap-2">
                          <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                          <span>{request.rejection_reason}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 ml-2">
                      {canRenew && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-purple-600 border-purple-200 hover:bg-purple-50"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenewingRequestId(request.id);
                            renewMutation.mutate(request);
                          }}
                          disabled={renewMutation.isPending}
                        >
                          {renewMutation.isPending && renewingRequestId === request.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <>
                              <RotateCcw className="w-3 h-3 mr-1" />
                              {t('chapter4.renew')}
                            </>
                          )}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSelectedRequest(request)}
                        title="Voir le détail"
                        aria-label="Voir le détail"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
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
