import React, { useEffect, useState } from 'react';
import { addDays, format } from 'date-fns';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { actOf, RHYTHMS } from './acts';
import ActPicker from './ActPicker';
import { useNursingAction } from './useNursing';

const day = (date) => format(date, 'yyyy-MM-dd');

/** Le médecin demande un soin : quoi, quand, et combien de temps. Sa demande est la prescription que l'infirmière suit. */
export default function OrderForm({ patient, onDirtyChange, onDone }) {
  const [act, setAct] = useState('');
  const [details, setDetails] = useState('');
  const [first, setFirst] = useState(() => day(new Date()));
  const [every, setEvery] = useState(0);
  const [last, setLast] = useState(() => day(addDays(new Date(), 14)));
  const [isUrgent, setIsUrgent] = useState(false);
  // Un nouvel essai après une coupure ne demande pas deux fois.
  const [ref] = useState(() => crypto.randomUUID());
  const save = useNursingAction('Soin demandé', "Le soin n'a pas été demandé");
  const isDirty = !!act || !!details.trim();
  useEffect(() => { onDirtyChange(isDirty); }, [isDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const { hint, detailed } = act ? actOf(act) : {};
  const submit = (event) => {
    event.preventDefault();
    save.mutate({
      action: 'order', patient_id: patient.id, ref, acte: act, precisions: details, le: first, tous_les: every, ...(every > 0 && { jusqu_au: last }), urgent: isUrgent,
    }, { onSuccess: onDone });
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      <ActPicker label="Soin à demander" chosen={act ? [act] : []} onToggle={(key) => setAct(key === act ? '' : key)} />
      <div className="space-y-1">
        <Label htmlFor="demande-precisions">{detailed ? 'Précisions' : 'Précisions, si utile'}</Label>
        <Textarea id="demande-precisions" rows={2} required={detailed} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={hint || "Ce qu'il faut savoir ou surveiller"} className="min-h-0 resize-none py-2.5 [field-sizing:content]" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="demande-debut">{every > 0 ? 'À partir du' : 'Quel jour'}</Label>
          <Input id="demande-debut" type="date" required min={day(new Date())} value={first} onChange={(e) => setFirst(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="demande-rythme">Combien de fois</Label>
          <Select value={String(every)} onValueChange={(value) => setEvery(Number(value))}>
            <SelectTrigger id="demande-rythme"><SelectValue /></SelectTrigger>
            <SelectContent>{RHYTHMS.map(([value, label]) => <SelectItem key={value} value={String(value)}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {every > 0 && (
          <div className="space-y-1">
            <Label htmlFor="demande-fin">{"Jusqu'au"}</Label>
            <Input id="demande-fin" type="date" required min={first} value={last} onChange={(e) => setLast(e.target.value)} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <label className="flex min-h-9 cursor-pointer items-center gap-3"><Checkbox checked={isUrgent} onCheckedChange={(on) => setIsUrgent(on === true)} /> Urgent</label>
        <Button type="submit" size="lg" disabled={!act || (detailed && !details.trim()) || save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Send />} Demander le soin
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{"Les infirmières de votre cabinet sont prévenues. Votre demande vaut prescription : l'infirmière la suit telle quelle."}</p>
    </form>
  );
}
