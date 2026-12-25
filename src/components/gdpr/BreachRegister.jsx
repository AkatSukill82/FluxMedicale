import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordAudit } from '@/lib/auditLog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ExternalLink, Loader2, Pencil, Plus, ShieldAlert } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { fetchAll } from './fetchAll';

const APD_URL = 'https://www.autoriteprotectiondonnees.be';
const DELAY_MS = 72 * 3_600_000;

const RISKS = {
  A_EVALUER: 'À évaluer',
  FAIBLE: 'Peu probable',
  RISQUE: 'Risque pour les personnes',
  ELEVE: 'Risque élevé',
};

const DATES = ['discovered_at', 'occurred_at', 'apd_notified_at', 'people_informed_at'];

const showTime = (value) => format(new Date(value), 'dd/MM/yyyy HH:mm');
const toInput = (value) => (value ? format(new Date(value), "yyyy-MM-dd'T'HH:mm") : '');

/**
 * Ce qui manque avant de clôturer, ou null. Il faut une notification ou un motif (RGPD, art. 33) et,
 * si le risque est élevé, que les personnes soient prévenues, sauf motif écrit (art. 34).
 */
const missingToClose = (breach) => {
  if (!breach.apd_notified_at && !breach.apd_reason_not_notified?.trim()) return 'la date de notification à l\'Autorité ou le motif de non-notification';
  if (breach.risk === 'ELEVE' && !breach.people_informed_at && !breach.people_reason_not_informed?.trim()) return 'la date à laquelle les personnes ont été prévenues, ou pourquoi elles ne le sont pas';
  if (!breach.risk || breach.risk === 'A_EVALUER') return 'le risque pour les personnes';
  return null;
};

const duration = (ms) => {
  const hours = Math.floor(Math.abs(ms) / 3_600_000);
  const minutes = Math.floor((Math.abs(ms) % 3_600_000) / 60_000);
  return hours ? `${hours} h ${String(minutes).padStart(2, '0')}` : `${minutes} min`;
};

/** Où en est l'incident par rapport au délai de 72 heures. */
const deadlineText = (breach, now) => {
  const limit = new Date(breach.discovered_at).getTime() + DELAY_MS;
  if (breach.apd_notified_at) {
    const late = new Date(breach.apd_notified_at).getTime() - limit;
    return late > 0
      ? { text: `Notifié ${duration(late)} après le délai de 72 h`, tone: 'warning' }
      : { text: 'Notifié dans les 72 h', tone: 'ok' };
  }
  if (breach.apd_reason_not_notified) return { text: 'Non notifié, motif écrit', tone: 'ok' };
  const left = limit - now;
  return left > 0
    ? { text: `Il reste ${duration(left)} pour notifier`, tone: 'warning' }
    : { text: `Délai de 72 h dépassé de ${duration(left)}`, tone: 'late' };
};

const TONES = {
  ok: 'bg-green-100 text-green-800',
  warning: 'bg-amber-100 text-amber-800',
  late: 'bg-red-100 text-red-800',
};

const toForm = (breach) => ({
  title: breach?.title || '',
  description: breach?.description || '',
  data_categories: (breach?.data_categories || []).join('\n'),
  people_affected: breach?.people_affected ?? '',
  risk: breach?.risk || 'A_EVALUER',
  measures: breach?.measures || '',
  apd_reason_not_notified: breach?.apd_reason_not_notified || '',
  people_reason_not_informed: breach?.people_reason_not_informed || '',
  ...Object.fromEntries(DATES.map((key) => [key, toInput(breach?.[key])])),
  ...(!breach && { discovered_at: toInput(new Date()) }),
});

