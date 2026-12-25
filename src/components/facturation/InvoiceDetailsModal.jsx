import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { 
  FileText, 
  Download, 
  Send, 
  Edit2, 
  Trash2, 
  Save, 
  X,
  Plus,
  Calendar,
  User,
  CreditCard,
  AlertCircle,
  Undo2,
  Loader2
} from 'lucide-react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import NomenSearch from '../nomenclature/NomenSearch';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import RefusalExplanation from './insurerErrors/RefusalExplanation';
import EAttestCancelButton from './EAttestCancelButton';
import { downloadBillingPdf, pdfAmount } from './billingPdf';
import {
  centsToInput,
  eurosToCents,
  formatCents,
  formatDateSafe,
  getBalance,
  getCollected,
  getInvoiceLabel,
  getPatientName,
  invalidateBilling,
  isInsuranceError,
  resolveInvoiceLines,
  saveInvoiceWithLines,
  useBillingAccess,
  invoiceStatusLabel,
  invoiceTypeLabel,
} from './invoiceUtils';

const PAYMENT_LABELS = {
  CARD: 'Carte',
  CASH: 'Espèces',
  BANK: 'Virement',
  PAPER: 'Papier',
  DOMICILIATION: 'Domiciliation',
  PAYCONIQ: 'Code QR',
};


const toDraft = (line) => ({ ...line, unit_price_eur: centsToInput(line.unit_price) });

