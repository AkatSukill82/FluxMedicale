import React, { useState } from 'react';
import { History, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import EmptyState from '../EmptyState';
import { Calls, Counts, TypeAndPeriod, TypeBadge, Zone } from './GardeParts';
import { debutPeriode, estActive, formatDate } from './gardeLook';

const has = (text, words) => text?.toLowerCase().includes(words);
const FIRST_CALLS = 3;

function PastGarde({ garde }) {
  const [showsAll, setShowsAll] = useState(false);
  const calls = garde.appels || [];
  return (
    <li className="space-y-2 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold">{formatDate(garde.date_debut, 'd MMMM yyyy')}</span> <TypeBadge garde={garde} /></span>
        <Counts garde={garde} />
      </div>
      <Zone garde={garde} />
      {calls.length > 0 && <Calls calls={showsAll ? calls : calls.slice(0, FIRST_CALLS)} />}
      {!showsAll && calls.length > FIRST_CALLS && <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setShowsAll(true)}>Voir les {calls.length} appels</Button>}
    </li>
  );
}

/** Les gardes passées, à chercher par zone, patient ou motif. */
export default function GardeHistory({ gardes, type, onType, period, onPeriod }) {
  const [search, setSearch] = useState('');
  const words = search.trim().toLowerCase();
  const start = debutPeriode(period);
  const past = gardes.filter((g) => new Date(g.date_fin) < new Date() && estActive(g));
  const shown = past.filter((g) => (type === 'all' || g.type_garde === type)
    && (!start || new Date(g.date_debut) >= start)
    && (!words || has(g.zone_garde, words) || has(g.cercle_nom, words) || g.appels?.some((a) => has(a.patient_nom, words) || has(a.motif, words))));

  if (past.length === 0) return <EmptyState icon={History} tone="encre" title="Pas encore de garde passée" text="Vos gardes terminées et leurs appels se retrouvent ici." className="rounded-3xl bg-secondary/60" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full sm:min-w-60 sm:flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" placeholder="Zone, patient ou motif" aria-label="Chercher une garde" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-full border-0 bg-secondary pl-10" />
        </div>
        <TypeAndPeriod type={type} onType={onType} period={period} onPeriod={onPeriod} />
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={History} tone="encre" title="Aucune garde ne correspond" className="rounded-3xl bg-secondary/60">
          <Button variant="outline" onClick={() => { setSearch(''); onType('all'); onPeriod('all'); }}>Tout montrer</Button>
        </EmptyState>
      ) : <ul className="divide-y rounded-3xl border bg-card">{shown.map((garde) => <PastGarde key={garde.id} garde={garde} />)}</ul>}
    </div>
  );
}
