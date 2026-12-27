import React, { useState } from 'react';
import { format } from 'date-fns';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isSimulated } from '@/lib/integrationStatus';
import { useI18n } from '../i18n/i18nContext';
import { formatCents } from './invoiceUtils';

// Un code d'organisme assureur a trois chiffres. D'anciennes factures portent à cette place le numéro d'affiliation du patient.
const isInsurerCode = (code) => /^\d{3}$/.test(code || '');

function groupByInsurer(invoices) {
  const groups = new Map();
  invoices.forEach((invoice) => {
    const name = invoice.oa_name?.trim() || (isInsurerCode(invoice.oa_code) ? invoice.oa_code : 'Mutuelle inconnue');
    groups.set(name, [...(groups.get(name) || []), invoice]);
  });
  const stamp = format(new Date(), 'yyyyMMdd-HHmmss');
  return [...groups].sort(([, a], [, b]) => b.length - a.length).map(([name, list], i) => ({
    name, invoices: list, total: list.reduce((sum, { total_amount: amount }) => sum + (amount || 0), 0), number: `LOT-${stamp}-${String(i + 1).padStart(2, '0')}`,
  }));
}

/**
 * Dernière vérification avant l'envoi : combien par mutuelle, et ce qui se passe vraiment.
 *
 * @param {boolean} canNumber  un médecin peut reprendre le numéro de lot de son outil d'envoi
 * @param {(lots: { invoices: object[], batchNumber: string }[]) => void} onConfirm
 */
export default function SendDialog({ invoices, canNumber, isSending, onConfirm, onClose }) {
  const { t } = useI18n();
  const [groups, setGroups] = useState(() => groupByInsurer(invoices));
  const [showsNumbers, setShowsNumbers] = useState(false);
  const numbers = groups.map(({ number }) => number.trim());
  const isValid = numbers.every(Boolean) && new Set(numbers).size === numbers.length;
  const isFake = isSimulated('myCareNet');

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSending) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isFake ? t('billing.markSentTitle') : 'Envoyer aux mutuelles ?'}</DialogTitle>
          <DialogDescription>{isFake ? t('billing.markSentHelp') : 'Chaque attestation part au nom de son médecin.'}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-2xl border">
          {groups.map((group, i) => (
            <li key={group.name} className="space-y-2 px-4 py-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 break-words font-medium">{group.name}</span>
                <span className="tabular shrink-0 text-sm text-muted-foreground">{group.invoices.length} × <strong className="ml-1 text-base text-foreground">{formatCents(group.total)}</strong></span>
              </div>
              {showsNumbers && (
                <div>
                  <Label htmlFor={`lot-${i}`} className="sr-only">Numéro du lot {group.name}</Label>
                  <Input id={`lot-${i}`} value={group.number} maxLength={60} autoComplete="off" onChange={(e) => setGroups(groups.map((g) => (g === group ? { ...g, number: e.target.value } : g)))} />
                </div>
              )}
            </li>
          ))}
        </ul>
        {canNumber && !showsNumbers && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setShowsNumbers(true)}>Changer les numéros de lot</Button>}
        {!isValid && <p role="alert" className="text-sm text-red-700">Chaque lot doit avoir un numéro, différent des autres.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSending}>Annuler</Button>
          <Button onClick={() => onConfirm(groups.map(({ invoices: list }, i) => ({ invoices: list, batchNumber: numbers[i] })))} disabled={isSending || !isValid}>
            {isSending ? <Loader2 className="animate-spin" /> : <Send />} {isFake ? t('billing.markSentConfirm') : 'Envoyer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
