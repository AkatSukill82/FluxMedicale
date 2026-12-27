import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isSimulated } from '@/lib/integrationStatus';
import { plainError } from '@/lib/plainError';
import { isMember } from '@/lib/practice';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { usePractice } from '../cabinet/usePractice';
import { useI18n } from '../i18n/i18nContext';
import AskDoctors from '../secretariat/AskDoctors';
import { callSecretariat, isSecretariat } from '../secretariat/secretariat';
import { TaskList } from '../TaskList';
import ErrorInvoicesPanel from './ErrorInvoicesPanel';
import InvoiceDetailsModal from './InvoiceDetailsModal';
import { canBeSent, formatCents, formatDateSafe, invalidateBilling, invoiceTypeLabel, sendingState, useBillingAccess, warnUnverified } from './invoiceUtils';
import SendDialog from './SendDialog';

/** Nombre d'attestations que le serveur accepte à la fois. */
const MAX_SENT = 200;
const FIRST = 50;
const VIEWS = [['waiting', 'Pas envoyé'], ['sent', 'Envoyé'], ['refused', 'Refusé']];
const EMPTY = { waiting: 'Tout est envoyé.', sent: "Rien n'est encore envoyé.", refused: 'Aucun refus.' };
const newestFirst = (field) => (a, b) => String(b[field] || b.invoice_date || '').localeCompare(String(a[field] || a.invoice_date || ''));

function Row({ invoice, details, note, isChecked, onCheck, onOpen }) {
  const name = invoice.patient_name || 'Patient';
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      {onCheck && <Checkbox checked={isChecked} onCheckedChange={(on) => onCheck(on === true)} aria-label={`Envoyer l'attestation de ${name} du ${formatDateSafe(invoice.invoice_date)}`} className="h-5 w-5" />}
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded-lg text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="block break-words font-medium">{name}</span>
        <span className="tabular block break-words text-sm text-muted-foreground">{details.filter(Boolean).join(', ')}</span>
        {note && <span role="alert" className="block text-sm text-red-700">{note}</span>}
      </button>
      <span className="tabular shrink-0 font-semibold">{formatCents(invoice.total_amount)}</span>
    </li>
  );
}

function Rows({ title, help, list, children }) {
  const [showsAll, setShowsAll] = useState(false);
  if (!list.length) return null;
  return (
    <section className="space-y-2">
      {title && <h2 className="font-semibold">{title} <span className="tabular font-normal text-muted-foreground">{list.length}</span></h2>}
      {help && <p className="max-w-[75ch] text-sm text-muted-foreground">{help}</p>}
      <ul className="divide-y rounded-2xl border bg-card">{(showsAll ? list : list.slice(0, FIRST)).map(children)}</ul>
      {!showsAll && list.length > FIRST && <Button variant="outline" size="sm" onClick={() => setShowsAll(true)}>Voir les {list.length} attestations</Button>}
    </section>
  );
}

/**
 * Envois à MyCareNet, au même endroit pour le médecin et le secrétariat : ce qui n'est pas parti, ce qui est parti (quand,
 * et par qui) et ce que la mutuelle a refusé. Le serveur vérifie les prix et classe chaque attestation au nom de son médecin.
 */
