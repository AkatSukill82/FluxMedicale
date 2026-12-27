import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { plainError } from '@/lib/plainError';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import PatientPicker from '../communication/PatientPicker';
import { nissValidator } from '../eid/nissValidator';
import { useOfflinePatients } from '../offline/useOfflineData';
import { mergePatients, previewMerge } from './mergePatients';

const frenchDate = (value) => value?.slice(0, 10).split('-').reverse().join('/') || '';
/** Ce dossier à gauche, l'autre à droite. */
const SIDES = ['keep', 'other'];
const PAIR = 'grid grid-cols-2 gap-2 sm:gap-3';

/** Range un dossier dans celui-ci, ou termine une réunion coupée. */
export function useMerge(patient, onDone) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const merge = useMutation({
    mutationFn: ({ otherId, choices }) => { setProgress(0); return mergePatients(patient.id, otherId, choices, setProgress); },
    onSuccess: () => {
      toast.success('Les deux dossiers sont réunis');
      onDone?.();
    },
    onError: (error) => toast.error("Les dossiers ne sont pas encore réunis. Rien n'est perdu : recommencez.", { description: plainError(error) }),
    // Tout le dossier a pu changer, même après une coupure.
    onSettled: () => queryClient.invalidateQueries(),
  });
  return { merge, progress };
}

function Person({ title, person }) {
  return (
    <div className="min-w-0 rounded-2xl bg-secondary px-3 py-2.5 text-sm sm:px-4">
      <p className="text-muted-foreground">{title}</p>
      <p translate="no" className="text-base font-semibold [overflow-wrap:anywhere]">{person.name}</p>
      {person.birthDate && <p className="tabular">{frenchDate(person.birthDate)}</p>}
      {person.niss && <p className="tabular">{nissValidator.format(person.niss, true)}</p>}
      <p className="tabular text-muted-foreground">Créé le {frenchDate(person.created_date)}</p>
    </div>
  );
}

const Heading = ({ children }) => <h3 className="font-semibold">{children}</h3>;

