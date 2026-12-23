import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Euro,
  CreditCard,
  Banknote,
  Building,
  CheckCircle,
  AlertCircle,
  Loader2,
  Search
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useI18n } from '../i18n/i18nContext';
import {
  centsToInput,
  eurosToCents,
  formatCents,
  getBalance,
  getInvoiceLabel,
  getPatientName as formatPatientName,
  invalidateBilling,
  isUnpaid,
  statusAfterPayment,
} from './invoiceUtils';

export default function PaymentRecorder({ isOpen, onClose, invoice = null, onRecorded }) {
  const { t } = useI18n();

const PAYMENT_METHODS = [
  { value: 'BANK_TRANSFER', label: t('billing.bankTransfer'), icon: Building },
  { value: 'CARD', label: t('billing.bankCard'), icon: CreditCard },
  { value: 'CASH', label: t('billing.cashMoney'), icon: Banknote },
  { value: 'INSURANCE', label: t('billing.insuranceMutuelle'), icon: Building },
  { value: 'DOMICILIATION', label: t('billing.domiciliation'), icon: Building },
  { value: 'CHECK', label: t('billing.check'), icon: Banknote },
];
  const queryClient = useQueryClient();
  const [selectedInvoice, setSelectedInvoice] = useState(invoice);
  const [invoiceSearch, setInvoiceSearch] = useState('');

  const [paymentData, setPaymentData] = useState({
    amount: invoice ? centsToInput(getBalance(invoice)) : '', // saisie en euros
    payment_method: 'BANK_TRANSFER',
    payment_date: format(new Date(), 'yyyy-MM-dd'),
    reference: '',
    notes: ''
  });

  const amountCents = eurosToCents(paymentData.amount);
  const balanceCents = getBalance(selectedInvoice);

  const { data: unpaidInvoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ['unpaidInvoices'],
    queryFn: async () => {
      const invoices = await base44.entities.Invoice.list('-invoice_date', 1000);
      return invoices.filter(isUnpaid);
    },
    enabled: !invoice
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'facturation'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const getPatientName = (inv) =>
    inv.patient_name || formatPatientName(patients.find(p => p.id === inv.patient_id), 'Patient');

  const filteredInvoices = unpaidInvoices.filter(inv => {
    if (!invoiceSearch) return true;
    const term = invoiceSearch.toLowerCase();
    return getPatientName(inv).toLowerCase().includes(term) ||
           inv.invoice_number?.toLowerCase().includes(term);
  });

  const recordMutation = useMutation({
    mutationFn: async (data) => {
      const user = await base44.auth.me();

      // Relire la facture : un autre paiement a pu être enregistré entre-temps.
      const [current] = await base44.entities.Invoice.filter({ id: selectedInvoice.id });
      if (!current) throw new Error('Cette facture n\'existe plus.');
      const balance = getBalance(current);
      if (amountCents > balance) {
        throw new Error(`Le reste à payer de cette facture est maintenant de ${formatCents(balance)}.`);
      }

      const newAmountPaid = (current.amount_paid || 0) + amountCents;
      const newAmountDue = balance - amountCents;
      const newStatus = statusAfterPayment(current, newAmountDue);

      // Créer le paiement
      const payment = await base44.entities.Payment.create({
        invoice_id: current.id,
        patient_id: current.patient_id,
        amount: amountCents,
        payment_method: data.payment_method,
        payment_date: data.payment_date,
        payment_type: newAmountDue > 0 ? 'PARTIAL' : 'FULL',
        reference: data.reference,
        notes: data.notes,
        reconciled: true,
        reconciled_by: user.email,
        reconciled_at: new Date().toISOString()
      });

      // Mettre à jour la facture ; si elle échoue, retirer le paiement pour ne
      // pas laisser un encaissement qui ne se retrouve sur aucune facture.
      try {
        await base44.entities.Invoice.update(current.id, {
          amount_paid: newAmountPaid,
          amount_due: newAmountDue,
          status: newStatus,
          ...(newAmountDue <= 0 ? { paid_at: new Date().toISOString() } : {})
        });
      } catch (error) {
        await base44.entities.Payment.delete(payment.id).catch((rollbackError) => {
          console.error('Paiement orphelin à supprimer:', payment.id, rollbackError);
        });
        throw error;
      }

      return { payment, newAmountDue };
    },
    onSuccess: ({ newAmountDue }) => {
      invalidateBilling(queryClient);

      toast.success(
        newAmountDue <= 0 ? t('billing.invoicePaidFull') : t('billing.partialPaymentRecorded'),
        { description: t('billing.paymentOf', { amount: centsToInput(amountCents) }) }
      );
      
      if (onRecorded) onRecorded();
      onClose();
    },
    onError: (error) => {
      toast.error(t('billing.recordError'), { description: error.message });
    }
  });


  const handleSubmit = () => {
    if (!selectedInvoice) {
      toast.error(t('billing.selectInvoice'));
      return;
    }
    if (amountCents <= 0) {
      toast.error(t('billing.amountMustBePositive'));
      return;
    }
    if (amountCents > balanceCents) {
      toast.error(`Le montant dépasse le reste à payer (${formatCents(balanceCents)})`);
      return;
    }
    if (!paymentData.payment_date) {
      toast.error('Indiquez la date du paiement');
      return;
    }
    recordMutation.mutate(paymentData);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Euro className="w-5 h-5 text-green-600" />
            {t('billing.recordPayment')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Sélection de la facture */}
          {!invoice && (
            <div className="space-y-2">
              <Label>{t('billing.invoice')}</Label>
              {selectedInvoice ? (
                <Card className="bg-blue-50 border-blue-200">
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{getInvoiceLabel(selectedInvoice)}</p>
                        <p className="text-sm text-muted-foreground">{getPatientName(selectedInvoice)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-lg">{formatCents(balanceCents)}</p>
                        <Badge variant={selectedInvoice.amount_paid > 0 ? 'secondary' : 'outline'}>
                          {selectedInvoice.amount_paid > 0 ? t('billing.partial') : t('billing.toPay')}
                        </Badge>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" className="mt-2" onClick={() => setSelectedInvoice(null)}>
                      {t('billing.changeInvoice')}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder={t('billing.searchPatientOrInvoice')}
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto border rounded-lg">
                    {loadingInvoices ? (
                      <div className="flex justify-center p-4">
                        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                      </div>
                    ) : filteredInvoices.length === 0 ? (
                      <p className="p-4 text-center text-muted-foreground">{t('billing.noPendingInvoice')}</p>
                    ) : (
                      filteredInvoices.slice(0, 50).map(inv => (
                        <button
                          type="button"
                          key={inv.id}
                          onClick={() => {
                            setSelectedInvoice(inv);
                            setPaymentData({
                              ...paymentData,
                              amount: centsToInput(getBalance(inv))
                            });
                          }}
                          className="w-full p-3 text-left hover:bg-slate-50 border-b last:border-0 flex justify-between items-center"
                        >
                          <div>
                            <p className="font-medium text-sm">{getInvoiceLabel(inv)}</p>
                            <p className="text-xs text-muted-foreground">{getPatientName(inv)}</p>
                          </div>
                          <span className="font-bold">{formatCents(getBalance(inv))}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Montant */}
          <div className="space-y-2">
            <Label htmlFor="payment-amount">{t('billing.amount')} (€)</Label>
            <Input
              id="payment-amount"
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={paymentData.amount}
              onChange={(e) => setPaymentData({ ...paymentData, amount: e.target.value })}
              className="text-lg"
            />
            {selectedInvoice && amountCents > 0 && amountCents < balanceCents && (
              <div className="flex items-center gap-2 text-amber-600 text-sm">
                <AlertCircle className="w-4 h-4" />
                {t('billing.partialPayment')} - {t('billing.remainder')}: {formatCents(balanceCents - amountCents)}
              </div>
            )}
            {selectedInvoice && amountCents > balanceCents && (
              <div className="flex items-center gap-2 text-red-600 text-sm">
                <AlertCircle className="w-4 h-4" />
                Le montant dépasse le reste à payer ({formatCents(balanceCents)})
              </div>
            )}
          </div>

          {/* Mode de paiement */}
          <div className="space-y-2">
            <Label>{t('billing.paymentMode')}</Label>
            <Select
              value={paymentData.payment_method}
              onValueChange={(v) => setPaymentData({ ...paymentData, payment_method: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map(method => (
                  <SelectItem key={method.value} value={method.value}>
                    <div className="flex items-center gap-2">
                      <method.icon className="w-4 h-4" />
                      {method.label}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Date de paiement */}
          <div className="space-y-2">
            <Label>{t('billing.paymentDate')}</Label>
            <Input
              type="date"
              value={paymentData.payment_date}
              onChange={(e) => setPaymentData({ ...paymentData, payment_date: e.target.value })}
            />
          </div>

          {/* Référence */}
          <div className="space-y-2">
            <Label>{t('billing.referenceOptional')}</Label>
            <Input
              value={paymentData.reference}
              onChange={(e) => setPaymentData({ ...paymentData, reference: e.target.value })}
              placeholder={t('billing.referencePlaceholder')}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label>{t('billing.notesOptional')}</Label>
            <Textarea
              value={paymentData.notes}
              onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
              placeholder={t('billing.commentsPlaceholder')}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={recordMutation.isPending || !selectedInvoice}
            className="bg-green-600 hover:bg-green-700"
          >
            {recordMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <CheckCircle className="w-4 h-4 mr-2" />
            )}
            {t('billing.record')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}