export default function SendingCenter({ invoices, patients, isLoading }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { canSend, user } = useBillingAccess();
  const { members } = usePractice();
  const isOffice = isSecretariat(user);
  const [view, setView] = useState('waiting');
  const [doctor, setDoctor] = useState('all');
  const [search, setSearch] = useState('');
  /** Ce que la personne a coché ou décoché ; le reste suit la règle : ce qui attend l'envoi est coché. */
  const [choices, setChoices] = useState({});
  /** Pourquoi une attestation est restée, par identifiant. */
  const [reasons, setReasons] = useState({});
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [opened, setOpened] = useState(null);
  const { data: batches = [] } = useQuery({ queryKey: ['invoice_batches'], queryFn: () => base44.entities.InvoiceBatch.list('-created_date', 200), enabled: !!user && !isOffice });

  const all = useMemo(() => invoices.map((invoice) => ({
    invoice, state: sendingState(invoice),
    doctorName: invoice.medecin_nom || members.find(({ id, email }) => (invoice.medecin_id ? id === invoice.medecin_id : email === (invoice.provider_id || invoice.created_by)))?.full_name || '',
  })).filter(({ state }) => state), [invoices, members]);
  const doctorNames = [...new Set(all.map(({ doctorName }) => doctorName))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));
  const words = search.trim().toLowerCase();
  const shown = all.filter(({ invoice, doctorName }) => (doctor === 'all' || doctorName === doctor) && (!words || (invoice.patient_name || '').toLowerCase().includes(words)));
  const of = (...states) => shown.filter(({ state }) => states.includes(state)).map(({ invoice, doctorName }) => ({ ...invoice, doctorName }));
  const [waiting, paper, sent, refused] = [of('waiting').sort(newestFirst('invoice_date')), of('paper').sort(newestFirst('invoice_date')), of('sent').sort(newestFirst('sent_at')), of('refused')];
  const counts = { waiting: waiting.length + paper.length, sent: sent.length, refused: refused.length };
  const isChosen = (invoice) => canBeSent(invoice) && (choices[invoice.id] ?? invoice.status !== 'NOT_SENT');
  const chosen = [...waiting, ...paper].filter(isChosen);

  /** Le serveur garde celles qu'il refuse, avec la raison. */
  const send = async (lots) => {
    setIsSending(true);
    const parts = lots.flatMap(({ invoices: list, batchNumber }) => Array.from({ length: Math.ceil(list.length / MAX_SENT) }, (_, i) => ({
      invoice_ids: list.slice(i * MAX_SENT, (i + 1) * MAX_SENT).map(({ id }) => id),
      ...(!isOffice && { batch_number: i ? `${batchNumber}-${i + 1}` : batchNumber }),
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
    const count = answers.reduce((sum, answer) => sum + answer.sent, 0);
    const kept = answers.flatMap((answer) => answer.refused);
    const unverified = [...new Set(answers.flatMap((answer) => answer.unverified))];
    setReasons(Object.fromEntries(kept.map(({ id, reason }) => [id, reason])));
    setChoices({});
    if (count > 0) toast.success(isSimulated('myCareNet') ? `${count} attestation(s) notée(s) comme transmises` : `${count} attestation(s) envoyée(s)`);
    if (kept.length > 0) toast.error(`${kept.length} attestation(s) à corriger avant l'envoi`, { description: 'La raison est écrite dans la liste. Le médecin les corrige dans Facturation.', duration: 12000 });
    if (count > 0 && unverified.length > 0) warnUnverified(unverified);
    if (failure) toast.error("Les attestations n'ont pas pu être mises à jour", { description: plainError(failure) });
    if (!count && !kept.length && !failure) toast.info('Ces attestations ont déjà été traitées.');
    invalidateBilling(queryClient);
    setIsConfirming(false);
    setIsSending(false);
  };

  if (isLoading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" aria-label="Chargement" /></div>;

  const numberOf = (id) => batches.find((batch) => batch.id === id)?.batch_number;
  const facts = (invoice) => [formatDateSafe(invoice.invoice_date), invoice.oa_name || 'mutuelle inconnue', doctorNames.length > 1 && invoice.doctorName && `Dr ${invoice.doctorName}`, invoiceTypeLabel(invoice.type), invoice.encode_par && `créée par ${invoice.encode_par}`];
  const row = (invoice) => (
    <Row
      key={invoice.id} invoice={invoice} details={facts(invoice)} note={reasons[invoice.id]} onOpen={() => setOpened(invoice)} isChecked={isChosen(invoice)}
      onCheck={canSend && canBeSent(invoice) ? (on) => setChoices({ ...choices, [invoice.id]: on }) : undefined}
    />
  );

  return (
    <div className="space-y-5">
      {isSimulated('myCareNet') && (
        <p className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">
          <strong className="font-semibold">Simulé : rien ne part encore vers les mutuelles.</strong> Envoyez avec votre outil relié à MyCareNet, puis notez-le ici.
          {isOffice && ' Quand MyCareNet sera relié, l\'envoi utilisera le certificat de chaque médecin, sans vous le donner.'}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="État de l'envoi" className="flex max-w-full flex-wrap gap-2">
          {VIEWS.map(([key, label]) => (
            <button
              key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={cn('inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-secondary px-4 text-sm font-medium transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', view === key && 'bg-primary text-primary-foreground hover:bg-primary')}
            >
              {label} <span className="tabular">{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto sm:flex-1 sm:justify-end">
          {doctorNames.length > 1 && (
            <div className="w-full sm:w-56">
              <Select value={doctor} onValueChange={setDoctor}>
                <SelectTrigger aria-label="Médecin"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Tous les médecins</SelectItem>{doctorNames.map((name) => <SelectItem key={name} value={name}>Dr {name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom du patient" aria-label="Chercher un patient" className="rounded-full border-0 bg-secondary pl-10" />
          </div>
        </div>
      </div>

      {view === 'waiting' && canSend && chosen.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-3xl bg-blue-50 px-5 py-4">
          <p className="tabular"><strong className="text-xl">{chosen.length} {chosen.length > 1 ? 'attestations choisies' : 'attestation choisie'}</strong><span className="ml-3 text-muted-foreground">{formatCents(chosen.reduce((sum, invoice) => sum + (invoice.total_amount || 0), 0))}</span></p>
          <Button onClick={() => setIsConfirming(true)} disabled={isSending}><Send /> {isSimulated('myCareNet') ? t('billing.sendAll') : 'Tout envoyer'}</Button>
        </div>
      )}

      {counts[view] === 0 ? (words || doctor !== 'all' ? <p className="text-muted-foreground">Aucune attestation ici avec ce choix.</p> : <TaskList empty={EMPTY[view]} />) : (
        <>
          {view === 'waiting' && (
            <>
              <Rows title="À envoyer" list={waiting}>{row}</Rows>
              <Rows title="Pas mises à l'envoi" help="Le patient a souvent reçu l'attestation papier : ne l'envoyez pas une deuxième fois. Cochez celles qui doivent partir." list={paper}>{row}</Rows>
            </>
          )}
          {view === 'sent' && (
            <Rows list={sent}>
              {(invoice) => (
                <Row
                  key={invoice.id} invoice={invoice} onOpen={() => setOpened(invoice)}
                  details={[
                    invoice.sent_at ? `${isSimulated('myCareNet') ? 'Notée envoyée' : 'Envoyée'} le ${formatDateSafe(invoice.sent_at, 'dd/MM/yyyy à HH:mm')}${invoice.envoye_par ? ` par ${invoice.envoye_par}` : ''}` : "Date d'envoi inconnue",
                    invoice.status === 'ACCEPTED' && 'acceptée par la mutuelle', ...facts(invoice).slice(1), numberOf(invoice.batch_id),
                  ]}
                />
              )}
            </Rows>
          )}
          {view === 'refused' && <ErrorInvoicesPanel invoices={refused} patients={patients} />}
        </>
      )}
      {isOffice && <p className="text-sm text-muted-foreground">Vous voyez les 90 derniers jours, et tout ce qui attend encore.</p>}
      {!isOffice && isMember(user) && (
        <p className="text-sm text-muted-foreground">Une personne du secrétariat peut tout envoyer pour vous. <Link to={createPageUrl('ProfilMedecin?onglet=cabinet')} className="whitespace-nowrap underline underline-offset-2">Choisir qui</Link></p>
      )}
      {isOffice && <AskDoctors user={user} />}

      {isConfirming && <SendDialog invoices={chosen} canNumber={!isOffice} isSending={isSending} onConfirm={send} onClose={() => setIsConfirming(false)} />}
      {opened && <InvoiceDetailsModal isOpen invoice={opened} patient={patients.find(({ id }) => id === opened.patient_id)} onClose={() => setOpened(null)} />}
    </div>
  );
}
