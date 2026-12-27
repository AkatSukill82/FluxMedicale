import React, { useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { plainError } from '@/lib/plainError';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { GOLD_GRADES, GOLD_GROUPS, goldValues, isGoldPossible, KATZ, katzValues, MMRC, ORIENTATION } from './scales';

const today = () => format(new Date(), 'yyyy-MM-dd');

/** Une échelle : son jour, ses réponses, son résultat aussitôt. Gardée comme une mesure. */
function ScaleDialog({ patient, title, source, values, missing, onClose, children }) {
  const queryClient = useQueryClient();
  const [day, setDay] = useState(today);
  const attempt = useRef(newAttempt()).current;

  const save = useMutation({
    mutationFn: async () => {
      const user = await base44.auth.me();
      const when = day === today() ? (attempt.time ??= new Date()) : new Date(`${day}T12:00:00`);
      await keepRecord(base44.entities.VitalSigns, attempt.records, 'vitals', { patient_id: patient.id, measured_at: when.toISOString(), measured_by: user.email, own_values: values }, { ref: attempt.ref });
    },
    onSuccess: () => {
      ['vitalSigns', 'measures'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key, patient.id] }));
      toast.success('Échelle enregistrée');
      onClose();
    },
    onError: (error) => toast.error("L'échelle n'a pas été enregistrée. Votre saisie est conservée.", { description: plainError(error) }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!day || day > today()) toast.error("Indiquez le jour de l'évaluation.");
    else if (!values) toast.error(missing);
    else save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{source}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="echelle-jour">Évalué le</Label>
              <Input id="echelle-jour" type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} className="w-48" />
            </div>
            {children}
            <div role="status" className="rounded-2xl bg-secondary px-4 py-3">
              {values
                ? values.filter((v) => v.text).map((v) => <p key={v.measure_id}><span>{v.name}</span>{' : '}<strong>{v.text}</strong></p>)
                : <p className="text-muted-foreground">{missing}</p>}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Une réponse parmi quelques phrases, chacune avec son code : [[code, phrase]]. */
function Level({ label, levels, value, onChange }) {
  const id = useId();
  return (
    <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value === undefined ? '' : String(value)} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-auto min-h-11 min-w-0 whitespace-normal [&>span]:line-clamp-2"><SelectValue placeholder="Choisir" /></SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)]">
          {levels.map(([code, text]) => <SelectItem key={code} value={String(code)}><span translate="no" className="tabular font-medium">{code}</span>{' '}<span>{text}</span></SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
const numbered = (texts, from) => texts.map((text, i) => [i + from, text]);

export function KatzDialog({ patient, onClose }) {
  const [scores, setScores] = useState({});
  const [hasDementia, setHasDementia] = useState(false);
  const level = (criterion) => (
    <Level key={criterion.id} label={criterion.name} levels={numbered(criterion.levels, 1)} value={scores[criterion.id]} onChange={(score) => setScores((s) => ({ ...s, [criterion.id]: Number(score) }))} />
  );
  return (
    <ScaleDialog
      patient={patient} title="Katz : forfait INAMI" onClose={onClose} values={katzValues(scores, hasDementia)}
      source="Sert à la demande de forfait. INAMI : article 8 (soins à domicile) et annexe 41 (maison de repos)." missing="Répondez aux six premières questions."
    >
      <div className="space-y-2.5">{KATZ.map(level)}</div>
      <fieldset className="space-y-2.5 border-t pt-4">
        <legend className="sr-only">Pour une maison de repos</legend>
        <p className="font-medium">Pour une maison de repos</p>
        <label className="flex min-h-10 cursor-pointer items-center gap-3">
          <Checkbox checked={hasDementia} onCheckedChange={(checked) => setHasDementia(checked === true)} />
          <span>Démence diagnostiquée par un neurologue, un gériatre ou un psychiatre</span>
        </label>
        {!hasDementia && ORIENTATION.map(level)}
      </fieldset>
    </ScaleDialog>
  );
}

const readNumber = (text) => (String(text || '').trim() ? Number(String(text).replace(',', '.')) : undefined);

export function GoldDialog({ patient, onClose }) {
  const [typed, setTyped] = useState({});
  const [chosen, setChosen] = useState({});
  const choose = (id) => (code) => setChosen((c) => ({ ...c, [id]: code }));
  const input = { ...(chosen.mmrc !== undefined && { mmrc: Number(chosen.mmrc) }), ...Object.fromEntries(['ratio', 'fev1', 'cat', 'exacerbations'].map((id) => [id, readNumber(typed[id])])) };
  const field = (id, label, unit) => (
    <div className="space-y-1">
      <Label htmlFor={`gold-${id}`}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={`gold-${id}`} type="number" inputMode="decimal" step="any" min="0" className="w-24 shrink-0" value={typed[id] || ''} onChange={(e) => setTyped((t) => ({ ...t, [id]: e.target.value }))} />
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
    </div>
  );
  return (
    <ScaleDialog
      patient={patient} title="BPCO (GOLD)" onClose={onClose} values={goldValues({ grade: chosen.grade, group: chosen.group, ...input })} source="Rapport GOLD 2027. Vous choisissez le degré et le groupe."
      missing={isGoldPossible(input) ? 'Choisissez le degré et le groupe.' : "Une de ces valeurs n'est pas possible."}
    >
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {field('ratio', 'VEMS/CVF après bronchodilatateur', '%')}
        {field('fev1', 'VEMS après bronchodilatateur', '% de la valeur prédite')}
        {field('exacerbations', 'Exacerbations sur 12 mois', 'avec cortisone, antibiotique ou hôpital')}
        {field('cat', 'Questionnaire CAT', 'sur 40')}
      </div>
      <div className="space-y-2.5">
        <Level label="Essoufflement (mMRC)" levels={numbered(MMRC, 0)} value={chosen.mmrc} onChange={choose('mmrc')} />
        <Level label="Degré GOLD" levels={GOLD_GRADES} value={chosen.grade} onChange={choose('grade')} />
        <Level label="Groupe GOLD" levels={GOLD_GROUPS} value={chosen.group} onChange={choose('group')} />
      </div>
    </ScaleDialog>
  );
}
