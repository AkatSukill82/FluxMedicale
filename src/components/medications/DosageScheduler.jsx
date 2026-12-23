import React, { useId, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { 
  Sun, 
  CloudSun, 
  Moon, 
  Bed,
  Calendar
} from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MOMENTS = [
  { id: 'morning', label: 'Matin', icon: Sun, time: '08:00', color: 'bg-orange-100 text-orange-700' },
  { id: 'noon', label: 'Midi', icon: CloudSun, time: '12:00', color: 'bg-yellow-100 text-yellow-700' },
  { id: 'evening', label: 'Soir', icon: Moon, time: '18:00', color: 'bg-blue-100 text-blue-700' },
  { id: 'night', label: 'Coucher', icon: Bed, time: '22:00', color: 'bg-indigo-100 text-indigo-700' }
];

const PRESETS = [
  { label: '1x1x1 (3x/jour)', schedule: { morning: 1, noon: 1, evening: 1 } },
  { label: '2x2x2 (3x/jour)', schedule: { morning: 2, noon: 2, evening: 2 } },
  { label: '1x0x1 (matin & soir)', schedule: { morning: 1, noon: 0, evening: 1 } },
  { label: '1x2x1', schedule: { morning: 1, noon: 2, evening: 1 } },
  { label: '2x0x2', schedule: { morning: 2, noon: 0, evening: 2 } },
  { label: '1x/jour (matin)', schedule: { morning: 1 } },
  { label: '1x/jour (soir)', schedule: { evening: 1 } },
];

const EMPTY_SCHEDULE = { morning: 0, noon: 0, evening: 0, night: 0 };

const FOOD_LABELS = { before: 'avant repas', during: 'pendant repas', after: 'après repas' };

const scheduleToText = (sched, withFood) => {
  const moments = MOMENTS.filter(m => sched[m.id] > 0).map(m => `${sched[m.id]} ${m.label.toLowerCase()}`);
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

/**
 * Saisie de la posologie. Reprend la posologie et la durée déjà portées par le
 * médicament (duplication, historique) et ne prévient le parent que lors d'une
 * action du médecin : aucune posologie n'est jamais proposée d'office.
 *
 * onChange reçoit { frequency, duration, notes, instructions, schedule } :
 * `notes` ne contient que les consignes libres, `instructions` y ajoute la
 * posologie (attendu par le plan de soins de la consultation).
 */
export default function DosageScheduler({ medication, onChange }) {
  const [initialDuration] = useState(() => parseInitialDuration(medication?.duration));
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE);
  const [posology, setPosology] = useState(medication?.posology || medication?.frequency || '');
  const [instructions, setInstructions] = useState(() => {
    // Les consignes d'une saisie précédente peuvent déjà commencer par la posologie
    const saved = medication?.instructions || '';
    const current = medication?.posology || medication?.frequency || '';
    return current && saved.startsWith(current) ? saved.slice(current.length).replace(/^[\s—-]+/, '') : saved;
  });
  const [duration, setDuration] = useState(initialDuration.value);
  const [durationUnit, setDurationUnit] = useState(initialDuration.unit);
  const [withFood, setWithFood] = useState('indifferent');
  const fieldId = useId();

  const emit = (changes) => {
    const next = { schedule, posology, instructions, duration, durationUnit, ...changes };
    const text = next.posology.trim();
    const notes = next.instructions.trim();
    onChange({
      frequency: text,
      // Une durée illisible reprise d'une ordonnance (« à vie ») reste telle quelle tant qu'elle n'est pas remplacée
      duration: next.duration
        ? `${next.duration} ${next.durationUnit}`
        : ('duration' in changes || initialDuration.value ? '' : (medication?.duration || '')),
      notes,
      instructions: [text, notes].filter(Boolean).join(' — '),
      schedule: next.schedule
    });
  };

  const applySchedule = (newSchedule, food = withFood) => {
    const text = scheduleToText(newSchedule, food);
    setSchedule(newSchedule);
    setPosology(text);
    emit({ schedule: newSchedule, posology: text });
  };

  const handleScheduleChange = (moment, value) => {
    const count = Math.min(10, Math.max(0, parseInt(value, 10) || 0));
    applySchedule({ ...schedule, [moment]: count });
  };

  const applyPreset = (preset) => applySchedule({ ...EMPTY_SCHEDULE, ...preset });

  const handleFoodChange = (food) => {
    setWithFood(food);
    if (Object.values(schedule).some(count => count > 0)) {
      applySchedule(schedule, food);
      return;
    }
    // Posologie saisie en texte : on remplace seulement la mention des repas
    const base = posology.replace(/,?\s*(avant|pendant|après) repas$/, '');
    const text = [base, FOOD_LABELS[food]].filter(Boolean).join(', ');
    setPosology(text);
    emit({ posology: text });
  };

  const totalPerDay = Object.values(schedule).reduce((sum, val) => sum + (val || 0), 0);

  return (
    <Card>
      <CardContent className="p-4 space-y-4">
        <div>
          <Label className="text-sm font-semibold mb-2 block">Schéma posologique</Label>
          <div className="flex flex-wrap gap-2 mb-3">
            {PRESETS.map((preset, idx) => (
              <Button
                key={idx}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset(preset.schedule)}
                className="h-8 text-xs"
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {MOMENTS.map(moment => {
            const Icon = moment.icon;
            const count = schedule[moment.id] || 0;
            return (
              <div key={moment.id}>
                <Label htmlFor={`${fieldId}-${moment.id}`} className="text-xs mb-1 flex items-center gap-1">
                  <Icon className="w-3 h-3" />
                  {moment.label}
                </Label>
                <Input
                  id={`${fieldId}-${moment.id}`}
                  type="number"
                  min="0"
                  max="10"
                  value={schedule[moment.id]}
                  onChange={(e) => handleScheduleChange(moment.id, e.target.value)}
                  className="h-9 text-center text-base font-semibold"
                />
                {count > 0 && (
                  <p className="text-xs text-slate-500 text-center mt-1">{moment.time}</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg">
          <Calendar className="w-5 h-5 text-blue-600" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-blue-900">
              {totalPerDay > 0
                ? `${totalPerDay} ${totalPerDay > 1 ? 'unités' : 'unité'} par jour`
                : 'Choisissez un schéma ou saisissez la posologie ci-dessous'}
            </p>
            {totalPerDay > 0 && (
              <p className="text-xs text-blue-700 mt-0.5">
                {Object.entries(schedule)
                  .filter(([, count]) => count > 0)
                  .map(([moment, count]) => {
                    const m = MOMENTS.find(x => x.id === moment);
                    return `${count} ${m?.label}`;
                  })
                  .join(' • ')}
              </p>
            )}
          </div>
        </div>

        <div>
          <Label htmlFor={`${fieldId}-posology`} className="text-xs mb-1 block">Posologie imprimée sur l'ordonnance *</Label>
          <Input
            id={`${fieldId}-posology`}
            placeholder="Ex : 1 comprimé 3x/jour"
            value={posology}
            aria-invalid={!posology.trim()}
            onChange={(e) => {
              setPosology(e.target.value);
              setSchedule(EMPTY_SCHEDULE);
              emit({ posology: e.target.value, schedule: EMPTY_SCHEDULE });
            }}
            className="h-9 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={`${fieldId}-duration`} className="text-xs mb-1 block">Durée du traitement *</Label>
            <div className="flex gap-2">
              <Input
                id={`${fieldId}-duration`}
                type="number"
                min="1"
                placeholder={!initialDuration.value && medication?.duration ? medication.duration : ''}
                value={duration}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '').replace(/^0+/, '');
                  setDuration(value);
                  emit({ duration: value });
                }}
                className="h-9 flex-1"
              />
              <Select
                value={durationUnit}
                onValueChange={(unit) => {
                  setDurationUnit(unit);
                  emit({ durationUnit: unit });
                }}
              >
                <SelectTrigger className="h-9 w-24" aria-label="Unité de durée">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="jours">jours</SelectItem>
                  <SelectItem value="semaines">semaines</SelectItem>
                  <SelectItem value="mois">mois</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label className="text-xs mb-1 block">Prise par rapport aux repas</Label>
            <Select value={withFood} onValueChange={handleFoodChange}>
              <SelectTrigger className="h-9" aria-label="Prise par rapport aux repas">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="indifferent">Indifférent</SelectItem>
                <SelectItem value="before">Avant repas</SelectItem>
                <SelectItem value="during">Pendant repas</SelectItem>
                <SelectItem value="after">Après repas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <Label htmlFor={`${fieldId}-instructions`} className="text-xs mb-1 block">Instructions supplémentaires</Label>
          <Input
            id={`${fieldId}-instructions`}
            placeholder="Ex : à avaler avec un grand verre d'eau"
            value={instructions}
            onChange={(e) => {
              setInstructions(e.target.value);
              emit({ instructions: e.target.value });
            }}
            className="h-9 text-sm"
          />
        </div>
      </CardContent>
    </Card>
  );
}