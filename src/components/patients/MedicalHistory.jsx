import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { FileText, Pill, Activity, Calendar, CreditCard, Filter, X, Edit } from 'lucide-react';
import { format, isSameDay, parseISO } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { useI18n } from '../i18n/i18nContext';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocation } from 'react-router-dom';
import { canCorrect } from '@/lib/practice';
import ConsultationEditModal from './ConsultationEditModal';
import InvoiceEditModal from '../facturation/InvoiceEditModal';
import { useOfflineConsultations, useOfflinePrescriptions } from '../offline/useOfflineData';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import PrescriptionPDFGenerator from '../prescriptions/PrescriptionPDFGenerator';
import { usePractice } from '../cabinet/usePractice';
import { getDoctorLabel } from '../prescriptions/prescriptionService';
import { formatCents, invoiceTypeLabel } from '../facturation/invoiceUtils';

// Formate une date en tolérant les valeurs absentes ou invalides
const safeFormat = (value, pattern, options) => {
  if (!value) return '';
  const date = new Date(value);
  return isNaN(date.getTime()) ? '' : format(date, pattern, options);
};

const INVOICE_STATUS = {
  DRAFT: { key: 'billing.draft', color: 'bg-slate-100 text-slate-800' },
  PENDING: { key: 'billing.pending', color: 'bg-yellow-100 text-yellow-800' },
  NOT_SENT: { key: 'billing.notSent', color: 'bg-yellow-100 text-yellow-800' },
  SENT: { key: 'billing.sent', color: 'bg-blue-100 text-blue-800' },
  ACCEPTED: { key: 'billing.accepted', color: 'bg-green-100 text-green-800' },
  REJECTED: { key: 'billing.rejected', color: 'bg-red-100 text-red-800' },
  PAID: { key: 'billing.paid', color: 'bg-purple-100 text-purple-800' },
  PARTIAL: { label: 'Paiement partiel', color: 'bg-orange-100 text-orange-800' },
  ERROR: { label: 'Erreur', color: 'bg-red-100 text-red-800' },
  ERROR_CORRECTED: { label: 'Erreur corrigée', color: 'bg-blue-100 text-blue-800' },
  CANCELLED: { label: 'Annulée', color: 'bg-slate-100 text-slate-500' },
  CREDIT_NOTE: { label: 'Note de crédit', color: 'bg-slate-100 text-slate-800' }
};

const PRESCRIPTION_STATUS = {
  ACTIVE: 'Active',
  COMPLETED: 'Terminée',
  DISCONTINUED: 'Arrêtée',
  ON_HOLD: 'Suspendue',
  PENDING: 'En attente'
};

