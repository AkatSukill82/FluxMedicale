import React, { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { checkInami, formatInami, inamiDigits } from '@/lib/inami';
import { ALL_SPECIALTIES, findSpecialty, specialtyFromInami } from '../../data/specialites';

/**
 * Qui est ce médecin pour l'INAMI. Le numéro donne la spécialité ; le médecin peut la changer.
 *
 * @param {{ numero_inami: string, specialite: string, accredite: boolean }} value
 * @param {(changes: object) => void} onChange
 * @param {boolean} [isNumberLocked]  déjà enregistré : seul l'administrateur le corrige
 */
export default function IdentityFields({ value, onChange, isNumberLocked = false }) {
  const id = useId();
  const digits = inamiDigits(value.numero_inami);
  const { error, warning } = checkInami(value.numero_inami);
  const changeNumber = (text) => {
    const found = inamiDigits(text).length === 11 && !value.specialite && specialtyFromInami(inamiDigits(text));
    onChange({ numero_inami: text, ...(found && { specialite: found.name }) });
  };

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-inami`}>Numéro INAMI</Label>
        <Input
          id={`${id}-inami`} inputMode="numeric" autoComplete="off" placeholder="1-23456-78-901" className="tabular"
          value={value.numero_inami} disabled={isNumberLocked} aria-describedby={`${id}-inami-note`}
          onChange={(e) => changeNumber(e.target.value)}
          onBlur={() => digits.length === 11 && onChange({ numero_inami: formatInami(digits) })}
        />
        <p id={`${id}-inami-note`} className={`text-sm ${digits.length >= 11 && error ? 'text-destructive' : 'text-muted-foreground'}`}>
          {isNumberLocked
            ? "Seul l'administrateur peut le corriger : il signe vos ordonnances."
            : (digits.length >= 11 && (error || warning)) || 'Il figure sur vos ordonnances et vos attestations.'}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-specialite`}>Spécialité</Label>
        <Select value={value.specialite} onValueChange={(specialite) => onChange({ specialite })}>
          <SelectTrigger id={`${id}-specialite`}><SelectValue placeholder="Choisir" /></SelectTrigger>
          <SelectContent>
            {/* Un ancien compte peut avoir un texte libre : il reste affiché. */}
            {value.specialite && !findSpecialty(value.specialite) && <SelectItem value={value.specialite}>{value.specialite}</SelectItem>}
            {ALL_SPECIALTIES.map(({ name, label }) => <SelectItem key={name} value={name}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <label className="flex cursor-pointer items-center gap-3 sm:col-span-2">
        <Checkbox checked={value.accredite} onCheckedChange={(on) => onChange({ accredite: on === true })} />
        Je suis accrédité par l&apos;INAMI
      </label>
    </div>
  );
}
