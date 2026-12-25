import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MOMENTS = [
  { id: 'morning', label: 'Matin' },
  { id: 'noon', label: 'Midi' },
  { id: 'evening', label: 'Soir' },
  { id: 'night', label: 'Coucher' },
];

const PRESETS = [
  { label: '1x/jour (matin)', schedule: { morning: 1 } },
  { label: '1x/jour (soir)', schedule: { evening: 1 } },
  { label: '1x0x1 (matin & soir)', schedule: { morning: 1, evening: 1 } },
  { label: '1x1x1 (3x/jour)', schedule: { morning: 1, noon: 1, evening: 1 } },
  { label: '2x2x2 (3x/jour)', schedule: { morning: 2, noon: 2, evening: 2 } },
];

const DURATIONS = [['5', 'jours'], ['7', 'jours'], ['10', 'jours'], ['1', 'mois'], ['3', 'mois']];

const EMPTY_SCHEDULE = { morning: 0, noon: 0, evening: 0, night: 0 };

const FOOD_LABELS = { before: 'avant repas', during: 'pendant repas', after: 'après repas' };

const scheduleToText = (sched, withFood) => {
  const moments = MOMENTS.filter((m) => sched[m.id] > 0).map((m) => `${sched[m.id]} ${m.label.toLowerCase()}`);
  if (moments.length === 0) return '';
  const total = Object.values(sched).reduce((sum, val) => sum + (val || 0), 0);
  const text = moments.length === 1 && total === 1 ? `1x/jour (${moments[0]})` : moments.join(', ');
  return FOOD_LABELS[withFood] ? `${text}, ${FOOD_LABELS[withFood]}` : text;
};

const parseInitialDuration = (value) => {
  const match = String(value ?? '').trim().match(/^(\d+)\s*(jours?|j|semaines?|mois)?$/i);
  if (!match) return { value: '', unit: 'jours' };
  const unit = (match[2] || 'jours').toLowerCase();
  return { value: match[1], unit: unit.startsWith('s') ? 'semaines' : unit === 'mois' ? 'mois' : 'jours' };
};

/** Consigne seule : une saisie précédente peut déjà commencer par la posologie. */
const ownInstructions = ({ instructions = '', frequency = '' } = {}) => (
  frequency && instructions.startsWith(frequency) ? instructions.slice(frequency.length).replace(/^[\s—-]+/, '') : instructions);

/**
 * Posologie et durée : un geste chacune. Le reste (repas, consigne, boîtes) attend sous
 * « Préciser ». Ne prévient le parent que lors d'une action du médecin : aucune posologie
 * n'est jamais proposée d'office.
 *
 * onChange reçoit { frequency, duration, notes, quantity }.
 */
