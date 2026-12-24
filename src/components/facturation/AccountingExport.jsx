import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { usePractice } from '@/components/cabinet/usePractice';
import { fetchAll } from '@/components/gdpr/fetchAll';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { recordAudit, recordPatientsExport } from '@/lib/auditLog';
import { formatCents } from '@/lib/money';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { writeXlsx } from '@/lib/xlsx';
import { accountingPatients, accountingSheets, buildAccounting, doctorFinder, periodDays, PERIODS } from './accountingFile';
import { downloadFile } from './exportUtils';
import { getPatientName } from './invoiceRules';
import { LOCALE } from '@/i18n/language';

const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const EVERYONE = 'tous';
const CHOICES = [[false, 'Sans les noms'], [true, 'Avec les noms']];

const readDay = (day) => format(parseISO(day), 'd MMMM yyyy', { locale: dateLocale });
const isPeriod = ({ start, end }) => start >= '2000-01-01' && end <= '2100-01-01' && start <= end;

/** Tout, ou rien : un fichier incomplet donnerait de faux totaux. */
const readEverything = async (entity) => {
  const { records, complete } = await fetchAll(entity, {});
  if (!complete) throw new Error("Tout n'a pas pu être lu.");
  return records;
};

/** « Pour le comptable » : une période, avec ou sans les noms, et un fichier Excel. */
export default function AccountingExport({ onClose }) {
  const queryClient = useQueryClient();
  const { user, nameOf } = usePractice();
  const [preset, setPreset] = useState(PERIODS[0].id);
  const [dates, setDates] = useState(() => periodDays(PERIODS[0].id));
  const [choice, setChoice] = useState(null);
  const [withNames, setWithNames] = useState(false);

  // Lu à chaque ouverture : les chiffres montrés sont ceux du fichier.
  const { data, isError, refetch } = useQuery({
    queryKey: ['payments-export', user?.email],
    enabled: !!user,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const [invoices, payments, thirdParty, users] = await Promise.all([
        readEverything('Invoice'), readEverything('Payment'), readEverything('TiersPayantFacture'),
        user.role === 'admin' ? base44.entities.User.list().catch(() => []) : [],
      ]);
      const people = [user, ...users.filter(({ id }) => id !== user.id)];
      const doctorOf = doctorFinder(people);
      return { invoices, payments, thirdParty, people, doctorOf, addresses: [...new Set(invoices.map(doctorOf))].filter(Boolean) };
    },
  });

  const identity = (email) => {
    const person = data?.people.find((someone) => someone.email?.toLowerCase() === email);
    return { email, name: person?.full_name || nameOf(email) || email, inami: person?.numero_inami, iban: person?.iban };
  };
  const doctors = (data?.addresses || []).map(identity).sort((a, b) => a.name.localeCompare(b.name));
  const own = user?.email?.toLowerCase();
  const selected = choice || (data?.addresses.includes(own) ? own : EVERYONE);
  const doctor = doctors.length > 1 && selected !== EVERYONE ? selected : null;

  const period = preset === 'custom' ? dates : periodDays(preset);
  const isValid = isPeriod(period);
  const { start, end } = period;
  const accounting = useMemo(
    () => (data && isValid ? buildAccounting({ ...data, period: { start, end }, doctor }) : null),
    [data, isValid, start, end, doctor],
  );

  const creation = useMutation({
    mutationFn: async () => {
      const { totals } = accounting;
      const names = withNames ? new Map((await fetchAll('Patient', {})).records.map((patient) => [patient.id, getPatientName(patient)])) : null;
      const included = doctor ? [doctor] : accounting.doctors;
      const bytes = writeXlsx({
        title: 'Pour le comptable',
        sheets: accountingSheets(accounting, { names, doctors: (included.length ? included : [own]).map(identity) }),
      });
      const logged = await recordAudit({
        action: 'EXPORT_COMPTABLE',
        target_entity: 'Invoice',
        details: JSON.stringify({ format: 'EXCEL', du: start, au: end, factures: totals.count, noms: withNames }),
      });
      // Un fichier avec les noms se voit aussi dans l'historique de chaque dossier.
      const patients = names ? accountingPatients(accounting).filter((id) => names.has(id)) : [];
      const traced = !patients.length || await recordPatientsExport(patients, { action: 'EXPORT_COMPTABLE_NOMS', details: `Fichier du comptable, du ${start} au ${end}` });
      if (!logged || !traced) throw new Error("Le journal n'a pas répondu. Aucun fichier n'a été créé.");

      downloadFile([bytes], `comptable_${start}_${end}_${withNames ? 'avec' : 'sans'}-noms.xlsx`, EXCEL);
      // Le fichier est déjà là : l'historique ne doit pas faire croire le contraire.
      await base44.entities.AccountingExportLog.create({
        export_type: 'EXCEL', period_start: start, period_end: end, invoice_count: totals.count,
        total_amount: totals.billed + totals.cancelled, status: 'completed', exported_by: user.email,
      }).catch((error) => console.warn("Historique de l'export non enregistré :", error));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['export-history'] });
      toast.success('Fichier Excel créé', { description: 'Il est dans vos téléchargements.' });
      onClose();
    },
    onError: (error) => toast.error("Le fichier n'a pas été créé", { description: plainError(error) }),
  });

  const changePreset = (id) => {
    // « Autres dates » part de la période affichée.
    if (id === 'custom') setDates({ start, end });
    setPreset(id);
  };

  const figures = accounting && [
    ['Factures', accounting.totals.count.toLocaleString(LOCALE)],
    ['Facturé', formatCents(accounting.totals.billed)],
    ['Reçu', formatCents(accounting.totals.received)],
    ['Reste à recevoir', formatCents(accounting.totals.due)],
  ];
  const { toCheck = 0 } = accounting?.totals || {};
  const aside = accounting?.thirdParty.length || 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !creation.isPending) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Pour le comptable</DialogTitle>
          <DialogDescription>Un fichier Excel, prêt à lui envoyer.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className={cn(doctors.length <= 1 && 'sm:col-span-2')}>
            <Label htmlFor="accounting-period" className="mb-2 block">Période</Label>
            <Select value={preset} onValueChange={changePreset}>
              <SelectTrigger id="accounting-period"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PERIODS.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                <SelectItem value="custom">Autres dates</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {doctors.length > 1 && (
            <div>
              <Label htmlFor="accounting-doctor" className="mb-2 block">Médecin</Label>
              <Select value={selected} onValueChange={setChoice}>
                <SelectTrigger id="accounting-doctor"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {doctors.map(({ email, name }) => <SelectItem key={email} value={email}>{name}</SelectItem>)}
                  <SelectItem value={EVERYONE}>Tous les médecins</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-4 sm:col-span-2">
              {[['start', 'Du'], ['end', 'Au']].map(([key, label]) => (
                <div key={key}>
                  <Label htmlFor={`accounting-${key}`} className="mb-2 block">{label}</Label>
                  <Input id={`accounting-${key}`} type="date" value={dates[key]} onChange={(e) => setDates({ ...dates, [key]: e.target.value })} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <div role="group" aria-label="Noms des patients" className="grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
            {CHOICES.map(([value, label]) => (
              <button
                key={label} type="button" aria-pressed={withNames === value} onClick={() => setWithNames(value)}
                className={cn('min-h-11 rounded-full px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', withNames === value && 'bg-card font-medium')}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Le fichier contient les factures et les paiements, jamais les soins ni le numéro national.{' '}
            {withNames
              ? 'Il montre aussi qui est soigné ici : envoyez-le seulement si votre comptable a besoin des noms.'
              : 'Chaque personne y devient «\u00a0Patient\u00a01\u00a0», «\u00a0Patient\u00a02\u00a0»… Avec le numéro de facture, vous seul pouvez la retrouver.'}
          </p>
        </div>

        {isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
            <p className="flex-1">Les factures n&apos;ont pas pu être lues en entier.</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : !isValid ? (
          <p role="alert" className="rounded-2xl bg-secondary px-4 py-3">La première date doit venir avant la dernière.</p>
        ) : (
          <section aria-label="Ce que contient le fichier" className="rounded-2xl bg-secondary px-4 py-3">
            <h3 className="text-sm text-muted-foreground">Du {readDay(start)} au {readDay(end)}</h3>
            {!accounting ? <Loader2 aria-label="Lecture des factures" className="my-3 animate-spin" /> : accounting.isEmpty ? (
              <p className="mt-1">Rien à envoyer pour cette période.</p>
            ) : (
              <>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[auto_1fr_1fr_1fr]">
                  {figures.map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="tabular whitespace-nowrap text-lg font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {toCheck > 0 && <p className="mt-3 text-sm">{toCheck > 1 ? `${toCheck} paiements sont marqués` : 'Un paiement est marqué'} « À vérifier » dans le fichier.</p>}
                {aside > 0 && <p className="mt-3 text-sm">{aside > 1 ? `${aside} factures « Tiers payant » sont` : 'Une facture « Tiers payant » est'} à part, dans sa propre feuille.</p>}
              </>
            )}
          </section>
        )}

        <Button size="lg" className="w-full" onClick={() => creation.mutate()} disabled={!accounting || accounting.isEmpty || isError || creation.isPending}>
          {creation.isPending ? <Loader2 className="animate-spin" /> : <Download />} Créer le fichier Excel
        </Button>
      </DialogContent>
    </Dialog>
  );
}
