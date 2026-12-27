import React from 'react';
import { Input } from '@/components/ui/input';

export const NO_DATE = { day: '', month: '', year: '' };

/** « 2026-12-25 », ou '' si cette date n'existe pas ou n'est pas passée. */
export const isoDate = ({ day, month, year }) => {
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date && time < Date.now() ? date : '';
};

/** Date de naissance en trois champs, sans calendrier à faire défiler. `ref` : le premier champ. */
const BirthDate = React.forwardRef(function BirthDate({ texts, value, onChange }, ref) {
  return (
    <fieldset>
      <legend className="mb-2 text-xl font-medium">{texts.birthDate}</legend>
      <div className="grid grid-cols-[1fr_1fr_1.5fr] gap-3">
        {[['day', 2], ['month', 2], ['year', 4]].map(([part, length]) => (
          <label key={part} className="text-lg text-muted-foreground">
            {texts[part]}
            <Input
              ref={part === 'day' ? ref : undefined} inputMode="numeric" autoComplete="off" maxLength={length} value={value[part]}
              onChange={(event) => { const typed = event.target.value.replace(/\D/g, '').slice(0, length); onChange((current) => ({ ...current, [part]: typed })); }}
              className="tabular h-16 rounded-2xl text-center text-2xl font-semibold"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
});
export default BirthDate;
