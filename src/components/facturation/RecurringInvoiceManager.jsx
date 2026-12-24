import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, Play, Pause, Trash2, Calendar, RefreshCw, Pill } from 'lucide-react';
import { format, addMonths, addWeeks, addYears, isValid } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import NomenSearch from '../nomenclature/NomenSearch';
import MedicationSearch from '../medications/MedicationSearch';
import {
  createInvoiceLines,
  eurosToCents,
  formatCents,
  formatDateSafe,
  generateInvoiceNumber,
  getPatientName,
  invalidateBilling,
  toEmbeddedLines,
} from './invoiceUtils';

// Tous les montants sont en centimes, sauf med.price : texte saisi en euros.
const medicationsTotal = (medications) =>
  medications.reduce((sum, med) => sum + eurosToCents(med.price), 0);

const linesTotal = (lines) => lines.reduce((sum, line) => sum + (line.amount || 0), 0);

export default function RecurringInvoiceManager() {
  const queryClient = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);

  const [formData, setFormData] = useState({
    patient_id: '',
    template_name: '',
    frequency: 'MONTHLY',
    start_date: format(new Date(), 'yyyy-MM-dd'),
    end_date: '',
    payment_method: 'BANK',
    auto_send: true,
    invoice_lines: [],
    medications: []
  });

  const { data: recurringInvoices = [], isLoading } = useQuery({
    queryKey: ['recurringInvoices'],
    queryFn: () => base44.entities.RecurringInvoice.list('-created_date', 100)
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'facturation'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000)
  });

  const createMutation = useMutation({
    mutationFn: async ({ medications, end_date, ...data }) => {
      const user = await base44.auth.me();
      // L'entité n'a pas de champ « medications » : ils deviennent des lignes sans code INAMI.
      const lines = [
        ...data.invoice_lines,
        ...medications.map(med => ({
          nomenclature_code: '',
          nomenclature_label: [med.drug_name, med.dosage].filter(Boolean).join(' '),
          quantity: 1,
          unit_price: eurosToCents(med.price),
          amount: eurosToCents(med.price)
        }))
      ];

      return await base44.entities.RecurringInvoice.create({
        ...data,
        ...(end_date ? { end_date } : {}),
        invoice_lines: lines,
        total_amount: linesTotal(lines),
        next_invoice_date: data.start_date,
        status: 'ACTIVE',
        invoices_generated: [],
        created_by: user.email
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recurringInvoices'] });
      toast.success('Facturation récurrente créée');
      setShowDialog(false);
      resetForm();
    },
    onError: (error) => toast.error('La facturation récurrente n\'a pas pu être créée', { description: plainError(error) })
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }) => base44.entities.RecurringInvoice.update(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recurringInvoices'] });
      toast.success('Statut mis à jour');
    },
    onError: (error) => toast.error('Le statut n\'a pas pu être modifié', { description: plainError(error) })
  });

  const generateInvoiceMutation = useMutation({
    mutationFn: async (recurring) => {
      const user = await base44.auth.me();
      const patient = patients.find(p => p.id === recurring.patient_id);
      const today = format(new Date(), 'yyyy-MM-dd');
      const lines = recurring.invoice_lines || [];
      const total = recurring.total_amount || 0;

      // Une facture par échéance : un essai précédent a pu la créer sans aller au bout.
      const ref = `recurrence-${recurring.id}-${recurring.next_invoice_date || today}`;
      const [earlier] = await base44.entities.Invoice.filter({ creation_ref: ref });
      const invoice = earlier || await base44.entities.Invoice.create({
        creation_ref: ref,
        invoice_number: generateInvoiceNumber('REC'),
        patient_id: recurring.patient_id,
        patient_name: getPatientName(patient),
        provider_id: user.email,
        type: 'EATTEST',
        payment_method: recurring.payment_method || 'BANK',
        // Rien n'est encore transmis : la facture rejoint la file d'envoi.
        status: recurring.auto_send === false ? 'NOT_SENT' : 'PENDING',
        oa_name: patient?.mutuelle || '',
        invoice_lines: toEmbeddedLines(lines),
        subtotal: total,
        vat_amount: 0,
        total_amount: total,
        amount_paid: 0,
        amount_due: total,
        patient_contribution: total,
        insurance_contribution: 0,
        invoice_date: today,
        recurring_invoice_id: recurring.id,
        created_by: user.email
      });

      // Calculate next invoice date
      const planned = new Date(recurring.next_invoice_date || today);
      let nextDate = isValid(planned) ? planned : new Date();
      switch (recurring.frequency) {
        case 'WEEKLY': nextDate = addWeeks(nextDate, 1); break;
        case 'MONTHLY': nextDate = addMonths(nextDate, 1); break;
        case 'QUARTERLY': nextDate = addMonths(nextDate, 3); break;
        case 'YEARLY': nextDate = addYears(nextDate, 1); break;
      }

      // Update recurring invoice — avant les lignes détaillées : si celles-ci
      // échouent, la même échéance ne doit pas être facturée une seconde fois.
      const nextDay = format(nextDate, 'yyyy-MM-dd');
      await base44.entities.RecurringInvoice.update(recurring.id, {
        next_invoice_date: nextDay,
        invoices_generated: [...new Set([...(recurring.invoices_generated || []), invoice.id])],
        ...(recurring.end_date && nextDay > recurring.end_date ? { status: 'COMPLETED' } : {})
      });

      try {
        await createInvoiceLines(invoice.id, lines, today);
      } catch (error) {
        console.error('Lignes détaillées non enregistrées:', error);
        toast.warning('Facture créée, mais le détail par code INAMI n\'a pas pu être enregistré.');
      }

      return invoice;
    },
    onSuccess: (invoice) => {
      toast.success('Facture générée', { description: invoice.invoice_number });
    },
    onError: (error) => toast.error('La facture n\'a pas pu être générée', {
      description: `${plainError(error)} Vérifiez d'abord la liste des factures : elle y est peut-être déjà.`
    }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['recurringInvoices'] });
      invalidateBilling(queryClient);
    }
  });

  const handleGenerate = async (recurring) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (recurring.next_invoice_date > today && !await ask({
      title: 'Générer la facture dès maintenant ?',
      text: `La prochaine échéance est le ${formatDateSafe(recurring.next_invoice_date)}.`,
      confirm: 'Générer',
    })) return;
    generateInvoiceMutation.mutate(recurring);
  };

  const handleCancelRecurring = async (recurring) => {
    if (await ask({ title: `Arrêter définitivement « ${recurring.template_name} » ?`, confirm: 'Arrêter', danger: true })) {
      updateStatusMutation.mutate({ id: recurring.id, status: 'CANCELLED' });
    }
  };

  const resetForm = () => {
    setFormData({
      patient_id: '',
      template_name: '',
      frequency: 'MONTHLY',
      start_date: format(new Date(), 'yyyy-MM-dd'),
      end_date: '',
      payment_method: 'BANK',
      auto_send: true,
      invoice_lines: [],
      medications: []
    });
  };

  const handleAddMedication = (drug) => {
    setFormData({
      ...formData,
      medications: [
        ...formData.medications,
        {
          drug_id: drug.id,
          drug_name: drug.product_name,
          dosage: [drug.strength, drug.unit].filter(Boolean).join(' '),
          price: ''
        }
      ]
    });
  };

  const handleAddLine = (nomenCode) => {
    const unitPrice = nomenCode.honorarium || 0;
    setFormData({
      ...formData,
      invoice_lines: [
        ...formData.invoice_lines,
        {
          nomenclature_code: nomenCode.code,
          nomenclature_label: nomenCode.title_fr || nomenCode.title_nl || '',
          quantity: 1,
          unit_price: unitPrice,
          amount: unitPrice
        }
      ]
    });
  };

  const frequencyLabels = {
    WEEKLY: 'Hebdomadaire',
    MONTHLY: 'Mensuelle',
    QUARTERLY: 'Trimestrielle',
    YEARLY: 'Annuelle'
  };

  const statusLabels = {
    ACTIVE: 'Active',
    PAUSED: 'En pause',
    CANCELLED: 'Annulée',
    COMPLETED: 'Terminée'
  };

  const statusColors = {
    ACTIVE: 'bg-green-100 text-green-800',
    PAUSED: 'bg-yellow-100 text-yellow-800',
    CANCELLED: 'bg-red-100 text-red-800',
    COMPLETED: 'bg-slate-100 text-slate-800'
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Facturations récurrentes</h2>
        <Button onClick={() => setShowDialog(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Nouvelle facturation récurrente
        </Button>
      </div>

      <p className="text-sm text-slate-600">
        Les factures ne sont pas générées automatiquement : utilisez « Générer maintenant » à chaque échéance.
      </p>

      <div className="grid gap-4">
        {!isLoading && recurringInvoices.length === 0 && (
          <Card className="border-dashed">
            <CardContent className="p-8 text-center text-slate-500">Aucune facturation récurrente</CardContent>
          </Card>
        )}
        {recurringInvoices.map(recurring => {
          const patient = patients.find(p => p.id === recurring.patient_id);
          const patientName = getPatientName(patient, 'Patient inconnu');

          return (
            <Card key={recurring.id}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3">
                      <h3 className="font-semibold text-lg">{recurring.template_name}</h3>
                      <Badge className={statusColors[recurring.status]}>
                        {statusLabels[recurring.status] || recurring.status}
                      </Badge>
                      <Badge variant="outline">
                        {frequencyLabels[recurring.frequency]}
                      </Badge>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-slate-600">Patient</p>
                        <p className="font-medium">{patientName}</p>
                      </div>
                      <div>
                        <p className="text-slate-600">Montant</p>
                        <p className="font-medium text-lg text-blue-600">
                          {formatCents(recurring.total_amount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-600">Prochaine facturation</p>
                        <p className="font-medium flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {['ACTIVE', 'PAUSED'].includes(recurring.status)
                            ? formatDateSafe(recurring.next_invoice_date, 'dd MMM yyyy', { locale: dateLocale })
                            : '-'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-600">Factures générées</p>
                        <p className="font-medium">{recurring.invoices_generated?.length || 0}</p>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    {recurring.status === 'ACTIVE' && (
                      <>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => handleGenerate(recurring)}
                          disabled={generateInvoiceMutation.isPending}
                          title="Générer maintenant"
                          aria-label="Générer maintenant"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => updateStatusMutation.mutate({ id: recurring.id, status: 'PAUSED' })}
                          title="Mettre en pause"
                          aria-label="Mettre en pause"
                        >
                          <Pause className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                    {recurring.status === 'PAUSED' && (
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => updateStatusMutation.mutate({ id: recurring.id, status: 'ACTIVE' })}
                        title="Reprendre"
                        aria-label="Reprendre"
                      >
                        <Play className="w-4 h-4" />
                      </Button>
                    )}
                    {['ACTIVE', 'PAUSED'].includes(recurring.status) && (
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => handleCancelRecurring(recurring)}
                        className="text-red-600"
                        title="Annuler"
                        aria-label="Annuler"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nouvelle facturation récurrente</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Patient</Label>
                <Select value={formData.patient_id} onValueChange={(v) => setFormData({...formData, patient_id: v})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner un patient" />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map(p => {
                      return <SelectItem key={p.id} value={p.id}>{getPatientName(p, p.id)}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>Nom du modèle</Label>
                <Input
                  value={formData.template_name}
                  onChange={(e) => setFormData({...formData, template_name: e.target.value})}
                  placeholder="Ex: Abonnement mensuel"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label>Fréquence</Label>
                <Select value={formData.frequency} onValueChange={(v) => setFormData({...formData, frequency: v})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WEEKLY">Hebdomadaire</SelectItem>
                    <SelectItem value="MONTHLY">Mensuelle</SelectItem>
                    <SelectItem value="QUARTERLY">Trimestrielle</SelectItem>
                    <SelectItem value="YEARLY">Annuelle</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label>Date de début</Label>
                <Input
                  type="date"
                  value={formData.start_date}
                  onChange={(e) => setFormData({...formData, start_date: e.target.value})}
                />
              </div>

              <div>
                <Label>Date de fin (optionnelle)</Label>
                <Input
                  type="date"
                  min={formData.start_date}
                  value={formData.end_date}
                  onChange={(e) => setFormData({...formData, end_date: e.target.value})}
                />
              </div>
              
              <div>
                <Label>Mode de paiement</Label>
                <Select value={formData.payment_method} onValueChange={(v) => setFormData({...formData, payment_method: v})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BANK">Virement</SelectItem>
                    <SelectItem value="DOMICILIATION">Domiciliation</SelectItem>
                    <SelectItem value="CARD">Carte</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>Actes à facturer</Label>
              <NomenSearch onSelect={handleAddLine} selectedCodes={formData.invoice_lines} />
            </div>

            <div>
              <Label className="flex items-center gap-2">
                <Pill className="w-4 h-4" />
                Médicaments à facturer
              </Label>
              <MedicationSearch 
                onSelect={handleAddMedication} 
                selectedMedications={formData.medications}
                showPrice={true}
              />
            </div>

            {(formData.invoice_lines.length > 0 || formData.medications.length > 0) && (
              <div className="space-y-2">
                {formData.invoice_lines.map((line, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded">
                    <div>
                      <p className="font-medium">{line.nomenclature_label}</p>
                      <p className="text-sm text-slate-600">Code: {line.nomenclature_code}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <p className="font-semibold text-blue-600">{formatCents(line.amount)}</p>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Retirer l'acte"
                        onClick={() => setFormData({
                          ...formData,
                          invoice_lines: formData.invoice_lines.filter((_, i) => i !== idx)
                        })}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}

                {formData.medications.map((med, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 p-3 bg-green-50 rounded border border-green-200">
                    <div className="flex items-center gap-2">
                      <Pill className="w-4 h-4 text-green-600" />
                      <div>
                        <p className="font-medium">{med.drug_name}</p>
                        <p className="text-sm text-slate-600">{med.dosage}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={med.price}
                        onChange={(e) => setFormData({
                          ...formData,
                          medications: formData.medications.map((m, i) => i === idx ? { ...m, price: e.target.value } : m)
                        })}
                        placeholder="Prix (€)"
                        aria-label={`Prix de ${med.drug_name} (€)`}
                        className="w-24 h-8"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Retirer le médicament"
                        onClick={() => setFormData({
                          ...formData,
                          medications: formData.medications.filter((_, i) => i !== idx)
                        })}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                
                <div className="bg-blue-50 p-4 rounded">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">Total</span>
                    <span className="text-2xl font-bold text-blue-600">
                      {formatCents(linesTotal(formData.invoice_lines) + medicationsTotal(formData.medications))}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setShowDialog(false)}>
                Annuler
              </Button>
              <Button
                onClick={() => createMutation.mutate(formData)}
                disabled={
                  createMutation.isPending || !formData.patient_id || !formData.template_name.trim()
                  || !formData.start_date || formData.invoice_lines.length === 0
                  || (!!formData.end_date && formData.end_date < formData.start_date)
                }
              >
                Créer la facturation récurrente
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}