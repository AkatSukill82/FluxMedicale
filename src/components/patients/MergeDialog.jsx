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
import { PointList } from './ComparedPoints';
import { hasSamePerson } from './duplicates';
import { mergePatients, previewMerge } from './mergePatients';
import { useTellApart } from './useDuplicates';

const frenchDate = (value) => value?.slice(0, 10).split('-').reverse().join('/') || '';
const PAIR = 'grid grid-cols-2 gap-2 sm:gap-3';

/** Range d'autres dossiers dans celui-ci, ou termine une réunion coupée. */
export function useMerge(patient, onDone) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const merge = useMutation({
    mutationFn: ({ otherIds, choices }) => { setProgress(0); return mergePatients(patient.id, otherIds, choices, setProgress); },
    onSuccess: () => {
      toast.success('Les dossiers sont fusionnés');
      onDone?.();
    },
    onError: (error) => toast.error("Les dossiers ne sont pas encore fusionnés. Rien n'est perdu : recommencez.", { description: plainError(error) }),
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

/** Une ligne à trancher : la valeur de ce dossier, ou celle d'un autre. */
function Choice({ line, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-muted-foreground">{line.label}</legend>
      <div className={PAIR}>
        {line.options.map(({ side, text }) => (
          <label
            key={side}
            className={cn('flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', value === side && 'border-primary bg-accent')}
          >
            <input type="radio" name={line.key} checked={value === side} onChange={() => onChange(side)} className="h-4 w-4 shrink-0 accent-primary" />
            <span translate={line.isCode ? undefined : 'no'} className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Choisie d'avance : la valeur de ce dossier. Sauf entre deux numéros nationaux valides, à lire sur la carte. */
const chosenSide = (line, choices) => choices[line.key] ?? (line.key === 'identifier' ? undefined : line.options[0].side);

function Comparison({ patients, preview, choices, onChoose }) {
  const { people: [keep, ...others], warnings, differences, joined, filled, counts, same } = preview;
  return (
    <div className="space-y-5">
      <div className={PAIR}>
        <Person title="Ce dossier" person={keep} />
        {others.map((person, index) => <Person key={person.id} title={others.length > 1 ? `Dossier ${index + 2}` : "L'autre dossier"} person={person} />)}
      </div>
      <PointList patients={patients} />
      {warnings.map((warning) => <p key={warning} role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">{warning}</p>)}

      {differences.length > 0 && (
        <section className="space-y-3">
          <Heading>Que garder ?</Heading>
          {differences.map((line) => <Choice key={line.key} line={line} value={chosenSide(line, choices)} onChange={(side) => onChoose(line.key, side)} />)}
          <p className="text-sm text-muted-foreground">L&apos;autre valeur reste écrite dans les notes du dossier.</p>
        </section>
      )}

      {joined.length > 0 && (
        <section className="space-y-3">
          <Heading>{others.length > 1 ? 'Gardé de tous les dossiers' : 'Gardé des deux dossiers'}</Heading>
          {joined.map(({ key, label, options }) => (
            <div key={key}>
              <p className="mb-1.5 text-sm text-muted-foreground">{label}</p>
              <div className={PAIR}>
                {options.map(({ side, text }) => <p key={side} translate="no" className="max-h-32 min-w-0 overflow-y-auto whitespace-pre-line rounded-xl bg-secondary px-3 py-2 [overflow-wrap:anywhere]">{text}</p>)}
              </div>
            </div>
          ))}
        </section>
      )}

      {filled.length > 0 && (
        <section className="space-y-2">
          <Heading>{others.length > 1 ? 'Repris des autres dossiers' : "Repris de l'autre dossier"}</Heading>
          <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1.5">
            {filled.map(({ key, label, options: [{ text }], isCode }) => (
              <React.Fragment key={key}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd translate={isCode ? undefined : 'no'} className="[overflow-wrap:anywhere]">{text}</dd>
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
        ) : <p>{others.length > 1 ? 'Aucune : les autres dossiers sont vides.' : "Aucune : l'autre dossier est vide."}</p>}
        {same > 0 && <p className="text-sm text-muted-foreground">Déjà pareilles, gardées une seule fois : {same}</p>}
      </section>
      <p className="text-sm text-muted-foreground">{others.length > 1 ? 'Les autres dossiers seront archivés : ils quittent les listes. Ce geste ne se défait pas.' : "L'autre dossier sera archivé : il quitte les listes. Ce geste ne se défait pas."}</p>
    </div>
  );
}

/**
 * Comparer les dossiers du même patient, puis les réunir dans celui qui est ouvert.
 *
 * @param {object} patient  dossier gardé
 * @param {object[]} [others]  dossiers proposés ; sans eux, le médecin en cherche un
 */
export default function MergeDialog({ patient, others = null, onClose }) {
  const [chosen, setChosen] = useState(others || []);
  const [choices, setChoices] = useState({});
  const { data: patients = [], isLoading } = useOfflinePatients('-created_date', 5000, { enabled: !others });
  const choosable = useMemo(() => patients.filter((p) => p.id !== patient.id), [patients, patient.id]);
  const { data: preview, error, isFetching } = useQuery({
    queryKey: ['merge-preview', patient.id, chosen.map(({ id }) => id)],
    queryFn: () => previewMerge(patient.id, chosen.map(({ id }) => id)),
    enabled: chosen.length > 0,
    retry: false, staleTime: Infinity, gcTime: 0,
  });
  const { merge, progress } = useMerge(patient, onClose);
  const tellApart = useTellApart(onClose);
  const isReady = !!preview && !isFetching;
  const isBusy = merge.isPending || tellApart.isPending;
  const isUndecided = isReady && preview.differences.some((line) => chosenSide(line, choices) === undefined);
  // Rien à noter si le médecin s'est trompé en choisissant l'autre dossier : l'app ne le proposait pas.
  const isSuggested = !!others && others.every((other) => hasSamePerson(patient, other));

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isBusy) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{`Fusionner ${Math.max(chosen.length + 1, 2)} dossiers`}</DialogTitle>
          <DialogDescription>{chosen.length > 1 ? 'Toutes les fiches des autres dossiers viennent dans celui-ci.' : "Toutes les fiches de l'autre dossier viennent dans celui-ci."}</DialogDescription>
        </DialogHeader>
        {!others && (
          <div>
            <Label htmlFor="autre-dossier" className="mb-2 block">L&apos;autre dossier de ce patient</Label>
            <PatientPicker
              id="autre-dossier" patients={choosable} isLoading={isLoading} value={chosen[0]?.id} valueName={getPatientDisplayName(chosen[0])} isFixed={merge.isPending}
              onSelect={(person) => { setChosen(person ? [person] : []); setChoices({}); }}
            />
          </div>
        )}
        {isFetching && <p role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Comparaison des dossiers…</p>}
        {error && !isFetching && <p role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">{plainError(error)}</p>}
        {isReady && !merge.isPending && (
          <Comparison patients={[patient, ...chosen]} preview={preview} choices={choices} onChoose={(key, side) => setChoices((current) => ({ ...current, [key]: side }))} />
        )}
        {merge.isPending && (
          <div role="status" className="space-y-2 py-4">
            <p>Les fiches changent de dossier. Gardez cette page ouverte.</p>
            <Progress value={progress} />
          </div>
        )}
        <DialogFooter>
          {isSuggested && !merge.isPending
            ? <Button type="button" variant="outline" onClick={() => tellApart.mutate([patient, ...others])} disabled={isBusy}>{others.length > 1 ? 'Ce sont des personnes différentes' : 'Ce sont deux personnes'}</Button>
            : <Button type="button" variant="outline" onClick={onClose} disabled={isBusy}>Annuler</Button>}
          {isReady && (
            <Button type="button" disabled={isBusy || isUndecided} onClick={() => merge.mutate({ otherIds: chosen.map(({ id }) => id), choices })}>
              {merge.isPending && <Loader2 className="animate-spin" />} {`Fusionner ces ${chosen.length + 1} dossiers`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
