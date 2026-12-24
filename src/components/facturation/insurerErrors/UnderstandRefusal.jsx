import React, { useDeferredValue, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorEntry, RefusalSource, useInsurerErrors } from './RefusalExplanation';

/** Un champ, une réponse : un code, un message collé ou quelques mots. */
export default function UnderstandRefusal() {
  const { lib, failed } = useInsurerErrors();
  const [text, setText] = useState('');
  const [confirmed, setConfirmed] = useState([]);
  const wanted = useDeferredValue(text);

  const { codes, doubtful, matches } = useMemo(() => {
    if (!lib || !wanted.trim()) return { codes: [], doubtful: [], matches: [] };
    const read = lib.parseInsurerErrors(wanted);
    const isConfirmed = ({ value }) => confirmed.includes(value);
    const found = [...read.codes, ...read.doubtful.filter(isConfirmed).map(({ value }) => lib.findInsurerError(value))];
    const unsure = read.doubtful.filter((item) => !isConfirmed(item));
    const nothingRead = found.length === 0 && unsure.length === 0;
    return { codes: found, doubtful: unsure, matches: nothingRead ? lib.searchInsurerErrors(wanted) : [] };
  }, [lib, wanted, confirmed]);

  if (failed) return <p className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">La liste des codes n&apos;a pas pu être chargée. Rechargez la page.</p>;

  const isEmpty = codes.length + doubtful.length + matches.length === 0;
  return (
    <div className="max-w-3xl space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="refusal-text">Code, message de la mutuelle ou quelques mots</Label>
        <Textarea
          id="refusal-text" autoFocus rows={2} value={text} placeholder="500423, ou « patient décédé »"
          onChange={(e) => { setText(e.target.value); setConfirmed([]); }}
        />
        <p className="text-sm text-muted-foreground">Le texte reste sur cet appareil.</p>
      </div>

      <div className="space-y-3" aria-live="polite">
        {!lib && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Chargement" />}

        {codes.map((entry) => (
          <div key={entry.code} className="rounded-2xl border bg-card px-4 py-3"><ErrorEntry entry={entry} /></div>
        ))}

        {doubtful.length > 0 && (
          <ul className="divide-y rounded-2xl border bg-card">
            {doubtful.map(({ value, reason, known }) => (
              <li key={value} className="flex items-center gap-3 px-4 py-2.5">
                <p className="min-w-0 flex-1"><span className="tabular font-medium">{value}</span> : {reason.toLowerCase()}, pas un code d&apos;erreur.</p>
                {known && <Button size="sm" variant="outline" onClick={() => setConfirmed([...confirmed, value])}>Expliquer</Button>}
              </li>
            ))}
          </ul>
        )}

        {matches.length > 0 && (
          <ul className="divide-y rounded-2xl border bg-card">
            {matches.map((entry) => (
              <li key={entry.code}>
                <details className="px-4 py-2.5">
                  <summary className="cursor-pointer font-medium">{entry.titre} <span className="tabular text-sm font-normal text-muted-foreground">{entry.code}</span></summary>
                  <div className="pt-1.5"><ErrorEntry entry={entry} hideTitle /></div>
                </details>
              </li>
            ))}
          </ul>
        )}

        {lib && wanted.trim() && isEmpty && (
          <p>
            {/^\D*\d{1,5}\D*$/.test(wanted)
              ? "Un code d'erreur a 6 chiffres. Recopiez-le en entier."
              : "Rien trouvé dans la liste. Essayez un autre mot, ou appelez la mutuelle avec le numéro de la facture."}
          </p>
        )}
      </div>

      {lib && <RefusalSource source={lib.SOURCE} />}
    </div>
  );
}