export default function MedicalHistory({ patient, onOpenConsultations }) {
  const { nameOf } = usePractice();
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const location = useLocation();
  const urlParams = new URLSearchParams(location.search);
  // Ignorer un ?date= invalide : parseISO + format lèverait une RangeError
  const urlDate = urlParams.get('date');
  const filterDate = urlDate && !isNaN(parseISO(urlDate).getTime()) ? urlDate : null;
  
  const [highlightDate, setHighlightDate] = useState(filterDate);
  const highlightRef = useRef(null);
  const [editingConsultation, setEditingConsultation] = useState(null);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const { data: consultations = [], isLoading: isLoadingConsultations, isError: isConsultationsError } = useOfflineConsultations(patient?.id);

  const { data: prescriptions = [], isLoading: isLoadingPrescriptions, isError: isPrescriptionsError } = useOfflinePrescriptions(patient?.id);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const { hasPermission } = usePermissions(currentUser);
  const canEditConsultations = hasPermission(PERMISSIONS.EDIT_CONSULTATIONS);
  const canEditInvoices = hasPermission(PERMISSIONS.EDIT_INVOICES);

  const { data: vitalSigns = [], isLoading: isLoadingVitals, isPending: isVitalsUnread } = useQuery({
    queryKey: ['vitalSigns', patient.id],
    queryFn: () => base44.entities.VitalSigns.filter({ patient_id: patient.id }, '-measured_at', 50)
  });

  const { data: invoices = [], isLoading: isLoadingInvoices, isPending: isInvoicesUnread } = useQuery({
    queryKey: ['patientInvoices', patient.id],
    queryFn: () => base44.entities.Invoice.filter({ patient_id: patient.id }, '-invoice_date', 100)
  });

  // Scroll to highlighted item when date filter is set
  useEffect(() => {
    if (highlightDate && highlightRef.current) {
      setTimeout(() => {
        highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    }
  }, [highlightDate, consultations, invoices]);

  const isHighlighted = (itemDate) => {
    if (!highlightDate || !itemDate) return false;
    try {
      const filterDateObj = parseISO(highlightDate);
      const itemDateObj = typeof itemDate === 'string' ? parseISO(itemDate) : itemDate;
      return isSameDay(filterDateObj, itemDateObj);
    } catch {
      return false;
    }
  };

  if (isLoadingConsultations) {
    return (
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Date filter indicator */}
      {highlightDate && (
        <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
          <Filter className="w-4 h-4 text-blue-600" />
          <span className="text-sm text-blue-800">
            {t('history.showItemsFrom')} <strong>{format(parseISO(highlightDate), 'dd MMMM yyyy', { locale: dateLocale })}</strong>
          </span>
          <Button 
            variant="ghost" 
            size="sm" 
            className="ml-auto px-2"
            onClick={() => setHighlightDate(null)}
          >
            <X className="w-3 h-3 mr-1" />
            {t('history.clearFilter')}
          </Button>
        </div>
      )}

      <Tabs defaultValue="consultations">
        <TabsList>
          <TabsTrigger value="consultations" className="flex items-center gap-2">
            <FileText className="w-4 h-4" />
            {t('history.consultations')} ({consultations.length})
          </TabsTrigger>
          <TabsTrigger value="prescriptions" className="flex items-center gap-2">
            <Pill className="w-4 h-4" />
            {t('history.prescriptions')} ({prescriptions.length})
          </TabsTrigger>
          <TabsTrigger value="invoices" className="flex items-center gap-2">
            <CreditCard className="w-4 h-4" />
            {t('history.invoices')} ({invoices.length})
          </TabsTrigger>
          <TabsTrigger value="vitals" className="flex items-center gap-2">
            <Activity className="w-4 h-4" />
            {t('history.vitalSigns')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="consultations" className="space-y-3 mt-4">
          {isConsultationsError ? (
            <p role="alert" className="py-8 text-center text-red-600">Les consultations n&apos;ont pas pu être lues. Vérifiez la connexion.</p>
          ) : consultations.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t('consultation.noneRecorded')}</p>
            </div>
          ) : (
            consultations.map(consult => {
              const consultDate = new Date(consult.date_consultation);
              const highlighted = isHighlighted(consult.date_consultation);
              return (
                <Card 
                  key={consult.id} 
                  ref={highlighted ? highlightRef : null}
                  className={`transition-colors ${highlighted ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200' : 'hover:border-blue-300'}`}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                          <Calendar className="w-4 h-4 text-slate-500" />
                          <span className="font-medium">
                            {!isNaN(consultDate.getTime()) && format(consultDate, 'dd MMMM yyyy', { locale: dateLocale })}
                          </span>
                          <Badge variant="outline">{getDoctorLabel(consult.medecin_email, currentUser, nameOf)}</Badge>
                          {consult.statut === 'Brouillon' && <Badge className="bg-orange-100 text-orange-900">Brouillon, non terminé</Badge>}
                          {highlighted && <Badge className="bg-blue-600">{t('history.thisDay')}</Badge>}
                        </div>
                        
                        {consult.motif && (
                          <p className="text-sm text-slate-600 mb-2">
                            <strong>{t('consultation.reason')}:</strong> {consult.motif}
                          </p>
                        )}
                        
                        {consult.diagnostic && (
                          <p className="text-sm text-slate-700 mb-2">
                            <strong>{t('consultation.diagnostic')}:</strong> {consult.diagnostic}
                          </p>
                        )}
                        
                        {consult.prescriptions && (
                          <p className="text-sm text-slate-600">
                            <strong>{t('common.treatment')}:</strong> {consult.prescriptions}
                          </p>
                        )}
                      </div>
                      {canEditConsultations && consult.statut === 'Brouillon' && onOpenConsultations && (
                        <Button variant="outline" onClick={onOpenConsultations}>Reprendre</Button>
                      )}
                      {canEditConsultations && consult.statut !== 'Brouillon' && canCorrect(currentUser, consult) && (
                        <Button 
                          variant="outline" 
                          size="sm"
                          className="gap-1"
                          onClick={() => setEditingConsultation(consult)}
                          disabled={consult.statut === 'Verrouillee'}
                          title={consult.statut === 'Verrouillee' ? 'Consultation verrouillée' : undefined}
                        >
                          <Edit className="w-3 h-3" />
                          {t('common.modify')}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        <TabsContent value="prescriptions" className="space-y-3 mt-4">
          {isLoadingPrescriptions ? (
            <Skeleton className="h-24 w-full" />
          ) : isPrescriptionsError ? (
            <p role="alert" className="py-8 text-center text-red-600">Les ordonnances n&apos;ont pas pu être lues. Vérifiez la connexion.</p>
          ) : prescriptions.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <Pill className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t('history.noPrescriptions')}</p>
            </div>
          ) : (
            prescriptions.map(presc => (
              <Card key={presc.id} className="hover:border-green-300 transition-colors">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                        <Pill className="w-4 h-4 text-green-600" />
                        <span className="font-medium">
                          {safeFormat(presc.date_prescription || presc.created_date, 'dd MMM yyyy', { locale: dateLocale })}
                        </span>
                        <Badge className="bg-green-100 text-green-800 text-xs">
                          {PRESCRIPTION_STATUS[presc.tracking_status] || presc.statut_recip_e || 'Active'}
                        </Badge>
                      </div>
                      {presc.medicaments?.length > 0 && (
                        <div className="space-y-1 mt-2">
                          {presc.medicaments.map((med, idx) => (
                            <div key={idx} className="text-sm bg-slate-50 p-2 rounded">
                              <p className="font-medium">{med.nom_produit || 'Médicament sans nom'}</p>
                              <p className="text-slate-600">
                                {[med.posologie, med.duree_traitement, med.instructions].filter(Boolean).join(', ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                      {presc.statut_recip_e !== 'Annulé' && (
                        <div className="mt-3"><PrescriptionPDFGenerator prescription={presc} patient={patient} /></div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="invoices" className="space-y-3 mt-4">
          {isLoadingInvoices ? (
            <Skeleton className="h-24 w-full" />
          ) : isInvoicesUnread ? (
            <p role="alert" className="py-8 text-center text-red-600">Les factures n&apos;ont pas pu être lues. Vérifiez la connexion.</p>
          ) : invoices.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t('history.noInvoices')}</p>
            </div>
          ) : (
            invoices.map(invoice => {
              const highlighted = isHighlighted(invoice.invoice_date);
              const invoiceDate = invoice.invoice_date ? new Date(invoice.invoice_date) : null;
              
              const getStatusBadge = (status) => {
                const config = INVOICE_STATUS[status] || INVOICE_STATUS.DRAFT;
                return <Badge className={config.color}>{config.key ? t(config.key) : config.label}</Badge>;
              };
              
              return (
                <Card 
                  key={invoice.id}
                  ref={highlighted ? highlightRef : null}
                  className={`transition-colors ${highlighted ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200' : 'hover:border-green-300'}`}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                          <CreditCard className="w-4 h-4 text-green-600" />
                          <span className="font-medium">
                            {invoiceDate && !isNaN(invoiceDate.getTime()) && format(invoiceDate, 'dd MMMM yyyy', { locale: dateLocale })}
                          </span>
                          {getStatusBadge(invoice.status)}
                          <Badge variant="outline" className="text-xs">{invoiceTypeLabel(invoice.type)}</Badge>
                          {highlighted && <Badge className="bg-blue-600">{t('history.thisDay')}</Badge>}
                        </div>
                        
                        <div className="flex items-center gap-4 text-sm">
                          <span className="text-slate-600">
                            <strong>{t('history.amount')}:</strong> {formatCents(invoice.total_amount)}
                          </span>
                          {invoice.payment_method && (
                            <span className="text-slate-500">
                              {t('history.payment')}: {invoice.payment_method === 'CARD' ? t('billing.card') : invoice.payment_method === 'CASH' ? t('billing.cash') : invoice.payment_method}
                            </span>
                          )}
                        </div>
                        
                        {invoice.invoice_number && (
                          <p className="text-sm text-slate-500 mt-2">N° {invoice.invoice_number}</p>
                        )}
                      </div>
                      {canEditInvoices && (
                        <Button 
                          variant="outline" 
                          size="sm"
                          className="gap-1"
                          onClick={() => setEditingInvoice(invoice)}
                        >
                          <Edit className="w-3 h-3" />
                          {t('common.modify')}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        <TabsContent value="vitals" className="space-y-3 mt-4">
          {isLoadingVitals ? (
            <Skeleton className="h-24 w-full" />
          ) : isVitalsUnread ? (
            <p role="alert" className="py-8 text-center text-red-600">Les constantes n&apos;ont pas pu être lues. Vérifiez la connexion.</p>
          ) : vitalSigns.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <Activity className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>{t('history.noVitals')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {vitalSigns.map(vital => (
                <Card key={vital.id}>
                  <CardContent className="p-3">
                    <p className="text-xs text-slate-500">
                      {safeFormat(vital.measured_at, 'dd/MM/yyyy HH:mm', { locale: dateLocale })}
                    </p>
                    {(vital.systolic_bp || vital.diastolic_bp) && (
                      <p className="text-sm mt-1"><strong>TA:</strong> {vital.systolic_bp ?? '?'}/{vital.diastolic_bp ?? '?'} mmHg</p>
                    )}
                    {vital.heart_rate && (
                      <p className="text-sm"><strong>FC:</strong> {vital.heart_rate} bpm</p>
                    )}
                    {vital.temperature && (
                      <p className="text-sm"><strong>T°:</strong> {vital.temperature}°C</p>
                    )}
                    {vital.oxygen_saturation && (
                      <p className="text-sm"><strong>SpO₂:</strong> {vital.oxygen_saturation} %</p>
                    )}
                    {vital.respiratory_rate && (
                      <p className="text-sm"><strong>FR:</strong> {vital.respiratory_rate} /min</p>
                    )}
                    {vital.weight && (
                      <p className="text-sm"><strong>Poids:</strong> {vital.weight} kg</p>
                    )}
                    {vital.height && (
                      <p className="text-sm"><strong>Taille:</strong> {vital.height} cm</p>
                    )}
                    {vital.bmi && (
                      <p className="text-sm"><strong>IMC:</strong> {vital.bmi}</p>
                    )}
                    {vital.notes && (
                      <p className="text-xs text-slate-500 mt-1">{vital.notes}</p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Modals d'édition */}
      <ConsultationEditModal
        consultation={editingConsultation}
        isOpen={!!editingConsultation}
        onClose={() => setEditingConsultation(null)}
      />

      <InvoiceEditModal
        invoice={editingInvoice}
        isOpen={!!editingInvoice}
        onClose={() => setEditingInvoice(null)}
      />
    </div>
  );
}