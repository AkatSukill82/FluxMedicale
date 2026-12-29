import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ellipsis } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import ArchiveDialog from '../patients/ArchiveDialog';
import { ChoiceField, TextField } from '../patients/PatientField';
import { LookIcon } from '../patients/record/look';
import { ageOn, ageText, OUTCOMES, problemOf, STATUSES, termFrom } from './pregnancy';

const TEXTS = ['dernieres_regles', 'terme', 'fin', 'issue'];
const COUNTS = ['gestite', 'parite'];

/**
 * Noter, corriger ou terminer une grossesse, dans la carte elle-même.
 *
 * @param {object} pregnancy  sans `id` : une nouvelle
 * @param {object[]} others  les autres grossesses du dossier
 */
export default function PregnancyForm({ patient, pregnancy, others, userEmail, onClose }) {
  const queryClient = useQueryClient();
  const attempt = useRef(newAttempt()).current;
  const [values, setValues] = useState({
    statut: pregnancy.statut || 'EN_COURS', terme_source: pregnancy.terme_source || 'regles',
    ...Object.fromEntries(TEXTS.map((field) => [field, pregnancy[field] || ''])), ...Object.fromEntries(COUNTS.map((field) => [field, pregnancy[field] ?? ''])),
  });
  const [problem, setProblem] = useState('');
  const [isArchiving, setIsArchiving] = useState(false);
  const today = format(new Date(), 'yyyy-MM-dd');
  const isEnded = values.statut === 'TERMINEE';
  const age = !isEnded && ageOn(values, today);
  const set = (changes) => { setValues((prev) => ({ ...prev, ...changes })); setProblem(''); };
  const field = (name) => ({ id: `grossesse-${name}`, value: values[name], onChange: (value) => set({ [name]: value }) });

  const finish = (message) => {
    queryClient.invalidateQueries({ queryKey: ['pregnancies', patient.id] });
    toast.success(message);
    onClose();
  };
  const save = useMutation({
    mutationFn: (written) => (pregnancy.id
      ? base44.entities.Pregnancy.update(pregnancy.id, written)
      : keepRecord(base44.entities.Pregnancy, attempt.records, 'pregnancy',
        { patient_id: patient.id, ...Object.fromEntries(Object.entries(written).filter(([, value]) => value !== null)) }, { ref: attempt.ref })),
    onSuccess: () => finish('Grossesse enregistrée'),
    onError: (error) => setProblem(plainError(error)),
  });
  const archive = useMutation({
    mutationFn: (fields) => base44.entities.Pregnancy.update(pregnancy.id, fields),
    onSuccess: () => finish('Grossesse archivée'),
    onError: (error) => { setIsArchiving(false); setProblem(plainError(error)); },
  });

  // Un terme corrigé à la main ne bouge plus quand on corrige les dernières règles.
  const changePeriod = (dernieres_regles) => set({ dernieres_regles, ...(values.terme_source === 'regles' && { terme: termFrom(dernieres_regles) }) });
  const changeTerm = (terme) => set({ terme, terme_source: terme && terme !== termFrom(values.dernieres_regles) ? 'medecin' : 'regles' });

  const submit = (event) => {
    event.preventDefault();
    if (save.isPending) return;
    const written = isEnded ? values : { ...values, fin: '', issue: '' };
    const found = problemOf(written, others, today);
    if (found) setProblem(found);
    // Une case vidée s'efface aussi dans la fiche.
    else save.mutate({ ...Object.fromEntries(Object.entries(written).map(([name, value]) => [name, value || null])), ...Object.fromEntries(COUNTS.map((name) => [name, written[name] === '' ? null : Number(written[name])])) });
  };

  return (
    <section aria-label="Grossesse" className="min-w-0 rounded-xl bg-card p-3 text-sm">
      <div className="flex items-center gap-2.5">
        <LookIcon look="grossesse" />
        <h3 className="min-w-0 flex-1 text-base font-semibold leading-tight">Grossesse</h3>
        {pregnancy.id && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres actions de la grossesse"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => setIsArchiving(true)}>Archiver cette grossesse</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <form onSubmit={submit} noValidate className="mt-3 space-y-3">
        <TextField {...field('dernieres_regles')} label="Début des dernières règles" type="date" max={today} onChange={changePeriod} />
        <div>
          <TextField {...field('terme')} label="Terme prévu" type="date" onChange={changeTerm} />
          <p className="mt-1 text-muted-foreground">
            {values.terme && values.terme_source === 'medecin' ? 'Terme fixé par vous.' : 'Compté à 40 semaines des dernières règles. Corrigez-le si l\'échographie dit autre chose.'}
          </p>
        </div>
        {age && <p role="status" className="rounded-lg bg-purple-100 px-3 py-2 font-semibold text-purple-900">{`Aujourd'hui : ${ageText(age)}`}</p>}
        <div className="grid grid-cols-2 items-end gap-2">
          <TextField {...field('gestite')} label="Grossesses, avec celle-ci" type="number" inputMode="numeric" min={1} max={30} />
          <TextField {...field('parite')} label="Accouchements avant" type="number" inputMode="numeric" min={0} max={30} />
        </div>
        {pregnancy.id && <ChoiceField {...field('statut')} label="État" options={Object.entries(STATUSES)} />}
        {isEnded && (
          <>
            <TextField {...field('fin')} label="Date de fin" type="date" max={today} />
            <ChoiceField {...field('issue')} label="Fin de la grossesse" placeholder="Choisir" options={Object.entries(OUTCOMES)} />
          </>
        )}
        {problem && <p role="alert" className="font-medium text-red-700">{problem}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
          <Button type="submit" disabled={save.isPending}>Enregistrer</Button>
        </div>
      </form>
      <ArchiveDialog title={isArchiving ? 'Grossesse' : ''} userEmail={userEmail} isPending={archive.isPending} onConfirm={(fields) => archive.mutate(fields)} onClose={() => setIsArchiving(false)} />
    </section>
  );
}
