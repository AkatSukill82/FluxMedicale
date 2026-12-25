/**
 * Créateur de factures médicales belges
 *
 * Conformité :
 *  - Art. 44 §1 CTVA belge : les actes médicaux sont exonérés de TVA (taux 0%)
 *  - Numéro de facture unique (non séquentiel : une suite continue exige un compteur serveur)
 *  - AR 28/10/1993 : mentions obligatoires sur la facture (n° INAMI, etc.)
 *  - Conservation : 10 ans (Code des sociétés + comptabilité belge)
 *
 * Les montants sont stockés en centimes (entiers) pour éviter les erreurs
 * de virgule flottante. L'utilisateur saisit en euros (ex: 25.00).
 */
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
  Plus,
  Trash2,
  Save,
  FileText,
  User,
  Info,
  Loader2,
  Search
} from 'lucide-react';
import { format, addDays } from 'date-fns';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { useI18n } from '../i18n/i18nContext';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import InvoiceCheck from './InvoiceCheck';
import { isChecked } from './priceCheck';
import SituationChoices from './SituationChoices';
import { useSpecialistRates } from './specialistRates';
import { getOfficialRate, rateFactors } from './tarifs';
import { usePatientStatus } from './usePatientStatus';
import {
  createInvoiceLines,
  eurosToCents,
  formatCents,
  generateInvoiceNumber,
  getPatientName,
  invalidateBilling,
  toEmbeddedLines,
} from './invoiceUtils';

// Art. 44 §1 CTVA : actes médicaux exonérés de TVA en Belgique.
// L'entité Invoice n'a pas de champ dédié : la mention est portée par les conditions.
const VAT_EXEMPTION = 'Art. 44 §1 CTVA – Actes médicaux exonérés de TVA';

