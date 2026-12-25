import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calculator, Loader2, Download, FileSpreadsheet, History
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';

import ExportHistoryList from '@/components/accounting/ExportHistoryList';
import ExportPreview from '@/components/accounting/ExportPreview';
import { getBalance, getCollected, isBillable } from '@/components/facturation/invoiceUtils';
import { csvCell, downloadTextFile, inPeriod, plainField, selectExportable } from '@/components/facturation/exportUtils';
import { fetchAll } from '@/components/gdpr/fetchAll';
import { recordAudit, recordPatientsExport } from '@/lib/auditLog';
import { formatCents } from '@/lib/money';

const EXPORT_FORMATS = [
  { value: 'BOB', label: 'BOB Software' },
  { value: 'HORUS', label: 'Horus' },
  { value: 'OCTOPUS', label: 'Octopus' },
  { value: 'WINBOOKS', label: 'WinBooks' },
  { value: 'CSV_GENERIC', label: 'CSV générique' },
];

export default function ExportComptable() {
  const [exportType, setExportType] = useState('');
  const [periodStart, setPeriodStart] = useState(format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd'));
  const [periodEnd, setPeriodEnd] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [showPreview, setShowPreview] = useState(false);
  const [withNames, setWithNames] = useState(false);
  const queryClient = useQueryClient();

  const { data: allInvoices, isLoading: loadingInvoices, isError } = useQuery({
    queryKey: ['invoices-export'],
    queryFn: async () => {
      const { records, complete } = await fetchAll('Invoice', {}, '-invoice_date');
      if (!complete) throw new Error('Liste de factures incomplète');
      return records;
    },
  });

  const invoices = useMemo(
    () => selectExportable(allInvoices || [])
      .filter(inv => inPeriod(inv, periodStart, periodEnd))
      .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date)),
    [allInvoices, periodStart, periodEnd]
  );

  const { data: exportHistory = [] } = useQuery({
    queryKey: ['export-history'],
    queryFn: () => base44.entities.AccountingExportLog.list('-created_date', 50),
  });

  const summary = useMemo(() => {
    const totalTVA = invoices.reduce((acc, inv) => acc + (inv.vat_amount || 0), 0);
    const totalTTC = invoices.reduce((acc, inv) => acc + (inv.total_amount || 0), 0);
    const receivable = invoices.filter(isBillable);
    const totalPaid = receivable.reduce((acc, inv) => acc + getCollected(inv), 0);
    const totalDue = receivable.reduce((acc, inv) => acc + getBalance(inv), 0);
    return { totalHT: totalTTC - totalTVA, totalTVA, totalTTC, totalPaid, totalDue, count: invoices.length };
  }, [invoices]);

  const exportMutation = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      const details = JSON.stringify({ format: exportType, du: periodStart, au: periodEnd, factures: invoices.length, noms: withNames });
      const logged = await recordAudit({ action: 'EXPORT_COMPTABLE', target_entity: 'Invoice', details })
        && (!withNames || await recordPatientsExport(invoices.map((inv) => inv.patient_id), { action: 'EXPORT_COMPTABLE_NOMS', details, resourceType: 'Fichier du comptable' }));
      if (!logged) throw new Error('Le journal n\'a pas répondu. Aucun fichier n\'a été créé.');

      // Le fichier est généré et téléchargé localement, jamais déposé en ligne.
      const lines = generateExportData(invoices, exportType, withNames);
      downloadTextFile(
        lines.join('\r\n'),
        `export_${exportType}_${periodStart}_${periodEnd}.csv`,
        'text/csv;charset=utf-8'
      );

      await base44.entities.AccountingExportLog.create({
        export_type: exportType,
        period_start: periodStart,
        period_end: periodEnd,
        invoice_count: invoices.length,
        total_amount: summary.totalTTC,
        status: 'completed',
        exported_by: user.email,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['export-history'] });
      toast.success(`${summary.count} facture(s) exportée(s)`);
    },
    onError: (error) => {
      toast.error('L\'export n\'a pas pu être terminé ou journalisé', { description: plainError(error) });
    },
  });

  const handleReuse = (exp) => {
    setExportType(exp.export_type);
    setPeriodStart(exp.period_start);
    setPeriodEnd(exp.period_end);
    toast.info('Période et format repris : cliquez sur « Exporter » pour régénérer le fichier.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-3">
            <Calculator className="w-7 h-7 text-emerald-600" />
            Export comptable
          </h2>
          <p className="text-muted-foreground">
            Exportez vos données vers BOB, Horus, Octopus, WinBooks ou CSV
          </p>
        </div>
      </div>

      {/* Period & Format Selection */}
      <Card>
        <CardContent className="p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="text-sm font-medium mb-2 block">Date de début</label>
              <Input type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Date de fin</label>
              <Input type="date" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Format d'export</label>
              <Select value={exportType} onValueChange={setExportType}>
                <SelectTrigger><SelectValue placeholder="Choisir un format..." /></SelectTrigger>
                <SelectContent>
                  {EXPORT_FORMATS.map(f => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-6">
            <Card className="bg-muted/50"><CardContent className="p-3 text-center">
              <p className="text-lg font-bold">{summary.count}</p>
              <p className="text-xs text-muted-foreground">Factures</p>
            </CardContent></Card>
            <Card className="bg-muted/50"><CardContent className="p-3 text-center">
              <p className="text-lg font-bold">{formatCents(summary.totalHT)}</p>
              <p className="text-xs text-muted-foreground">Total HT</p>
            </CardContent></Card>
            <Card className="bg-muted/50"><CardContent className="p-3 text-center">
              <p className="text-lg font-bold">{formatCents(summary.totalTVA)}</p>
              <p className="text-xs text-muted-foreground">TVA</p>
            </CardContent></Card>
            <Card className="bg-green-50"><CardContent className="p-3 text-center">
              <p className="text-lg font-bold text-green-600">{formatCents(summary.totalPaid)}</p>
              <p className="text-xs text-muted-foreground">Payé</p>
            </CardContent></Card>
            <Card className={summary.totalDue > 0 ? 'bg-red-50' : 'bg-muted/50'}><CardContent className="p-3 text-center">
              <p className={`text-lg font-bold ${summary.totalDue > 0 ? 'text-red-600' : ''}`}>{formatCents(summary.totalDue)}</p>
              <p className="text-xs text-muted-foreground">Restant dû</p>
            </CardContent></Card>
          </div>

          {isError && (
            <p className="mb-4 text-sm text-red-600">Impossible de charger les factures à exporter.</p>
          )}
          {!isError && !loadingInvoices && invoices.length === 0 && (
            <p className="mb-4 text-sm text-muted-foreground">Aucune facture à exporter sur cette période.</p>
          )}

          <div className="mb-6 space-y-3 rounded-2xl bg-muted p-4">
            <p className="text-sm">
              Le fichier contient le numéro de facture, la date et les montants, sans numéro national ni prestation.
            </p>
            <Label htmlFor="accounting-names" className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox id="accounting-names" checked={withNames} onCheckedChange={(c) => setWithNames(c === true)} />
              Ajouter le nom des patients
            </Label>
            <p className="text-sm text-muted-foreground">
              Le nom révèle que la personne est soignée ici. Ajoutez-le seulement si votre comptable en a besoin.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              onClick={() => setShowPreview(true)}
              disabled={!exportType || invoices.length === 0}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Aperçu
            </Button>
            <Button
              onClick={() => exportMutation.mutate()}
              disabled={!exportType || invoices.length === 0 || exportMutation.isPending}
            >
              {exportMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Download className="w-4 h-4 mr-2" />}
              Exporter ({summary.count} factures)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Export Preview */}
      {showPreview && (
        <ExportPreview invoices={invoices} exportType={exportType} withNames={withNames} onClose={() => setShowPreview(false)} />
      )}

      {/* Export History */}
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
          <History className="w-5 h-5" />
          Historique des exports
        </h2>
        <ExportHistoryList history={exportHistory} onReuse={handleReuse} />
      </div>
    </div>
  );
}

function generateExportData(invoices, exportType, withNames) {
  const headers = {
    BOB: 'Journal;Date;Numéro;Compte;Libellé;Montant;DC;TVA',
    HORUS: 'DATE;JOURNAL;PIECE;COMPTE;LIBELLE;DEBIT;CREDIT;TVA_CODE',
    OCTOPUS: 'BookingYear;BookingPeriod;Journal;DocNumber;DocDate;AccountNumber;Description;Amount;VATCode',
    WINBOOKS: 'DBK_CODE;DBK_TYPE;FIS_YEAR;FIS_PERIOD;DOC_NUMBER;DOC_DATE;ACCOUNT;DESCRIPTION;AMOUNT_EUR;VAT_CODE',
    CSV_GENERIC: `Date;Numéro Facture;${withNames ? 'Patient;' : ''}Montant HT;TVA;Montant TTC;Payé;Mode de paiement;Statut`,
  };

  const lines = [headers[exportType] || headers.CSV_GENERIC];

  invoices.forEach((inv) => {
    const date = inv.invoice_date?.slice(0, 10) || '';
    const [year = '', period = ''] = date.split('-');
    const num = plainField(inv.invoice_number || inv.id);
    const label = withNames ? plainField(`Honoraires ${inv.patient_name || ''}`) : 'Honoraires';
    const vatCents = inv.vat_amount || 0;
    const netCents = (inv.total_amount || 0) - vatCents;
    const ttc = ((inv.total_amount || 0) / 100).toFixed(2);
    // Taux réel de la facture : 0 pour les actes médicaux, exonérés de TVA.
    const vatRate = netCents ? Math.round((vatCents / netCents) * 100) : 0;

    switch (exportType) {
      case 'BOB':
        lines.push(`VEN;${date};${num};700000;${label};${ttc};C;${vatRate}`);
        break;
      case 'HORUS':
        lines.push(`${date};VEN;${num};700000;${label};0;${ttc};${vatRate}`);
        break;
      case 'OCTOPUS':
        lines.push(`${year};${period};VEN;${num};${date};700000;${label};${ttc};${vatRate}`);
        break;
      case 'WINBOOKS':
        lines.push(`VEN;0;${year};${period};${num};${date};700000;${label};${ttc};${vatRate}`);
        break;
      default:
        lines.push([
          date, num, ...(withNames ? [inv.patient_name] : []),
          (netCents / 100).toFixed(2), (vatCents / 100).toFixed(2), ttc,
          (getCollected(inv) / 100).toFixed(2), inv.payment_method, inv.status
        ].map(csvCell).join(';'));
    }
  });

  return lines;
}