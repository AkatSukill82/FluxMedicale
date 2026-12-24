import { Checkbox } from '@/components/ui/checkbox';
import { statusNote } from './tarifs';
import { useRememberStatus } from './usePatientStatus';

const CHOICES = [
  { name: 'preferential', label: 'Patient BIM' },
  { name: 'hasDmg', label: 'DMG chez vous ou dans votre cabinet', factor: 'dmg' },
  { name: 'careTrajectory', label: 'Trajet de soins', factor: 'careTrajectory' },
  { name: 'chronic', label: 'Affection chronique', factor: 'chronic' },
  { name: 'palliative', label: 'Soins palliatifs à domicile', factor: 'palliative' },
];

/** Ce qui change la part du patient. On ne montre que ce qui compte pour les prestations choisies. */
export default function SituationChoices({ patient, situation, status, factors, date, onChange }) {
  const remember = useRememberStatus(patient);
  const change = (changes) => {
    onChange(changes);
    remember(changes);
  };

  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-2" role="group" aria-label="Situation du patient">
        {CHOICES.filter(({ factor }) => !factor || factors.includes(factor)).map(({ name, label }) => (
          <label key={name} className="flex cursor-pointer items-center gap-2.5">
            <Checkbox checked={!!situation[name]} onCheckedChange={(on) => change({ [name]: on === true })} />
            {label}
          </label>
        ))}
      </div>
      <p className="text-muted-foreground">{statusNote(status, { isManual: situation.isManual, needsDmg: factors.includes('dmg'), date })}</p>
    </div>
  );
}
