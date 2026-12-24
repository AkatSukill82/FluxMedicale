import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CreditCard, Save, Loader2, Trash2, Plus, Euro } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { format, isValid } from 'date-fns';
import NomenSearch from '../nomenclature/NomenSearch';
import {
  centsToInput,
  eurosToCents,
  formatCents,
  invalidateBilling,
  resolveInvoiceLines,
  saveInvoiceWithLines,
} from './invoiceUtils';

const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Brouillon', color: 'bg-slate-100 text-slate-800' },
  { value: 'PENDING', label: 'En attente d\'envoi', color: 'bg-blue-100 text-blue-800' },
  { value: 'NOT_SENT', label: 'Non envoyée', color: 'bg-yellow-100 text-yellow-800' },
  { value: 'SENT', label: 'Envoyée', color: 'bg-blue-100 text-blue-800' },
  { value: 'ACCEPTED', label: 'Acceptée', color: 'bg-green-100 text-green-800' },
  { value: 'REJECTED', label: 'Refusée', color: 'bg-red-100 text-red-800' },
  { value: 'ERROR', label: 'En erreur', color: 'bg-red-100 text-red-800' },
  { value: 'ERROR_CORRECTED', label: 'Erreur corrigée', color: 'bg-orange-100 text-orange-800' },
  { value: 'PARTIAL', label: 'Partielle', color: 'bg-yellow-100 text-yellow-800' },
  { value: 'PAID', label: 'Payée', color: 'bg-purple-100 text-purple-800' },
  { value: 'CANCELLED', label: 'Annulée', color: 'bg-slate-100 text-slate-600' },
  { value: 'CREDIT_NOTE', label: 'Note de crédit', color: 'bg-orange-100 text-orange-800' },
];

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Espèces' },
  { value: 'CARD', label: 'Carte bancaire' },
  { value: 'BANK', label: 'Virement' },
  { value: 'PAYCONIQ', label: 'Code QR' },
  { value: 'DOMICILIATION', label: 'Domiciliation' },
  { value: 'PAPER', label: 'Papier' },
];

