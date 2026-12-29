import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addMonths, format, startOfMonth, subDays } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { ChevronLeft, ChevronRight, Download, Ellipsis, ReceiptText, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import ServiceNotice from '../components/services/ServiceNotice';
import { Task, TaskList, ToolPage } from '../components/TaskList';
import AccountingExport from '../components/facturation/AccountingExport';
import ErrorInvoicesPanel from '../components/facturation/ErrorInvoicesPanel';
import InvoiceCreator from '../components/facturation/InvoiceCreator';
import InvoiceList from '../components/facturation/InvoiceList';
import UnderstandRefusal from '../components/facturation/insurerErrors/UnderstandRefusal';
import PaymentReminderSystem from '../components/facturation/PaymentReminderSystem';
import RecurringInvoiceManager from '../components/facturation/RecurringInvoiceManager';
import RevenueOverview from '../components/facturation/RevenueOverview';
import SendingCenter from '../components/facturation/SendingCenter';
import TarifManager from '../components/facturation/TarifManager';
import ToBill, { useToBill } from '../components/facturation/ToBill';
import {
  formatCents, getBalance, getCollected, getPatientDue, getPatientName, isAwaitingTransmission, isBillable, isInsuranceError,
  isOverdue, sendingState, useBillingAccess,
} from '../components/facturation/invoiceUtils';
import { useI18n } from '../components/i18n/i18nContext';
import ExportComptablePanel from '@/components/accounting/ExportComptablePanel';
import MyCareNetManager from '@/components/mycarenet/MyCareNetManager';
import TiersPayantDashboard from '@/components/tierspayant/TiersPayantDashboard';
import { callSecretariat, isSecretariat } from '@/components/secretariat/secretariat';
import { isSimulated } from '@/lib/integrationStatus';
import { LoadingRows } from '@/components/Loading';
import EmptyState from '@/components/EmptyState';

const LIMIT = 1000;
const RECENT = 25;
const OFFICE_DAYS = 90;
const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;

/** Ce dont un médecin se sert rarement, ou jamais : hors de la vue de tous les jours. `forOffice` : aussi pour le secrétariat. */
const TOOLS = [
  { id: 'revenue', label: "Chiffre d'affaires en détail" },
  { id: 'reminders', label: 'Rappels de paiement', needs: 'canCreate' },
  { id: 'recurring', label: 'Factures répétées', needs: 'canCreate' },
  { id: 'tariffs', label: 'Tarifs', needs: 'canCreate' },
  { id: 'understand', label: 'Comprendre un refus', group: true, forOffice: true },
  { id: 'sending', label: 'Envois MyCareNet', forOffice: true },
  { id: 'thirdparty', label: 'Tiers payant' },
  { id: 'mycarenet', label: 'MyCareNet' },
  { id: 'exports', label: 'Export pour un logiciel comptable', needs: 'canExport', group: true },
];

export default function FacturationPage() {
  const { t } = useI18n();
  const access = useBillingAccess();
  // Le lien de « À régler » ouvre directement les attestations refusées.
  const [searchParams] = useSearchParams();
  const [tool, setTool] = useState(() => (['refused', 'sending'].includes(searchParams.get('vue')) ? searchParams.get('vue') : null));
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [search, setSearch] = useState('');
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['facturation_data'],
    queryFn: async () => {
      const user = await base44.auth.me();
      const [invoices, patients] = await Promise.all([
        isSecretariat(user) ? callSecretariat('invoices').then((answer) => answer.invoices) : base44.entities.Invoice.list('-invoice_date', LIMIT),
        base44.entities.Patient.list('-created_date', 500),
      ]);
      const patientsById = new Map(patients.map((p) => [p.id, p]));
      const enriched = invoices.map((invoice) => {
        const patient = patientsById.get(invoice.patient_id);
        if (!patient) return invoice;
        return {
          ...invoice,
          patient_name: invoice.patient_name || getPatientName(patient),
          oa_name: invoice.oa_name || patient.mutuelle || '',
        };
      });
      return { user, invoices: enriched, patients };
    },
  });
  const isOffice = isSecretariat(access.user);
  const toBill = useToBill(isOffice);
  const invoices = useMemo(() => data?.invoices || [], [data]);
  const patients = data?.patients || [];

  const refused = invoices.filter(isInsuranceError);
  const waiting = invoices.filter(isAwaitingTransmission);
  const sendings = invoices.map(sendingState);
  const inState = (...states) => sendings.filter((state) => states.includes(state)).length;
  const late = invoices.filter((invoice) => isOverdue(invoice) && getPatientDue(invoice) > 0);
  const toReceive = invoices.filter(isBillable).reduce((sum, invoice) => sum + getBalance(invoice), 0);

  const monthKey = format(month, 'yyyy-MM');
  const received = invoices.filter((invoice) => isBillable(invoice) && (invoice.paid_at || invoice.invoice_date || '').startsWith(monthKey))
    .reduce((sum, invoice) => sum + getCollected(invoice), 0);
  // Au-delà de la dernière facture lue, le mois serait compté à moitié. Le serveur ne donne au secrétariat que 90 jours.
  const oldest = isOffice ? format(subDays(new Date(), OFFICE_DAYS), 'yyyy-MM') : invoices.length >= LIMIT ? invoices[invoices.length - 1].invoice_date?.slice(0, 7) : '';
  const isCurrentMonth = monthKey === format(new Date(), 'yyyy-MM');

  const words = search.trim().toLowerCase();
  const visible = useMemo(() => {
    const matches = (invoice) => `${invoice.patient_name || ''} ${invoice.invoice_number || ''}`.toLowerCase().includes(words);
    return invoices
      .filter((invoice) => (words ? matches(invoice) : onlyUnpaid || (invoice.invoice_date || '').startsWith(monthKey)))
      .filter((invoice) => !onlyUnpaid || getPatientDue(invoice) > 0);
  }, [invoices, words, onlyUnpaid, monthKey]);

  if (tool) {
    return (
      <ToolPage
        title={tool === 'refused' ? 'Attestations refusées' : TOOLS.find(({ id }) => id === tool).label}
        backLabel="Retour à la facturation" onBack={() => setTool(null)}
      >
        {tool === 'refused' && <ErrorInvoicesPanel invoices={invoices} patients={patients} isLoading={isLoading} />}
        {tool === 'understand' && <UnderstandRefusal />}
        {tool === 'sending' && <SendingCenter invoices={invoices} patients={patients} isLoading={isLoading} />}
        {tool === 'thirdparty' && <TiersPayantDashboard />}
        {tool === 'mycarenet' && <MyCareNetManager />}
        {tool === 'revenue' && <RevenueOverview />}
        {tool === 'reminders' && <PaymentReminderSystem />}
        {tool === 'recurring' && <RecurringInvoiceManager />}
        {tool === 'tariffs' && <TarifManager />}
        {tool === 'exports' && <ExportComptablePanel />}
      </ToolPage>
    );
  }

  return (
    <Page className="space-y-6">
      <PageHeader title={t('billing.invoicing')}>
        {access.canExport && <Button variant="outline" onClick={() => setIsExporting(true)}><Download /> Pour le comptable</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Autres outils de facturation"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {access.canCreate && !isOffice && <DropdownMenuItem onSelect={() => setIsCreating(true)}>Nouvelle facture libre</DropdownMenuItem>}
            {TOOLS.filter(({ needs, forOffice }) => (isOffice ? forOffice : !needs || access[needs])).map(({ id, label, group }) => (
              <React.Fragment key={id}>
                {group && !isOffice && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setTool(id)}>{label}</DropdownMenuItem>
              </React.Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <ServiceNotice services={['myCareNet', 'connexion']} />

      {isError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
          <p className="flex-1">Les factures n&apos;ont pas pu être chargées.</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : isLoading ? (
        <LoadingRows label="Chargement des factures" className="rounded-3xl border p-3" />
      ) : (
        <>
          <section aria-label="Résumé" className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-3xl bg-secondary px-5 py-4">
              <div className="flex min-h-11 items-center justify-between gap-2">
                {/* Les recettes d'un médecin ne regardent pas son secrétariat : il voit combien, pas pour quelle somme. */}
                <h2 className="text-muted-foreground">{isOffice ? 'Attestations en' : 'Reçu en'} {format(month, 'MMMM yyyy', { locale: dateLocale })}</h2>
                <div className="-mr-2 flex shrink-0">
                  <Button
                    variant="ghost" size="icon" aria-label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}
                    disabled={!!oldest && format(addMonths(month, -1), 'yyyy-MM') <= oldest}
                  ><ChevronLeft /></Button>
                  <Button variant="ghost" size="icon" aria-label="Mois suivant" onClick={() => setMonth(addMonths(month, 1))} disabled={isCurrentMonth}><ChevronRight /></Button>
                </div>
              </div>
              <p className="tabular text-3xl font-semibold">{isOffice ? invoices.filter((invoice) => isBillable(invoice) && invoice.invoice_date?.startsWith(monthKey)).length : formatCents(received)}</p>
            </div>
            <div className="rounded-3xl bg-secondary px-5 py-4">
              <div className="flex min-h-11 items-center justify-between gap-2">
                <h2 className="text-muted-foreground">Pas encore reçu</h2>
                {toReceive > 0 && (
                  <Button variant="outline" size="sm" aria-pressed={onlyUnpaid} onClick={() => { setOnlyUnpaid(!onlyUnpaid); setSearch(''); }}>
                    {onlyUnpaid ? 'Tout voir' : 'Voir qui'}
                  </Button>
                )}
              </div>
              <p className="tabular text-3xl font-semibold">{formatCents(toReceive)}</p>
            </div>
            <div className="rounded-3xl bg-secondary px-5 py-4 sm:col-span-2 xl:col-span-1">
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <h2 className="text-muted-foreground">Envois MyCareNet{isSimulated('myCareNet') && ' (simulé)'}</h2>
                <Button variant="outline" size="sm" onClick={() => setTool('sending')}>Voir les envois</Button>
              </div>
              <dl className="tabular flex flex-wrap items-baseline gap-x-5 gap-y-1">
                {[['Pas envoyé', inState('waiting', 'paper')], ['Envoyé', inState('sent')], ['Refusé', inState('refused')]].map(([label, count]) => (
                  <div key={label} className="flex items-baseline gap-1.5"><dt className="order-2 text-sm text-muted-foreground">{label}</dt><dd className="text-3xl font-semibold">{count}</dd></div>
                ))}
              </dl>
            </div>
          </section>

          {isOffice && <ToBill query={toBill} />}

          {(refused.length + waiting.length + late.length > 0 || !toBill.data?.length) && <section className="space-y-2.5">
            <h2 className="text-lg font-semibold">À faire</h2>
            <TaskList empty="Rien à faire, tout est en ordre.">
              {refused.length > 0 && (
                <Task
                  title={plural(refused.length, 'attestation refusée par la mutuelle', 'attestations refusées par la mutuelle')}
                  detail="La raison et la correction sont expliquées." action="Corriger" onAction={() => setTool('refused')}
                />
              )}
              {waiting.length > 0 && (isSimulated('myCareNet') ? (
                <Task
                  title={plural(waiting.length, 'attestation pas envoyée à la mutuelle', 'attestations pas envoyées aux mutuelles')}
                  detail="MyCareNet n'est pas encore relié : remettez l'attestation papier au patient." action="Voir" onAction={() => setTool('sending')}
                />
              ) : (
                <Task
                  title={plural(waiting.length, 'attestation prête pour la mutuelle', 'attestations prêtes pour les mutuelles')}
                  action="Envoyer" onAction={() => setTool('sending')}
                />
              ))}
              {late.length > 0 && (
                <Task
                  title={plural(late.length, 'paiement en retard', 'paiements en retard')}
                  detail={formatCents(late.reduce((sum, invoice) => sum + getPatientDue(invoice), 0))}
                  action="Voir qui" onAction={() => { setOnlyUnpaid(true); setSearch(''); }}
                />
              )}
            </TaskList>
          </section>}

          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                {words ? 'Attestations trouvées' : onlyUnpaid ? 'Pas encore payées' : `Attestations de ${format(month, 'MMMM', { locale: dateLocale })}`}
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom du patient"
                  aria-label="Chercher une attestation" className="rounded-full border-0 bg-secondary pl-10"
                />
              </div>
            </div>
            {visible.length === 0
              ? <EmptyState icon={ReceiptText} tone={onlyUnpaid && !words ? 'menthe' : 'encre'} title={words ? 'Aucune attestation à ce nom.' : onlyUnpaid ? 'Tous les patients ont payé.' : 'Aucune attestation ce mois-ci.'} className="rounded-3xl bg-secondary/60" />
              : <InvoiceList withPatient invoices={showAll ? visible : visible.slice(0, RECENT)} getPatient={(id) => patients.find((p) => p.id === id)} />}
            {!showAll && visible.length > RECENT && <Button variant="outline" onClick={() => setShowAll(true)}>Voir les {visible.length} attestations</Button>}
          </section>
        </>
      )}

      {isExporting && <AccountingExport onClose={() => setIsExporting(false)} />}
      {isCreating && <InvoiceCreator isOpen onClose={() => setIsCreating(false)} onCreated={() => setIsCreating(false)} />}
    </Page>
  );
}