function BreachDialog({ breach, onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => toForm(breach));
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const now = toInput(new Date());

  const futureDate = DATES.some((key) => form[key] && form[key] > now);
  const reopens = breach?.status === 'CLOTUREE' && missingToClose(form);
  const valid = form.title.trim() && form.description.trim() && form.discovered_at && !futureDate && !reopens;

  const save = useMutation({
    mutationFn: async () => {
      const dates = Object.fromEntries(DATES
        // Une date vidée doit s'effacer ; une date jamais remplie ne s'envoie pas.
        .filter((key) => form[key] || breach?.[key])
        .map((key) => [key, form[key] ? new Date(form[key]).toISOString() : null]));
      const people = Number.parseInt(form.people_affected, 10);
      const record = {
        title: form.title.trim(),
        description: form.description.trim(),
        data_categories: form.data_categories.split('\n').map((line) => line.trim()).filter(Boolean),
        risk: form.risk,
        measures: form.measures.trim(),
        apd_reason_not_notified: form.apd_reason_not_notified.trim(),
        people_reason_not_informed: form.people_reason_not_informed.trim(),
        ...dates,
        ...(people >= 0 && { people_affected: people }),
      };
      const saved = breach
        ? await base44.entities.DataBreach.update(breach.id, record)
        : await base44.entities.DataBreach.create({ ...record, status: 'OUVERTE' });
      await recordAudit({
        action: breach ? 'INCIDENT_MODIFIE' : 'INCIDENT_DECLARE',
        target_entity: 'DataBreach',
        target_id: breach?.id || saved.id,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dataBreaches'] });
      toast.success('Incident enregistré');
      onClose();
    },
    onError: (error) => {
      console.error('Incident :', error);
      toast.error("L'incident n'a pas été enregistré");
    },
  });

  const dateField = (key, label) => (
    <div className="space-y-2">
      <Label htmlFor={`breach-${key}`}>{label}</Label>
      <Input
        id={`breach-${key}`}
        type="datetime-local"
        max={now}
        value={form[key]}
        onChange={(e) => set(key)(e.target.value)}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{breach ? "Compléter l'incident" : 'Déclarer un incident'}</DialogTitle>
          <DialogDescription>
            Dossier perdu, envoyé à la mauvaise personne, compte piraté, appareil volé. N'écrivez aucun nom de patient.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="breach-title">Intitulé</Label>
            <Input id="breach-title" value={form.title} onChange={(e) => set('title')(e.target.value)} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('discovered_at', 'Découvert le (départ des 72 h)')}
            {dateField('occurred_at', 'Survenu le, si connu')}
          </div>
          <div className="space-y-2">
            <Label htmlFor="breach-description">Ce qui s'est passé</Label>
            <Textarea id="breach-description" rows={4} value={form.description} onChange={(e) => set('description')(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="breach-data">Données touchées, une catégorie par ligne</Label>
            <Textarea id="breach-data" rows={3} value={form.data_categories} onChange={(e) => set('data_categories')(e.target.value)} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="breach-people">Nombre de personnes, à peu près</Label>
              <Input
                id="breach-people"
                type="number"
                min="0"
                inputMode="numeric"
                value={form.people_affected}
                onChange={(e) => set('people_affected')(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="breach-risk">Risque pour les personnes</Label>
              <Select value={form.risk} onValueChange={set('risk')}>
                <SelectTrigger id="breach-risk"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(RISKS).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="breach-measures">Mesures prises</Label>
            <Textarea id="breach-measures" rows={3} value={form.measures} onChange={(e) => set('measures')(e.target.value)} />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {dateField('apd_notified_at', "Notifié à l'Autorité le")}
            {dateField('people_informed_at', 'Personnes informées le')}
          </div>
          <div className="space-y-2">
            <Label htmlFor="breach-reason">Si l'Autorité n'est pas prévenue, pourquoi ?</Label>
            <Textarea
              id="breach-reason"
              rows={2}
              value={form.apd_reason_not_notified}
              onChange={(e) => set('apd_reason_not_notified')(e.target.value)}
            />
          </div>
          {form.risk === 'ELEVE' && !form.people_informed_at && (
            <div className="space-y-2 rounded-2xl bg-amber-50 p-4 text-amber-900">
              <p className="text-sm">Si le risque est élevé, les personnes concernées doivent aussi être informées (RGPD, art. 34).</p>
              <Label htmlFor="breach-people-reason">Si elles ne le sont pas, pourquoi ?</Label>
              <Textarea
                id="breach-people-reason"
                rows={2}
                value={form.people_reason_not_informed}
                onChange={(e) => set('people_reason_not_informed')(e.target.value)}
              />
            </div>
          )}
          {futureDate && <p role="alert" className="text-sm text-red-700">Une date ne peut pas être dans le futur.</p>}
          {reopens && (
            <p role="alert" className="text-sm text-red-700">
              Cet incident est clôturé. Il manque {reopens}.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
          <Button onClick={() => save.mutate()} disabled={!valid || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />}
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Registre des violations de données (RGPD, art. 33 et 34), tenu par l'administrateur. */
export default function BreachRegister() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // { breach } ; breach absent pour une déclaration
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dataBreaches'],
    queryFn: () => fetchAll('DataBreach', {}, '-discovered_at'),
  });
  const breaches = data?.records || [];

  const close = useMutation({
    mutationFn: async (breach) => {
      if (missingToClose(breach)) throw new Error('Notification ou motif manquant');
      await base44.entities.DataBreach.update(breach.id, { status: 'CLOTUREE' });
      await recordAudit({ action: 'INCIDENT_CLOTURE', target_entity: 'DataBreach', target_id: breach.id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dataBreaches'] });
      toast.success('Incident clôturé');
    },
    onError: (error) => {
      console.error("Clôture de l'incident :", error);
      toast.error("L'incident n'a pas été clôturé");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <ShieldAlert className="h-6 w-6 text-blue-600" />
          Incidents touchant des données
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">
          Un incident se notifie à l'Autorité de protection des données dans les 72 heures qui suivent sa découverte,
          sauf s'il ne présente probablement aucun risque pour les personnes (RGPD, art. 33). FluxMed n'envoie rien :
          la notification se fait sur le site de l'Autorité.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setEditing({})}><Plus /> Déclarer un incident</Button>
          <Button variant="outline" asChild>
            <a href={APD_URL} target="_blank" rel="noopener noreferrer"><ExternalLink /> Site de l'Autorité</a>
          </Button>
        </div>

        {isLoading && <p className="text-sm">Chargement</p>}
        {isError && (
          <div role="alert" className="text-sm text-red-700">
            Les incidents n'ont pas pu être chargés.
            <Button variant="outline" className="ml-3" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}
        {data && !data.complete && <p role="alert" className="text-sm text-red-700">La liste est incomplète.</p>}
        {data && !breaches.length && <p className="text-sm">Aucun incident enregistré.</p>}

        <ul className="space-y-3">
          {breaches.map((breach) => {
            const deadline = deadlineText(breach, now);
            const open = breach.status !== 'CLOTUREE';
            return (
              <li key={breach.id} className="space-y-3 rounded-2xl bg-muted p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 break-words font-semibold">{breach.title}</p>
                  <span className={cn('rounded-full px-3 py-1 text-sm font-semibold', TONES[deadline.tone])}>{deadline.text}</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Découvert le {showTime(breach.discovered_at)}. Limite de notification :{' '}
                  {showTime(new Date(breach.discovered_at).getTime() + DELAY_MS)}. Risque : {RISKS[breach.risk] || RISKS.A_EVALUER}.
                  {' '}{open ? 'Incident ouvert.' : 'Incident clôturé.'}
                </p>
                <p className="whitespace-pre-wrap break-words text-sm">{breach.description}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="outline" onClick={() => setEditing({ breach })}><Pencil /> Compléter</Button>
                  {open && (
                    <Button variant="outline" onClick={() => close.mutate(breach)} disabled={Boolean(missingToClose(breach)) || close.isPending}>
                      Clôturer
                    </Button>
                  )}
                  {open && missingToClose(breach) && (
                    <p className="text-sm text-muted-foreground">Pour clôturer, il manque {missingToClose(breach)}.</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {editing && <BreachDialog breach={editing.breach} onClose={() => setEditing(null)} />}
      </CardContent>
    </Card>
  );
}
