import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ICPC2_CHAPTERS, searchICPC2 } from '@/lib/icpc2Data';
import DiagnosisCodeSearch from './DiagnosisCodeSearch';

/** Codes du motif et du diagnostic : facultatifs, donc repliés tant qu'on ne les demande pas. */
export default function CodingFields({ reason, onReason, diagnosisCodes, onDiagnosisCodes }) {
  const [query, setQuery] = useState('');
  const results = query.length >= 2 ? searchICPC2(query) : [];
  const count = diagnosisCodes.length + (reason.icpc2_code ? 1 : 0);

  return (
    <details className="rounded-2xl border bg-card px-4 py-2.5 text-sm">
      <summary className="cursor-pointer font-medium">
        {count > 0 ? `Codes du motif et du diagnostic (${count})` : 'Ajouter un code CISP ou CIM-10'}
      </summary>
      <div className="grid gap-5 pb-2 pt-3 2xl:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="consultation-icpc2">Code du motif (ICPC-2)</Label>
          <Input id="consultation-icpc2" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Toux, R05…" />
          {results.length > 0 && (
            <ul className="max-h-56 overflow-y-auto rounded-xl border">
              {results.map((item) => (
                <li key={item.code}>
                  <button
                    type="button"
                    className="flex w-full items-baseline gap-3 px-3 py-2 text-left hover:bg-accent"
                    onClick={() => { onReason(item); setQuery(''); }}
                  >
                    <span className="tabular w-10 shrink-0 font-semibold">{item.code}</span>
                    <span>{item.label} <span className="text-muted-foreground">({ICPC2_CHAPTERS[item.chapter]})</span></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {reason.icpc2_code && <p>Code retenu : <strong>{reason.icpc2_code}</strong>, {reason.icpc2_label}</p>}
        </div>
        <div className="space-y-2">
          <p className="font-medium">Code du diagnostic</p>
          <DiagnosisCodeSearch value={diagnosisCodes} onChange={onDiagnosisCodes} codeSystem="both" />
        </div>
      </div>
    </details>
  );
}
