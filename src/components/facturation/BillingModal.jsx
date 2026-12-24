import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { 
  Search, 
  Trash2, 
  Send, 
  Save,
  Loader2,
  CreditCard,
  Euro,
  Receipt,
  CheckCircle2,
  AlertCircle,
  FileText
} from 'lucide-react';
import { useI18n } from '../i18n/i18nContext';
import { toast } from 'sonner';
import NomenSearch from '../nomenclature/NomenSearch';
import PatientInsuranceStatus, { calculateBIMPrices, hasSpecialRight } from './PatientInsuranceStatus';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  createInvoiceLines,
  eurosToCents,
  formatCents,
  generateInvoiceNumber,
  getPatientName,
  invalidateBilling,
  toEmbeddedLines,
} from './invoiceUtils';
import { validateActsCompatibility, validateAllActs } from '../nomenclature/ActCompatibilityRules';
import CompatibilityAlert from '../nomenclature/CompatibilityAlert';
import { isSimulated } from '@/lib/integrationStatus';

/** Invoice.payment_method → Payment.payment_method (énumérations différentes). */
const PAYMENT_METHODS = { CARD: 'CARD', CASH: 'CASH', BANK: 'BANK_TRANSFER' };

// Les montants des actes sont en centimes ; seule la saisie se fait en euros.
export default function BillingModal({ patient, isOpen, onClose }) {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();

  const [acts, setActs] = useState([]);
  const [invoiceType, setInvoiceType] = useState('EATTEST');
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [amountPaid, setAmountPaid] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [compatibilityValidation, setCompatibilityValidation] = useState(null);

  // Fetch insurance status for BIM detection
  const { data: assurabilite } = useQuery({
    queryKey: ['assurabilite', patient.id],
    queryFn: async () => {
      const niss = patient.identifier?.find(id => id.system?.includes('ssin'))?.value;
      if (!niss) return null;
      const results = await base44.entities.Assurabilite.filter({ 
        patient_niss: niss 
      }, '-last_checked_at', 1);
      return results[0] || null;
    },
    enabled: !!patient.id && isOpen
  });

  const hasBIM = hasSpecialRight(assurabilite?.special_rights, 'bim', 'omnio', 'increased');

  const handleSelectCode = (nomenCode) => {
    const title = (locale === 'nl' && nomenCode.title_nl) || nomenCode.title_fr;
    const basePrice = nomenCode.honorarium || 0;
    const baseReimbursed = nomenCode.reimbursed || 0;
    const basePatientShare = nomenCode.patient_share || 0;
    
    // Adjust prices for BIM patients
    const { reimbursed, patientShare } = calculateBIMPrices(
      basePrice,
      baseReimbursed,
      basePatientShare,
      hasBIM
    );
    
    const newAct = {
      id: nomenCode.id,
      code: nomenCode.code,
      label: title,
      quantity: 1,
      unitPrice: basePrice,
      amount: basePrice,
      reimbursed: reimbursed,
      patient_share: patientShare
    };

    // Check compatibility before adding
    const validation = validateActsCompatibility(acts, newAct);
    
    if (!validation.canProceed) {
      toast.error(validation.errors[0]?.message || t('billing.incompatibleAct'));
      return;
    }

    const updatedActs = [...acts, newAct];
    setActs(updatedActs);
    
    // Validate all acts
    const fullValidation = validateAllActs(updatedActs);
    setCompatibilityValidation(fullValidation);

    if (validation.hasWarnings) {
      toast.warning(validation.warnings[0]?.message);
    }
  };

  const handleRemoveAct = (actId) => {
    const updatedActs = acts.filter(a => a.id !== actId);
    setActs(updatedActs);
    
    // Revalidate after removal
    if (updatedActs.length > 0) {
      const fullValidation = validateAllActs(updatedActs);
      setCompatibilityValidation(fullValidation);
    } else {
      setCompatibilityValidation(null);
    }
  };

  const handleQuantityChange = (actId, quantity) => {
    const qty = Math.max(1, parseInt(quantity) || 1);
    setActs(acts.map(a =>
      a.id === actId ? { ...a, quantity: qty, amount: a.unitPrice * qty } : a
    ));
  };

  const total = acts.reduce((sum, act) => sum + act.amount, 0);
  // eAttest : le patient avance la totalité. eFact : il ne paie que le ticket modérateur.
  const insuranceShare = invoiceType === 'EFACT'
    ? Math.min(total, acts.reduce((sum, act) => sum + act.reimbursed * act.quantity, 0))
    : 0;
  const patientShare = total - insuranceShare;
  const paidCents = Math.max(0, eurosToCents(amountPaid));
  const remaining = patientShare - paidCents;

  /**
   * status : DRAFT (brouillon), NOT_SENT (enregistrée) ou PENDING (file d'envoi).
   * Rien n'est transmis d'ici ; l'envoi se fait depuis la page Facturation.
   */
  const handleSave = async (status) => {
    if (remaining < 0) {
      toast.error(`Le montant payé dépasse la part du patient (${formatCents(patientShare)})`);
      return;
    }
    setIsSending(true);
    try {
      const currentUser = await base44.auth.me();
      const today = format(new Date(), 'yyyy-MM-dd');
      const lines = acts.map(act => ({
        nomenclature_code: act.code,
        nomenclature_label: act.label,
        quantity: act.quantity,
        unit_price: act.unitPrice,
        amount: act.amount
      }));

      // Create invoice
      const invoice = await base44.entities.Invoice.create({
        invoice_number: generateInvoiceNumber(),
        patient_id: patient.id,
        patient_name: getPatientName(patient),
        provider_id: currentUser.email,
        type: invoiceType,
        payment_method: paymentMethod,
        status,
        oa_code: assurabilite?.oa_code || '',
        oa_name: assurabilite?.oa_name || patient.mutuelle || '',
        invoice_lines: toEmbeddedLines(lines),
        subtotal: total,
        vat_amount: 0,
        total_amount: total,
        amount_paid: paidCents,
        amount_due: total - paidCents,
        patient_contribution: patientShare,
        insurance_contribution: insuranceShare,
        invoice_date: today,
        created_by: currentUser.email
      });

      // La facture existe : à partir d'ici, un échec se signale sans inviter à la recréer.
      try {
        await createInvoiceLines(invoice.id, lines, today);
        if (paidCents > 0) {
          await base44.entities.Payment.create({
            invoice_id: invoice.id,
            patient_id: patient.id,
            amount: paidCents,
            payment_method: PAYMENT_METHODS[paymentMethod],
            payment_date: today,
            payment_type: paidCents >= total ? 'FULL' : 'PARTIAL',
            created_by: currentUser.email
          });
        }
      } catch (error) {
        console.error('Billing detail error:', error);
        toast.warning('Facture créée, mais son détail ou son paiement n\'a pas pu être enregistré entièrement.');
      }

      const messages = {
        DRAFT: 'Brouillon enregistré',
        NOT_SENT: 'Facture enregistrée, attestation à mettre en file d\'envoi depuis Facturation',
        PENDING: 'Facture enregistrée et placée dans la file d\'envoi'
      };
      toast.success(messages[status], { description: invoice.invoice_number });

      invalidateBilling(queryClient);
      onClose();
    } catch (error) {
      console.error('Billing error:', error);
      toast.error('La facture n\'a pas pu être enregistrée', { description: error.message });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-4">
          <DialogTitle className="flex items-center gap-3 text-2xl">
            <div className="w-12 h-12 shrink-0 rounded-xl bg-blue-100 flex items-center justify-center">
              <Receipt className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <h2 className="text-2xl font-bold">{t('billing.newBilling')}</h2>
              <p className="text-sm font-normal text-muted-foreground">
                {getPatientName(patient, 'Patient')}
              </p>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6">
          {/* Recherche nomenclature */}
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-4">
                <Search className="w-5 h-5 text-muted-foreground" />
                <h3 className="font-semibold text-lg">{t('billing.searchAct')}</h3>
              </div>
              <NomenSearch 
                onSelect={handleSelectCode}
                selectedCodes={acts}
              />
            </CardContent>
          </Card>

          {/* Validation des incompatibilités */}
          {compatibilityValidation && (compatibilityValidation.errors.length > 0 || compatibilityValidation.warnings.length > 0) && (
            <CompatibilityAlert validation={compatibilityValidation} />
          )}

          {/* Liste des actes */}
          {acts.length > 0 && (
            <Card>
              <CardContent className="p-5">
                <h3 className="font-semibold text-lg mb-4">{t('billing.selectedActs')}</h3>
                <div className="space-y-3">
                  {acts.map(act => (
                    <div key={act.id} className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono">{act.code}</Badge>
                          <p className="font-medium">{act.label}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-muted-foreground">
                          <span>{t('billing.honorarium')}: {formatCents(act.unitPrice)}</span>
                          <span>•</span>
                          <span>{t('billing.reimbursed')}: {formatCents(act.reimbursed)}</span>
                          <span>•</span>
                          <span>{t('billing.patientShare')}: {formatCents(act.patient_share)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <Label className="text-sm">{t('billing.qty')}:</Label>
                          <Input
                            type="number"
                            value={act.quantity}
                            onChange={(e) => handleQuantityChange(act.id, e.target.value)}
                            className="w-16 h-9"
                            min="1"
                          />
                        </div>
                        <div className="text-right min-w-[80px]">
                          <p className="text-xl font-bold text-blue-600">{formatCents(act.amount)}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveAct(act.id)}
                          aria-label={`Retirer l'acte ${act.code}`}
                          className="hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <Separator className="my-6" />

                {/* Total */}
                <div className="bg-blue-50 rounded-lg p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">{t('billing.totalToBill')}</p>
                      <p className="text-4xl font-bold text-blue-600">{formatCents(total)}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {t('billing.patientPaysLabel')} : {formatCents(patientShare)} • Part mutuelle : {formatCents(insuranceShare)}
                      </p>
                    </div>
                    <CheckCircle2 className="w-12 h-12 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Paiement */}
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center gap-3 mb-4">
                <CreditCard className="w-5 h-5 text-muted-foreground" />
                <h3 className="font-semibold text-lg">{t('billing.paymentMode')}</h3>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <Button
                  variant={paymentMethod === 'CARD' ? 'default' : 'outline'}
                  onClick={() => setPaymentMethod('CARD')}
                  className="h-20 flex flex-col gap-2"
                >
                  <CreditCard className="w-6 h-6" />
                  <span>Bancontact</span>
                  </Button>
                  <Button
                  variant={paymentMethod === 'CASH' ? 'default' : 'outline'}
                  onClick={() => setPaymentMethod('CASH')}
                  className="h-20 flex flex-col gap-2"
                  >
                  <Euro className="w-6 h-6" />
                  <span>{t('billing.cash')}</span>
                  </Button>
                  <Button
                  variant={paymentMethod === 'BANK' ? 'default' : 'outline'}
                  onClick={() => setPaymentMethod('BANK')}
                  className="h-20 flex flex-col gap-2"
                  >
                  <Receipt className="w-6 h-6" />
                  <span>{t('billing.transfer')}</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="billing-amount-paid">{t('billing.patientAmountPaid')}</Label>
                  <Input
                    id="billing-amount-paid"
                    type="number"
                    step="0.01"
                    min="0"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder="0.00"
                    className="text-lg h-12"
                  />
                </div>
                <div>
                  <Label>Reste à payer par le patient</Label>
                  <div className="h-12 px-4 rounded-md border bg-muted flex items-center justify-between">
                    <span className="text-lg font-semibold">{formatCents(remaining)}</span>
                    {remaining < 0 && (
                      <Badge variant="destructive">
                        <AlertCircle className="w-3 h-3 mr-1" />
                        {t('billing.overpaid')}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Assurabilité */}
          <Card>
            <CardContent className="p-5">
              <h3 className="font-semibold text-lg mb-4">{t('billing.insuranceInfo')}</h3>
              
              {/* Patient insurance status with BIM/MàF detection */}
              <div className="mb-4 p-4 bg-slate-50 rounded-lg">
                <PatientInsuranceStatus patient={patient} />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>{t('billing.insuranceBody')}</Label>
                  <Input value={assurabilite?.oa_name || patient.mutuelle || t('billing.notSpecified')} disabled />
                </div>
                <div>
                  <Label>{t('billing.transactionType')}</Label>
                  <Select value={invoiceType} onValueChange={setInvoiceType}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EATTEST">eAttest (le patient avance les frais)</SelectItem>
                      <SelectItem value="EFACT">eFact (tiers payant)</SelectItem>
                      <SelectItem value="PAPER">{t('billing.paperAttestation')}</SelectItem>
                    </SelectContent>
                  </Select>
                  {isSimulated('myCareNet') && <p className="mt-2 text-sm text-orange-900">{t('billing.notTransmitted')}</p>}
                </div>
              </div>

              {hasBIM && (
                <div className="mt-4 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-5 h-5 text-purple-600 mt-0.5" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-purple-900">
                        {t('billing.bimDetected')}
                      </p>
                      <p className="text-xs text-purple-700 mt-1">
                        {t('billing.bimAdjusted')}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Actions footer */}
        <div className="border-t pt-6 flex flex-wrap items-center justify-between gap-3 bg-white">
          <Button variant="ghost" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => handleSave('DRAFT')}
              disabled={isSending || acts.length === 0}
              title="Enregistrer comme brouillon"
            >
              <Save className="w-4 h-4 mr-2" />
              {t('actions.save')}
            </Button>
            <Button 
              onClick={() => handleSave('NOT_SENT')}
              disabled={isSending || acts.length === 0 || (compatibilityValidation && !compatibilityValidation.isValid)}
              title="Enregistre la facture sans la mettre en file d'envoi"
              size="lg"
              variant="outline"
              className="px-8"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <FileText className="w-4 h-4 mr-2" />
              )}
              {t('billing.withAttestation')}
            </Button>
            <Button 
              onClick={() => handleSave('PENDING')}
              title="Enregistre la facture et la place dans la file d'envoi"
              disabled={isSending || acts.length === 0 || (compatibilityValidation && !compatibilityValidation.isValid)}
              size="lg"
              className="bg-blue-600 hover:bg-blue-700 px-8"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('billing.sending')}
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  {t('billing.sendInvoice')}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}