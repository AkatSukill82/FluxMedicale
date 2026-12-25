import React, { useId, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { calculate, readFormula, showFormula } from './formula';
import { checkMeasure, decimalsOf, nameFrom, showNumber, usableIn } from './measures';
import { useMyMeasures } from './useMyMeasures';

const KINDS = [['nombre', 'Un nombre'], ['calcul', 'Un calcul'], ['choix', 'Un choix']];
const SIGNS = [['+', 'plus'], ['−', 'moins'], ['×', 'fois'], ['÷', 'divisé par'], ['(', 'ouvrir la parenthèse'], [')', 'fermer la parenthèse'], ['²', 'au carré'], ['√', 'racine carrée']];
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** La formule s'écrit au clavier, ou en touchant les mesures et les signes. */
function FormulaField({ id, label, value, onChange, usable, mistake, extra }) {
  const field = useRef(null);
  const insert = (text) => {
    const { selectionStart: from, selectionEnd: to } = field.current;
    const before = value.slice(0, from);
    const spaced = `${before && !/[\s(√]$/.test(before) && !'²)'.includes(text) ? ' ' : ''}${text}`;
    onChange(before + spaced + value.slice(to));
    const caret = from + spaced.length;
    requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(caret, caret); });
  };
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        ref={field} id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false}
        placeholder="Poids ÷ (Taille ÷ 100)²" aria-invalid={!!mistake} aria-describedby={`${id}-aide`}
      />
      <p id={`${id}-aide`} role="status" className={cn('text-sm', mistake ? 'text-red-700' : 'text-muted-foreground')}>
        {mistake || 'Écrivez la formule, ou touchez les mesures et les signes.'}
      </p>
      <div className="grid max-w-[22.5rem] grid-cols-8 gap-1.5" role="group" aria-label="Signes">
        {SIGNS.map(([sign, name]) => (
          <button key={sign} type="button" aria-label={name} onClick={() => insert(sign)} className={cn('grid h-10 place-items-center rounded-2xl bg-secondary text-lg font-medium leading-none hover:bg-accent', FOCUS)}>{sign}</button>
        ))}
      </div>
      <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Mesures">
        {usable.map((measure) => (
          <button key={measure.id} type="button" onClick={() => insert(measure.name)} className={cn('min-h-9 rounded-full border px-3 text-sm hover:bg-accent', FOCUS)}>{measure.name}</button>
        ))}
      </div>
      {extra}
    </div>
  );
}

/** Le médecin vérifie sa formule avec des chiffres qu'il connaît, avant de l'enregistrer. */
function Trial({ stored, uses, usable, unit, decimals }) {
  const [typed, setTyped] = useState({});
  const id = useId();
  const valueOf = (key) => {
    const text = typed[key] ?? String(usable.find((m) => m.id === key)?.example ?? '10');
    const value = Number.parseFloat(text.replace(',', '.'));
    return Number.isFinite(value) ? value : undefined;
  };
  const result = calculate(stored, valueOf);
  return (
    <section className="space-y-3 rounded-2xl bg-secondary p-4" aria-label="Essai de la formule">
      <p className="text-sm font-medium">Essayez avec des chiffres que vous connaissez</p>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {uses.map((key) => {
          const measure = usable.find((m) => m.id === key);
          return (
            <div key={key}>
              <Label htmlFor={`${id}-${key}`} className="text-sm">{measure?.name}</Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id={`${id}-${key}`} inputMode="decimal" className="w-20 bg-card" value={typed[key] ?? String(measure?.example ?? '10').replace('.', ',')}
                  onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
                />
                <span className="text-sm text-muted-foreground">{measure?.unit}</span>
              </div>
            </div>
          );
        })}
        <p className="tabular flex min-h-11 items-center gap-2 text-lg" role="status">
          = {result === null ? <span className="text-sm">pas de résultat avec ces chiffres</span> : <><strong>{showNumber(Number(result.toFixed(decimals)))}</strong> {unit}</>}
        </p>
      </div>
    </section>
  );
}

/**
 * Créer ou changer une mesure : un nombre, un calcul ou un choix.
 *
 * @param {object} [measure]  à changer ; sinon une nouvelle, dans `group`
 */
