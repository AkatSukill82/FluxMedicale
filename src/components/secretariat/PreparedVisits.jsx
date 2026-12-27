import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { CheckCircle, Loader2, Plus, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { atTime } from '@/i18n/dateLocale';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { usePractice } from '../cabinet/usePractice';
import { reasonOf } from '../consultation/appointments';
import { LookIcon } from '../patients/record/look';
import Panes from '../patients/record/Panes';
import { formatDate } from '../prescriptions/drugSafety';
import { callSecretariat, lastDoctorId, rememberDoctor } from './secretariat';

const FIELDS = [
  ['anamnese', 'Anamnèse', 'Histoire de la maladie, antécédents utiles', 3],
  ['examen_clinique', 'Examen clinique', 'Ce que le médecin a constaté', 2],
  ['diagnostic', 'Diagnostic', 'Diagnostic donné par le médecin', 1],
  ['prescriptions', 'Traitement et conseils', 'Conduite à tenir, conseils remis au patient', 2],
];
const STATES = {
  waiting: ['À terminer par le médecin', 'bg-orange-100 text-orange-900'],
  opened: ['Ouverte par le médecin', 'bg-blue-100 text-blue-800'],
  done: ['Dans le dossier', 'bg-green-100 text-green-800'],
};
const toInput = (date) => format(date, "yyyy-MM-dd'T'HH:mm");

/** La saisie. `visit` : une consultation déjà préparée, à corriger. */
function VisitForm({ patient, visit, doctors, appointments, onSaved, onDirtyChange }) {
  const queryClient = useQueryClient();
  const booked = appointments.find((rdv) => rdv.statut !== 'Annulé' && doctors.some(({ email }) => email === rdv.medecin_assigne))?.medecin_assigne;
  const proposed = doctors.find(({ email }) => email === (visit?.medecin_email || booked)) || (doctors.length === 1 ? doctors[0] : doctors.find(({ id }) => id === lastDoctorId()));
  const [chosenId, setChosenId] = useState(null);
  const doctor = doctors.find(({ id }) => id === chosenId) || proposed;
  const [start] = useState(() => ({
    at: toInput(visit ? new Date(visit.date_consultation) : new Date()), motif: visit?.motif || (visit ? '' : reasonOf(appointments, booked)),
    ...Object.fromEntries(FIELDS.map(([field]) => [field, visit?.[field] || ''])),
  }));
  const [values, setValues] = useState(start);
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));
  // Un nouvel essai après une coupure ne crée pas une seconde consultation.
  const [ref] = useState(() => crypto.randomUUID());

  const isDirty = JSON.stringify(values) !== JSON.stringify(start);
  const noteDirty = useRef(onDirtyChange);
  noteDirty.current = onDirtyChange;
  useEffect(() => { noteDirty.current(isDirty); }, [isDirty]);
  useEffect(() => () => noteDirty.current(false), []);

  const save = useMutation({
    mutationFn: () => callSecretariat('save_consultation', {
      ...values, at: new Date(values.at).toISOString(), patient_id: patient.id, doctor_id: doctor.id, ref, ...(visit && { consultation_id: visit.id }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['preparedVisits', patient.id] });
      onSaved(doctor);
    },
    onError: (error) => toast.error("La consultation n'a pas été transmise", { description: plainError(error) }),
  });

  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="visite-medecin">Médecin</Label>
          <Select value={doctor?.id || ''} onValueChange={(id) => { setChosenId(id); rememberDoctor(id); }}>
            <SelectTrigger id="visite-medecin"><SelectValue placeholder="Choisissez le médecin" /></SelectTrigger>
            <SelectContent>{doctors.map(({ id, full_name: name, email }) => <SelectItem key={id} value={id}>{`Dr ${name || email}`}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="visite-date">Date et heure</Label>
          <Input id="visite-date" type="datetime-local" required value={values.at} max={toInput(new Date())} onChange={set('at')} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="visite-motif">Motif</Label>
        <Input id="visite-motif" autoFocus required maxLength={300} value={values.motif} onChange={set('motif')} placeholder="Ce qui amène le patient" />
      </div>
      {FIELDS.map(([field, label, placeholder, rows]) => (
        <div key={field} className="space-y-1">
          <Label htmlFor={`visite-${field}`}>{label}</Label>
          <Textarea id={`visite-${field}`} rows={rows} maxLength={field === 'diagnostic' ? 2000 : 10000} value={values[field]} onChange={set(field)} placeholder={placeholder} className="min-h-0 resize-none py-2.5 [field-sizing:content]" />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">Le médecin la relit, la complète et l&apos;enregistre. Avant cela, elle n&apos;est pas dans le dossier.</p>
        <Button type="submit" size="lg" disabled={!doctor || !values.motif.trim() || !values.at || save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Send />} {visit ? 'Enregistrer la correction' : 'Transmettre au médecin'}
        </Button>
      </div>
    </form>
  );
}

/**
 * Consultation écrite par le secrétariat, au nom d'un médecin du cabinet : à gauche celles que cette personne a préparées
 * pour ce patient, à droite la saisie. Le médecin seul la termine.
 */
export default function PreparedVisits({ patient, onDirtyChange }) {
  const queryClient = useQueryClient();
  const { members } = usePractice();
  const doctors = useMemo(() => members.filter(({ role }) => ['admin', 'editor'].includes(role)), [members]);
  const queryKey = ['preparedVisits', patient.id];
  const { data: visits = [], isLoading, isError, refetch } = useQuery({
    queryKey, queryFn: async () => (await callSecretariat('consultations', { patient_id: patient.id })).consultations,
  });
  const { data: appointments, isPending } = useQuery({
    queryKey: ['rendezvous', 'patient', patient.id, 'aujourdhui'],
    // Sans agenda, la saisie reste possible : le médecin et le motif se choisissent.
    queryFn: () => base44.entities.RendezVous.filter({ patient_id: patient.id, date: format(new Date(), 'yyyy-MM-dd') }, 'heure_debut', 20).catch(() => []),
  });
  const [editing, setEditing] = useState(null);
  const [sentTo, setSentTo] = useState(null); // médecin à qui la dernière vient d'être transmise
  const isDirty = useRef(false);
  const noteDirty = (dirty) => { isDirty.current = dirty; onDirtyChange(dirty); };
  const canLeave = async () => !isDirty.current || ask({ title: 'Quitter sans transmettre ?', text: 'Ce qui est écrit sera perdu.', confirm: 'Quitter', cancel: 'Continuer' });
  const edit = async (visit) => { if (await canLeave()) { setSentTo(null); setEditing(visit); } };

  const remove = useMutation({
    mutationFn: (visit) => callSecretariat('cancel_consultation', { consultation_id: visit.id }),
    onSuccess: (_, visit) => { toast.success('Consultation retirée'); if (editing?.id === visit.id) setEditing(null); },
    onError: (error) => toast.error("La consultation n'a pas été retirée", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const askRemove = async (visit) => {
    if (await ask({ title: 'Retirer cette consultation ?', text: 'Le médecin ne la verra plus.', confirm: 'Retirer', danger: true })) remove.mutate(visit);
  };

  const side = (
    <section aria-labelledby="visite-titre" className="space-y-4 p-4 xl:p-5">
      <div className="flex items-center gap-3">
        <LookIcon look="consultation" className="h-12 w-12 rounded-lg [&>svg.lucide]:h-6 [&>svg.lucide]:w-6" />
        <h2 id="visite-titre" className="flex-1 text-xl font-semibold">{editing ? 'Corriger la consultation' : 'Nouvelle consultation'}</h2>
        {editing && <Button variant="ghost" size="icon" aria-label="Fermer la correction" onClick={() => edit(null)}><X /></Button>}
      </div>
      {sentTo ? (
        <div className="space-y-4">
          <p role="status" className="flex items-center gap-3 rounded-2xl bg-green-50 p-4 text-lg font-semibold text-green-900"><CheckCircle className="h-6 w-6 shrink-0" aria-hidden="true" /> {`Transmise à Dr ${sentTo.full_name || sentTo.email}`}</p>
          <Button variant="outline" onClick={() => setSentTo(null)}><Plus /> Une autre consultation</Button>
        </div>
      ) : doctors.length === 0 || isPending ? <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement" /></div> : (
        <VisitForm key={editing?.id || 'nouvelle'} patient={patient} visit={editing} doctors={doctors} appointments={appointments} onDirtyChange={noteDirty} onSaved={(doctor) => { setEditing(null); setSentTo(doctor); }} />
      )}
    </section>
  );

  return (
    <Panes look="consultation" label="Consultations que vous avez préparées" side={side}>
      <h2 className="px-1 font-semibold">Préparées par vous</h2>
      {isLoading ? <div className="flex justify-center p-6"><Loader2 className="animate-spin" aria-label="Chargement" /></div> : isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-card px-4 py-3 text-orange-900">
          <p className="flex-1">Vos consultations n&apos;ont pas pu être lues.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : visits.length === 0 ? <p className="rounded-xl bg-card p-4 text-muted-foreground">Aucune pour ce patient. Les consultations du médecin ne se lisent pas ici.</p> : (
        <ul className="space-y-2">
          {visits.map((visit) => {
            const [label, color] = STATES[visit.state];
            const isWaiting = visit.state === 'waiting';
            const Content = isWaiting ? 'button' : 'div';
            return (
              <li key={visit.id} className={cn('flex items-center gap-2 rounded-xl bg-card pr-2', isWaiting && 'transition-shadow hover:shadow-md', editing?.id === visit.id && 'bg-accent ring-1 ring-inset ring-blush')}>
                <Content {...(isWaiting && { type: 'button', onClick: () => edit(visit) })} className="grid min-w-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <LookIcon look="consultation" />
                  <span className="min-w-0">
                    <span translate={visit.motif ? 'no' : undefined} className="line-clamp-2 break-words font-semibold leading-snug">{visit.motif || 'Consultation'}</span>
                    <span className="tabular mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
                      <span>{formatDate(visit.date_consultation, atTime('d MMMM yyyy'))}</span>
                      <span translate="no">{`Dr ${visit.medecin_nom}`}</span>
                      <Badge className={color}>{label}</Badge>
                    </span>
                  </span>
                </Content>
                {isWaiting && <Button variant="ghost" size="icon" aria-label={`Retirer la consultation ${visit.motif}`} disabled={remove.isPending} onClick={() => askRemove(visit)}><X /></Button>}
              </li>
            );
          })}
        </ul>
      )}
    </Panes>
  );
}
