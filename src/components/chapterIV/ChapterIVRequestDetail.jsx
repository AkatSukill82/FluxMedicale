import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { differenceInCalendarDays, format } from 'date-fns';
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, FileText, Loader2, MoreHorizontal, Printer, RefreshCw, RotateCcw, Send, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { formatDate, toDate } from '@/components/prescriptions/drugSafety';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { recordPatientAccess } from '@/lib/auditLog';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { fileOf, openPatientFile } from '../documents/fileAddress';
import { LookIcon } from '../patients/record/look';
import { chapterIVPdf, openPrintTab } from './chapterIVPdf';

const STATUS_CONFIG = {
  DRAFT: { label: 'Brouillon', color: 'bg-slate-100 text-slate-700', icon: FileText },
  PENDING: { label: 'En préparation', color: 'bg-yellow-100 text-yellow-800', icon: Clock },
  SUBMITTED: { label: 'Soumise', color: 'bg-blue-100 text-blue-800', icon: RefreshCw },
  APPROVED: { label: 'Approuvée', color: 'bg-green-100 text-green-800', icon: CheckCircle2 },
  REJECTED: { label: 'Refusée', color: 'bg-red-100 text-red-800', icon: XCircle },
  EXPIRED: { label: 'Expirée', color: 'bg-orange-100 text-orange-800', icon: AlertTriangle },
  CANCELLED: { label: 'Annulée', color: 'bg-slate-100 text-slate-600', icon: XCircle },
};
const OPEN = ['DRAFT', 'PENDING', 'SUBMITTED'];
const today = () => format(new Date(), 'yyyy-MM-dd');

const Fact = ({ label, children }) => (children ? (
  <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd translate="no" className="break-words font-medium">{children}</dd></div>
) : null);

