import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Send, Package, Clock, Loader2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import BatchSendDialog from './BatchSendDialog';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { useI18n } from '../i18n/i18nContext';
import { formatDateSafe, invalidateBilling, invoiceTypeLabel, useBillingAccess, warnUnverified } from './invoiceUtils';

// Un code d'organisme assureur a trois chiffres. Certaines factures portent à la
// place le numéro d'affiliation du patient : il ne doit pas servir à grouper.
const isOaCode = (code) => /^\d{3}$/.test(code || '');

const sumBatch = (invoices) => ({
  total: invoices.reduce((s, i) => s + (i.total_amount || 0), 0),
  insuranceTotal: invoices.reduce((s, i) => s + (i.insurance_contribution || 0), 0),
  patientTotal: invoices.reduce((s, i) => s + (i.patient_contribution || 0), 0),
});

/** Nombre d'attestations que le serveur accepte à la fois. */
const MAX_SENT = 200;

const formatAmount = (cents) => {
  if (!cents) return '0,00 €';
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
};

export default function PendingInvoicesQueue({ invoices, isLoading }) {
  const { t } = useI18n();
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [isSending, setIsSending] = useState(false);
  /** Pourquoi une attestation est restée dans la file, par identifiant. */
  const [reasons, setReasons] = useState({});
  const queryClient = useQueryClient();
  const { canSend, user } = useBillingAccess();
  const isOffice = isSecretariat(user);

  const pendingInvoices = useMemo(() => invoices.filter(inv => inv.status === 'PENDING'), [invoices]);
  const doctorNames = isOffice ? [...new Set(pendingInvoices.map((inv) => inv.medecin_nom))].filter(Boolean).join(', Dr ') : '';

  // Grouper par mutuelle pour l'envoi
  const groups = useMemo(() => {
    const byInsurer = {};
    for (const inv of pendingInvoices) {
      const key = inv.oa_name?.trim() || (isOaCode(inv.oa_code) ? inv.oa_code : 'INCONNU');
      if (!byInsurer[key]) {
        byInsurer[key] = { key, oa_code: key, oa_name: key === 'INCONNU' ? 'Mutuelle inconnue' : key, invoices: [] };
      }
      if (isOaCode(inv.oa_code)) byInsurer[key].oa_code = inv.oa_code;
      byInsurer[key].invoices.push(inv);
    }
    return Object.values(byInsurer)
      .map(group => ({ ...group, ...sumBatch(group.invoices) }))
      .sort((a, b) => b.invoices.length - a.invoices.length);
  }, [pendingInvoices]);

  /**
   * Le serveur vérifie les prix, puis classe chaque attestation au nom de son médecin. Celles qu'il refuse restent
   * dans la liste, avec la raison.
   *
   * @param {{ invoices: object[], batchNumber?: string }[]} lots
   */
  const send = async (lots) => {
    setIsSending(true);
    const parts = lots.flatMap(({ invoices: list, batchNumber }) => Array.from({ length: Math.ceil(list.length / MAX_SENT) }, (_, i) => ({
      invoice_ids: list.slice(i * MAX_SENT, (i + 1) * MAX_SENT).map((inv) => inv.id),
      ...(batchNumber && { batch_number: i ? `${batchNumber}-${i + 1}` : batchNumber }),
    })));
    const answers = [];
    let failure = null;
    for (const part of parts) {
      try {
        answers.push(await callSecretariat('send', part));
      } catch (error) {
        failure = error;
      }
    }
    const sent = answers.reduce((sum, answer) => sum + answer.sent, 0);
    const refused = answers.flatMap((answer) => answer.refused);
    const unverified = [...new Set(answers.flatMap((answer) => answer.unverified))];
    setReasons(Object.fromEntries(refused.map(({ id, reason }) => [id, reason])));
    if (sent > 0) toast.success(`${sent} attestation(s) marquée(s) comme transmises, ${answers.reduce((sum, answer) => sum + answer.batches, 0)} lot(s)`);
    if (refused.length > 0) toast.error(`${refused.length} attestation(s) à corriger avant l'envoi`, { description: 'La raison est écrite dans la liste. Le médecin les corrige dans Facturation.', duration: 12000 });
    if (sent > 0 && unverified.length > 0) warnUnverified(unverified);
    if (failure) toast.error('Les attestations n\'ont pas pu être mises à jour', { description: plainError(failure) });
    if (!sent && !refused.length && !failure) toast.info('Ces factures ont déjà été traitées.');
    invalidateBilling(queryClient);
    setShowSendDialog(false);
    setIsSending(false);
  };

  if (isLoading) {
    return (
      <Card><CardContent className="p-12 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-slate-400" />
      </CardContent></Card>
    );
  }

  if (pendingInvoices.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="p-12 text-center">
          <Package className="w-16 h-16 mx-auto text-slate-300 mb-4" />
          <h3 className="text-lg font-semibold text-slate-700">{t('billing.queueEmpty')}</h3>
          <p className="text-sm text-slate-500 mt-1">
            {t('billing.queueEmptyDesc')}
          </p>
        </CardContent>
      </Card>
    );
  }

  const totalAmount = pendingInvoices.reduce((s, i) => s + (i.total_amount || 0), 0);

  return (
    <>
      <div className="space-y-4">
        <IntegrationStatusBanner service="myCareNet" />
        {doctorNames && <p className="rounded-2xl bg-secondary px-4 py-3 text-sm">Au nom de Dr {doctorNames}. Quand MyCareNet sera relié, l&apos;envoi utilisera le certificat de chaque médecin, sans vous le donner.</p>}

        {/* Bandeau résumé + bouton tout envoyer */}
        <Card className="bg-blue-50 border-blue-200">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 shrink-0 bg-blue-600 rounded-xl flex items-center justify-center">
                  <Clock className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-blue-900">
                    {t('billing.attestPending', { count: pendingInvoices.length })}
                  </h2>
                  <p className="text-sm text-blue-700">
                    {t('billing.mutuelles', { count: groups.length })} • Total : {formatAmount(totalAmount)}
                  </p>
                </div>
              </div>
              {canSend && (
                <Button
                  onClick={() => (isOffice ? send([{ invoices: pendingInvoices }]) : setShowSendDialog(true))} disabled={isSending}
                  className="bg-blue-600 hover:bg-blue-700 h-12 px-6 text-base gap-2"
                >
                  <Send className="w-5 h-5" />
                  {t('billing.sendAll')}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Liste plate de toutes les factures */}
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('billing.invoiceNumber')}</TableHead>
                  <TableHead>{t('billing.patient')}</TableHead>
                  <TableHead>{t('billing.date')}</TableHead>
                  <TableHead>{t('billing.mutuelle')}</TableHead>
                  <TableHead>{t('billing.type')}</TableHead>
                  <TableHead className="text-right">{t('billing.amount')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingInvoices.map(inv => (
                  <TableRow key={inv.id}>
                    <TableCell>{inv.invoice_number || inv.id.slice(0, 10)}</TableCell>
                    <TableCell className="font-semibold">
                      {inv.patient_name || 'Patient'}
                      {reasons[inv.id] && <p role="alert" className="mt-1 max-w-md text-sm font-normal text-red-700">{reasons[inv.id]}</p>}
                    </TableCell>
                    <TableCell>{formatDateSafe(inv.invoice_date)}</TableCell>
                    <TableCell>{inv.oa_name || '-'}</TableCell>
                    <TableCell><Badge variant="outline">{invoiceTypeLabel(inv.type)}</Badge></TableCell>
                    <TableCell className="text-right font-semibold">{formatAmount(inv.total_amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="flex justify-between gap-4 px-6 py-4 text-lg font-bold">
              <span>Total</span>
              <span>{formatAmount(totalAmount)}</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Dialog récapitulatif d'envoi */}
      <BatchSendDialog
        groups={groups}
        open={showSendDialog}
        onOpenChange={(val) => { if (!isSending) setShowSendDialog(val); }}
        onConfirm={send}
        isSending={isSending}
      />
    </>
  );
}