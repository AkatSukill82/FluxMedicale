import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** Un libellé, sa case et ce qui ne va pas, alignés de la même façon dans toute la fiche. */
export function Field({ id, label, error, className, children }) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-2 block">{label}</Label>
      {children}
      {error && <p id={`${id}-erreur`} role="alert" className="mt-1.5 text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function TextField({ id, label, error, className, onChange, ...input }) {
  return (
    <Field id={id} label={label} error={error} className={className}>
      <Input
        id={id} autoComplete="off" onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error} aria-describedby={error ? `${id}-erreur` : undefined}
        className={cn(error && 'border-red-700')} {...input}
      />
    </Field>
  );
}

/** @param {[string, string][]} options  valeur et libellé */
export function ChoiceField({ id, label, error, className, value, onChange, options, placeholder }) {
  return (
    <Field id={id} label={label} error={error} className={className}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-erreur` : undefined} className={cn(error && 'border-red-700')}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </Field>
  );
}
