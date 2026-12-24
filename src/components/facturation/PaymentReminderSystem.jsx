import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Send, Clock, CheckCircle, AlertTriangle } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { emailPatient } from '@/lib/patientEmail';
import { detailLines, languageOf } from '@/lib/patientEmailText';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { useEmailRefusals } from '../communication/useEmailRefusals';
import {
  formatCents,
  formatDateSafe,
  getBalance,
  getDueDate,
  getInvoiceLabel,
  isOverdue,
  isUnpaid,
} from './invoiceUtils';

const reminderTypeLabels = {
  FIRST_REMINDER: 'Première relance',
  SECOND_REMINDER: 'Deuxième relance',
  FINAL_NOTICE: 'Dernière relance'
};

/** Ordre d'escalade des relances. */
const REMINDER_TYPES = Object.keys(reminderTypeLabels);

const REMINDER_STATUS_LABELS = { SENT: 'Envoyée', SCHEDULED: 'À envoyer', CANCELLED: 'Annulée' };

/** Délai laissé au patient après l'échéance, puis entre deux relances. */
const DELAY_DAYS = 7;

const getDaysOverdue = (invoice) => {
  const due = getDueDate(invoice);
  return due ? Math.max(0, differenceInDays(new Date(), due)) : 0;
};

export default function PaymentReminderSystem() {
  const queryClient = useQueryClient();
  const { config } = useCabinetFeatures();
  const refusalFor = useEmailRefusals();

  const { data: reminders = [], isLoading: loadingReminders } = useQuery({
    queryKey: ['paymentReminders'],
    queryFn: () => base44.entities.PaymentReminder.list('-scheduled_date', 1000)
  });

  const { data: overdueInvoices = [], isLoading: loadingOverdue } = useQuery({
    queryKey: ['overdueInvoices'],
    queryFn: async () => {
      const allInvoices = await base44.entities.Invoice.list('-invoice_date', 1000);
      return allInvoices.filter(inv => isOverdue(inv));
    }
  });

  /** Prochain niveau à envoyer, ou null si les trois relances sont parties. */
  const getNextType = (invoiceId) => {
    const sent = new Set(
      reminders.filter(r => r.invoice_id === invoiceId && r.status === 'SENT').map(r => r.reminder_type)
    );
    return REMINDER_TYPES.find(type => !sent.has(type)) || null;
  };

  const sendReminderMutation = useMutation({
    mutationFn: async ({ invoiceId, reminderType }) => {
      const currentUser = await base44.auth.me();

      // État actuel : la facture a pu être payée depuis l'affichage de la liste.
      const [invoice] = await base44.entities.Invoice.filter({ id: invoiceId });
      if (!invoice || !isUnpaid(invoice)) throw new Error('Cette facture n\'est plus à payer.');

      const [patient] = await base44.entities.Patient.filter({ id: invoice.patient_id });
      if (!patient) throw new Error('La fiche du patient n\'est pas accessible.');

      const daysOverdue = getDaysOverdue(invoice);
      // Ni prestation ni code : le motif de la consultation ne sort pas du cabinet.
      const details = {
        invoice: getInvoiceLabel(invoice),
        amount: formatCents(getBalance(invoice)),
        due: formatDateSafe(getDueDate(invoice))
      };
      await emailPatient({
        patient,
        kind: 'paiement',
        details,
        cabinet: config?.cabinet_name,
        phone: config?.contact?.phone || currentUser.telephone_cabinet
      });

      // L'e-mail est parti : un échec d'enregistrement ne doit pas inciter à le renvoyer.
      const record = {
        invoice_id: invoice.id,
        patient_id: invoice.patient_id,
        reminder_type: reminderType,
        scheduled_date: format(new Date(), 'yyyy-MM-dd'),
        sent_date: new Date().toISOString(),
        status: 'SENT',
        email_subject: 'Rappel de paiement',
        email_body: detailLines(details, languageOf(patient)).join('\n'),
        days_overdue: daysOverdue,
        amount_due: getBalance(invoice)
      };
      try {
        const scheduled = reminders.find(r =>
          r.invoice_id === invoice.id && r.reminder_type === reminderType && r.status === 'SCHEDULED');
        if (scheduled) {
          await base44.entities.PaymentReminder.update(scheduled.id, record);
        } else {
          await base44.entities.PaymentReminder.create({ ...record, created_by: currentUser.email });
        }
        await base44.entities.Invoice.update(invoice.id, {
          reminder_count: (invoice.reminder_count || 0) + 1,
          last_reminder_date: format(new Date(), 'yyyy-MM-dd')
        });
        return { recorded: true };
      } catch (error) {
        console.error('Relance envoyée mais non enregistrée:', error);
        return { recorded: false };
      }
    },
    onSuccess: ({ recorded }) => {
      if (recorded) toast.success('Relance envoyée par e-mail');
      else toast.warning('E-mail envoyé, mais la relance n\'a pas pu être enregistrée. Ne la renvoyez pas.');
    },
    onError: (error) => toast.error('La relance n\'a pas été envoyée', { description: plainError(error) }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['paymentReminders'] });
      queryClient.invalidateQueries({ queryKey: ['overdueInvoices'] });
    }
  });

  const handleSend = async (invoiceId, reminderType, label) => {
    if (await ask({
      title: `Envoyer la « ${reminderTypeLabels[reminderType]} » ?`,
      text: `Le patient reçoit un e-mail pour la facture ${label}.`,
      confirm: 'Envoyer',
    })) {
      sendReminderMutation.mutate({ invoiceId, reminderType });
    }
  };

  // Prépare les relances dues ; aucun service ne les envoie automatiquement.
  const scheduleMutation = useMutation({
    mutationFn: async () => {
      const currentUser = await base44.auth.me();
      let scheduled = 0;
      for (const invoice of overdueInvoices) {
        const reminderType = getNextType(invoice.id);
        if (!reminderType) continue;
        const daysOverdue = getDaysOverdue(invoice);
        if (daysOverdue < DELAY_DAYS) continue;
        // Une relance récente laisse au patient le délai prévu avant la suivante.
        if (invoice.last_reminder_date
          && differenceInDays(new Date(), new Date(invoice.last_reminder_date)) < DELAY_DAYS) continue;
        if (reminders.some(r =>
          r.invoice_id === invoice.id && r.reminder_type === reminderType && r.status === 'SCHEDULED')) continue;

        await base44.entities.PaymentReminder.create({
          invoice_id: invoice.id,
          patient_id: invoice.patient_id,
          reminder_type: reminderType,
          scheduled_date: format(new Date(), 'yyyy-MM-dd'),
          status: 'SCHEDULED',
          days_overdue: daysOverdue,
          amount_due: getBalance(invoice),
          created_by: currentUser.email
        });
        scheduled++;
      }
      return scheduled;
    },
    onSuccess: (scheduled) => {
      if (scheduled > 0) toast.success(`${scheduled} relance(s) préparée(s), à envoyer depuis cette liste`);
      else toast.info('Aucune nouvelle relance à préparer');
    },
    onError: (error) => toast.error('Les relances n\'ont pas toutes été préparées', { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['paymentReminders'] })
  });

  const invoicesById = new Map(overdueInvoices.map(inv => [inv.id, inv]));

  /** Bouton d'envoi, désactivé avec la raison quand l'e-mail ne peut pas partir. */
  const sendButton = (invoice, reminderType, label) => {
    const refusal = refusalFor(invoice.patient_id);
    return (
      <div className="basis-full space-y-2">
        <Button
          disabled={Boolean(refusal) || sendReminderMutation.isPending || loadingReminders}
          onClick={() => handleSend(invoice.id, reminderType, getInvoiceLabel(invoice))}
        >
          <Send />
          {label}
        </Button>
        {refusal && <p className="text-sm text-amber-800">{refusal}</p>}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <p className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
        L'e-mail donne le numéro de facture, le montant et l'échéance, sans la prestation. Ce n'est pas une mise en
        demeure : elle s'envoie par lettre.
      </p>
      <Tabs defaultValue="reminders">
        <TabsList>
          <TabsTrigger value="reminders">Relances en cours</TabsTrigger>
          <TabsTrigger value="overdue">Factures impayées ({overdueInvoices.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="reminders" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Historique des relances</h3>
            <Button
              onClick={() => scheduleMutation.mutate()}
              disabled={scheduleMutation.isPending || loadingReminders || loadingOverdue}
              title="Ajoute à la liste les relances dues. L'envoi reste manuel."
            >
              <Clock className="w-4 h-4 mr-2" />
              Préparer les relances dues
            </Button>
          </div>

          {!loadingReminders && reminders.length === 0 && (
            <p className="text-center text-slate-500 py-8">Aucune relance pour le moment</p>
          )}

          {reminders.map(reminder => (
            <Card key={reminder.id}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <Badge>{reminderTypeLabels[reminder.reminder_type]}</Badge>
                      <Badge variant={reminder.status === 'SENT' ? 'default' : 'outline'}>
                        {REMINDER_STATUS_LABELS[reminder.status] || reminder.status}
                      </Badge>
                    </div>
                    <p className="text-sm text-slate-600">
                      Facture: {getInvoiceLabel(invoicesById.get(reminder.invoice_id) || { id: reminder.invoice_id })}
                      {' '}• Montant: {formatCents(reminder.amount_due)}
                    </p>
                    <p className="text-sm text-slate-600">
                      {reminder.sent_date 
                        ? `Envoyée le ${formatDateSafe(reminder.sent_date, 'dd MMM yyyy HH:mm', { locale: dateLocale })}`
                        : `Préparée le ${formatDateSafe(reminder.scheduled_date, 'dd MMM yyyy', { locale: dateLocale })}`
                      }
                    </p>
                  </div>
                  {reminder.status === 'SENT' && (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  )}
                  {reminder.status === 'SCHEDULED' && invoicesById.has(reminder.invoice_id) && (
                    sendButton(invoicesById.get(reminder.invoice_id), reminder.reminder_type, "Envoyer l'e-mail")
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="overdue" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold">Factures en retard</h3>
          </div>
          
          {!loadingOverdue && overdueInvoices.length === 0 && (
            <p className="text-center text-slate-500 py-8">Aucune facture en retard</p>
          )}

          {overdueInvoices.map(invoice => {
            const daysOverdue = getDaysOverdue(invoice);
            const remindersSent = reminders.filter(r => r.invoice_id === invoice.id && r.status === 'SENT').length;
            const nextType = getNextType(invoice.id);

            return (
              <Card key={invoice.id}>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                        <AlertTriangle className="w-5 h-5 text-orange-600" />
                        <span className="font-semibold">Facture {getInvoiceLabel(invoice)}</span>
                        <Badge variant="destructive">{daysOverdue} jours de retard</Badge>
                        {remindersSent > 0 && (
                          <Badge variant="outline">{remindersSent} relance(s) envoyée(s)</Badge>
                        )}
                      </div>
                      <p className="text-sm text-slate-600">
                        {invoice.patient_name && `${invoice.patient_name} • `}
                        Reste dû: {formatCents(getBalance(invoice))} •
                        Échéance: {formatDateSafe(getDueDate(invoice), 'dd MMM yyyy', { locale: dateLocale })}
                      </p>
                    </div>
                    {nextType ? (
                      sendButton(invoice, nextType, `Envoyer : ${reminderTypeLabels[nextType].toLowerCase()}`)
                    ) : (
                      <Badge variant="secondary">Toutes les relances sont parties</Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>
      </Tabs>
    </div>
  );
}