import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronRight, Copy, Ellipsis, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { dateLocale } from '@/i18n/dateLocale';
import { plainError } from '@/lib/plainError';
import { usePractice } from '../cabinet/usePractice';
import { describeReading } from './agendaLinkText';
import { callAgendaLinks, useAgendaLinks } from './useAgendaLinks';

/** Où chaque outil range son lien .ics. */
const WHERE = [
  ['Google Agenda', 'Sur un ordinateur : Paramètres, choisissez l\'agenda, « Intégrer l\'agenda », puis « Adresse secrète au format iCal ».'],
  ['Outlook', 'Sur le web : Paramètres, Calendrier, Calendriers partagés, « Publier un calendrier ». Choisissez « titres et emplacements », pas « tous les détails », puis le lien ICS.'],
  ['Apple', 'Dans Calendrier, il faut rendre le calendrier public pour avoir un lien. Ne le faites pas s\'il contient des noms de patients.'],
  ['Un autre', 'Cherchez « exporter », « s\'abonner » ou « iCal » dans ses réglages.'],
];

function LinkRow({ title, doctor, text, isBroken, action, onAction, disabled }) {
  return (
    <li className="flex items-center gap-2 rounded-2xl border py-1.5 pl-4 pr-1.5">
      <div className="min-w-0 flex-1 py-1">
        <p className="font-medium [overflow-wrap:anywhere]"><span translate="no">{title}</span>{doctor && <span className="font-normal text-muted-foreground" translate="no">, {doctor}</span>}</p>
        <p className={isBroken ? 'text-sm text-red-800' : 'tabular text-sm text-muted-foreground'} role={isBroken ? 'alert' : undefined}>{text}</p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Autres actions pour ${title}`} disabled={disabled}><Ellipsis /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem onSelect={onAction}>{action}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/**
 * Relie l'agenda d'un médecin à Google, Outlook, Apple ou un autre, dans les deux sens.
 *
 * @param {string} [doctorEmail]  médecin déjà choisi dans l'agenda
 */
export default function AgendaLinksDialog({ doctorEmail }) {
  const queryClient = useQueryClient();
  const { user, shared, members } = usePractice();
  const links = useAgendaLinks();
  const doctors = (shared ? members : [user]).filter((person) => ['admin', 'editor'].includes(person?.role));
  const [chosenId, setChosenId] = useState('');
  const [address, setAddress] = useState('');
  const [feed, setFeed] = useState(null); // { id, adresse } : montrée une seule fois

  const doctor = doctors.find(({ id }) => id === chosenId) || doctors.find(({ email }) => email === doctorEmail)
    || doctors.find(({ id }) => id === user?.id) || (doctors.length === 1 ? doctors[0] : null);
  const shown = links.filter((link) => !doctor || link.medecin_id === doctor.id);
  const [incoming, outgoing] = ['entrant', 'sortant'].map((sens) => shown.filter((link) => link.sens === sens));

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['agendaLinks'] });
    queryClient.invalidateQueries({ queryKey: ['agendaData'] });
  };
  const add = useMutation({
    mutationFn: () => callAgendaLinks({ action: 'add', adresse: address, medecin_id: doctor.id }),
    onSuccess: ({ nom }) => { setAddress(''); toast.success(`« ${nom} » est relié`); },
    onError: (error) => toast.error("L'agenda n'est pas relié", { description: plainError(error) }),
    onSettled: refresh,
  });
  const end = useMutation({
    mutationFn: ({ action, id }) => callAgendaLinks({ action, id }),
    onSuccess: (_, { id, done }) => { if (feed?.id === id) setFeed(null); toast.success(done); },
    onError: (error) => toast.error("Le lien n'a pas changé", { description: plainError(error) }),
    onSettled: refresh,
  });
  const createFeed = useMutation({
    mutationFn: () => callAgendaLinks({ action: 'create_feed', medecin_id: doctor.id }),
    onSuccess: setFeed,
    onError: (error) => toast.error("Le lien n'est pas créé", { description: plainError(error) }),
    onSettled: refresh,
  });

  const remove = async ({ id, nom }) => {
    if (await ask({
      title: `Retirer « ${nom} » ?`,
      text: 'Ses rendez-vous à venir disparaissent de FluxMed, sauf ceux reliés à un dossier. Rien ne change dans l\'autre agenda.',
      confirm: 'Retirer', danger: true,
    })) end.mutate({ action: 'remove', id, done: 'Agenda retiré' });
  };
  const cut = async ({ id }) => {
    if (await ask({
      title: 'Couper ce lien ?',
      text: 'L\'autre agenda ne recevra plus rien. Il peut montrer encore un moment les heures déjà lues.',
      confirm: 'Couper', danger: true,
    })) end.mutate({ action: 'cut_feed', id, done: 'Lien coupé' });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(feed.adresse);
      toast.success('Lien copié');
    } catch {
      toast.error('Le lien n\'est pas copié', { description: 'Touchez-le, puis copiez-le vous-même.' });
    }
  };

  return (
    <div className="space-y-6">
      {doctors.length > 1 && (
        <div className="flex items-center gap-3">
          <Label htmlFor="agenda-medecin" className="shrink-0">Agenda de</Label>
          <Select value={doctor?.id || ''} onValueChange={(id) => { setChosenId(id); setFeed(null); }}>
            <SelectTrigger id="agenda-medecin" className="min-w-0 flex-1"><SelectValue placeholder="Choisir un médecin" /></SelectTrigger>
            <SelectContent>{doctors.map(({ id, full_name, email }) => <SelectItem key={id} value={id}>{full_name || email}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}

      <section aria-labelledby="agenda-entrant" className="space-y-3">
        <h3 id="agenda-entrant" className="text-lg font-semibold">Voir un autre agenda dans FluxMed</h3>
        {incoming.length > 0 && (
          <ul className="space-y-2">
            {incoming.map((link) => (
              <LinkRow
                key={link.id} title={link.nom} doctor={!doctor && link.medecin} {...describeReading(link)}
                action="Retirer" onAction={() => remove(link)} disabled={end.isPending}
              />
            ))}
          </ul>
        )}
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); add.mutate(); }}>
          <Input
            aria-label="Lien de l'autre agenda" placeholder="Collez son lien ici" autoComplete="off" spellCheck={false} className="min-w-0 flex-1"
            value={address} onChange={(event) => setAddress(event.target.value)}
          />
          <Button type="submit" disabled={!doctor || !address.trim() || add.isPending}>{add.isPending && <Loader2 className="animate-spin" />} Relier</Button>
        </form>
        <p className="text-sm text-muted-foreground">
          FluxMed lit le titre, le début et la fin. Tout le cabinet voit le titre : n&apos;y écrivez pas le motif, et ne reliez pas un agenda privé.
          Des noms de patients dans Google ou Outlook ? Il faut un compte professionnel, avec un contrat de protection des données.
        </p>
        <details className="group text-sm">
          <summary className="flex min-h-11 -ml-1 cursor-pointer list-none items-center gap-1 font-medium">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" /> Où trouver ce lien ?
          </summary>
          <dl className="space-y-2">
            {WHERE.map(([name, path]) => <div key={name}><dt className="font-medium">{name}</dt><dd className="text-muted-foreground">{path}</dd></div>)}
          </dl>
          <p className="mt-3 font-medium">Ce lien ouvre l&apos;agenda sans mot de passe : ne l&apos;envoyez à personne.</p>
        </details>
      </section>

      <section aria-labelledby="agenda-sortant" className="space-y-3 border-t pt-5">
        <h3 id="agenda-sortant" className="text-lg font-semibold">Voir FluxMed dans un autre agenda</h3>
        <p className="text-sm text-muted-foreground">
          L&apos;autre agenda montre les heures prises, jamais un nom ni un motif. Google ne les relit que quelques fois par jour : regardez FluxMed avant de donner une heure.
        </p>
        {outgoing.length > 0 && (
          <ul className="space-y-2">
            {outgoing.map((link) => (
              <LinkRow
                key={link.id} title={`Lien du ${format(new Date(link.cree_le), 'd MMMM', { locale: dateLocale })}`} doctor={!doctor && link.medecin}
                text={`Créé par ${link.cree_par}`} action="Couper" onAction={() => cut(link)} disabled={end.isPending}
              />
            ))}
          </ul>
        )}
        {feed ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input readOnly aria-label="Lien à coller dans l'autre agenda" value={feed.adresse} onFocus={(event) => event.target.select()} className="min-w-0 flex-1" />
              <Button onClick={copy}><Copy /> Copier</Button>
            </div>
            <p className="text-sm">
              Copiez-le maintenant : il ne s&apos;affiche qu&apos;une fois. Dans l&apos;autre agenda, choisissez « S&apos;abonner » ou « À partir de l&apos;URL », puis collez-le. Ne l&apos;envoyez à personne d&apos;autre.
            </p>
          </div>
        ) : (
          <Button variant="outline" onClick={() => createFeed.mutate()} disabled={!doctor || createFeed.isPending}>
            {createFeed.isPending && <Loader2 className="animate-spin" />} {outgoing.length ? 'Créer un autre lien' : 'Créer le lien'}
          </Button>
        )}
      </section>
    </div>
  );
}