export default function MeasureEditor({ measure, group = '', onClose }) {
  const id = useId();
  const { measures, isReady, save } = useMyMeasures();
  const nameOf = nameFrom(measures);
  const [draft, setDraft] = useState(() => ({
    name: '', unit: '', group, kind: 'nombre', ...measure,
    decimals: String(measure ? decimalsOf(measure) : 1),
    formula: showFormula(measure?.formula, nameOf), formula_female: showFormula(measure?.formula_female, nameOf),
    formula_kept: measure?.formula, options: (measure?.options || []).join('\n'),
  }));
  const [hasFemale, setHasFemale] = useState(!!measure?.formula_female);
  const [mistake, setMistake] = useState(null);
  const set = (change) => { setDraft((d) => ({ ...d, ...change })); setMistake(null); };
  const usable = usableIn(measures, measure?.id);
  const read = draft.formula.trim() ? readFormula(draft.formula, usable) : null;
  const readFemale = hasFemale && draft.formula_female.trim() ? readFormula(draft.formula_female, usable) : null;
  const groups = [...new Set(measures.map((m) => m.group).filter(Boolean))];

  const submit = (event) => {
    // Ce formulaire s'ouvre aussi dans une consultation : seul lui est envoyé.
    event.preventDefault();
    event.stopPropagation();
    const checked = checkMeasure({ ...draft, formula_female: hasFemale ? draft.formula_female : '' }, measures);
    if (checked.mistake) { setMistake(checked); return; }
    save.mutate(
      (known) => (known.some((m) => m.id === checked.measure.id) ? known.map((m) => (m.id === checked.measure.id ? checked.measure : m)) : [...known, checked.measure]),
      { onSuccess: () => { toast.success(measure ? 'Mesure changée' : 'Mesure ajoutée', { description: measure ? 'Les résultats déjà dans les dossiers ne bougent pas.' : 'Elle se trouve dans la consultation, sous « Autres mesures ».' }); onClose(); } },
    );
  };
  const errorOf = (field) => mistake?.field === field && <p role="alert" className="mt-1 text-sm text-red-700">{mistake.mistake}</p>;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit} className="contents" noValidate>
          <DialogHeader>
            <DialogTitle>{measure ? 'Changer la mesure' : 'Nouvelle mesure'}</DialogTitle>
            <DialogDescription>Vous décidez de ce que vous mesurez et calculez. FluxMed donne le chiffre et la courbe, vous concluez.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            <div role="group" aria-label="Type de mesure" className="flex gap-1 rounded-full bg-secondary p-1">
              {KINDS.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={draft.kind === value} onClick={() => set({ kind: value })} className={cn('min-h-10 flex-1 rounded-full px-1 text-sm', FOCUS, draft.kind === value && 'bg-card font-medium')}>{label}</button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <div>
                <Label htmlFor={`${id}-nom`}>Nom</Label>
                <Input id={`${id}-nom`} value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} autoComplete="off" />
                {errorOf('name')}
              </div>
              {draft.kind !== 'choix' && (
                <div>
                  <Label htmlFor={`${id}-unite`}>Unité</Label>
                  <Input id={`${id}-unite`} value={draft.unit} onChange={(e) => set({ unit: e.target.value })} maxLength={20} placeholder="cm" autoComplete="off" />
                </div>
              )}
            </div>
            {draft.kind === 'choix' && (
              <div>
                <Label htmlFor={`${id}-choix`}>Réponses possibles, une par ligne</Label>
                <Textarea id={`${id}-choix`} rows={3} value={draft.options} onChange={(e) => set({ options: e.target.value })} placeholder={'Négatif\nPositif'} />
                {errorOf('options')}
              </div>
            )}
            {draft.kind === 'calcul' && (
              <>
                <FormulaField
                  id={`${id}-formule`} label={hasFemale ? 'Formule pour les hommes' : 'Formule'} value={draft.formula} usable={usable} onChange={(formula) => set({ formula })}
                  mistake={read?.mistake || (mistake?.field === 'formula' ? mistake.mistake : null)}
                />
                {read?.stored && <Trial key={read.uses.join()} stored={read.stored} uses={read.uses} usable={usable} unit={draft.unit} decimals={Number(draft.decimals)} />}
                {hasFemale && (
                  <>
                    <FormulaField
                      id={`${id}-formule-f`} label="Formule pour les femmes" value={draft.formula_female} usable={usable} onChange={(value) => set({ formula_female: value })}
                      mistake={readFemale?.mistake || (mistake?.field === 'formula_female' ? mistake.mistake : null)}
                    />
                    {readFemale?.stored && <Trial key={`f-${readFemale.uses.join()}`} stored={readFemale.stored} uses={readFemale.uses} usable={usable} unit={draft.unit} decimals={Number(draft.decimals)} />}
                  </>
                )}
                <Button type="button" variant="ghost" size="sm" className="-ml-3" onClick={() => setHasFemale(!hasFemale)}>{hasFemale ? 'Une seule formule' : 'Autre formule pour les femmes'}</Button>
              </>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {draft.kind === 'calcul' && (
                <div>
                  <Label htmlFor={`${id}-decimales`}>Chiffres après la virgule</Label>
                  <Select value={draft.decimals} onValueChange={(decimals) => set({ decimals })}>
                    <SelectTrigger id={`${id}-decimales`}><SelectValue /></SelectTrigger>
                    <SelectContent>{['0', '1', '2', '3'].map((n) => <SelectItem key={n} value={n}>{n === '0' ? 'Aucun' : n}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <Label htmlFor={`${id}-groupe`}>Groupe (facultatif)</Label>
                <Input id={`${id}-groupe`} list={`${id}-groupes`} value={draft.group} onChange={(e) => set({ group: e.target.value })} maxLength={30} placeholder="Sport" autoComplete="off" />
                <datalist id={`${id}-groupes`}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={!isReady || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Enregistrer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
