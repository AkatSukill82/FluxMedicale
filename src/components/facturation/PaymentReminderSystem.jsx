import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Send, Settings, Clock, CheckCircle, AlertTriangle } from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import { toast } from 'sonner';
import { escapeHtml } from '@/lib/sanitizeHtml';
import {
  formatCents,
  formatDateSafe,
  getBalance,
  getDueDate,
  getInvoiceLabel,
  getPatientName,
  isOverdue,
  isUnpaid,
  useBillingAccess,
} from './invoiceUtils';

const reminderTypeLabels = {
  FIRST_REMINDER: 'Première relance',
  SECOND_REMINDER: 'Deuxième relance',
  FINAL_NOTICE: 'Mise en demeure'
};

/** Ordre d'escalade des relances. */
const REMINDER_TYPES = Object.keys(reminderTypeLabels);

const REMINDER_STATUS_LABELS = { SENT: 'Envoyée', SCHEDULED: 'À envoyer', CANCELLED: 'Annulée' };

const defaultTemplates = {
    FIRST_REMINDER: {
      subject: 'Rappel - Facture en attente {{invoice_number}}',
      body: `<p>Bonjour {{patient_name}},</p>
<p>Nous vous rappelons que votre facture n°{{invoice_number}} d'un montant de {{amount_due}} reste impayée.</p>
<p>Date d'échéance dépassée de {{days_overdue}} jours.</p>
<p>Merci de régulariser votre situation dans les plus brefs délais.</p>
<p>Cordialement,</p>`
    },
    SECOND_REMINDER: {
      subject: 'Deuxième rappel - Facture {{invoice_number}}',
      body: `<p>Bonjour {{patient_name}},</p>
<p>Malgré notre premier rappel, votre facture n°{{invoice_number}} reste impayée.</p>
<p>Montant dû: {{amount_due}}</p>
<p>Nous vous prions de bien vouloir régulariser cette situation sous 7 jours.</p>
<p>Cordialement,</p>`
    },
    FINAL_NOTICE: {
      subject: 'Mise en demeure - Facture {{invoice_number}}',
      body: `<p>Bonjour {{patient_name}},</p>
<p>Malgré nos relances, votre facture n°{{invoice_number}} demeure impayée.</p>
<p>Sans règlement sous 5 jours ouvrables, nous serons contraints d'engager des poursuites.</p>
<p>Montant dû: {{amount_due}}</p>
<p>Cordialement,</p>`
    }
};

const DEFAULT_DELAY_DAYS = 7;

const emptyTemplate = () => ({
  name: '',
  reminder_type: 'FIRST_REMINDER',
  subject: defaultTemplates.FIRST_REMINDER.subject,
  body_html: defaultTemplates.FIRST_REMINDER.body,
  days_after_due: DEFAULT_DELAY_DAYS
});

/**
 * ReminderTemplate est partagé avec les rappels de rendez-vous et n'a pas de
 * type « relance de paiement ». Le niveau est donc porté par un préfixe du nom :
 * « [Première relance] Mon modèle », avec le type « custom ».
 */
const templatePrefix = (reminderType) => `[${reminderTypeLabels[reminderType]}] `;

const toPaymentTemplate = (record) => {
  const reminder_type = REMINDER_TYPES.find(type => record.nom?.startsWith(templatePrefix(type)));
  if (!reminder_type) return null;
  return {
    id: record.id,
    reminder_type,
    name: record.nom.slice(templatePrefix(reminder_type).length),
    subject: record.sujet_email || defaultTemplates[reminder_type].subject,
    body_html: record.contenu_email || defaultTemplates[reminder_type].body,
    days_after_due: record.delai_defaut_jours ?? DEFAULT_DELAY_DAYS,
    is_active: record.actif !== false
  };
};

const getDaysOverdue = (invoice) => {
  const due = getDueDate(invoice);
  return due ? Math.max(0, differenceInDays(new Date(), due)) : 0;
};