export default function InvoiceCreator({ isOpen, onClose, patient, onCreated }) {
  const { t } = useI18n();
  const { user: doctor } = useAuth();
  const queryClient = useQueryClient();
  const [selectedPatient, setSelectedPatient] = useState(patient || null);
  // Un nouvel essai après une coupure retrouve la facture au lieu d'en créer une seconde.
  const [attempt] = useState(() => ({ ...newAttempt(), invoiceNumber: generateInvoiceNumber('FAC') }));
  const [patientSearch, setPatientSearch] = useState('');
  // Choix du médecin (BIM, DMG…) pour ce patient ; sinon, le statut enregistré au dossier.
  const [chosen, setChosen] = useState(null);
  const [isVerified, setIsVerified] = useState(false);

  const [invoiceData, setInvoiceData] = useState({
    type: 'STANDARD',
    payment_method: 'BANK',
    invoice_date: format(new Date(), 'yyyy-MM-dd'),
    due_date: format(addDays(new Date(), 30), 'yyyy-MM-dd'),
    payment_terms: 'Paiement à 30 jours',
    notes: '',
  });

  // Les lignes stockent les montants en CENTIMES (entiers).
  // L'utilisateur saisit en euros ; on convertit à la saisie (*100) et à l'affichage (/100).
  const [lines, setLines] = useState([
    { id: '1', description: '', quantity: 1, unit_price_eur: '', amount_cents: 0, nomenclature_code: '' }
  ]);

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'facturation'],
    queryFn: () => base44.entities.Patient.list('-created_date', 1000),
    enabled: !patient
  });

  const { data: tarifs = [] } = useQuery({
    queryKey: ['tarifs', 'active'],
    queryFn: () => base44.entities.Tarif.filter({ is_active: true })
  });

  const filteredPatients = patients.filter(p => {
    if (!patientSearch) return true;
    return getPatientName(p).toLowerCase().includes(patientSearch.toLowerCase());
  });

  const createMutation = useMutation({
    mutationFn: async (billedLines) => {
      const user = await base44.auth.me();
      const invoice = await keepRecord(base44.entities.Invoice, attempt.records, 'invoice', {
        invoice_number: attempt.invoiceNumber,
        patient_id: selectedPatient.id,
        patient_name: getPatientName(selectedPatient),
        provider_id: user.email,
        type: invoiceData.type,
        payment_method: invoiceData.payment_method,
        // Seules les factures électroniques passent par la file d'envoi mutuelle.
        status: ['EFACT', 'EATTEST'].includes(invoiceData.type) ? 'PENDING' : 'NOT_SENT',
        oa_name: selectedPatient.mutuelle || '',
        invoice_date: invoiceData.invoice_date,
        ...(invoiceData.due_date ? { due_date: invoiceData.due_date } : {}),
        payment_terms: `${invoiceData.payment_terms} – ${VAT_EXEMPTION}`,
        notes: invoiceData.notes,
        invoice_lines: toEmbeddedLines(billedLines),
        subtotal: totalCents,
        vat_amount: 0,
        total_amount: totalCents,
        amount_paid: 0,
        amount_due: totalCents,
        patient_contribution: patientCents,
        insurance_contribution: totalCents - patientCents,
      }, { ref: attempt.ref });

      try {
        await createInvoiceLines(invoice.id, billedLines, invoiceData.invoice_date);
      } catch (error) {
        // La facture existe et contient déjà ses lignes : ne pas proposer de la recréer.
        console.error('Lignes détaillées non enregistrées:', error);
        toast.warning('Facture créée, mais le détail par code INAMI n\'a pas pu être enregistré.');
      }
      return invoice;
    },
    onSuccess: (result) => {
      invalidateBilling(queryClient);
      toast.success(t('billing.createdSuccess'));
      if (onCreated) onCreated(result);
      onClose();
    },
    onError: (error) => {
      toast.error(t('billing.createError'), { description: plainError(error) });
    },
  });

  const addLine = () => {
    setLines([...lines, {
      id: Date.now().toString(),
      description: '',
      quantity: 1,
      unit_price_eur: '',
      amount_cents: 0,
      nomenclature_code: '',
    }]);
  };

  // unit_price_eur est saisi en euros ; le total est quantité × prix unitaire arrondi au centime
  const updateLine = (id, field, value) => {
    setLines(lines.map((line) => {
      if (line.id !== id) return line;
      const updated = { ...line, [field]: value };
      if (field === 'quantity' || field === 'unit_price_eur') {
        updated.amount_cents = updated.quantity * eurosToCents(updated.unit_price_eur);
      }
      return updated;
    }));
  };

  const removeLine = (id) => {
    if (lines.length > 1) setLines(lines.filter((l) => l.id !== id));
  };

  const applyTarif = (lineId, tarifCode) => {
    const tarif = tarifs.find((t) => t.code === tarifCode);
    if (!tarif) return;
    setLines(lines.map((line) => {
      if (line.id !== lineId) return line;
      return {
        ...line,
        description: tarif.label || '',
        unit_price_eur: ((tarif.base_price || 0) / 100).toFixed(2),
        amount_cents: line.quantity * (tarif.base_price || 0),
        nomenclature_code: tarif.nomenclature_code || '',
        patient_share: tarif.patient_share,
      };
    }));
  };

  useSpecialistRates();
  const { status, insured } = usePatientStatus(selectedPatient, { doctorInami: doctor?.numero_inami, date: invoiceData.invoice_date });
  const situation = chosen?.patientId === selectedPatient?.id && chosen?.situation
    || { preferential: status.preferential, hasDmg: status.hasDmg, hasGpDmg: status.hasGpDmg };
  const rateOf = (line) => (line.nomenclature_code && invoiceData.invoice_date
    ? getOfficialRate(line.nomenclature_code, { ...situation, date: invoiceData.invoice_date, birthDate: selectedPatient?.birthDate })
    : null);

  // Totaux en centimes
  const totalCents = lines.reduce((sum, l) => sum + (l.amount_cents || 0), 0);
  // Part patient : tout, sauf en eFact, où le tarif officiel du code l'emporte sur la part
  // notée dans la liste de tarifs du cabinet.
  const patientCents = lines.reduce((sum, l) => {
    if (invoiceData.type !== 'EFACT') return sum + l.amount_cents;
    const rate = rateOf(l);
    if (rate) return sum + Math.max(0, l.amount_cents - l.quantity * rate.reimbursed);
    if (!Number.isFinite(l.patient_share)) return sum + l.amount_cents;
    return sum + Math.min(l.amount_cents, l.quantity * l.patient_share);
  }, 0);
  const codedLines = lines.filter((l) => l.nomenclature_code);
  const rateNotices = [...new Set(codedLines.flatMap((l) => {
    const rate = rateOf(l);
    if (!rate) return situation.preferential ? [`Code ${l.nomenclature_code} : pas de tarif BIM connu. Vérifiez la part du patient.`] : [];
    const price = eurosToCents(l.unit_price_eur);
    return [
      rate.aVerifier,
      price !== rate.honorarium && `Code ${l.nomenclature_code} : le tarif officiel est de ${formatCents(rate.honorarium)}, votre liste dit ${formatCents(price)}.`,
    ].filter(Boolean);
  }))];

  const applyOfficialRates = () => setLines(lines.map((line) => {
    const rate = rateOf(line);
    return rate ? { ...line, unit_price_eur: (rate.honorarium / 100).toFixed(2), amount_cents: line.quantity * rate.honorarium } : line;
  }));

  const handleSubmit = () => {
    if (!selectedPatient) {
      toast.error(t('billing.selectPatient'));
      return;
    }
    if (!invoiceData.invoice_date) {
      toast.error('Indiquez la date de la facture');
      return;
    }
    // Une ligne chiffrée sans libellé compterait dans le total sans être détaillée.
    if (lines.some((l) => !l.description.trim() && l.amount_cents !== 0)) {
      toast.error('Ajoutez une description à chaque ligne chiffrée');
      return;
    }
    const billedLines = lines.filter((l) => l.description.trim());
    if (billedLines.length === 0) {
      toast.error(t('billing.addAtLeastOneLine'));
      return;
    }
    if (billedLines.some((l) => l.amount_cents < 0) || totalCents <= 0) {
      toast.error('Le montant de la facture doit être supérieur à zéro');
      return;
    }

    createMutation.mutate(billedLines.map((l) => ({
      nomenclature_code: l.nomenclature_code || '',
      nomenclature_label: l.description.trim(),
      quantity: l.quantity,
      unit_price: eurosToCents(l.unit_price_eur),
      amount: l.amount_cents,
    })));
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            {t('billing.newInvoice')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Sélection patient */}
          {!patient && (
            <div className="space-y-2">
              <Label>{t('billing.patient')}</Label>
              {selectedPatient ? (
                <div className="flex items-center justify-between gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="flex items-center gap-3">
                    <User className="w-5 h-5 text-blue-600" />
                    <div>
                      <p className="font-medium">{getPatientName(selectedPatient)}</p>
                      {selectedPatient.birthDate && <p className="text-sm text-muted-foreground">{selectedPatient.birthDate.split('-').reverse().join('/')}</p>}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedPatient(null)}>
                    {t('billing.change')}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder={t('billing.searchPatient')}
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="max-h-40 overflow-y-auto border rounded-lg">
                    {filteredPatients.length === 0 && (
                      <p className="p-3 text-center text-sm text-muted-foreground">Aucun patient trouvé</p>
                    )}
                    {filteredPatients.slice(0, 10).map(p => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => setSelectedPatient(p)}
                        className="w-full p-2 text-left hover:bg-slate-50 border-b last:border-0"
                      >
                        <p className="font-medium text-sm">{getPatientName(p)}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Informations facture */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>{t('billing.type')}</Label>
              <Select
                value={invoiceData.type}
                onValueChange={(v) => setInvoiceData({ ...invoiceData, type: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STANDARD">Standard</SelectItem>
                  <SelectItem value="EFACT">eFact</SelectItem>
                  <SelectItem value="EATTEST">eAttest</SelectItem>
                  <SelectItem value="PAPER">{t('billing.paperType')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('billing.paymentMode')}</Label>
              <Select
                value={invoiceData.payment_method}
                onValueChange={(v) => setInvoiceData({ ...invoiceData, payment_method: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BANK">{t('billing.transfer')}</SelectItem>
                  <SelectItem value="CARD">{t('billing.card')}</SelectItem>
                  <SelectItem value="CASH">{t('billing.cash')}</SelectItem>
                  <SelectItem value="DOMICILIATION">{t('billing.domiciliation')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('billing.invoiceDate')}</Label>
              <Input
                type="date"
                value={invoiceData.invoice_date}
                onChange={(e) => setInvoiceData({ ...invoiceData, invoice_date: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label>{t('billing.dueDate')}</Label>
              <Input
                type="date"
                value={invoiceData.due_date}
                onChange={(e) => setInvoiceData({ ...invoiceData, due_date: e.target.value })}
              />
            </div>
          </div>

          {/* Lignes de facturation */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-base">{t('billing.invoiceLines')}</Label>
              <Button variant="outline" size="sm" onClick={addLine}>
                <Plus className="w-4 h-4 mr-1" />
                {t('billing.add')}
              </Button>
            </div>

            <div className="space-y-2">
              {lines.map((line, index) => (
                <div key={line.id} className="grid grid-cols-10 gap-2 items-end p-3 bg-slate-50 rounded-lg sm:grid-cols-12">
                  <div className="col-span-10 space-y-1 sm:col-span-5">
                    <Label className="text-xs">{t('billing.description')}</Label>
                    <div className="flex gap-1">
                      <Select onValueChange={(v) => applyTarif(line.id, v)} disabled={tarifs.length === 0}>
                        <SelectTrigger aria-label="Tarif du cabinet" className="w-28 min-w-0 shrink-0">
                          <SelectValue placeholder="Tarif" />
                        </SelectTrigger>
                        <SelectContent>
                          {tarifs.filter(tarif => tarif.code).map(tarif => (
                            <SelectItem key={tarif.id} value={tarif.code}>
                              {tarif.code} - {tarif.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={line.description}
                        onChange={(e) => updateLine(line.id, 'description', e.target.value)}
                        placeholder="Description"
                        className="min-w-0 flex-1"
                      />
                    </div>
                  </div>
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">{t('billing.qty')}</Label>
                    <Input
                      type="number"
                      min="1"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.id, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                    />
                  </div>
                  <div className="col-span-3 space-y-1 sm:col-span-2">
                    <Label className="text-xs">{t('billing.unitPrice')}</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={line.unit_price_eur}
                      onChange={(e) => updateLine(line.id, 'unit_price_eur', e.target.value)}
                    />
                  </div>
                  <div className="col-span-3 space-y-1 sm:col-span-2">
                    <Label className="text-xs">Total</Label>
                    <div className="tabular flex h-11 items-center rounded-2xl border bg-white px-3 font-medium [@media(pointer:coarse)]:min-h-[44px]">
                      {formatCents(line.amount_cents)}
                    </div>
                  </div>
                  <div className="col-span-1 max-sm:-ml-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeLine(line.id)}
                      disabled={lines.length === 1}
                      aria-label="Supprimer la ligne"
                      className="text-red-500 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notice TVA */}
          <Alert className="border-blue-200 bg-blue-50">
            <Info className="w-4 h-4 text-blue-600" />
            <AlertDescription className="text-xs text-blue-800">
              <strong>Art. 44 §1 CTVA :</strong> Les actes médicaux sont exonérés de TVA en
              Belgique. Aucune TVA n'est applicable sur cette facture.
            </AlertDescription>
          </Alert>

          {rateNotices.length > 0 && !(isVerified && isChecked(invoiceData.type)) && (
            <ul role="alert" className="space-y-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
              {rateNotices.map((notice) => <li key={notice}>{notice}</li>)}
            </ul>
          )}

          <InvoiceCheck
            type={invoiceData.type} patient={selectedPatient} situation={situation} status={status} insured={insured}
            date={invoiceData.invoice_date || format(new Date(), 'yyyy-MM-dd')} isConventioned={doctor?.is_conventionne !== false} onUseOfficial={applyOfficialRates}
            onOpen={() => setIsVerified(true)}
            lines={lines.filter((l) => l.nomenclature_code || l.amount_cents > 0).map((l) => ({ code: l.nomenclature_code, label: l.description, quantity: l.quantity, price: eurosToCents(l.unit_price_eur) }))}
          />

          {/* Totaux */}
          <div className="bg-slate-50 rounded-lg p-4">
            <div className="flex justify-end">
              <div className="w-full space-y-2 sm:w-64">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Sous-total</span>
                  <span>{formatCents(totalCents)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">TVA</span>
                  <span className="text-slate-400">0,00 € (exonéré)</span>
                </div>
                <div className="flex justify-between text-lg font-bold border-t pt-2">
                  <span>Total TVAC</span>
                  <span className="text-blue-600">
                    {formatCents(totalCents)}
                  </span>
                </div>
                {invoiceData.type === 'EFACT' && (
                  <>
                    {codedLines.length > 0 && selectedPatient && (
                      <SituationChoices
                        patient={selectedPatient} situation={situation} status={status} date={invoiceData.invoice_date || undefined}
                        factors={rateFactors(codedLines.map((l) => l.nomenclature_code), invoiceData.invoice_date || undefined)}
                        onChange={(changes) => setChosen({ patientId: selectedPatient.id, situation: { ...situation, ...changes, isManual: true } })}
                      />
                    )}
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Part patient</span>
                      <span>{formatCents(patientCents)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Part mutuelle</span>
                      <span>{formatCents(totalCents - patientCents)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label>{t('billing.notesOptional')}</Label>
            <Textarea
              value={invoiceData.notes}
              onChange={(e) => setInvoiceData({ ...invoiceData, notes: e.target.value })}
              placeholder={t('billing.notesPlaceholder')}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={createMutation.isPending}>
            {createMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            <Save className="w-4 h-4 mr-2" />
            {t('billing.createInvoice')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}