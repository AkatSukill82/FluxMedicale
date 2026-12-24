import React, { useEffect, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Euro, Clock, CreditCard, Loader2, AlertTriangle, QrCode } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { handleError, handleSuccess } from '@/components/utils/ErrorHandler';
import { sanitizeInline } from '@/lib/sanitizeHtml';
import NomenclatureSelector from './NomenclatureSelector';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import InsuranceVerification from './InsuranceVerification';
import PayconiqQR, { generateStructuredComm } from './PayconiqQR';
import BillingTypeSelector from './BillingTypeSelector';
import InvoiceReceipt from './InvoiceReceipt';
import { keepRecord } from '../consultation/keepRecord';
import { recordPayment, toPaymentMethod } from './recordPayment';
import { useI18n } from '../i18n/i18nContext';
import {
  createInvoiceLines,
  eurosToCents,
  formatCents,
  generateInvoiceNumber,
  getCodeAmounts,
  getPatientName,
  invalidateBilling,
  toEmbeddedLines,
  defaultInvoiceType,
} from './invoiceUtils';
import { formatEuros } from '@/lib/money';

/** Part de la mutuelle estimée pour un modèle rapide en eFact (tarif réel : onglet codes INAMI). */
const ESTIMATED_INSURANCE_RATE = 0.75;

/**
 * Lignes et parts d'une facture, en centimes. Source unique : l'écran, le QR de
 * paiement et la facture enregistrée affichent forcément les mêmes montants.
 */
const buildBill = ({ template, codes, invoiceType, conventioned }) => {
  let lines;
  let reimbursable;
  if (template) {
    const amount = eurosToCents(template.amount);
    lines = (template.codes.length > 0 ? template.codes : ['']).map(code => ({
      nomenclature_code: code,
      nomenclature_label: template.name,
      quantity: 1,
      unit_price: amount,
      amount
    }));
    reimbursable = Math.round(lines.length * amount * ESTIMATED_INSURANCE_RATE);
  } else {
    lines = codes.map(code => {
      const { quantity, honorarium } = getCodeAmounts(code, conventioned);
      return {
        nomenclature_code: code.code,
        nomenclature_label: code.title_fr || code.title_nl || '',
        quantity,
        unit_price: honorarium,
        amount: honorarium * quantity
      };
    });
    reimbursable = codes.reduce((sum, code) => {
      const { quantity, reimbursed } = getCodeAmounts(code, conventioned);
      return sum + reimbursed * quantity;
    }, 0);
  }
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  // eFact (tiers payant) : le patient ne paie que le ticket modérateur.
  // eAttest : il paie la totalité et se fait rembourser ensuite.
  const insuranceShare = invoiceType === 'EFACT' ? Math.min(total, reimbursable) : 0;
  return { lines, total, insuranceShare, patientShare: total - insuranceShare };
};

/** Coché, le paiement est enregistré et le papier imprimé devient un reçu. */
function PaidCheckbox({ amount, checked, onChange }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3 pt-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="cursor-pointer text-base">Le patient a déjà payé {formatCents(amount)}</Label>
    </div>
  );
}

