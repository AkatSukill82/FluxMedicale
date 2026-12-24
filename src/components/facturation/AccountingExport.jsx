import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { recordAudit } from '@/lib/auditLog';
import { fetchAll } from '../gdpr/fetchAll';
import { useI18n } from '../i18n/i18nContext';
import { formatDateSafe, getInvoiceLabel, getPatientName } from './invoiceUtils';
import { csvCell, downloadTextFile, inPeriod, plainField, selectExportable } from './exportUtils';
import { formatEuros } from '@/lib/money';

export default function AccountingExport({ isOpen, onClose }) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;

const EXPORT_FORMATS = [
  { id: 'csv', label: 'CSV (Excel)', icon: FileSpreadsheet, description: 'Compatible Excel, Numbers, Google Sheets' },
  { id: 'bob50', label: 'BOB 50', icon: FileText, description: 'Fichier texte simplifié pour BOB' },
  { id: 'winbooks', label: 'Winbooks', icon: FileText, description: 'CSV à associer dans l\'import Winbooks' }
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
  const [withNames, setWithNames] = useState(false);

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

  // Une ligne par facture, sans numéro national ni prestation : le comptable
  // n'en a pas besoin et elles disent pourquoi la personne a consulté.
  const generateCSV = (invoices, names) => {
    const headers = [
      'Date', 'N° Facture', ...(names ? ['Patient'] : []), 'Montant HT', 'Part Mutuelle', 'Part Patient',
      'Mode Paiement', 'Statut'
    ];

    // Virgule décimale : c'est ce qu'Excel attend avec le séparateur « ; »
    const euros = (cents) => ((cents || 0) / 100).toFixed(2).replace('.', ',');

    const rows = invoices.map(inv => {
      const total = inv.total_amount || 0;
      const insurance = inv.insurance_contribution || 0;
      return [
        inv.invoice_date, getInvoiceLabel(inv), ...(names ? [names.get(inv.patient_id) || inv.patient_name || ''] : []),
        euros(total), euros(insurance), euros(total - insurance),
        inv.payment_method, inv.status
      ];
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

      const includeNames = withNames && exportFormat !== 'bob50';
      const [allInvoices, patients] = await Promise.all([
        fetchAll('Invoice', {}, '-invoice_date'),
        includeNames ? fetchAll('Patient', {}) : null
      ]);
      if (!allInvoices.complete) throw new Error('Toutes les factures n\'ont pas pu être lues. Réessayez.');

      // Récupérer les factures de la période, dans l'ordre chronologique
      const invoices = selectExportable(allInvoices.records)
        .filter(inv => inPeriod(inv, startDay, endDay))
        .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date));

      if (invoices.length === 0) throw new Error('Aucune facture à exporter sur cette période.');

      const names = patients && new Map(patients.records.map(p => [p.id, getPatientName(p)]));

      // Générer le fichier selon le format
      let content, filename, mimeType;

      switch (exportFormat) {
        case 'bob50':
          content = generateBOB50(invoices);
          filename = `bob50_${format(startDate, 'yyyyMM')}.txt`;
          mimeType = 'text/plain;charset=utf-8';
          break;
        case 'winbooks':
          content = generateCSV(invoices, names); // Simplifié
          filename = `winbooks_${format(startDate, 'yyyyMM')}.csv`;
          mimeType = 'text/csv;charset=utf-8';
          break;
        default:
          content = generateCSV(invoices, names);
          filename = `export_comptable_${format(startDate, 'yyyy-MM')}_${format(endDate, 'yyyy-MM')}.csv`;
          mimeType = 'text/csv;charset=utf-8';
      }

      const logged = await recordAudit({
        action: 'EXPORT_COMPTABLE',
        target_entity: 'Invoice',
        details: JSON.stringify({ format: exportFormat, du: startDay, au: endDay, factures: invoices.length, noms: includeNames })
      });
      if (!logged) throw new Error('L\'export n\'a pas pu être inscrit au journal. Réessayez.');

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

          {/* Contenu */}
          <div className="space-y-3 rounded-2xl bg-muted p-4">
            <p className="text-sm">
              Le fichier contient le numéro de facture, la date, les montants et le mode de paiement.
              Il ne contient ni numéro national, ni code, ni libellé de prestation.
            </p>
            {exportFormat !== 'bob50' && (
              <>
                <Label htmlFor="export-names" className="flex min-h-11 cursor-pointer items-center gap-3">
                  <Checkbox id="export-names" checked={withNames} onCheckedChange={(c) => setWithNames(c === true)} />
                  Ajouter le nom des patients
                </Label>
                <p className="text-sm text-muted-foreground">
                  Le nom révèle que la personne est soignée ici. Ajoutez-le seulement si votre comptable en a besoin.
                </p>
              </>
            )}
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
                        {exportResult.invoiceCount} factures • Total: {formatEuros(exportResult.total)}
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