import React, { useId, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { tr } from '@/i18n/translate';
import { cn } from '@/lib/utils';
import { COMMON_ANALYSES, seriesKey } from '../lab/labData';
import { BASE_MEASURES } from '../measures/measures';
import { baseKey, ownKey } from '../measures/measureSeries';
import { useMyMeasures } from '../measures/useMyMeasures';
import { PROGRAMS } from '../recalls/recalls';
import { CRITERIA, describe, isValidCriterion, labChoices, NOTED, sentence } from './criteria';
import { DRUG_FAMILIES, PROBLEMS, VACCINES } from './vocabulary';

const GROUPS = ['Patient', 'Prévention', 'Santé', 'Mesures', 'Cabinet'];
/** Ce qui se dit « oui / non ». Un seuil se retourne en changeant « au moins » en « au plus ». */
const YES_NO = {
  gender: null, age: null, vaccine: ['Reçu', 'Pas reçu'], vaccineDue: ['Dépassé', 'Aucun dépassé'], screening: ['Fait', 'Pas fait'], problem: ['Présent', 'Absent'],
  coded: ['Codée', 'Sans code'], noted: ['Noté', 'Pas noté'], kidney: ['Oui', 'Non'],
  diagnosis: ['Posé', 'Pas posé'], drug: ['Oui', 'Non'], drugCount: ['Au moins', 'Moins de'], allergy: ['Présente', 'Absente'],
  lab: ['Faite', 'Pas faite'], measure: ['Mesurée', 'Pas mesurée'], visit: ['Vu', 'Pas vu'], dmg: ['Oui', 'Non'], bim: ['Oui', 'Non'], insurer: ['Oui', 'Non'], city: ['Oui', 'Non'],
};
/** Ceux-là se refont chaque automne ; les autres se cherchent d'abord à tout moment. */
const SEASONAL = ['GRIPPE', 'COVID'];
const numberOf = (text) => { const value = Number.parseFloat(String(text).replace(',', '.')); return Number.isFinite(value) ? value : undefined; };
const unique = (list) => [...new Set(list.filter(Boolean).map((v) => v.trim()))].sort((a, b) => a.localeCompare(b, 'fr'));

function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-3xl bg-secondary p-1">
      {options.map(([key, text]) => (
        <button
          key={String(key)} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={cn('min-h-10 flex-1 whitespace-nowrap rounded-full px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', value === key && 'bg-card font-medium')}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Pick({ label, value, onChange, options }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

function NumberField({ label, value, onChange, unit }) {
  const id = useId();
  const [text, setText] = useState(value === undefined ? '' : String(value).replace('.', ','));
  return (
    <div>
      <Label htmlFor={id} className="mb-2 block">{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} inputMode="decimal" className="w-24" value={text} onChange={(e) => { setText(e.target.value); onChange(numberOf(e.target.value)); }} />
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </div>
    </div>
  );
}

/** Les choix se lisent dans la langue de l'interface, et le critère garde le nom français : il se relit dans les deux. */
function TextField({ label, value, onChange, choices = [], placeholder, help }) {
  const id = useId();
  const chosen = (text) => choices.find((choice) => tr(choice) === text) ?? text;
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} list={`${id}-liste`} value={choices.includes(value) ? tr(value) : value || ''} onChange={(e) => onChange(chosen(e.target.value))} placeholder={placeholder} autoComplete="off" />
      <datalist id={`${id}-liste`}>{choices.map((choice) => <option key={choice} value={tr(choice)} />)}</datalist>
      {help && <p className="mt-1 text-sm text-muted-foreground">{help}</p>}
    </div>
  );
}

const PERIODS = [['ever', 'À tout moment'], ['season', 'Depuis le 1er septembre'], ['last', 'Depuis une durée'], ['since', 'Depuis une date'], ['between', 'Entre deux dates']];

function PeriodField({ value, onChange, first }) {
  const id = useId();
  const when = value?.when || 'ever';
  const choose = (next) => onChange({
    ever: first ? { when: 'ever' } : null, season: { when: 'season' }, last: { when: 'last', count: 12, unit: 'months' }, since: { when: 'since', from: '' }, between: { when: 'between', from: '', to: '' }, now: null,
  }[next] ?? null);
  const options = first ? [['now', first], ...PERIODS] : PERIODS;
  return (
    <div className={cn('grid gap-4', ['last', 'since', 'between'].includes(when) && 'sm:grid-cols-2')}>
      <Pick label="Quand" value={first && !value ? 'now' : when} onChange={choose} options={options} />
      {when === 'last' && (
        <div className="flex items-end gap-2">
          <NumberField key={when} label="Durée" value={value.count} onChange={(count) => onChange({ ...value, count })} />
          <div className="w-28"><Pick label="Unité" value={value.unit} onChange={(unit) => onChange({ ...value, unit })} options={[['months', 'mois'], ['years', 'ans']]} /></div>
        </div>
      )}
      {(when === 'since' || when === 'between') && (
        <div>
          <Label htmlFor={`${id}-du`}>{when === 'since' ? 'Depuis le' : 'Du'}</Label>
          <Input id={`${id}-du`} type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
        </div>
      )}
      {when === 'between' && (
        <div className="sm:col-start-2">
          <Label htmlFor={`${id}-au`}>Au</Label>
          <Input id={`${id}-au`} type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
        </div>
      )}
    </div>
  );
}

const OPS = [['done', 'Faite, quelle que soit la valeur'], ['above', 'Au moins'], ['below', 'Au plus'], ['between', 'Entre']];
const unitText = (unit) => (unit ? ` (${unit})` : '');

function ValueFields({ criterion: c, set, ops }) {
  return (
    <>
      <Pick label="Condition" value={c.op} onChange={(op) => set({ op, ...(op !== 'done' && { not: false }) })} options={ops} />
      {['above', 'below', 'between'].includes(c.op) && (
        <div className="flex flex-wrap gap-4">
          <NumberField label={c.op === 'between' ? 'De' : 'Valeur'} value={c.value} onChange={(value) => set({ value })} unit={c.op === 'between' ? '' : c.unit} />
          {c.op === 'between' && <NumberField label="À" value={c.value2} onChange={(value2) => set({ value2 })} unit={c.unit} />}
        </div>
      )}
    </>
  );
}

function Fields({ criterion: c, set, records }) {
  const { measures } = useMyMeasures();
  const patients = records.Patient || [];
  switch (c.type) {
    case 'age': return (
      <div className="flex flex-wrap gap-4">
        <NumberField label="À partir de" value={c.min} onChange={(min) => set({ min })} unit="ans" />
        <NumberField label="Jusqu'à (facultatif)" value={c.max} onChange={(max) => set({ max })} unit="ans" />
      </div>
    );
    case 'gender': return <Segmented label="Sexe" value={c.value} onChange={(value) => set({ value })} options={[['female', 'Femmes'], ['male', 'Hommes']]} />;
    case 'vaccine': return (
      <>
        <Pick label="Vaccin" value={c.vaccine} onChange={(vaccine) => set({ vaccine, text: '', period: SEASONAL.includes(vaccine) ? { when: 'season' } : null })} options={[...VACCINES.map((v) => [v.id, v.label]), ['AUTRE', 'Autre vaccin']]} />
        {c.vaccine === 'AUTRE' && <TextField label="Nom du vaccin" value={c.text} onChange={(text) => set({ text })} choices={unique((records.Vaccination || []).map((v) => v.vaccine_name))} />}
      </>
    );
    case 'screening': return <Pick label="Dépistage" value={c.program} onChange={(program) => set({ program })} options={Object.entries(PROGRAMS).map(([key, { label }]) => [key, label])} />;
    case 'problem': return <TextField label="Maladie, antécédent ou code CIM-10" value={c.text} onChange={(text) => set({ text })} choices={PROBLEMS} help="Lu dans les antécédents. « Pas de diabète », une suspicion ou un antécédent familial ne comptent pas." />;
    case 'coded': return <TextField label="Maladie ou code" value={c.text} onChange={(text) => set({ text })} choices={PROBLEMS} help="Seul un code compte : celui d'un antécédent, ou d'un diagnostic en consultation." />;
    case 'noted': return <Pick label="Ce qui est noté" value={c.what} onChange={(what) => set({ what })} options={Object.entries(NOTED).map(([key, { label }]) => [key, label])} />;
    case 'diagnosis': return <TextField label="Diagnostic" value={c.text} onChange={(text) => set({ text })} choices={PROBLEMS} placeholder="Angine" help="Lu dans le champ « Diagnostic » des consultations." />;
    case 'drug': return (
      <>
        <Pick label="Médicament" value={c.family} onChange={(family) => set({ family, text: '' })} options={[...DRUG_FAMILIES.map((f) => [f.id, f.label]), ['nom', 'Un médicament précis']]} />
        {c.family === 'nom' && <TextField label="Nom ou substance" value={c.text} onChange={(text) => set({ text })} placeholder="Rivaroxaban" />}
      </>
    );
    case 'drugCount': return <NumberField label="Nombre de médicaments en cours" value={c.min} onChange={(min) => set({ min })} />;
    case 'allergy': return <TextField label="Allergie (vide : n'importe laquelle)" value={c.text} onChange={(text) => set({ text })} placeholder="Pénicilline" />;
    case 'lab': {
      const found = labChoices(records.LabResult);
      const choices = [...found, ...COMMON_ANALYSES.filter((a) => !found.some((f) => seriesKey(f) === seriesKey(a)))];
      return (
        <>
          <Pick label="Analyse" value={seriesKey(c)} onChange={(key) => { const { name, unit } = choices.find((a) => seriesKey(a) === key); set({ name, unit }); }} options={choices.map((a) => [seriesKey(a), `${a.name}${unitText(a.unit)}`])} />
          <ValueFields criterion={c} set={set} ops={[...OPS, ['abnormal', 'Hors des normes du labo']]} />
        </>
      );
    }
    case 'measure': {
      const written = (records.VitalSigns || []).flatMap((v) => v.own_values || []).filter((v) => Number.isFinite(v.value));
      const own = new Map([...measures.filter((m) => m.kind !== 'choix'), ...written].map((m) => [ownKey(m), { key: ownKey(m), name: m.name, unit: m.unit || '' }]));
      const choices = [...BASE_MEASURES.filter((m) => m.field).map((m) => ({ key: baseKey(m.id), name: m.name, unit: m.unit })), ...own.values()];
      return (
        <>
          <Pick label="Mesure" value={c.key} onChange={(key) => set(choices.find((m) => m.key === key))} options={choices.map((m) => [m.key, `${m.name}${unitText(m.unit)}`])} />
          <ValueFields criterion={c} set={set} ops={[['done', 'Mesurée, quelle que soit la valeur'], ...OPS.slice(1)]} />
        </>
      );
    }
    case 'visit': return <NumberField label="Au moins combien de fois" value={c.min} onChange={(min) => set({ min })} />;
    case 'insurer': return <TextField label="Mutuelle" value={c.text} onChange={(text) => set({ text })} choices={unique(patients.map((p) => p.mutuelle))} />;
    case 'city': return <TextField label="Commune ou code postal" value={c.text} onChange={(text) => set({ text })} choices={unique(patients.flatMap((p) => (p.address || []).map((a) => a?.city)))} />;
    default: return null;
  }
}

/**
 * Choisir ou changer un critère.
 *
 * @param {object} [criterion]  à changer ; sinon un nouveau
 * @param {object} records      fiches déjà lues, pour proposer ce qui existe dans les dossiers
 */
export default function CriterionDialog({ criterion, records, title, onSave, onRemove, onClose }) {
  const id = useId();
  const [draft, setDraft] = useState(criterion || null);
  const kind = draft && CRITERIA[draft.type];
  const set = (change) => setDraft((d) => ({ ...d, ...change }));
  const isValid = isValidCriterion(draft);
  const hasThreshold = draft?.op && draft.op !== 'done';

  const submit = (event) => {
    event.preventDefault();
    if (isValid) onSave(JSON.parse(JSON.stringify({ ...draft, not: draft.not || undefined })));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription role="status">{kind ? (isValid ? `${sentence(describe(draft))}.` : 'Complétez le critère.') : 'Choisissez ce que vous cherchez.'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor={`${id}-type`}>Critère</Label>
              <Select value={draft?.type || ''} onValueChange={(type) => setDraft({ type, ...CRITERIA[type].draft })}>
                <SelectTrigger id={`${id}-type`}><SelectValue placeholder="Choisir" /></SelectTrigger>
                <SelectContent>
                  {GROUPS.map((group) => (
                    <SelectGroup key={group}>
                      <SelectLabel>{group}</SelectLabel>
                      {Object.entries(CRITERIA).filter(([, k]) => k.group === group).map(([type, k]) => <SelectItem key={type} value={type}>{k.label}</SelectItem>)}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {draft && (
              <React.Fragment key={draft.type}>
                <Fields criterion={draft} set={set} records={records} />
                {'period' in kind.draft && <PeriodField value={draft.period} onChange={(period) => set({ period })} first={draft.type === 'drug' ? 'En ce moment' : null} />}
                {YES_NO[draft.type] && !hasThreshold && (
                  <Segmented label="Réponse cherchée" value={!!draft.not} onChange={(not) => set({ not })} options={[[false, YES_NO[draft.type][0]], [true, YES_NO[draft.type][1]]]} />
                )}
              </React.Fragment>
            )}
          </div>
          <DialogFooter>
            {onRemove && <Button type="button" variant="ghost" onClick={onRemove} className="sm:mr-auto"><Trash2 /> Retirer</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={!isValid}>{criterion ? 'Appliquer' : 'Ajouter'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
