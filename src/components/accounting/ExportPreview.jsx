import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { X, FileSpreadsheet } from 'lucide-react';
import { formatCents, invoiceStatusLabel } from '../facturation/invoiceUtils';

export default function ExportPreview({ invoices, exportType, withNames, onClose }) {
  const preview = invoices.slice(0, 20);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4" />
          Aperçu de l'export {exportType} ({invoices.length} facture(s))
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fermer l'aperçu"><X className="w-4 h-4" /></Button>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>N° Facture</TableHead>
              {withNames && <TableHead>Patient</TableHead>}
              <TableHead className="text-right">Montant HT</TableHead>
              <TableHead className="text-right">TVA</TableHead>
              <TableHead className="text-right">Montant TTC</TableHead>
              <TableHead>Statut</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {preview.map(inv => (
              <TableRow key={inv.id}>
                <TableCell className="text-xs">{inv.invoice_date || '-'}</TableCell>
                <TableCell className="text-xs font-mono">{inv.invoice_number || '-'}</TableCell>
                {withNames && <TableCell className="text-xs">{inv.patient_name || '-'}</TableCell>}
                <TableCell className="text-xs text-right">{formatCents((inv.total_amount || 0) - (inv.vat_amount || 0))}</TableCell>
                <TableCell className="text-xs text-right">{formatCents(inv.vat_amount)}</TableCell>
                <TableCell className="text-xs text-right font-medium">{formatCents(inv.total_amount)}</TableCell>
                <TableCell className="text-xs">{invoiceStatusLabel(inv.status)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {invoices.length > 20 && (
          <p className="text-xs text-muted-foreground text-center mt-3">
            ... et {invoices.length - 20} facture(s) supplémentaire(s)
          </p>
        )}
      </CardContent>
    </Card>
  );
}