export default function InvoiceEditModal({ invoice, isOpen, onClose, onSave }) {
  const queryClient = useQueryClient();
  
  const [formData, setFormData] = useState({
    invoice_date: '',
    status: 'DRAFT',
    payment_method: '',
    amount_paid: '0.00',
    type: 'STANDARD'
  });

  const [invoiceLines, setInvoiceLines] = useState([]);
  const [showNomenclature, setShowNomenclature] = useState(false);

  // Charger les lignes de facture
  const { data: existingLines, isLoading: loadingLines, isError: linesError } = useQuery({
    queryKey: ['invoiceLines', invoice?.id],
    queryFn: () => base44.entities.InvoiceLine.filter({ invoice_id: invoice?.id }),
    enabled: !!invoice?.id && isOpen
  });

  useEffect(() => {
    if (invoice) {
      const invDate = invoice.invoice_date ? new Date(invoice.invoice_date) : new Date();
      
      setFormData({
        invoice_date: isValid(invDate) ? format(invDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
        status: invoice.status || 'DRAFT',
        payment_method: invoice.payment_method || '',
        amount_paid: centsToInput(invoice.amount_paid),
        type: invoice.type || 'STANDARD'
      });
    }
  }, [invoice]);

  // Montants des lignes en centimes ; unit_price_eur est le texte saisi.
  // Réinitialisé aussi quand la facture n'a pas de ligne : sinon celles de la
  // facture précédente resteraient affichées (et seraient enregistrées).
  useEffect(() => {
    setInvoiceLines(resolveInvoiceLines(existingLines, invoice).map(line => ({
      ...line,
      unit_price_eur: centsToInput(line.unit_price)
    })));
  }, [existingLines, invoice]);

  const linesTotal = invoiceLines.reduce((sum, line) => sum + (line.amount || 0), 0);
  // Une facture sans détail garde son total : aucune ligne ne permet de le recalculer.
  const hadLines = resolveInvoiceLines(existingLines, invoice).length > 0;
  const keepTotal = invoiceLines.length === 0 && !hadLines;
  const totalCents = keepTotal ? (invoice?.total_amount || 0) : linesTotal;
  const paidCents = eurosToCents(formData.amount_paid);

  const updateInvoiceMutation = useMutation({
    mutationFn: async (data) => {
      const changes = {
        invoice_date: data.invoice_date,
        status: data.status,
        ...(data.payment_method ? { payment_method: data.payment_method } : {}),
        amount_paid: paidCents,
        ...(data.status === 'PAID' && !invoice.paid_at ? { paid_at: new Date().toISOString() } : {}),
        type: data.type
      };

      if (keepTotal) {
        return base44.entities.Invoice.update(invoice.id, {
          ...changes,
          amount_due: Math.max(0, totalCents - paidCents)
        });
      }
      return saveInvoiceWithLines({
        invoice,
        lines: invoiceLines,
        previousLines: existingLines || [],
        changes
      });
    },
    onSuccess: () => {
      invalidateBilling(queryClient);
      toast.success('Facture mise à jour');
      onSave?.();
      onClose();
    },
    onError: (error) => {
      // Des lignes ont pu être enregistrées avant l'échec : recharger l'état réel.
      toast.error("La facture n'a pas pu être enregistrée", { description: plainError(error) });
      console.error(error);
    }
  });

  const handleAddLine = (nomenclature) => {
    const newLine = {
      id: null,
      nomenclature_code: nomenclature.code,
      nomenclature_label: nomenclature.title_fr || nomenclature.title_nl || '',
      quantity: 1,
      unit_price: nomenclature.honorarium || 0,
      unit_price_eur: centsToInput(nomenclature.honorarium),
      amount: nomenclature.honorarium || 0,
      date_prestation: formData.invoice_date
    };
    setInvoiceLines(prev => [...prev, newLine]);
    setShowNomenclature(false);
  };

  const handleUpdateLine = (index, field, value) => {
    setInvoiceLines(prev => prev.map((line, i) => {
      if (i !== index) return line;
      const updated = { ...line, [field]: value };
      updated.unit_price = eurosToCents(updated.unit_price_eur);
      updated.amount = updated.quantity * updated.unit_price;
      return updated;
    }));
  };

  const handleRemoveLine = (index) => {
    setInvoiceLines(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    if (!formData.invoice_date) {
      toast.error('Indiquez la date de facturation');
      return;
    }
    if (hadLines && invoiceLines.length === 0) {
      toast.error('Conservez au moins une ligne, ou passez la facture au statut « Annulée »');
      return;
    }
    if (paidCents > Math.max(totalCents, 0) && totalCents >= 0) {
      toast.error('Le montant payé dépasse le total de la facture');
      return;
    }
    updateInvoiceMutation.mutate(formData);
  };

  if (!invoice) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-green-600" />
            Modifier la facture
            <Badge variant="outline" className="ml-2 font-mono text-xs">
              {invoice.invoice_number || invoice.id?.substring(0, 8)}
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Infos générales */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Date de facturation</Label>
              <Input
                type="date"
                value={formData.invoice_date}
                onChange={(e) => setFormData({ ...formData, invoice_date: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Statut</Label>
              <Select
                value={formData.status}
                onValueChange={(val) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <div className="flex items-center gap-2">
                        <Badge className={opt.color}>{opt.label}</Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select
                value={formData.type}
                onValueChange={(val) => setFormData({ ...formData, type: val })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STANDARD">Standard</SelectItem>
                  <SelectItem value="EATTEST">eAttest</SelectItem>
                  <SelectItem value="EFACT">eFact</SelectItem>
                  <SelectItem value="PAPER">Papier</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Lignes de facture */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-base font-semibold">Lignes de facturation</Label>
              <Button 
                size="sm" 
                variant="outline"
                onClick={() => setShowNomenclature(true)}
              >
                <Plus className="w-4 h-4 mr-1" />
                Ajouter un acte
              </Button>
            </div>

            {linesError ? (
              <p className="text-sm text-red-600 text-center py-4">
                Impossible de charger les lignes de cette facture. Fermez puis réessayez.
              </p>
            ) : loadingLines ? (
              <div className="flex justify-center py-4">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : invoiceLines.length === 0 ? (
              <p className="text-sm text-muted-foreground italic text-center py-4">
                Aucune ligne de facturation
              </p>
            ) : (
              <div className="space-y-2">
                {invoiceLines.map((line, idx) => (
                  <Card key={idx} className="bg-slate-50">
                    <CardContent className="p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-[12rem] flex-1">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono">
                              {line.nomenclature_code || '-'}
                            </Badge>
                            <span className="text-sm font-medium">{line.nomenclature_label}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min="1"
                            value={line.quantity}
                            onChange={(e) => handleUpdateLine(idx, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-16 h-8"
                            aria-label="Quantité"
                          />
                          <span className="text-sm text-muted-foreground">×</span>
                          <Input
                            type="number"
                            step="0.01"
                            value={line.unit_price_eur}
                            onChange={(e) => handleUpdateLine(idx, 'unit_price_eur', e.target.value)}
                            className="w-24 h-8"
                            aria-label="Prix unitaire (€)"
                          />
                          <span className="text-sm font-medium w-20 text-right">
                            {formatCents(line.amount)}
                          </span>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-10 w-10 text-red-600 hover:bg-red-100"
                            onClick={() => handleRemoveLine(idx)}
                            aria-label="Supprimer la ligne"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Paiement */}
          <div className="grid grid-cols-1 gap-4 p-4 bg-slate-100 rounded-lg sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Mode de paiement</Label>
              <Select
                value={formData.payment_method}
                onValueChange={(val) => setFormData({ ...formData, payment_method: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner..." />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Montant payé (€)</Label>
              <div className="relative">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.amount_paid}
                  onChange={(e) => setFormData({ ...formData, amount_paid: e.target.value })}
                />
                <Euro className="absolute right-3 top-2.5 w-4 h-4 text-muted-foreground" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Total facture</Label>
              <div className="p-2 bg-white rounded border text-lg font-bold text-center">
                {formatCents(totalCents)}
              </div>
            </div>
          </div>

          {/* Solde */}
          {totalCents > 0 && (
            <div className="flex justify-end">
              <div className={`px-4 py-2 rounded-lg ${
                paidCents >= totalCents
                  ? 'bg-green-100 text-green-800' 
                  : 'bg-orange-100 text-orange-800'
              }`}>
                <span className="text-sm">Solde restant: </span>
                <span className="font-bold">
                  {formatCents(Math.max(0, totalCents - paidCents))}
                </span>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button 
            onClick={handleSave} 
            disabled={updateInvoiceMutation.isPending || loadingLines || linesError}
            className="gap-2"
          >
            {updateInvoiceMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Enregistrer
          </Button>
        </DialogFooter>

        {/* Modal nomenclature */}
        {showNomenclature && (
          <Dialog open={showNomenclature} onOpenChange={setShowNomenclature}>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Ajouter un acte</DialogTitle>
              </DialogHeader>
              <NomenSearch onSelect={handleAddLine} selectedCodes={invoiceLines} />
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}