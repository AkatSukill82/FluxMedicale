import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Card, CardContent } from '@/components/ui/card';
import { 
  Download, 
  FileSpreadsheet, 
  Calendar as CalendarIcon,
  Loader2,
  CheckCircle2,
  FileText
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import { toast } from 'sonner';
import { logDataExport } from '../security/AuditTrailService';
import { useI18n } from '../i18n/i18nContext';
import { formatDateSafe, getInvoiceLabel, getPatientName, resolveInvoiceLines } from './invoiceUtils';
import { csvCell, downloadTextFile, inPeriod, plainField, prorate, selectExportable } from './exportUtils';

export default function AccountingExport({ isOpen, onClose }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;

const EXPORT_FORMATS = [
  { id: 'csv', label: 'CSV (Excel)', icon: FileSpreadsheet, description: 'Compatible Excel, Numbers, Google Sheets' },
  { id: 'bob50', label: 'BOB 50', icon: FileText, description: 'Fichier texte simplifié pour BOB' },
  { id: 'winbooks', label: 'Winbooks', icon: FileText, description: 'CSV à associer dans l\'import Winbooks' },
  { id: 'json', label: 'JSON', icon: FileText, description: 'Données complètes, pour un traitement informatique' }
];

const PERIOD_PRESETS = [
  { id: 'current_month', label: t('billing.currentMonth') },
  { id: 'last_month', label: t('billing.lastMonth') },
  { id: 'last_quarter', label: t('billing.lastQuarter') },
  { id: 'custom', label: t('billing.customPeriod') }
];
  const [exportFormat, setExportFormat] = useState('csv');
  const [periodPreset, setPeriodPreset] = useState('last_month');
  const [startDate, setStartDate] = useState(startOfMonth(subMonths(new Date(), 1)));
  const [endDate, setEndDate] = useState(endOfMonth(subMonths(new Date(), 1)));
  const [isExporting, setIsExporting] = useState(false);
  const [exportResult, setExportResult] = useState(null);

  const handlePeriodChange = (preset) => {
    setPeriodPreset(preset);
    const now = new Date();
    
    switch (preset) {
      case 'current_month':
        setStartDate(startOfMonth(now));
        setEndDate(endOfMonth(now));
        break;
      case 'last_month':
        setStartDate(startOfMonth(subMonths(now, 1)));
        setEndDate(endOfMonth(subMonths(now, 1)));
        break;
      case 'last_quarter':
        setStartDate(startOfMonth(subMonths(now, 3)));
        setEndDate(endOfMonth(subMonths(now, 1)));
        break;
      default:
        break;
    }
  };

  const generateCSV = (invoices, lines) => {
    const headers = [
      'Date', 'N° Facture', 'Patient', 'NISS', 'Code Nomenclature', 
      'Libellé', 'Montant HT', 'Part Mutuelle', 'Part Patient', 
      'Mode Paiement', 'Statut'
    ];

    // Virgule décimale : c'est ce qu'Excel attend avec le séparateur « ; »
    const euros = (cents) => ((cents || 0) / 100).toFixed(2).replace('.', ',');

    const rows = invoices.flatMap(inv => {
      const common = [inv.invoice_date, getInvoiceLabel(inv), inv.patient_name, inv.patient_niss];
      const total = inv.total_amount || 0;
      const insurance = inv.insurance_contribution || 0;
      const invLines = resolveInvoiceLines(lines.get(inv.id), inv);
      const detailed = invLines.reduce((sum, l) => sum + l.amount, 0);

      // Sans détail, ou si le détail ne correspond pas au total, exporter la
      // facture en une ligne : le total exporté doit rester celui de la facture.
      if (invLines.length === 0 || detailed !== total) {
        return [[
          ...common,
          [...new Set(invLines.map(l => l.nomenclature_code).filter(Boolean))].join(' + '),
          invLines.map(l => l.nomenclature_label).filter(Boolean).join(' + ') || 'Prestations médicales',
          euros(total), euros(insurance), euros(total - insurance),
          inv.payment_method, inv.status
        ]];
      }

      // Parts réelles de la facture, réparties au prorata des lignes
      const insuranceShares = prorate(insurance, invLines.map(l => l.amount));
      return invLines.map((line, i) => [
        ...common,
        line.nomenclature_code,
        line.nomenclature_label,
        euros(line.amount), euros(insuranceShares[i]), euros(line.amount - insuranceShares[i]),
        inv.payment_method, inv.status
      ]);
    });

    const csvContent = [
      headers.map(csvCell).join(';'),
      ...rows.map(row => row.map(csvCell).join(';'))
    ].join('\r\n');

    return csvContent;
  };

  const generateBOB50 = (invoices) => {
    // Format BOB 50 simplifié
    const lines = invoices.map((inv, idx) => {
      const docNum = `VE${formatDateSafe(inv.invoice_date, 'yyyyMM')}${String(idx + 1).padStart(4, '0')}`;
      return [
        docNum,
        formatDateSafe(inv.invoice_date),
        '70000000', // Compte ventes
        '', // Contrepartie
        ((inv.total_amount || 0) / 100).toFixed(2),
        'D',
        plainField(getInvoiceLabel(inv))
      ].join('\t');
    });

    return lines.join('\r\n');
  };

  const handleExport = async () => {
    setIsExporting(true);
    setExportResult(null);

    try {
      const startDay = format(startDate, 'yyyy-MM-dd');
      const endDay = format(endDate, 'yyyy-MM-dd');
      if (startDay > endDay) throw new Error('La date de début est postérieure à la date de fin.');

      // Limites explicites : sans elles, l'API tronque la liste et l'export est incomplet.
      const [allInvoices, allLines, patients] = await Promise.all([
        base44.entities.Invoice.list('-invoice_date', 5000),
        base44.entities.InvoiceLine.list('-created_date', 5000),
        base44.entities.Patient.list('-created_date', 5000)
      ]);

      // Récupérer les factures de la période, dans l'ordre chronologique
      const invoices = selectExportable(allInvoices)
        .filter(inv => inPeriod(inv, startDay, endDay))
        .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date));

      if (invoices.length === 0) throw new Error('Aucune facture à exporter sur cette période.');

      const lines = new Map();
      for (const line of allLines) {
        if (!lines.has(line.invoice_id)) lines.set(line.invoice_id, []);
        lines.get(line.invoice_id).push(line);
      }

      // Enrichir avec les données patient
      const patientsById = new Map(patients.map(p => [p.id, p]));
      const enrichedInvoices = invoices.map(inv => {
        const patient = patientsById.get(inv.patient_id);
        return {
          ...inv,
          patient_name: getPatientName(patient, inv.patient_name || ''),
          patient_niss: patient?.identifier?.find(id => id.system?.includes('ssin'))?.value || ''
        };
      });

      // Générer le fichier selon le format
      let content, filename, mimeType;

      switch (exportFormat) {
        case 'csv':
          content = generateCSV(enrichedInvoices, lines);
          filename = `export_comptable_${format(startDate, 'yyyy-MM')}_${format(endDate, 'yyyy-MM')}.csv`;
          mimeType = 'text/csv;charset=utf-8';
          break;
        case 'bob50':
          content = generateBOB50(enrichedInvoices);
          filename = `bob50_${format(startDate, 'yyyyMM')}.txt`;
          mimeType = 'text/plain;charset=utf-8';
          break;
        case 'winbooks':
          content = generateCSV(enrichedInvoices, lines); // Simplifié
          filename = `winbooks_${format(startDate, 'yyyyMM')}.csv`;
          mimeType = 'text/csv;charset=utf-8';
          break;
        default:
          content = JSON.stringify(enrichedInvoices, null, 2);
          filename = `export_${format(startDate, 'yyyy-MM')}.json`;
          mimeType = 'application/json';
      }

      // Logger l'export pour audit
      await logDataExport('GLOBAL', exportFormat, ['invoices', 'invoice_lines']);

      // Télécharger
      downloadTextFile(content, filename, mimeType);

      setExportResult({
        success: true,
        invoiceCount: invoices.length,
        total: invoices.reduce((sum, i) => sum + (i.total_amount || 0), 0) / 100
      });

      toast.success(t('billing.exportSuccessCount', { count: invoices.length }));
    } catch (error) {
      console.error('Export error:', error);
      toast.error(t('billing.exportError'), { description: error.message });
      setExportResult({ success: false, error: error.message });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-green-600" />
            {t('billing.accountingExport')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Format d'export */}
          <div className="space-y-2">
            <Label>{t('billing.exportFormat')}</Label>
            <div className="grid grid-cols-2 gap-3">
              {EXPORT_FORMATS.map(fmt => (
                <button
                  key={fmt.id}
                  onClick={() => setExportFormat(fmt.id)}
                  className={`p-3 border rounded-lg text-left transition-all ${
                    exportFormat === fmt.id 
                      ? 'border-green-500 bg-green-50' 
                      : 'hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <fmt.icon className={`w-5 h-5 ${exportFormat === fmt.id ? 'text-green-600' : 'text-gray-400'}`} />
                    <span className="font-medium">{fmt.label}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{fmt.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Période */}
          <div className="space-y-2">
            <Label>{t('billing.period')}</Label>
            <Select value={periodPreset} onValueChange={handlePeriodChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PERIOD_PRESETS.map(preset => (
                  <SelectItem key={preset.id} value={preset.id}>{preset.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {periodPreset === 'custom' && (
              <div className="flex gap-4 mt-3">
                <div className="flex-1">
                  <Label className="text-xs">{t('billing.from')}</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start">
                        <CalendarIcon className="w-4 h-4 mr-2" />
                        {format(startDate, 'dd/MM/yyyy')}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar mode="single" selected={startDate} onSelect={(d) => d && setStartDate(d)} />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="flex-1">
                  <Label className="text-xs">{t('billing.to')}</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start">
                        <CalendarIcon className="w-4 h-4 mr-2" />
                        {format(endDate, 'dd/MM/yyyy')}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar mode="single" selected={endDate} onSelect={(d) => d && setEndDate(d)} />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            )}

            <p className="text-sm text-muted-foreground">
              {t('billing.periodFromTo', { from: format(startDate, 'd MMMM yyyy', { locale: dateLocale }), to: format(endDate, 'd MMMM yyyy', { locale: dateLocale }) })}
            </p>
          </div>

          {/* Résultat */}
          {exportResult && (
            <Card className={exportResult.success ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}>
              <CardContent className="p-4">
                {exportResult.success ? (
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-8 h-8 text-green-600" />
                    <div>
                      <p className="font-semibold text-green-800">{t('billing.exportSuccess')}</p>
                      <p className="text-sm text-green-700">
                        {exportResult.invoiceCount} factures • Total: {exportResult.total.toFixed(2)} €
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-red-700">Erreur: {exportResult.error}</p>
                )}
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose}>{t('actions.close')}</Button>
            <Button onClick={handleExport} disabled={isExporting} className="bg-green-600 hover:bg-green-700">
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('billing.exporting')}
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 mr-2" />
                  {t('billing.exportBtn')}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}