export default function InvoiceDetailsModal({ invoice, patient, isOpen, onClose }) {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [editedLines, setEditedLines] = useState([]);
  const [showAddLine, setShowAddLine] = useState(false);

  const { user, canEdit, canSend: maySend } = useBillingAccess();
  // Le secrétariat envoie depuis la liste d'attente et n'annule que ses erreurs du jour ; le reste revient au médecin.
  const isOffice = isSecretariat(user);
  const canSend = maySend && !isOffice;
  const canCancelOwn = isOffice && invoice?.encode_par_id === user.id && invoice.invoice_date === format(new Date(), 'yyyy-MM-dd') && !invoice.sent_at && invoice.status !== 'CANCELLED';

  const { data: invoiceLines, isLoading, isError } = useQuery({
    queryKey: ['invoiceLines', invoice?.id],
    queryFn: () => base44.entities.InvoiceLine.filter({ invoice_id: invoice.id }),
    enabled: !!invoice && isOpen
  });

  // Les lignes affichées suivent les données, sauf pendant une modification.
  useEffect(() => {
    if (!isEditing) setEditedLines(resolveInvoiceLines(invoiceLines, invoice).map(toDraft));
  }, [invoiceLines, invoice, isEditing]);

  const updateInvoiceMutation = useMutation({
    mutationFn: (lines) =>
      saveInvoiceWithLines({ invoice, lines, previousLines: invoiceLines || [] }),
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('Facture mise à jour');
      // La facture reçue en propriété date d'avant la modification.
      onClose();
    },
    onError: (error) => {
      toast.error("La facture n'a pas pu être enregistrée", { description: plainError(error) });
    }
  });

  const resendInvoiceMutation = useMutation({
    mutationFn: async (invoiceId) => {
      await base44.entities.Invoice.update(invoiceId, {
        status: 'SENT',
        sent_at: new Date().toISOString()
      });
    },
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('Renvoi enregistré localement (envoi simulé)');
      onClose();
    },
    onError: (error) => toast.error('Le renvoi n\'a pas pu être enregistré', { description: plainError(error) })
  });

  const requeueMutation = useMutation({
    mutationFn: async (invoiceId) => {
      await base44.entities.Invoice.update(invoiceId, {
        status: 'PENDING',
        oa_error_code: null,
        oa_response: null,
        batch_id: null,
        sent_at: null
      });
    },
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('Facture mise en attente d\'envoi');
      onClose();
    },
    onError: (error) => toast.error('La facture n\'a pas pu être mise en attente', { description: plainError(error) })
  });

  const cancelOwnMutation = useMutation({
    mutationFn: () => callSecretariat('cancel', { invoice_id: invoice.id }),
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('Attestation annulée');
      onClose();
    },
    onError: (error) => toast.error("L'attestation n'a pas été annulée", { description: plainError(error) }),
  });
  const handleCancelOwn = async () => {
    if (await ask({
      title: 'Annuler cette attestation ?', text: "Le paiement noté est retiré aussi. Si le patient a payé, rendez-lui l'argent ou refaites l'attestation.",
      confirm: "Annuler l'attestation", cancel: 'La garder', danger: true,
    })) cancelOwnMutation.mutate();
  };

  const handleLineChange = (index, field, value) => {
    setEditedLines(prev => prev.map((line, i) => {
      if (i !== index) return line;
      const updated = { ...line, [field]: value };
      if (field === 'quantity') updated.quantity = Math.max(1, parseInt(value) || 1);
      updated.unit_price = eurosToCents(updated.unit_price_eur);
      updated.amount = updated.quantity * updated.unit_price;
      return updated;
    }));
  };

  const handleRemoveLine = (index) => {
    const newLines = editedLines.filter((_, i) => i !== index);
    setEditedLines(newLines);
  };

  const handleAddCode = (nomenCode) => {
    const newLine = toDraft({
      id: null,
      nomenclature_code: nomenCode.code,
      nomenclature_label: nomenCode.title_fr || nomenCode.title_nl || '',
      quantity: 1,
      unit_price: nomenCode.honorarium || 0,
      amount: nomenCode.honorarium || 0,
      date_prestation: invoice.invoice_date
    });
    setEditedLines([...editedLines, newLine]);
    setShowAddLine(false);
  };

  const handleSave = () => {
    if (editedLines.length === 0) {
      toast.error('Conservez au moins une ligne');
      return;
    }
    if (editedLines.some(l => !l.nomenclature_code && !l.nomenclature_label)) {
      toast.error('Chaque ligne doit avoir un code ou une description');
      return;
    }
    updateInvoiceMutation.mutate(editedLines);
  };

  const handleCancel = () => {
    setIsEditing(false);
    setShowAddLine(false);
  };

  const handleResend = async () => {
    if (await ask({
      title: 'Renvoyer cette facture ?',
      text: "Le renvoi est noté ici. L'envoi à la mutuelle est simulé.",
      confirm: 'Renvoyer',
    })) {
      resendInvoiceMutation.mutate(invoice.id);
    }
  };

  if (!invoice) return null;

  const totalAmount = editedLines.reduce((sum, line) => sum + (line.amount || 0), 0);
  const patientName = getPatientName(patient, invoice.patient_name || 'Patient');
  const isElectronic = ['EFACT', 'EATTEST'].includes(invoice.type);
  const canRequeue = canSend
    && (isInsuranceError(invoice) || (isElectronic && ['NOT_SENT', 'ERROR_CORRECTED'].includes(invoice.status)));
  const canResend = canSend && isElectronic && invoice.status === 'SENT';
  const isLocked = ['CANCELLED', 'CREDIT_NOTE', 'PAID'].includes(invoice.status);

  const handleDownload = async () => {
    try {
      await downloadBillingPdf({
        filename: `facture_${getInvoiceLabel(invoice)}`,
        patientIds: [invoice.patient_id],
        title: `Facture ${getInvoiceLabel(invoice)}`,
        subtitle: invoiceStatusLabel(invoice.status),
        info: [
          ['Date', formatDateSafe(invoice.invoice_date)],
          ['Patient', patientName],
          ['Mutuelle', invoice.oa_name],
          ['Type', invoiceTypeLabel(invoice.type)],
          ['Paiement', PAYMENT_LABELS[invoice.payment_method] || invoice.payment_method],
          ...(invoice.payment_terms ? [['Conditions', invoice.payment_terms]] : []),
        ],
        head: ['Code', 'Description', 'Quantité', 'Prix unitaire', 'Total'],
        body: editedLines.map(l => [
          l.nomenclature_code || '-',
          l.nomenclature_label || '-',
          l.quantity,
          pdfAmount(l.unit_price / 100),
          pdfAmount(l.amount / 100),
        ]),
        totals: [
          ['Total', pdfAmount((invoice.total_amount || 0) / 100)],
          ['Part mutuelle', pdfAmount((invoice.insurance_contribution || 0) / 100)],
          ['Part patient', pdfAmount((invoice.patient_contribution || 0) / 100)],
          ['Déjà payé', pdfAmount(getCollected(invoice) / 100)],
          ['Reste dû', pdfAmount(getBalance(invoice) / 100)],
        ],
      });
    } catch (error) {
      console.error(error);
      toast.error('Le PDF n\'a pas pu être généré');
    }
  };

  const getStatusColor = (status) => {
    const colors = {
      DRAFT: 'bg-slate-100 text-slate-800',
      PENDING: 'bg-blue-100 text-blue-800',
      NOT_SENT: 'bg-slate-100 text-slate-800',
      ERROR: 'bg-red-100 text-red-800',
      ERROR_CORRECTED: 'bg-orange-100 text-orange-800',
      PARTIAL: 'bg-yellow-100 text-yellow-800',
      SENT: 'bg-blue-100 text-blue-800',
      ACCEPTED: 'bg-green-100 text-green-800',
      REJECTED: 'bg-red-100 text-red-800',
      PAID: 'bg-purple-100 text-purple-800',
      CANCELLED: 'bg-red-100 text-red-800',
      CREDIT_NOTE: 'bg-orange-100 text-orange-800'
    };
    return colors[status] || colors.DRAFT;
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="flex items-center gap-3">
              <FileText className="w-6 h-6" />
              Facture {getInvoiceLabel(invoice)}
            </DialogTitle>
            <Badge className={`mr-6 ${getStatusColor(invoice.status)}`}>
              {invoiceStatusLabel(invoice.status)}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6">
          {isInsuranceError(invoice) && (
            <section aria-label="Raison du refus" className="space-y-2 rounded-2xl border border-red-200 bg-card px-4 py-3">
              <p className="text-sm font-medium text-red-700">{invoice.status === 'PARTIAL' ? 'Refusée en partie par la mutuelle' : 'Refusée par la mutuelle'}</p>
              <RefusalExplanation code={invoice.oa_error_code} message={invoice.oa_response} patientId={invoice.patient_id} withSource />
            </section>
          )}

          {/* En-tête facture */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent className="p-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm">
                    <Calendar className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-600">Date:</span>
                    <span className="font-semibold">
                      {formatDateSafe(invoice.invoice_date, 'dd MMMM yyyy', { locale: dateLocale })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <User className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-600">Patient:</span>
                    <span className="font-semibold">{patientName}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <CreditCard className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-600">Paiement:</span>
                    <span className="font-semibold">{PAYMENT_LABELS[invoice.payment_method] || invoice.payment_method}</span>
                  </div>
                  {invoice.medecin_nom && <p className="text-sm"><span className="text-slate-600">Au nom de :</span> <span className="font-semibold">Dr {invoice.medecin_nom}</span></p>}
                  {invoice.encode_par && <p className="text-sm"><span className="text-slate-600">Encodée par :</span> <span className="font-semibold">{invoice.encode_par}</span></p>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Total facture:</span>
                    <span className="font-bold text-lg">{formatCents(invoice.total_amount)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Part mutuelle:</span>
                    <span className="text-green-600 font-semibold">
                      {formatCents(invoice.insurance_contribution)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Part patient:</span>
                    <span className="text-blue-600 font-semibold">
                      {formatCents(invoice.patient_contribution)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm border-t pt-2">
                    <span className="text-slate-600">Déjà payé:</span>
                    <span className="font-semibold">{formatCents(getCollected(invoice))}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Codes nomenclature */}
          <Card>
            <CardContent className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h3 className="font-semibold text-lg">Codes nomenclature</h3>
                {!isEditing ? (
                  canEdit && !isLocked && (
                    <Button onClick={() => setIsEditing(true)} size="sm" disabled={isLoading || isError}>
                      <Edit2 className="w-4 h-4 mr-2" />
                      Modifier
                    </Button>
                  )
                ) : (
                  <div className="flex gap-2">
                    <Button onClick={handleCancel} size="sm" variant="outline">
                      <X className="w-4 h-4 mr-2" />
                      Annuler
                    </Button>
                    <Button onClick={handleSave} size="sm" disabled={updateInvoiceMutation.isPending}>
                      <Save className="w-4 h-4 mr-2" />
                      Sauvegarder
                    </Button>
                  </div>
                )}
              </div>

              {isLoading ? (
                <p className="text-center text-slate-500 py-8">Chargement...</p>
              ) : (
                <div className="space-y-3">
                  {isError && (
                    <p className="text-center text-red-600 py-4">Impossible de charger le détail de la facture</p>
                  )}
                  {!isError && editedLines.length === 0 && (
                    <p className="text-center text-slate-500 py-4">Aucune ligne détaillée pour cette facture</p>
                  )}
                  {editedLines.map((line, index) => (
                    <div key={index} className="p-4 border rounded-lg bg-slate-50">
                      <div className="grid grid-cols-12 gap-4 items-center">
                        <div className="col-span-2">
                          <Label className="text-xs">Code</Label>
                          {isEditing ? (
                            <Input
                              value={line.nomenclature_code}
                              onChange={(e) => handleLineChange(index, 'nomenclature_code', e.target.value)}
                              className="h-9 font-mono"
                            />
                          ) : (
                            <p className="font-mono font-semibold">{line.nomenclature_code}</p>
                          )}
                        </div>
                        
                        <div className="col-span-4">
                          <Label className="text-xs">Description</Label>
                          {isEditing ? (
                            <Input
                              value={line.nomenclature_label}
                              onChange={(e) => handleLineChange(index, 'nomenclature_label', e.target.value)}
                              className="h-9"
                            />
                          ) : (
                            <p className="text-sm">{line.nomenclature_label}</p>
                          )}
                        </div>

                        <div className="col-span-2">
                          <Label className="text-xs">Quantité</Label>
                          {isEditing ? (
                            <Input
                              type="number"
                              min="1"
                              value={line.quantity}
                              onChange={(e) => handleLineChange(index, 'quantity', e.target.value)}
                              className="h-9"
                            />
                          ) : (
                            <p className="font-semibold">{line.quantity}</p>
                          )}
                        </div>

                        <div className="col-span-2">
                          <Label className="text-xs">Prix unitaire</Label>
                          {isEditing ? (
                            <Input
                              type="number"
                              step="0.01"
                              value={line.unit_price_eur}
                              onChange={(e) => handleLineChange(index, 'unit_price_eur', e.target.value)}
                              className="h-9"
                            />
                          ) : (
                            <p className="font-semibold">{formatCents(line.unit_price)}</p>
                          )}
                        </div>

                        <div className="col-span-1">
                          <Label className="text-xs">Total</Label>
                          <p className="font-bold text-blue-600 whitespace-nowrap">{formatCents(line.amount)}</p>
                        </div>

                        {isEditing && (
                          <div className="col-span-1 flex justify-end">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemoveLine(index)}
                              aria-label="Supprimer la ligne"
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {isEditing && !showAddLine && (
                    <Button
                      variant="outline"
                      onClick={() => setShowAddLine(true)}
                      className="w-full"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Ajouter un code
                    </Button>
                  )}

                  {showAddLine && (
                    <div className="p-4 border-2 border-dashed border-blue-300 rounded-lg bg-blue-50">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <Label>Rechercher un code nomenclature</Label>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowAddLine(false)}
                          aria-label="Fermer la recherche"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                      <NomenSearch onSelect={handleAddCode} selectedCodes={editedLines} />
                    </div>
                  )}
                </div>
              )}

              <Separator className="my-4" />

              <div className="bg-blue-50 rounded-lg p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-lg font-semibold">Total calculé:</span>
                  <span className="text-2xl font-bold text-blue-600">
                    {formatCents(totalAmount)}
                  </span>
                </div>
                {isEditing && totalAmount !== invoice.total_amount && (
                  <div className="mt-2 flex items-center gap-2 text-sm text-orange-600">
                    <AlertCircle className="w-4 h-4" />
                    <span>Le total a changé. Sauvegardez pour mettre à jour la facture.</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Actions */}
        <div className="border-t pt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Fermer
            </Button>
            {canEdit && <EAttestCancelButton invoice={invoice} onCancelled={onClose} />}
            {canCancelOwn && <Button variant="outline" className="text-red-700" disabled={cancelOwnMutation.isPending} onClick={handleCancelOwn}>Annuler l&apos;attestation</Button>}
          </div>
          <div className="flex gap-2">
            {canRequeue && (
              <Button 
                className="bg-blue-600 hover:bg-blue-700"
                onClick={() => requeueMutation.mutate(invoice.id)} 
                disabled={requeueMutation.isPending}
              >
                {requeueMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Undo2 className="w-4 h-4 mr-2" />
                )}
                {invoice.status === 'NOT_SENT' ? 'Mettre en file d\'envoi' : 'Remettre en attente'}
              </Button>
            )}
            {canResend && (
              <Button variant="outline" onClick={handleResend} disabled={resendInvoiceMutation.isPending}>
                <Send className="w-4 h-4 mr-2" />
                Renvoyer
              </Button>
            )}
            <Button variant="outline" onClick={handleDownload} disabled={isLoading || isEditing}>
              <Download className="w-4 h-4 mr-2" />
              Télécharger PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}