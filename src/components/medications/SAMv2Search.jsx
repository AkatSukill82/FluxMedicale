import React, { useDeferredValue, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Plus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCents } from '@/lib/money';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import DrugFacts, { DrugFlags, SamDate } from './DrugFacts';
import { useSam } from './useSam';

const nameOf = (med) => med.product_name || med.nom_produit || med.name;

function Result({ med, isChosen, isFirst, isOpen, onToggle, onAdd }) {
  const terms = med.reimbursement;
  return (
    <li className={cn('p-3', isChosen && 'bg-accent')}>
      <div className="flex items-start gap-3">
        <button type="button" aria-expanded={isOpen} onClick={onToggle} className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown aria-hidden="true" className={cn('mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform', !isOpen && '-rotate-90')} />
          <span className="min-w-0">
            <span className="block break-words font-medium" translate="no">{med.product_name}</span>
            <span className="block break-words text-sm text-muted-foreground" translate="no">{med.substance_name}</span>
            <DrugFlags med={med} />
          </span>
        </button>
        <div className="shrink-0 text-right text-sm tabular-nums">
          {Number.isFinite(med.public_price) && <p className="font-medium">{formatCents(med.public_price)}</p>}
          {terms && !terms.varies && !med.chapter_iv?.required && <p className="text-xs text-muted-foreground">Patient : {formatCents(terms.patient_share)}</p>}
        </div>
        <div className="shrink-0 text-center">
          <Button type="button" size="sm" onClick={onAdd} disabled={isChosen} aria-label={isChosen ? `${med.product_name} déjà ajouté` : `Ajouter ${med.product_name}`}>
            <Plus /><span className="hidden sm:inline">{isChosen ? 'Ajouté' : 'Ajouter'}</span>
          </Button>
          {isFirst && <p className="mt-1 text-xs text-muted-foreground [@media(pointer:coarse)]:hidden">ou touche Entrée</p>}
        </div>
      </div>
      {isOpen && <div className="mt-3 border-t pt-3 sm:pl-6"><DrugFacts med={med} /></div>}
    </li>
  );
}

/**
 * Recherche dans la liste officielle des médicaments. Tout se passe dans l'app : rien de ce qui est tapé ne sort.
 *
 * @param {(medication: object) => void} onSelect
 * @param {object[]} [selectedMedications]  déjà choisis
 * @param {React.ReactNode} [whenEmpty]  affiché tant que rien n'est tapé
 */
export default function SAMv2Search({ onSelect, selectedMedications = [], whenEmpty = null }) {
  const { base, isError, retry } = useSam();
  const [query, setQuery] = useState('');
  const [openCnk, setOpenCnk] = useState(null);
  const typed = query.trim();
  const hasQuery = typed.length >= 2;
  const asked = useDeferredValue(typed);
  const { total, results } = useMemo(() => base?.search(asked) || { total: 0, results: [] }, [base, asked]);
  const isReady = isError || (!!base && asked === typed);

  const isChosen = (med) => selectedMedications.some((m) => (m.cnk ? String(m.cnk) === med.cnk : nameOf(m) === med.product_name));
  const firstResult = isReady ? results.find((med) => !isChosen(med)) : null;
  const add = (med) => {
    onSelect(med);
    setQuery('');
    setOpenCnk(null);
  };
  /** Prescrit en DCI, préparation, produit absent de la liste : le médecin garde ce qu'il a tapé. */
  const addTyped = () => add({ product_name: typed, source: 'manual' });
  const canAddTyped = hasQuery && isReady && !results.some((med) => med.product_name.toLowerCase() === typed.toLowerCase());

  /** Entrée ajoute le premier résultat, jamais une liste encore en train de changer. */
  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!hasQuery) return;
    if (firstResult) add(firstResult);
    else if (canAddTyped && results.length === 0) addTyped();
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Rechercher un médicament"
          placeholder="Nom, substance ou code CNK"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          className="h-12 pl-10 text-lg"
        />
      </div>

      {!hasQuery && whenEmpty}

      {hasQuery && isError && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            La liste des médicaments n&apos;a pas pu être chargée.
            <Button variant="outline" size="sm" onClick={() => retry()}>Réessayer</Button>
          </AlertDescription>
        </Alert>
      )}
      {hasQuery && !isError && !isReady && <p role="status" className="text-sm text-muted-foreground">Recherche…</p>}
      {hasQuery && results.length > 0 && (
        <ul aria-label="Médicaments trouvés" className="max-h-[28rem] divide-y overflow-y-auto rounded-2xl border bg-card">
          {results.map((med) => (
            <Result
              key={med.cnk} med={med} isChosen={isChosen(med)} isFirst={med === firstResult}
              isOpen={openCnk === med.cnk} onToggle={() => setOpenCnk(openCnk === med.cnk ? null : med.cnk)} onAdd={() => add(med)}
            />
          ))}
        </ul>
      )}
      {hasQuery && isReady && !isError && results.length === 0 && (
        <p role="status" className="text-sm">Aucun médicament vendu en Belgique ne porte ce nom. Vérifiez l&apos;orthographe, ou cherchez la substance.</p>
      )}
      {hasQuery && total > results.length && (
        <p className="text-sm text-muted-foreground">{results.length} boîtes sur {total}. Ajoutez le dosage pour préciser.</p>
      )}
      {canAddTyped && (
        <Button type="button" variant={results.length ? 'ghost' : 'outline'} size={results.length ? 'sm' : 'default'} className="h-auto min-h-10 max-w-full whitespace-normal break-words py-2 text-left" onClick={addTyped}>
          <Plus /> Ajouter « {typed} » tel quel
        </Button>
      )}
      {hasQuery && <SamDate base={base} />}
    </div>
  );
}