/** Ce que la mutuelle a répondu, noté par le cabinet : MyCareNet n'est pas relié. */
function Answer({ kind, onSave, onCancel, isSaving }) {
  const [reference, setReference] = useState('');
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const isApproval = kind === 'APPROVED';
  const isWrong = isApproval && !!end && end < start;
  const isReady = isApproval ? !!start && !!end && !isWrong : !!reason.trim();
  const save = () => onSave(isApproval
    ? { status: 'APPROVED', approval_start_date: start, approval_end_date: end, response_date: new Date().toISOString(), ...(reference.trim() && { mycarenet_reference: reference.trim() }) }
    : kind === 'REJECTED' ? { status: 'REJECTED', rejection_reason: reason.trim(), response_date: new Date().toISOString() } : { reason: reason.trim() });
  return (
    <div className={cn('space-y-4 rounded-xl p-4', isApproval ? 'bg-green-50' : 'bg-red-50')}>
      <h3 className="font-semibold">{isApproval ? 'Accord de la mutuelle' : kind === 'REJECTED' ? 'Refus de la mutuelle' : 'Annuler la demande'}</h3>
      {isApproval ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="ch4-du">Valable du</Label><Input id="ch4-du" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ch4-au">Jusqu&apos;au</Label><Input id="ch4-au" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ch4-ref">Numéro de l&apos;accord</Label><Input id="ch4-ref" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          {isWrong && <p role="alert" className="text-sm text-red-800 sm:col-span-2">La fin est avant le début.</p>}
        </div>
      ) : (
        <div className="space-y-1.5"><Label htmlFor="ch4-motif">Motif</Label><Textarea id="ch4-motif" rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>Retour</Button>
        <Button variant={kind === 'CANCELLED' ? 'destructive' : 'default'} disabled={!isReady || isSaving} onClick={save}>{isSaving && <Loader2 className="animate-spin" />}{kind === 'CANCELLED' ? 'Annuler la demande' : 'Enregistrer'}</Button>
      </div>
    </div>
  );
}

/**
 * @param {string} patientName
 * @param {string} [birthDate]
 * @param {() => void} [onRenew]  ouvre une demande de prolongation
 */
export default function ChapterIVRequestDetail({ isOpen, onClose, request, patientName, birthDate, onRefresh, onRenew }) {
  const queryClient = useQueryClient();
  const { data: doctor } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const [answering, setAnswering] = useState(null);
  const status = STATUS_CONFIG[request.status] || STATUS_CONFIG.PENDING;
  const endDate = toDate(request.approval_end_date);
  const daysLeft = endDate ? differenceInCalendarDays(endDate, new Date()) : null;
  const isWaiting = OPEN.includes(request.status);

  const update = useMutation({
    mutationFn: ({ reason, ...changes }) => base44.entities.ChapterIVRequest.update(request.id, reason === undefined ? changes : {
      status: 'CANCELLED', cancellation_reason: reason, cancelled_at: new Date().toISOString(), cancelled_by: doctor?.email,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: ({ queryKey }) => /chapter|chapitre/i.test(String(queryKey?.[0])) });
      onRefresh?.();
      toast.success('Demande mise à jour');
      onClose();
    },
    onError: (error) => toast.error("La demande n'a pas été modifiée", { description: plainError(error) }),
  });

  const print = async () => {
    const tab = openPrintTab();
    try {
      const doc = await chapterIVPdf({ request, patientName, birthDate, doctor: await withPictures(doctor) });
      if (!tab.show(doc, `chapitre4_${request.paragraph}.pdf`)) toast.info('Fenêtre bloquée par le navigateur : le PDF a été téléchargé.');
      recordPatientAccess({ patientId: request.patient_id, action: 'PRINT', resourceType: 'ChapterIVRequest', resourceId: request.id });
    } catch (error) {
      tab.close();
      toast.error("La demande n'a pas pu être imprimée", { description: plainError(error) });
    }
  };

  const steps = [
    ['Créée le', formatDate(request.created_date, 'dd/MM/yyyy', '')],
    ['Envoyée le', request.submitted_at && formatDate(request.submitted_at, 'dd/MM/yyyy')],
    ['Réponse le', request.response_date && formatDate(request.response_date, 'dd/MM/yyyy')],
    ['Annulée le', request.cancelled_at && formatDate(request.cancelled_at, 'dd/MM/yyyy')],
  ];

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl lg:max-w-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3.5 pr-16 sm:px-6">
          <LookIcon look="chapitre" />
          <div className="min-w-0">
            <SheetTitle translate="no" className="break-words">{request.medication_name || <span translate="yes">Médicament non précisé</span>}</SheetTitle>
            <SheetDescription translate="no" className="break-words">{patientName}</SheetDescription>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={cn('px-3 py-1 text-sm', status.color)}><status.icon className="mr-1.5 h-4 w-4" />{status.label}</Badge>
            {request.status === 'APPROVED' && daysLeft !== null && (
              <Badge className={daysLeft < 0 ? 'bg-red-100 text-red-800' : daysLeft <= 30 ? 'bg-orange-100 text-orange-800' : 'bg-green-100 text-green-800'}>
                {daysLeft < 0 ? 'Accord expiré' : daysLeft === 0 ? "Expire aujourd'hui" : `${daysLeft} jour(s) restant(s)`}
              </Badge>
            )}
          </div>
          {request.status === 'DRAFT' && <p className="text-sm text-muted-foreground">MyCareNet n&apos;est pas relié : imprimez la demande, remettez-la au médecin-conseil, puis notez ici sa réponse.</p>}
          {request.status === 'REJECTED' && request.rejection_reason && <p className="rounded-lg bg-red-50 p-3 text-sm"><span className="block font-medium text-red-800">Motif du refus</span><span translate="no">{request.rejection_reason}</span></p>}

          {answering && <Answer kind={answering} isSaving={update.isPending} onCancel={() => setAnswering(null)} onSave={(changes) => update.mutate(changes)} />}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <Fact label="Paragraphe">{request.paragraph && `§ ${request.paragraph}`}</Fact>
            <Fact label="Code CNK">{request.medication_cnk}</Fact>
            <Fact label="Mutuelle">{request.oa_name}</Fact>
            <Fact label="Numéro de l'accord">{request.mycarenet_reference}</Fact>
            <Fact label="Valable du">{request.approval_start_date && formatDate(request.approval_start_date)}</Fact>
            <Fact label="Jusqu'au">{request.approval_end_date && formatDate(request.approval_end_date)}</Fact>
            {steps.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
          </dl>

          {(request.diagnosis_code || request.diagnosis_description) && (
            <section><h3 className="text-sm font-medium text-muted-foreground">Situation visée</h3><p translate="no" className="mt-1 break-words">{[request.diagnosis_code, request.diagnosis_description].filter(Boolean).join(' ')}</p></section>
          )}
          {request.justification && (
            <section><h3 className="text-sm font-medium text-muted-foreground">Le médecin atteste</h3><p translate="no" className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{request.justification}</p></section>
          )}
          {request.attachments?.length > 0 && (
            <section>
              <h3 className="text-sm font-medium text-muted-foreground">Pièces jointes</h3>
              <ul className="mt-1.5 space-y-1.5">
                {request.attachments.map((file, i) => (
                  <li key={i}>
                    <button
                      type="button" className="flex min-h-11 w-full items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-left text-sm hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => openPatientFile(fileOf(file.url), { patientId: request.patient_id, resourceType: 'ChapterIVRequest', resourceId: request.id })}
                    ><FileText className="h-4 w-4 shrink-0" /><span translate="no" className="min-w-0 flex-1 break-words">{file.name}</span><ExternalLink className="h-4 w-4 shrink-0" /></button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
          {isWaiting && !answering && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres actions" className="mr-auto"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {request.status !== 'SUBMITTED' && <DropdownMenuItem onSelect={() => update.mutate({ status: 'SUBMITTED', submitted_at: new Date().toISOString() })}><Send /> J&apos;ai envoyé la demande</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => setAnswering('CANCELLED')}><XCircle /> Annuler la demande</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="outline" onClick={print}><Printer /> Imprimer</Button>
          {isWaiting && !answering && <><Button variant="outline" onClick={() => setAnswering('REJECTED')}>Refus reçu</Button><Button onClick={() => setAnswering('APPROVED')}><CheckCircle2 /> Accord reçu</Button></>}
          {onRenew && ['APPROVED', 'EXPIRED'].includes(request.status) && daysLeft !== null && daysLeft <= 60 && <Button onClick={onRenew}><RotateCcw /> Prolonger</Button>}
        </footer>
      </SheetContent>
    </Sheet>
  );
}