export default function QuickBilling({ patient, isOpen, onClose }) {
  const { t } = useI18n();

// Modèles de facturation rapide pour consultations courantes
const QUICK_BILLING_TEMPLATES = [
  {
    id: 'consultation_simple',
    name: t('billing.consultSimple'),
    icon: Clock,
    color: 'bg-blue-100 text-blue-800',
    codes: ['101010'],
    amount: 25.00,
    duration: '15-20 min'
  },
  {
    id: 'consultation_longue',
    name: t('billing.consultLong'),
    icon: Clock,
    color: 'bg-purple-100 text-purple-800',
    codes: ['101032'],
    amount: 50.00,
    duration: '30-45 min'
  },
  {
    id: 'visite_domicile',
    name: t('billing.homeVisit'),
    icon: Clock,
    color: 'bg-orange-100 text-orange-800',
    codes: ['103132'],
    amount: 35.00,
    duration: t('billing.variable')
  },
  {
    id: 'certificat',
    name: t('billing.medicalCert'),
    icon: CreditCard,
    color: 'bg-green-100 text-green-800',
    codes: [],
    amount: 10.00,
    duration: '5 min'
  }
];

  const queryClient = useQueryClient();
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [activeTab, setActiveTab] = useState('quick');
  const [invoiceType, setInvoiceType] = useState(() => defaultInvoiceType());
  const [printOnClose, setPrintOnClose] = useState(true);
  const [hasPaid, setHasPaid] = useState(false);
  const [insuranceVerified, setInsuranceVerified] = useState(false);
  const [insuranceResult, setInsuranceResult] = useState(null);
  const [showPayconiq, setShowPayconiq] = useState(false);
  // Référence figée : le QR scanné et la facture enregistrée portent la même communication.
  const [paymentReference] = useState(() => Date.now().toString().slice(-10));
  const [receipt, setReceipt] = useState(null);

  const conventioned = patient?.mutuelle !== 'Non conventionné';
  const patientName = getPatientName(patient, 'Patient');
  const templateBill = selectedTemplate
    ? buildBill({ template: selectedTemplate, invoiceType, conventioned })
    : null;
  const customBill = buildBill({ codes: selectedCodes, invoiceType, conventioned });

  // Impression du reçu une fois celui-ci rendu, puis fermeture.
  useEffect(() => {
    if (!receipt) return;
    window.print();
    onClose();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt]);

  // Gérer le résultat de la vérification d'assurance
  const handleInsuranceVerified = (result) => {
    setInsuranceVerified(true);
    setInsuranceResult(result);
    // Patient en ordre : tiers payant proposé, si la facture peut vraiment partir.
    const isInsured = result?.status === 'EN_ORDRE' || result?.status === 'ACTIF';
    setInvoiceType(defaultInvoiceType(isInsured));
  };

  // Vérifier si le patient peut être facturé normalement
  const isNotInsured = insuranceResult?.regime === 'AUCUN' || 
                       insuranceResult?.status === 'PAS_EN_ORDRE' || 
                       insuranceResult?.status === 'EXPIRE';

  // Un nouvel essai après une coupure retrouve la facture au lieu d'en créer une seconde.
  // La fenêtre se ferme une fois la facture créée.
  const [attempt] = useState(() => ({ ref: crypto.randomUUID(), invoiceNumber: generateInvoiceNumber(), records: {} }));

  const billMutation = useMutation({
    mutationFn: async (data) => {
      const currentUser = await base44.auth.me();
      const { lines, total, insuranceShare, patientShare } = data.bill;
      const today = format(new Date(), 'yyyy-MM-dd');

      // Créer la facture
      const invoice = await keepRecord(base44.entities.Invoice, attempt.records, 'invoice', {
        invoice_number: attempt.invoiceNumber,
        patient_id: patient.id,
        patient_name: patientName,
        provider_id: currentUser.email,
        type: data.invoiceType,
        payment_method: paymentMethod,
        status: data.invoiceType === 'EFACT' ? 'PENDING' : 'NOT_SENT',
        subtotal: total,
        vat_amount: 0,
        total_amount: total,
        amount_paid: 0,
        amount_due: total,
        patient_contribution: patientShare,
        insurance_contribution: insuranceShare,
        invoice_date: today,
        // oa_code reste vide : numero_mutuelle est le numéro d'affiliation du
        // patient, pas le code de l'organisme assureur.
        oa_name: patient?.mutuelle || '',
        invoice_lines: toEmbeddedLines(lines),
        ...(paymentMethod === 'PAYCONIQ'
          ? { payconiq_reference: generateStructuredComm(paymentReference) }
          : {}),
        created_by: currentUser.email
      }, { ref: attempt.ref });

      // Créer les lignes de facture. La facture existe déjà et contient ses
      // lignes : un échec ici ne doit pas inciter à la facturer une seconde fois.
      try {
        await createInvoiceLines(invoice.id, lines, today);
      } catch (error) {
        console.error('Lignes détaillées non enregistrées:', error);
        toast.warning('Facture créée, mais le détail par code INAMI n\'a pas pu être enregistré.');
      }

      let current = invoice;
      if (hasPaid && patientShare > 0) {
        try {
          current = await recordPayment({
            invoiceId: invoice.id,
            amountCents: patientShare,
            method: toPaymentMethod(paymentMethod),
            ref: `${invoice.id}/part-patient`
          });
        } catch (error) {
          console.error('Paiement non enregistré :', error);
          toast.warning("Facture créée, mais le paiement n'a pas été noté. Ajoutez-le dans Facturation.");
        }
      }

      return { invoice: current, lines, doctor: currentUser, shouldPrint: data.printOnClose };
    },
    onSuccess: ({ invoice, lines, doctor, shouldPrint }) => {
      invalidateBilling(queryClient);
      handleSuccess(t('billing.savedSuccess'));

      // Imprimer si demandé ; la fenêtre se ferme après l'impression
      if (shouldPrint) setReceipt({ invoice, lines, doctor });
      else onClose();
    },
    onError: (error) => {
      handleError(error, 'Facturation');
    }
  });

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="pb-4">
          <DialogTitle className="flex items-center gap-3 text-xl">
            <div className="w-10 h-10 shrink-0 rounded-lg bg-blue-100 flex items-center justify-center">
              <Euro className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold">{t('billing.invoicing')}</h2>
              <p className="text-sm font-normal text-muted-foreground">
                {patientName}
              </p>
            </div>
          </DialogTitle>
        </DialogHeader>

        {/* Vérification d'assurance obligatoire */}
        <div className="mb-4 p-4 bg-slate-50 rounded-lg border">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            {t('billing.insuranceCheck')}
          </h3>
          <InsuranceVerification 
            patient={patient} 
            onVerified={handleInsuranceVerified}
            autoCheck={true}
          />
        </div>

        {/* Alerte si patient pas en ordre */}
        {insuranceVerified && isNotInsured && (
          <Alert className="mb-4 bg-red-50 border-red-300">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <AlertDescription className="text-red-800">
              <span dangerouslySetInnerHTML={{ __html: sanitizeInline(t('billing.insuranceWarning')) }} />
            </AlertDescription>
          </Alert>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="quick" disabled={!insuranceVerified}>{t('billing.quickBilling')}</TabsTrigger>
            <TabsTrigger value="custom" disabled={!insuranceVerified}>{t('billing.inamiCodes')}</TabsTrigger>
          </TabsList>

          <TabsContent value="quick" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {QUICK_BILLING_TEMPLATES.map(template => {
            const Icon = template.icon;
            const isSelected = selectedTemplate?.id === template.id;
            return (
              <button
                key={template.id}
                className={`p-4 sm:p-5 border-2 rounded-xl transition-all text-left ${
                  isSelected 
                    ? 'border-blue-500 bg-blue-50 shadow-md' 
                    : 'border-slate-200 hover:border-blue-300 hover:shadow-sm'
                }`}
                onClick={() => setSelectedTemplate(template)}
              >
                <div className="flex items-start gap-4">
                  <div className={`w-14 h-14 rounded-xl flex items-center justify-center flex-shrink-0 ${template.color}`}>
                    <Icon className="w-7 h-7" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-lg mb-1">{template.name}</h3>
                    <p className="text-3xl font-bold text-blue-600 mb-1">
                      {formatEuros(template.amount)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {template.duration}
                    </p>
                  </div>
                  {isSelected && (
                    <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center flex-shrink-0">
                      <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
              </button>
            );
            })}
            </div>

            {selectedTemplate && (
          <div className="space-y-6 pt-6 border-t">
            <BillingTypeSelector invoiceType={invoiceType} onTypeChange={setInvoiceType} />

            {/* Résumé du paiement selon le type */}
            <div className={`p-4 rounded-lg border ${invoiceType === 'EFACT' ? 'bg-green-50 border-green-200' : 'bg-blue-50 border-blue-200'}`}>
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-sm font-medium">{t('billing.patientPaysLabel')}</span>
                <span className={`text-xl font-bold ${invoiceType === 'EFACT' ? 'text-green-700' : 'text-blue-700'}`}>
                  {formatCents(templateBill.patientShare)}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {invoiceType === 'EFACT' 
                  ? `${t('billing.ticketModerateur')} — ${t('billing.mutuelleReceives')}: ${formatCents(templateBill.insuranceShare)} (estimation)`
                  : `${t('billing.totalConsultation')} — ${formatCents(templateBill.total)}`
                }
              </p>
            </div>

            <div>
              <p className="text-sm font-semibold mb-3">{t('billing.paymentMode')}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Button variant={paymentMethod === 'CARD' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('CARD'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                  <CreditCard className="w-5 h-5" /><span className="text-xs">Bancontact</span>
                </Button>
                <Button variant={paymentMethod === 'CASH' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('CASH'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                  <Euro className="w-5 h-5" /><span className="text-xs">{t('billing.cash')}</span>
                </Button>
                <Button variant={paymentMethod === 'BANK' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('BANK'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                  <span className="text-xs">{t('billing.transfer')}</span>
                </Button>
                <Button variant={paymentMethod === 'PAYCONIQ' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('PAYCONIQ'); setShowPayconiq(true); }} className="h-16 flex flex-col gap-1">
                  <QrCode className="w-5 h-5" /><span className="text-xs">Code QR</span>
                </Button>
              </div>

              {showPayconiq && selectedTemplate && (
                <div className="mt-4">
                  <PayconiqQR
                    amount={templateBill.patientShare}
                    patientName={patientName}
                    invoiceRef={paymentReference}
                    onPaymentConfirmed={() => setPaymentMethod('PAYCONIQ')}
                  />
                </div>
              )}
            </div>

            <PaidCheckbox amount={templateBill.patientShare} checked={hasPaid} onChange={setHasPaid} />

            <div className="flex items-center space-x-2 pt-2">
              <Checkbox 
                id="printOnClose" 
                checked={printOnClose} 
                onCheckedChange={setPrintOnClose}
              />
              <Label htmlFor="printOnClose" className="text-sm cursor-pointer">
                {t('billing.printOnClose')}
              </Label>
            </div>

            <Button
              className="w-full bg-blue-600 hover:bg-blue-700"
              size="lg"
              onClick={() => billMutation.mutate({ bill: templateBill, invoiceType, printOnClose })}
              disabled={billMutation.isPending || !!receipt}
            >
              {billMutation.isPending ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  {t('billing.saving')}
                </>
              ) : (
                <>
                  <CreditCard className="w-5 h-5 mr-2" />
                  {t('billing.billAmount', { amount: selectedTemplate.amount.toFixed(2) })}
                </>
              )}
            </Button>
            </div>
            )}
          </TabsContent>

          <TabsContent value="custom" className="space-y-4">
            <NomenclatureSelector
              selectedCodes={selectedCodes}
              onCodesChange={setSelectedCodes}
              mutuelle={{ conventioned }}
              patient={patient}
            />

            {selectedCodes.length > 0 && (
              <div className="space-y-4 pt-4 border-t">
                <BillingTypeSelector
                  invoiceType={invoiceType}
                  onTypeChange={setInvoiceType}
                />

                {/* Résumé paiement codes INAMI */}

                    <div className={`p-4 rounded-lg border ${invoiceType === 'EFACT' ? 'bg-green-50 border-green-200' : 'bg-blue-50 border-blue-200'}`}>
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <span className="text-sm font-medium">{t('billing.patientPaysLabel')}</span>
                        <span className={`text-xl font-bold ${invoiceType === 'EFACT' ? 'text-green-700' : 'text-blue-700'}`}>
                          {formatCents(customBill.patientShare)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {invoiceType === 'EFACT'
                          ? `${t('billing.ticketModerateur')} — ${t('billing.mutuelleReceives')}: ${formatCents(customBill.insuranceShare)}`
                          : `${t('billing.totalConsultation')} — ${formatCents(customBill.total)}`
                        }
                      </p>
                    </div>

                <div>
                  <p className="text-sm font-semibold mb-3">{t('billing.paymentMode')}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <Button variant={paymentMethod === 'CARD' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('CARD'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                      <CreditCard className="w-5 h-5" /><span className="text-xs">Bancontact</span>
                    </Button>
                    <Button variant={paymentMethod === 'CASH' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('CASH'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                      <Euro className="w-5 h-5" /><span className="text-xs">{t('billing.cash')}</span>
                    </Button>
                    <Button variant={paymentMethod === 'BANK' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('BANK'); setShowPayconiq(false); }} className="h-16 flex flex-col gap-1">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                      </svg>
                      <span className="text-xs">{t('billing.transfer')}</span>
                    </Button>
                    <Button variant={paymentMethod === 'PAYCONIQ' ? 'default' : 'outline'} onClick={() => { setPaymentMethod('PAYCONIQ'); setShowPayconiq(true); }} className="h-16 flex flex-col gap-1">
                      <QrCode className="w-5 h-5" /><span className="text-xs">Code QR</span>
                    </Button>
                  </div>

                  {showPayconiq && selectedCodes.length > 0 && (
                    <div className="mt-4">
                      <PayconiqQR
                        amount={customBill.patientShare}
                        patientName={patientName}
                        invoiceRef={paymentReference}
                        onPaymentConfirmed={() => setPaymentMethod('PAYCONIQ')}
                      />
                    </div>
                  )}
                </div>

                <PaidCheckbox amount={customBill.patientShare} checked={hasPaid} onChange={setHasPaid} />

                <div className="flex items-center space-x-2 pt-2">
                  <Checkbox 
                    id="printOnCloseCustom" 
                    checked={printOnClose} 
                    onCheckedChange={setPrintOnClose}
                  />
                  <Label htmlFor="printOnCloseCustom" className="text-sm cursor-pointer">
                    {t('billing.printOnClose')}
                  </Label>
                </div>

                <Button
                  className="w-full bg-blue-600 hover:bg-blue-700"
                  size="lg"
                  onClick={() => billMutation.mutate({ bill: customBill, invoiceType, printOnClose })}
                  disabled={billMutation.isPending || !!receipt || customBill.total <= 0}
                >
                  {billMutation.isPending ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      {t('billing.saving')}
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-5 h-5 mr-2" />
                      {t('billing.createInvoice')}
                    </>
                  )}
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>

        {receipt && createPortal(
          <InvoiceReceipt
            invoice={receipt.invoice}
            invoiceLines={receipt.lines}
            patient={patient}
            doctor={receipt.doctor}
          />,
          document.body
        )}
      </DialogContent>
    </Dialog>
  );
}