export default function DosageScheduler({ medication, onChange }) {
  const [initialDuration] = useState(() => parseInitialDuration(medication?.duration));
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE);
  const [posology, setPosology] = useState(medication?.frequency || '');
  const [instructions, setInstructions] = useState(() => ownInstructions(medication));
  const [duration, setDuration] = useState(initialDuration.value);
  const [durationUnit, setDurationUnit] = useState(initialDuration.unit);
  const [quantity, setQuantity] = useState(String(medication?.quantity || 1));
  const [withFood, setWithFood] = useState('indifferent');
  const [isOpen, setIsOpen] = useState(() => !!ownInstructions(medication) || medication?.quantity > 1);
  const fieldId = useId();

  const emit = (changes) => {
    const next = { posology, instructions, duration, durationUnit, quantity, ...changes };
    onChange({
      frequency: next.posology.trim(),
      // Une durée illisible reprise d'une ordonnance (« à vie ») reste telle quelle tant qu'elle n'est pas remplacée
      duration: next.duration
        ? `${next.duration} ${next.durationUnit}`
        : ('duration' in changes || initialDuration.value ? '' : (medication?.duration || '')),
      notes: next.instructions.trim(),
      quantity: Math.max(1, parseInt(next.quantity, 10) || 1),
    });
  };

  const applySchedule = (newSchedule, food = withFood) => {
    const text = scheduleToText(newSchedule, food);
    setSchedule(newSchedule);
    setPosology(text);
    emit({ posology: text });
  };

  const applyDuration = (value, unit) => {
    setDuration(value);
    setDurationUnit(unit);
    emit({ duration: value, durationUnit: unit });
  };

  const handleFoodChange = (food) => {
    setWithFood(food);
    if (Object.values(schedule).some((count) => count > 0)) {
      applySchedule(schedule, food);
      return;
    }
    // Posologie saisie en texte : on remplace seulement la mention des repas
    const base = posology.replace(/,?\s*(avant|pendant|après) repas$/, '');
    const text = [base, FOOD_LABELS[food]].filter(Boolean).join(', ');
    setPosology(text);
    emit({ posology: text });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-posology`}>Posologie imprimée sur l&apos;ordonnance *</Label>
          <Input
            id={`${fieldId}-posology`}
            placeholder="Ex : 1 comprimé 3x/jour"
            value={posology}
            aria-invalid={!posology.trim()}
            onChange={(e) => {
              setPosology(e.target.value);
              setSchedule(EMPTY_SCHEDULE);
              emit({ posology: e.target.value });
            }}
          />
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <Button key={preset.label} type="button" variant="outline" size="sm" onClick={() => applySchedule({ ...EMPTY_SCHEDULE, ...preset.schedule })}>
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-duration`}>Durée du traitement *</Label>
          <div className="flex gap-2">
            <Input
              id={`${fieldId}-duration`}
              type="number"
              min="1"
              placeholder={!initialDuration.value && medication?.duration ? medication.duration : ''}
              value={duration}
              onChange={(e) => applyDuration(e.target.value.replace(/\D/g, '').replace(/^0+/, ''), durationUnit)}
              className="min-w-0 flex-1"
            />
            <Select value={durationUnit} onValueChange={(unit) => applyDuration(duration, unit)}>
              <SelectTrigger className="w-32 shrink-0" aria-label="Unité de durée"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="jours">jours</SelectItem>
                <SelectItem value="semaines">semaines</SelectItem>
                <SelectItem value="mois">mois</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DURATIONS.map(([value, unit]) => (
              <Button key={`${value}${unit}`} type="button" variant="outline" size="sm" onClick={() => applyDuration(value, unit)}>{`${value} ${unit}`}</Button>
            ))}
          </div>
        </div>
      </div>

      <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <ChevronDown className={isOpen ? 'rotate-180' : undefined} /> Préciser : autre rythme, repas, consigne, boîtes
      </Button>

      {isOpen && (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2 sm:max-w-md">
            {MOMENTS.map((moment) => (
              <div key={moment.id} className="space-y-1">
                <Label htmlFor={`${fieldId}-${moment.id}`} className="text-sm">{moment.label}</Label>
                <Input
                  id={`${fieldId}-${moment.id}`}
                  type="number"
                  min="0"
                  max="10"
                  value={schedule[moment.id]}
                  onChange={(e) => applySchedule({ ...schedule, [moment.id]: Math.min(10, Math.max(0, parseInt(e.target.value, 10) || 0)) })}
                  className="px-2 text-center"
                />
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_7rem]">
            <div className="space-y-1">
              <Label className="text-sm">Repas</Label>
              <Select value={withFood} onValueChange={handleFoodChange}>
                <SelectTrigger aria-label="Prise par rapport aux repas"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="indifferent">Indifférent</SelectItem>
                  <SelectItem value="before">Avant repas</SelectItem>
                  <SelectItem value="during">Pendant repas</SelectItem>
                  <SelectItem value="after">Après repas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${fieldId}-instructions`} className="text-sm">Consigne au patient</Label>
              <Input
                id={`${fieldId}-instructions`}
                placeholder="Ex : à avaler avec un grand verre d'eau"
                value={instructions}
                onChange={(e) => {
                  setInstructions(e.target.value);
                  emit({ instructions: e.target.value });
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${fieldId}-quantity`} className="text-sm">Boîtes</Label>
              <Input
                id={`${fieldId}-quantity`}
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  emit({ quantity: e.target.value });
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
