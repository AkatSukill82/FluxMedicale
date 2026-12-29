import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Loader2, Plus, Printer, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { plainError } from '@/lib/plainError';
import { printHtml } from '@/lib/printHtml';
import { createPageUrl } from '@/utils';
import { usePractice } from '../cabinet/usePractice';
import { paperName } from '@/lib/names';
import { posterHtml } from './bookingPoster';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const DELAI = { 0: 'Aucun', 60: '1 heure', 120: '2 heures', 240: '4 heures', 1440: '1 jour', 2880: '2 jours' };
const MAX_ACCUEIL = 200;

/** Image du QR code. Elle est fabriquée sur cet appareil : l'adresse ne part chez personne. */
function useQrCode(address) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let isCurrent = true;
    setImage('');
    if (address) {
      import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(address, { width: 720, margin: 1 }))
        .then((data) => { if (isCurrent) setImage(data); })
        .catch((error) => console.error('QR code :', error));
    }
    return () => { isCurrent = false; };
  }, [address]);
  return image;
}

/** Ce qui empêche encore les patients de réserver, et qui peut le régler. */
function Missing({ manque, isServiceOn, isAdmin }) {
  if (isServiceOn && !manque.length) return null;
  return (
    <div role="status" className="space-y-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p className="font-semibold">Les patients ne peuvent pas encore réserver : la page leur dit d&apos;appeler le cabinet.</p>
      {!isServiceOn && (
        <p>
          Le service « Rendez-vous en ligne » est éteint. {isAdmin
            ? <Link to={createPageUrl('Utilisateurs?onglet=services')} className="font-medium underline underline-offset-4">L&apos;allumer</Link>
            : <>Demandez à l&apos;administrateur de l&apos;allumer.</>}
        </p>
      )}
      {manque.length > 0 && (
        <div>
          <p>L&apos;administrateur doit encore remplir dans Base44, sous « Secrets » :</p>
          <ul className="mt-1 space-y-1">
            {manque.map((name) => <li key={name}><code translate="no" className="break-all text-xs">{name}</code>{name === 'PUBLIC_BOOKING_ALLOWED_ORIGINS' && <span className="block">{`Écrivez-y ${window.location.origin}`}</span>}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function Address({ page }) {
  const image = useQrCode(page.adresse);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(page.adresse);
      toast.success('Lien copié');
    } catch {
      toast.error('Le lien n\'est pas copié', { description: 'Touchez-le, puis copiez-le vous-même.' });
    }
  };
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <div className="h-32 w-32 shrink-0 self-center rounded-xl border bg-papier p-1.5">{image && <img src={image} alt="QR code de la page" className="h-full w-full" />}</div>
      <div className="min-w-0 flex-1 space-y-2 sm:self-center">
        <Input readOnly aria-label="Lien de la page" value={page.adresse} onFocus={(event) => event.target.select()} />
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={copy}><Copy /> Copier</Button>
          <Button variant="outline" disabled={!image} onClick={() => printHtml(posterHtml({ ...page, medecin: paperName({ full_name: page.medecin }), address: page.adresse, image }))}><Printer /> Affiche</Button>
        </div>
        <a href={page.adresse} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">Voir la page du patient</a>
      </div>
    </div>
  );
}

/** Les plages d'un jour, l'une sous l'autre. Décocher le jour le ferme. */
function Day({ jour, ranges, max, onChange }) {
  const name = JOURS[jour - 1];
  const set = (index, field) => (event) => onChange(ranges.map((range, i) => (i === index ? { ...range, [field]: event.target.value } : range)));
  return (
    <li className="flex flex-col gap-1 py-1.5 sm:flex-row sm:gap-3">
      <Label className="flex min-h-11 w-32 shrink-0 cursor-pointer items-center gap-3">
        <Checkbox checked={ranges.length > 0} onCheckedChange={(isOpen) => onChange(isOpen === true ? [{ jour, debut: '08:00', fin: '18:00' }] : [])} /> {name}
      </Label>
      {!ranges.length && <p className="flex min-h-11 items-center text-sm text-muted-foreground max-sm:hidden">Fermé</p>}
      <div className="flex-1 space-y-1.5">
        {ranges.map(({ debut, fin }, index) => (
          // Une plage n'a pas d'identité propre : sa place dans la liste suffit.
          <div key={index} className="flex items-center gap-1.5">
            <Input type="time" required aria-label={`${name}, début`} value={debut} onChange={set(index, 'debut')} className="tabular w-[7.5rem]" />
            <span className="text-muted-foreground">-</span>
            <Input type="time" required aria-label={`${name}, fin`} value={fin} onChange={set(index, 'fin')} className="tabular w-[7.5rem]" />
            {index === 0 ? ranges.length < max && (
              <Button type="button" variant="ghost" size="icon" aria-label={`Ajouter une plage, ${name}`} onClick={() => onChange([...ranges, { jour, debut: '', fin: '' }])}><Plus /></Button>
            ) : (
              <Button type="button" variant="ghost" size="icon" aria-label={`Retirer cette plage, ${name}`} onClick={() => onChange(ranges.filter((_, i) => i !== index))}><X /></Button>
            )}
          </div>
        ))}
      </div>
    </li>
  );
}

function Choice({ id, label, value, options, onChange }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={String(value)} onValueChange={(chosen) => onChange(Number(chosen))}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={String(key)}>{text}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

function Settings({ doctor, isAdmin }) {
  const queryClient = useQueryClient();
  const queryKey = ['bookingSettings', doctor.id];
  const { data: page, error, isFetching, refetch } = useQuery({ queryKey, queryFn: async () => (await base44.functions.invoke('bookingSettings', { action: 'get', medecin_id: doctor.id })).data, refetchOnWindowFocus: false });
  const [draft, setDraft] = useState(null); // réglages changés à l'écran, pas encore enregistrés

  const save = useMutation({
    mutationFn: async (actif) => {
      const { horaires, duree, delai_minutes, accueil } = { ...page, ...draft };
      return (await base44.functions.invoke('bookingSettings', { action: 'save', medecin_id: doctor.id, horaires, duree, delai_minutes, accueil, actif })).data;
    },
    onSuccess: (answer) => {
      toast.success(answer.actif === page.actif ? 'Réglages enregistrés' : answer.actif ? 'Rendez-vous en ligne ouverts' : 'Rendez-vous en ligne coupés');
      queryClient.setQueryData(queryKey, answer);
      setDraft(null);
    },
    onError: (failure) => toast.error('Rien n\'est enregistré', { description: plainError(failure) }),
  });

  if (!page) {
    return error && !isFetching ? (
      <div role="alert" className="space-y-3 rounded-2xl bg-red-50 p-4 text-red-800">
        <p>{plainError(error)}</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    ) : <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" /> Un instant</p>;
  }

  const form = { ...page, ...draft };
  const set = (fields) => setDraft({ ...draft, ...fields });
  const toggle = async (isOpen) => {
    if (isOpen || await ask({
      title: 'Couper les rendez-vous en ligne ?',
      text: 'La page dira d\'appeler le cabinet. Les rendez-vous déjà pris restent. Le lien et l\'affiche resserviront si vous rouvrez.',
      confirm: 'Couper', danger: true,
    })) save.mutate(isOpen);
  };

  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); save.mutate(page.actif); }}>
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-secondary px-4 py-3">
        <Label htmlFor="rdv-actif" className="cursor-pointer text-base">Les patients peuvent prendre rendez-vous</Label>
        <Switch id="rdv-actif" checked={page.actif} disabled={save.isPending} onCheckedChange={toggle} />
      </div>
      <Missing manque={page.manque} isServiceOn={page.service_allume} isAdmin={isAdmin} />
      {page.actif && page.adresse && <Address page={page} />}

      <fieldset className="border-t pt-4">
        <legend className="sr-only">Jours et heures ouverts</legend>
        <p aria-hidden className="mb-1 font-semibold">Jours et heures ouverts</p>
        <ul>
          {JOURS.map((_, index) => (
            <Day
              key={index} jour={index + 1} max={page.plages_max} ranges={form.horaires.filter(({ jour }) => jour === index + 1)}
              onChange={(ranges) => set({ horaires: [...form.horaires.filter(({ jour }) => jour !== index + 1), ...ranges] })}
            />
          ))}
        </ul>
        <p className="mt-1 text-sm text-muted-foreground">Vos rendez-vous et vos absences sont retirés tout seuls.</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice id="rdv-duree" label="Durée d'un rendez-vous" value={form.duree} onChange={(duree) => set({ duree })} options={page.durees.map((minutes) => [minutes, `${minutes} minutes`])} />
        <Choice id="rdv-delai" label="Délai minimum avant" value={form.delai_minutes} onChange={(delai_minutes) => set({ delai_minutes })} options={page.delais.map((minutes) => [minutes, DELAI[minutes]])} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rdv-accueil">Phrase d&apos;accueil (facultative)</Label>
        <Input id="rdv-accueil" maxLength={MAX_ACCUEIL} value={form.accueil} onChange={(event) => set({ accueil: event.target.value })} aria-describedby="rdv-accueil-note" />
        <p id="rdv-accueil-note" className="text-sm text-muted-foreground">Tout le monde peut la lire. Elle n&apos;est pas traduite.</p>
      </div>
      <Button type="submit" className="w-full sm:w-auto" disabled={!draft || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Enregistrer</Button>
    </form>
  );
}

/**
 * Page où les patients prennent rendez-vous chez un médecin : l'ouvrir, la partager, la régler.
 *
 * @param {string} [doctorEmail]  médecin déjà choisi dans l'agenda
 */
export default function OnlineBookingDialog({ doctorEmail }) {
  const { user, shared, members } = usePractice();
  const [chosenId, setChosenId] = useState('');
  const doctors = (shared ? members : [user]).filter((person) => ['admin', 'editor'].includes(person?.role));
  const doctor = doctors.find(({ id }) => id === chosenId) || doctors.find(({ email }) => email === doctorEmail)
    || doctors.find(({ id }) => id === user?.id) || (doctors.length === 1 ? doctors[0] : null);

  return (
    <div className="space-y-5">
      {doctors.length > 1 && (
        <div className="flex items-center gap-3">
          <Label htmlFor="rdv-medecin" className="shrink-0">Agenda de</Label>
          <Select value={doctor?.id || ''} onValueChange={setChosenId}>
            <SelectTrigger id="rdv-medecin" className="min-w-0 flex-1"><SelectValue placeholder="Choisir un médecin" /></SelectTrigger>
            <SelectContent>{doctors.map(({ id, full_name, email }) => <SelectItem key={id} value={id}>{full_name || email}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      {doctor && <Settings key={doctor.id} doctor={doctor} isAdmin={user?.role === 'admin'} />}
    </div>
  );
}
