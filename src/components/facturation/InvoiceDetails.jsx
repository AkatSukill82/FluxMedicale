import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Download, Loader2, Pencil, Plus, Send, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { dateLocale } from '@/i18n/dateLocale';
import { paperAuthor, withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import NomenSearch from '../nomenclature/NomenSearch';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { downloadBillingPdf, pdfAmount } from './billingPdf';
import EAttestCancelButton from './EAttestCancelButton';
import RefusalExplanation from './insurerErrors/RefusalExplanation';
import {
  centsToInput, eurosToCents, formatCents, formatDateSafe, getBalance, getCollected, getInvoiceLabel, getPatientName, invalidateBilling,
  invoiceStatusLabel, invoiceTypeLabel, isInsuranceError, resolveInvoiceLines, saveInvoiceWithLines, useBillingAccess,
} from './invoiceUtils';
import { useInvoiceAuthors } from './useInvoiceAuthors';

const PAYMENT_LABELS = { CARD: 'Carte', CASH: 'Espèces', BANK: 'Virement', PAPER: 'Papier', DOMICILIATION: 'Domiciliation', PAYCONIQ: 'Code QR' };

const toDraft = (line) => ({ ...line, unit_price_eur: centsToInput(line.unit_price) });

/** Un libellé et sa valeur. Rien à dire : rien à l'écran. */
const Fact = ({ label, isWritten, children }) => children ? (
  <div className="min-w-0">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd translate={isWritten ? 'no' : undefined} className="break-words font-semibold">{children}</dd>
  </div>
) : null;

/** Qui paie quoi : la part de la mutuelle et celle du patient, sur une même barre. */
function Shares({ insurance, patient }) {
  const total = insurance + patient;
  if (total <= 0) return null;
  const parts = [['Mutuelle', insurance, 'bg-green-500'], ['Patient', patient, 'bg-blue-500']];
  return (
    <div className="mt-3">
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {parts.filter(([, cents]) => cents > 0).map(([label, cents, color]) => <span key={label} className={color} style={{ width: `${(cents / total) * 100}%` }} />)}
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
        {parts.map(([label, cents, color]) => (
          <div key={label} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-full', color)} />
            <dt className="text-sm text-muted-foreground">{label}</dt><dd className="tabular font-semibold">{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Une prestation, telle qu'elle est attestée. */
const Line = ({ line }) => (
  <li className="flex items-start gap-3 py-2.5">
    <span translate="no" className="tabular shrink-0 rounded-md bg-blue-100 px-2 py-0.5 text-sm font-semibold text-blue-800">{line.nomenclature_code || '-'}</span>
    <span className="min-w-0 flex-1">
      <span translate="no" className="block break-words">{line.nomenclature_label}</span>
      {line.quantity > 1 && <span className="tabular block text-sm text-muted-foreground">{line.quantity} × {formatCents(line.unit_price)}</span>}
    </span>
    <span className="tabular shrink-0 font-semibold">{formatCents(line.amount)}</span>
  </li>
);

function LineEditor({ line, onChange, onRemove }) {
  return (
    <li className="grid grid-cols-2 gap-2 rounded-xl bg-secondary p-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <Input aria-label="Code" value={line.nomenclature_code} onChange={(e) => onChange('nomenclature_code', e.target.value)} className="tabular bg-card" />
      <Input aria-label="Description" value={line.nomenclature_label} onChange={(e) => onChange('nomenclature_label', e.target.value)} className="bg-card max-sm:col-span-2 max-sm:row-start-2" />
      <div className="col-span-2 flex flex-wrap items-center gap-2">
        <Input aria-label="Quantité" type="number" min="1" value={line.quantity} onChange={(e) => onChange('quantity', e.target.value)} className="w-20 bg-card" />
        <span aria-hidden="true">×</span>
        <Input aria-label="Prix unitaire" type="number" step="0.01" value={line.unit_price_eur} onChange={(e) => onChange('unit_price_eur', e.target.value)} className="w-28 bg-card" />
        <span className="tabular ml-auto font-semibold">{formatCents(line.amount)}</span>
        <Button variant="ghost" size="icon" aria-label="Supprimer la ligne" className="text-red-700" onClick={onRemove}><Trash2 /></Button>
      </div>
    </li>
  );
}

/**
 * Une attestation en entier : montant, parts, prestations, et ce qu'on peut encore en faire.
 *
 * @param {object} [patient]  pour son nom dans le PDF
 * @param {() => void} onChanged  l'attestation vient d'être modifiée, renvoyée ou annulée
 */
export default function InvoiceDetails({ invoice, patient, onChanged }) {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [lines, setLines] = useState([]);
  const [isAdding, setIsAdding] = useState(false);

  const { user, canEdit, canSend: maySend } = useBillingAccess();
  // Le secrétariat envoie depuis la liste d'attente et n'annule que ses erreurs du jour ; le reste revient au médecin.
  const isOffice = isSecretariat(user);
  const author = useInvoiceAuthors()(invoice);
  const canSend = maySend && !isOffice;
  const canCancelOwn = isOffice && invoice.encode_par_id === user.id && invoice.invoice_date === format(new Date(), 'yyyy-MM-dd') && !invoice.sent_at && invoice.status !== 'CANCELLED';

  const { data: savedLines, isLoading, isError } = useQuery({
    queryKey: ['invoiceLines', invoice.id],
    queryFn: () => base44.entities.InvoiceLine.filter({ invoice_id: invoice.id }),
  });

  // Les lignes affichées suivent les données, sauf pendant une modification.
  useEffect(() => {
    if (!isEditing) setLines(resolveInvoiceLines(savedLines, invoice).map(toDraft));
  }, [savedLines, invoice, isEditing]);

  const done = (message) => () => {
    invalidateBilling(queryClient);
    toast.success(message);
    setIsEditing(false);
    onChanged();
  };
  const failed = (message) => (error) => toast.error(message, { description: plainError(error) });

  const save = useMutation({
    mutationFn: () => saveInvoiceWithLines({ invoice, lines, previousLines: savedLines || [] }),
    onSuccess: done('Facture mise à jour'), onError: failed("La facture n'a pas pu être enregistrée"),
  });
  const resend = useMutation({
    mutationFn: () => base44.entities.Invoice.update(invoice.id, { status: 'SENT', sent_at: new Date().toISOString() }),
    onSuccess: done('Renvoi enregistré localement (envoi simulé)'), onError: failed("Le renvoi n'a pas pu être enregistré"),
  });
  const requeue = useMutation({
    mutationFn: () => base44.entities.Invoice.update(invoice.id, { status: 'PENDING', oa_error_code: null, oa_response: null, batch_id: null, sent_at: null }),
    onSuccess: done("Facture mise en attente d'envoi"), onError: failed("La facture n'a pas pu être mise en attente"),
  });
  const cancelOwn = useMutation({
    mutationFn: () => callSecretariat('cancel', { invoice_id: invoice.id }),
    onSuccess: done('Attestation annulée'), onError: failed("L'attestation n'a pas été annulée"),
  });

  const askToResend = async () => {
    if (await ask({ title: 'Renvoyer cette facture ?', text: "Le renvoi est noté ici. L'envoi à la mutuelle est simulé.", confirm: 'Renvoyer' })) resend.mutate();
  };
  const askToCancel = async () => {
    if (await ask({
      title: 'Annuler cette attestation ?', text: "Le paiement noté est retiré aussi. Si le patient a payé, rendez-lui l'argent ou refaites l'attestation.",
      confirm: "Annuler l'attestation", cancel: 'La garder', danger: true,
    })) cancelOwn.mutate();
  };

  const change = (index, field, value) => setLines((all) => all.map((line, i) => {
    if (i !== index) return line;
    const updated = { ...line, [field]: value };
    if (field === 'quantity') updated.quantity = Math.max(1, parseInt(value) || 1);
    updated.unit_price = eurosToCents(updated.unit_price_eur);
    updated.amount = updated.quantity * updated.unit_price;
    return updated;
  }));
  const addCode = (code) => {
    const price = code.honorarium || 0;
    setLines((all) => [...all, toDraft({ id: null, nomenclature_code: code.code, nomenclature_label: code.title_fr || code.title_nl || '', quantity: 1, unit_price: price, amount: price, date_prestation: invoice.invoice_date })]);
    setIsAdding(false);
  };
  const stopEditing = () => { setIsEditing(false); setIsAdding(false); };
  const handleSave = () => {
    if (lines.length === 0) { toast.error('Conservez au moins une ligne'); return; }
    if (lines.some((line) => !line.nomenclature_code && !line.nomenclature_label)) { toast.error('Chaque ligne doit avoir un code ou une description'); return; }
    save.mutate();
  };

  const patientName = getPatientName(patient, invoice.patient_name || 'Patient');
  const balance = getBalance(invoice);

  const handleDownload = async () => {
    // Le papier porte le nom de celui qui atteste, pas de celui qui l'imprime.
    const isMine = !isOffice && (invoice.medecin_email ? invoice.medecin_email === user?.email : [invoice.provider_id, invoice.created_by].includes(user?.email));
    try {
      await downloadBillingPdf({
        filename: `facture_${getInvoiceLabel(invoice)}`,
        patientIds: [invoice.patient_id],
        doctor: isMine ? await withPictures(user) : await paperAuthor({ email: invoice.medecin_email, name: invoice.medecin_nom }),
        title: `Facture ${getInvoiceLabel(invoice)}`,
        subtitle: invoiceStatusLabel(invoice.status),
        info: [
          ['Patient', patientName],
          ['Date', formatDateSafe(invoice.invoice_date)],
          ['Mutuelle', invoice.oa_name],
          ['Type', invoice.type && invoiceTypeLabel(invoice.type)],
          ['Paiement', PAYMENT_LABELS[invoice.payment_method] || invoice.payment_method],
          ...(invoice.payment_terms ? [['Conditions', invoice.payment_terms]] : []),
        ],
        head: ['Code', 'Description', 'Quantité', 'Prix unitaire', 'Total'],
        right: [2, 3, 4],
        body: lines.map((l) => [l.nomenclature_code || '-', l.nomenclature_label || '-', l.quantity, pdfAmount(l.unit_price / 100), pdfAmount(l.amount / 100)]),
        totals: [
          ['Total', pdfAmount((invoice.total_amount || 0) / 100)],
          ...(invoice.insurance_contribution || invoice.patient_contribution ? [
            ['Part mutuelle', pdfAmount((invoice.insurance_contribution || 0) / 100)],
            ['Part patient', pdfAmount((invoice.patient_contribution || 0) / 100)],
          ] : []),
          ['Déjà payé', pdfAmount(getCollected(invoice) / 100)],
          ['Reste dû', pdfAmount(balance / 100)],
        ],
      });
    } catch (error) {
      console.error(error);
      toast.error("Le PDF n'a pas pu être généré");
    }
  };

  const isLocked = ['CANCELLED', 'CREDIT_NOTE', 'PAID'].includes(invoice.status);
  const isElectronic = ['EFACT', 'EATTEST'].includes(invoice.type);
  const canRequeue = canSend && (isInsuranceError(invoice) || (isElectronic && ['NOT_SENT', 'ERROR_CORRECTED'].includes(invoice.status)));
  const canResend = canSend && isElectronic && invoice.status === 'SENT';
  const newTotal = lines.reduce((sum, line) => sum + (line.amount || 0), 0);

  return (
    <div className="space-y-4">
      {isInsuranceError(invoice) && (
        <section aria-label="Raison du refus" className="space-y-2 rounded-xl border border-red-200 bg-card px-4 py-3">
          <p className="font-semibold text-red-700">{invoice.status === 'PARTIAL' ? 'Refusée en partie par la mutuelle' : 'Refusée par la mutuelle'}</p>
          <RefusalExplanation code={invoice.oa_error_code} message={invoice.oa_response} patientId={invoice.patient_id} withSource />
        </section>
      )}

      <div className="rounded-xl bg-blue-50 p-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div><p className="text-sm text-muted-foreground">Total</p><p className="tabular text-3xl font-semibold leading-tight">{formatCents(invoice.total_amount)}</p></div>
          <div className="text-right">
            <p className="text-sm text-muted-foreground">{balance > 0 ? 'Reste dû' : 'Déjà payé'}</p>
            <p className={cn('tabular text-xl font-semibold', balance > 0 ? 'text-orange-800' : 'text-green-800')}>{formatCents(balance > 0 ? balance : getCollected(invoice))}</p>
          </div>
        </div>
        <Shares insurance={invoice.insurance_contribution || 0} patient={invoice.patient_contribution || 0} />
      </div>

      <dl className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-3 px-1">
        <Fact label="Date">{formatDateSafe(invoice.invoice_date, 'd MMMM yyyy', { locale: dateLocale })}</Fact>
        <Fact label="Patient" isWritten>{patientName}</Fact>
        <Fact label="Mutuelle" isWritten>{invoice.oa_name}</Fact>
        <Fact label="Type">{invoiceTypeLabel(invoice.type)}</Fact>
        <Fact label="Paiement">{PAYMENT_LABELS[invoice.payment_method] || invoice.payment_method}</Fact>
        <Fact label="Au nom de" isWritten>{author.doctor}</Fact>
        <Fact label="Visite faite par" isWritten>{invoice.stagiaire_nom && `Dr ${invoice.stagiaire_nom}`}</Fact>
        <Fact label="Créée par" isWritten>{author.creator}</Fact>
      </dl>

      <section className="rounded-xl border p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Prestations</h3>
          {canEdit && !isLocked && !isEditing && <Button size="sm" variant="outline" disabled={isLoading || isError} onClick={() => setIsEditing(true)}><Pencil /> Modifier</Button>}
        </div>
        {isLoading ? <div className="flex justify-center p-4"><Loader2 className="animate-spin" aria-label="Chargement" /></div> : (
          <>
            {isError && <p className="py-3 text-orange-900">Impossible de charger le détail de la facture</p>}
            {!isError && lines.length === 0 && <p className="py-3 text-muted-foreground">Aucune ligne détaillée pour cette facture</p>}
            <ul className={cn(isEditing ? 'mt-3 space-y-2' : 'mt-1 divide-y')}>
              {lines.map((line, index) => (isEditing
                ? <LineEditor key={line.id || index} line={line} onChange={(field, value) => change(index, field, value)} onRemove={() => setLines(lines.filter((_, i) => i !== index))} />
                : <Line key={line.id || index} line={line} />))}
            </ul>
          </>
        )}
        {isEditing && (
          <div className="mt-3 space-y-3">
            {isAdding ? (
              <div className="rounded-xl bg-blue-50 p-3">
                <div className="mb-2 flex items-center justify-between gap-3"><p className="font-semibold">Rechercher un code nomenclature</p><Button variant="ghost" size="icon" aria-label="Fermer la recherche" onClick={() => setIsAdding(false)}><X /></Button></div>
                <NomenSearch onSelect={addCode} selectedCodes={lines} />
              </div>
            ) : <Button variant="outline" size="sm" onClick={() => setIsAdding(true)}><Plus /> Ajouter un code</Button>}
            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <p className="tabular mr-auto text-lg font-semibold">{formatCents(newTotal)}</p>
              <Button variant="outline" onClick={stopEditing}>Annuler</Button>
              <Button onClick={handleSave} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Enregistrer</Button>
            </div>
            {newTotal !== invoice.total_amount && <p className="flex items-center gap-2 text-sm text-orange-800"><AlertCircle className="h-4 w-4 shrink-0" /> Le total a changé.</p>}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {canRequeue && (
          <Button onClick={() => requeue.mutate()} disabled={requeue.isPending}>
            {requeue.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />} {invoice.status === 'NOT_SENT' ? "Mettre en file d'envoi" : 'Remettre en attente'}
          </Button>
        )}
        {canResend && <Button variant="outline" onClick={askToResend} disabled={resend.isPending}><Send /> Renvoyer</Button>}
        <Button variant="outline" onClick={handleDownload} disabled={isLoading || isEditing}><Download /> Télécharger PDF</Button>
        {canEdit && <EAttestCancelButton invoice={invoice} onCancelled={onChanged} />}
        {canCancelOwn && <Button variant="outline" className="text-red-700" disabled={cancelOwn.isPending} onClick={askToCancel}>Annuler l&apos;attestation</Button>}
      </div>
    </div>
  );
}
