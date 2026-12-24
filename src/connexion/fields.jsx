import React, { useId, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const TALL = 'h-[3.375rem] rounded-2xl text-lg';

/** Minimum de Base44 : 8. Douze pour un dossier médical. */
export const MIN_PASSWORD = 12;
/** Au-delà, Base44 refuse le mot de passe (72 octets). */
export const passwordProblem = (password) => {
  if (password.length < MIN_PASSWORD) return `Il faut au moins ${MIN_PASSWORD} caractères.`;
  if (new TextEncoder().encode(password).length > 72) return 'Ce mot de passe est trop long.';
  return null;
};

function Field({ label, hint, error, children }) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={cn('mt-2 leading-snug', error ? 'font-medium text-red-700' : 'text-muted-foreground')}>{note}</p>}
    </div>
  );
}

export const EmailField = React.forwardRef(({ label = 'Adresse e-mail', hint, error, ...props }, ref) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => (
      <Input
        ref={ref} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
        className={TALL} {...field} {...props}
      />
    )}
  </Field>
));
EmailField.displayName = 'EmailField';

export const PasswordField = React.forwardRef(({ label = 'Mot de passe', hint, error, autoComplete = 'current-password', ...props }, ref) => {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const checkCaps = (event) => setCapsLock(Boolean(event.getModifierState?.('CapsLock')));

  return (
    <Field label={label} hint={capsLock ? 'Les majuscules sont verrouillées.' : hint} error={error}>
      {(field) => (
        <div className="relative">
          <Input
            ref={ref} type={visible ? 'text' : 'password'} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false}
            className={cn(TALL, 'pr-14')} onKeyDown={checkCaps} onKeyUp={checkCaps} {...field} {...props}
          />
          <button
            type="button"
            aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            onClick={() => setVisible(!visible)}
            className="absolute inset-y-0 right-1 my-auto grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      )}
    </Field>
  );
});
PasswordField.displayName = 'PasswordField';

export const TextField = React.forwardRef(({ label, hint, error, onChange, ...props }, ref) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => <Input ref={ref} type="text" className={cn(TALL, 'tabular')} onChange={(event) => onChange(event.target.value)} {...field} {...props} />}
  </Field>
));
TextField.displayName = 'TextField';

export const CodeField = React.forwardRef(({ label = 'Code à 6 chiffres', hint, error, onChange, ...props }, ref) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => (
      <Input
        ref={ref} type="text" inputMode="numeric" autoComplete="one-time-code"
        className={cn(TALL, 'tabular text-center text-2xl font-semibold tracking-[0.35em]')}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))} {...field} {...props}
      />
    )}
  </Field>
));
CodeField.displayName = 'CodeField';

export function SubmitButton({ busy, children }) {
  return (
    <Button type="submit" size="lg" className="h-[3.375rem] w-full rounded-2xl text-lg" disabled={busy} aria-busy={busy}>
      {busy && <Loader2 className="animate-spin" />} {children}
    </Button>
  );
}

export const TextButton = ({ className, ...props }) => (
  <button
    type="button"
    className={cn('min-h-10 rounded-lg text-left font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', className)}
    {...props}
  />
);