const fillTemplate = (text, values, transform = (v) => v) =>
  Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{{${key}}}`, () => transform(String(value))),
    text
  );

export default function PaymentReminderSystem() {
  const queryClient = useQueryClient();
  const { user } = useBillingAccess();
  const canManageTemplates = user?.role === 'admin'; // droit d'écriture sur ReminderTemplate
  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [templateData, setTemplateData] = useState(emptyTemplate);

  const { data: customTemplates = [] } = useQuery({
    queryKey: ['reminderTemplates', 'payment'],
    queryFn: async () => (await base44.entities.ReminderTemplate.list()).map(toPaymentTemplate).filter(Boolean)
  });

  /** Modèle du cabinet s'il existe pour ce niveau, sinon texte par défaut. */
  const getTemplate = (reminderType) =>
    customTemplates.find(tpl => tpl.reminder_type === reminderType && tpl.is_active)
    || {
      id: '',
      reminder_type: reminderType,
      name: 'Modèle par défaut',
      subject: defaultTemplates[reminderType].subject,
      body_html: defaultTemplates[reminderType].body,
      days_after_due: DEFAULT_DELAY_DAYS,
      is_active: true
    };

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

  const createTemplateMutation = useMutation({
    mutationFn: (data) => base44.entities.ReminderTemplate.create({
      nom: `${templatePrefix(data.reminder_type)}${data.name.trim()}`,
      type: 'custom',
      canal: 'email',
      sujet_email: data.subject,
      contenu_email: data.body_html,
      delai_defaut_jours: Number(data.days_after_due) || 0,
      actif: true
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reminderTemplates'] });
      toast.success('Modèle créé');
      setShowTemplateDialog(false);
      setTemplateData(emptyTemplate());
    },
    onError: (error) => toast.error('Le modèle n\'a pas pu être créé', { description: error.message })
  });

  const sendReminderMutation = useMutation({
    mutationFn: async ({ invoiceId, reminderType }) => {
      const currentUser = await base44.auth.me();

      // État actuel : la facture a pu être payée depuis l'affichage de la liste.
      const [invoice] = await base44.entities.Invoice.filter({ id: invoiceId });
      if (!invoice || !isUnpaid(invoice)) throw new Error('Cette facture n\'est plus à payer.');

      const [patient] = await base44.entities.Patient.filter({ id: invoice.patient_id });
      const patientEmail = patient?.telecom?.find(contact => contact.system === 'email')?.value;
      if (!patientEmail) throw new Error('Ce patient n\'a pas d\'adresse e-mail dans son dossier.');

      const template = getTemplate(reminderType);
      const daysOverdue = getDaysOverdue(invoice);
      const values = {
        patient_name: getPatientName(patient, invoice.patient_name || 'Patient'),
        invoice_number: getInvoiceLabel(invoice),
        amount_due: formatCents(getBalance(invoice)),
        due_date: formatDateSafe(getDueDate(invoice)),
        days_overdue: daysOverdue,
        payment_link: ''
      };
      const subject = fillTemplate(template.subject, values);
      const body = fillTemplate(template.body_html, values, escapeHtml);

      await base44.integrations.Core.SendEmail({ to: patientEmail, subject, body });

      // L'e-mail est parti : un échec d'enregistrement ne doit pas inciter à le renvoyer.
      const record = {
        invoice_id: invoice.id,
        patient_id: invoice.patient_id,
        reminder_type: reminderType,
        scheduled_date: format(new Date(), 'yyyy-MM-dd'),
        sent_date: new Date().toISOString(),
        status: 'SENT',
        template_id: template.id,
        email_subject: subject,
        email_body: body,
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
    onError: (error) => toast.error('La relance n\'a pas été envoyée', { description: error.message }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['paymentReminders'] });
      queryClient.invalidateQueries({ queryKey: ['overdueInvoices'] });
    }
  });

  const handleSend = (invoiceId, reminderType, label) => {
    if (window.confirm(`Envoyer la « ${reminderTypeLabels[reminderType]} » au patient pour la facture ${label} ?`)) {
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
        const template = getTemplate(reminderType);
        const daysOverdue = getDaysOverdue(invoice);
        if (daysOverdue < template.days_after_due) continue;
        // Une relance récente laisse au patient le délai prévu avant la suivante.
        if (invoice.last_reminder_date
          && differenceInDays(new Date(), new Date(invoice.last_reminder_date)) < template.days_after_due) continue;
        if (reminders.some(r =>
          r.invoice_id === invoice.id && r.reminder_type === reminderType && r.status === 'SCHEDULED')) continue;

        await base44.entities.PaymentReminder.create({
          invoice_id: invoice.id,
          patient_id: invoice.patient_id,
          reminder_type: reminderType,
          scheduled_date: format(new Date(), 'yyyy-MM-dd'),
          status: 'SCHEDULED',
          template_id: template.id,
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
    onError: (error) => toast.error('Les relances n\'ont pas toutes été préparées', { description: error.message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['paymentReminders'] })
  });

  const invoicesById = new Map(overdueInvoices.map(inv => [inv.id, inv]));

  return (
    <div className="space-y-6">
      <Tabs defaultValue="reminders">
        <TabsList>
          <TabsTrigger value="reminders">Relances en cours</TabsTrigger>
          <TabsTrigger value="overdue">Factures impayées ({overdueInvoices.length})</TabsTrigger>
          <TabsTrigger value="templates">Modèles d'emails</TabsTrigger>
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
                <div className="flex items-start justify-between gap-3">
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
                        ? `Envoyée le ${formatDateSafe(reminder.sent_date, 'dd MMM yyyy HH:mm', { locale: fr })}`
                        : `Préparée le ${formatDateSafe(reminder.scheduled_date, 'dd MMM yyyy', { locale: fr })}`
                      }
                    </p>
                  </div>
                  {reminder.status === 'SENT' && (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  )}
                  {reminder.status === 'SCHEDULED' && invoicesById.has(reminder.invoice_id) && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={sendReminderMutation.isPending}
                      onClick={() => handleSend(
                        reminder.invoice_id,
                        reminder.reminder_type,
                        getInvoiceLabel(invoicesById.get(reminder.invoice_id))
                      )}
                    >
                      <Send className="w-4 h-4 mr-2" />
                      Envoyer
                    </Button>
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
                  <div className="flex items-start justify-between gap-3">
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
                        Échéance: {formatDateSafe(getDueDate(invoice), 'dd MMM yyyy', { locale: fr })}
                      </p>
                    </div>
                    {nextType ? (
                      <Button
                        size="sm"
                        disabled={sendReminderMutation.isPending || loadingReminders}
                        onClick={() => handleSend(invoice.id, nextType, getInvoiceLabel(invoice))}
                      >
                        <Send className="w-4 h-4 mr-2" />
                        Envoyer : {reminderTypeLabels[nextType].toLowerCase()}
                      </Button>
                    ) : (
                      <Badge variant="secondary">Toutes les relances sont parties</Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Modèles d'emails de relance</h3>
            {canManageTemplates && (
              <Button onClick={() => setShowTemplateDialog(true)}>
                <Settings className="w-4 h-4 mr-2" />
                Nouveau modèle
              </Button>
            )}
          </div>

          {[
            ...customTemplates,
            ...REMINDER_TYPES.map(getTemplate).filter(tpl => !tpl.id)
          ].map(template => (
            <Card key={template.id || template.reminder_type}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                      <h4 className="font-semibold">{template.name}</h4>
                      <Badge>{reminderTypeLabels[template.reminder_type]}</Badge>
                      {template.is_active && <Badge variant="outline">Actif</Badge>}
                    </div>
                    <p className="text-sm text-slate-600 mb-2">
                      Envoi après {template.days_after_due} jours de retard
                    </p>
                    <p className="text-sm text-slate-600">
                      <strong>Objet:</strong> {template.subject}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>

      <Dialog open={showTemplateDialog} onOpenChange={setShowTemplateDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Créer un modèle de relance</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Nom du modèle</Label>
                <Input
                  value={templateData.name}
                  onChange={(e) => setTemplateData({...templateData, name: e.target.value})}
                  placeholder="Ex: Première relance standard"
                />
              </div>
              
              <div>
                <Label>Type de relance</Label>
                <select
                  className="w-full h-10 px-3 border rounded"
                  value={templateData.reminder_type}
                  onChange={(e) => {
                    const type = e.target.value;
                    setTemplateData({
                      ...templateData,
                      reminder_type: type,
                      subject: defaultTemplates[type].subject,
                      body_html: defaultTemplates[type].body
                    });
                  }}
                >
                  <option value="FIRST_REMINDER">Première relance</option>
                  <option value="SECOND_REMINDER">Deuxième relance</option>
                  <option value="FINAL_NOTICE">Mise en demeure</option>
                </select>
              </div>
            </div>

            <div>
              <Label>Jours après échéance</Label>
              <Input
                type="number"
                min="0"
                value={templateData.days_after_due}
                onChange={(e) => setTemplateData({...templateData, days_after_due: e.target.value})}
              />
            </div>

            <div>
              <Label>Objet de l'email</Label>
              <Input
                value={templateData.subject}
                onChange={(e) => setTemplateData({...templateData, subject: e.target.value})}
              />
            </div>

            <div>
              <Label>Corps de l'email (HTML)</Label>
              <Textarea
                value={templateData.body_html}
                onChange={(e) => setTemplateData({...templateData, body_html: e.target.value})}
                rows={10}
              />
              <p className="text-xs text-slate-500 mt-1">
                {"Variables disponibles: {{patient_name}}, {{invoice_number}}, {{amount_due}}, {{due_date}}, {{days_overdue}}"}
              </p>
            </div>

            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setShowTemplateDialog(false)}>
                Annuler
              </Button>
              <Button
                onClick={() => createTemplateMutation.mutate(templateData)}
                disabled={
                  createTemplateMutation.isPending || !templateData.name.trim()
                  || !templateData.subject || !templateData.body_html
                }
              >
                Créer le modèle
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}