/** Une ligne à trancher : la valeur de gauche ou celle de droite. */
function Choice({ line, value = 'keep', onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-muted-foreground">{line.label}</legend>
      <div className={PAIR}>
        {SIDES.map((side) => (
          <label
            key={side}
            className={cn('flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', value === side && 'border-primary bg-accent')}
          >
            <input type="radio" name={line.key} checked={value === side} onChange={() => onChange(side)} className="h-4 w-4 shrink-0 accent-primary" />
            <span translate={line.isCode ? undefined : 'no'} className="min-w-0 [overflow-wrap:anywhere]">{line[side]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Comparison({ preview, choices, onChoose, isSuggested }) {
  const { keep, other, warnings, differences, joined, filled, counts, same } = preview;
  return (
    <div className="space-y-5">
      <div className={PAIR}>
        <Person title="Ce dossier" person={keep} />
        <Person title="L'autre dossier" person={other} />
      </div>
      {warnings.map((warning) => <p key={warning} role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">{warning}</p>)}
      {isSuggested && <p className="text-sm text-muted-foreground">Ce sont deux personnes ? Notez le numéro national dans les deux fiches : l&apos;avis disparaît.</p>}

      {differences.length > 0 && (
        <section className="space-y-3">
          <Heading>Que garder ?</Heading>
          {differences.map((line) => <Choice key={line.key} line={line} value={choices[line.key]} onChange={(side) => onChoose(line.key, side)} />)}
          <p className="text-sm text-muted-foreground">L&apos;autre valeur reste écrite dans les notes du dossier.</p>
        </section>
      )}

      {joined.length > 0 && (
        <section className="space-y-3">
          <Heading>Gardé des deux dossiers</Heading>
          {joined.map(({ key, label, ...line }) => (
            <div key={key}>
              <p className="mb-1.5 text-sm text-muted-foreground">{label}</p>
              <div className={PAIR}>
                {SIDES.map((side) => <p key={side} translate="no" className="max-h-32 min-w-0 overflow-y-auto whitespace-pre-line rounded-xl bg-secondary px-3 py-2 [overflow-wrap:anywhere]">{line[side]}</p>)}
              </div>
            </div>
          ))}
        </section>
      )}

      {filled.length > 0 && (
        <section className="space-y-2">
          <Heading>Repris de l&apos;autre dossier</Heading>
          <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1.5">
            {filled.map(({ key, label, other: value, isCode }) => (
              <React.Fragment key={key}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd translate={isCode ? undefined : 'no'} className="[overflow-wrap:anywhere]">{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      )}

      <section className="space-y-2">
        <Heading>Fiches qui viennent dans ce dossier</Heading>
        {counts.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {counts.map(({ label, count }) => <li key={label} className="rounded-full bg-secondary px-3 py-1 text-sm"><span>{label}</span> <span className="tabular font-semibold">{count}</span></li>)}
          </ul>
        ) : <p>Aucune : l&apos;autre dossier est vide.</p>}
        {same > 0 && <p className="text-sm text-muted-foreground">Déjà pareilles dans les deux dossiers, gardées une seule fois : {same}</p>}
      </section>
      <p className="text-sm text-muted-foreground">L&apos;autre dossier sera archivé : il quitte les listes. Ce geste ne se défait pas.</p>
    </div>
  );
}

/**
 * Comparer deux dossiers du même patient, puis les réunir dans celui qui est ouvert.
 *
 * @param {object} patient  dossier gardé
 * @param {object} [other]  dossier proposé ; sans lui, le médecin le cherche
 */
export default function MergeDialog({ patient, other = null, onClose }) {
  const [chosen, setChosen] = useState(other);
  const [choices, setChoices] = useState({});
  const { data: patients = [], isLoading } = useOfflinePatients('-created_date', 5000, { enabled: !other });
  const others = useMemo(() => patients.filter((p) => p.id !== patient.id), [patients, patient.id]);
  const { data: preview, error, isFetching } = useQuery({
    queryKey: ['merge-preview', patient.id, chosen?.id],
    queryFn: () => previewMerge(patient.id, chosen.id),
    enabled: !!chosen,
    retry: false, staleTime: Infinity, gcTime: 0,
  });
  const { merge, progress } = useMerge(patient, onClose);
  const isReady = !!preview?.keep && !isFetching;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !merge.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Réunir deux dossiers</DialogTitle>
          <DialogDescription>Toutes les fiches de l&apos;autre dossier viennent dans celui-ci.</DialogDescription>
        </DialogHeader>
        {!other && (
          <div>
            <Label htmlFor="autre-dossier" className="mb-2 block">L&apos;autre dossier de ce patient</Label>
            <PatientPicker
              id="autre-dossier" patients={others} isLoading={isLoading} value={chosen?.id} valueName={getPatientDisplayName(chosen)} isFixed={merge.isPending}
              onSelect={(person) => { setChosen(person); setChoices({}); }}
            />
          </div>
        )}
        {isFetching && <p role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Comparaison des deux dossiers…</p>}
        {error && !isFetching && <p role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">{plainError(error)}</p>}
        {isReady && !merge.isPending && (
          <Comparison preview={preview} choices={choices} isSuggested={!!other} onChoose={(key, side) => setChoices((current) => ({ ...current, [key]: side }))} />
        )}
        {merge.isPending && (
          <div role="status" className="space-y-2 py-4">
            <p>Les fiches changent de dossier. Gardez cette page ouverte.</p>
            <Progress value={progress} />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={merge.isPending}>Annuler</Button>
          {isReady && (
            <Button type="button" disabled={merge.isPending} onClick={() => merge.mutate({ otherId: chosen.id, choices })}>
              {merge.isPending && <Loader2 className="animate-spin" />} Réunir les deux dossiers
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
