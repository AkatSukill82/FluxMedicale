import React, { useDeferredValue, useMemo, useState } from 'react';
import { AlertTriangle, Info, Pill, Search, Star, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatCents } from '@/lib/money';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DrugFlags, SamDate } from './DrugFacts';
import { isSameDrug, readFavorites, saveFavorites } from './favoriteDrugs';
import { useSam } from './useSam';

/** Ce que gardent les favoris et le contrôle des interactions. */
const toPanelDrug = (med) => ({
  cnk: med.cnk,
  product_name: med.product_name,
  substance: med.substance_name,
  dci: med.dci,
  atc_code: med.atc_code,
  form: med.form,
  strength: [med.strength, med.unit].filter(Boolean).join(' '),
  price: med.public_price,
  reimbursed: !!med.reimbursement,
});

export default function DrugSearchPanel({ onViewInfo, onAddToInteractions }) {
  const { base, isError, retry } = useSam();
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState(readFavorites);
  const asked = useDeferredValue(query.trim());
  const hasQuery = asked.length >= 2;
  const { total, results } = useMemo(() => base?.search(asked) || { total: 0, results: [] }, [base, asked]);
  const isFavorite = (drug) => favorites.some((f) => isSameDrug(f, drug));

  const toggleFavorite = (drug) => {
    const isFav = isFavorite(drug);
    const next = isFav ? favorites.filter((f) => !isSameDrug(f, drug)) : [...favorites, drug];
    if (!saveFavorites(next)) {
      toast.error("Les favoris n'ont pas pu être enregistrés sur ce poste");
      return;
    }
    setFavorites(next);
    toast.success(isFav ? 'Retiré des favoris' : 'Ajouté aux favoris');
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="relative">
          <Search aria-hidden="true" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Rechercher un médicament"
            placeholder="Nom, substance ou code CNK"
            className="h-12 px-11 text-lg"
          />
          {query && (
            <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2" aria-label="Effacer la recherche" onClick={() => setQuery('')}>
              <X />
            </Button>
          )}
        </div>

        {isError ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm text-orange-800">
            La liste des médicaments n&apos;a pas pu être chargée.
            <Button variant="outline" size="sm" onClick={() => retry()}>Réessayer</Button>
          </div>
        ) : <SamDate base={base} />}

        {!hasQuery && (
          <div className="py-12 text-center text-muted-foreground">
            <Pill aria-hidden="true" className="mx-auto mb-4 h-12 w-12 opacity-30" />
            <p>Recherchez un médicament par nom, substance ou code CNK</p>
          </div>
        )}
        {hasQuery && base && results.length === 0 && (
          <p role="status" className="text-sm">Aucun médicament vendu en Belgique ne porte ce nom. Vérifiez l&apos;orthographe, ou cherchez la substance.</p>
        )}
        {results.length > 0 && (
          <ul aria-label="Médicaments trouvés" className="divide-y rounded-2xl border">
            {results.map((med) => {
              const drug = toPanelDrug(med);
              const isFav = isFavorite(drug);
              return (
                <li key={med.cnk} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="break-words font-medium" translate="no">{med.product_name}</p>
                    <p className="break-words text-sm text-muted-foreground" translate="no">{med.substance_name}</p>
                    <DrugFlags med={med} />
                  </div>
                  <div className="ml-auto flex items-center gap-1">
                    {Number.isFinite(med.public_price) && <span className="mr-2 text-sm font-medium tabular-nums">{formatCents(med.public_price)}</span>}
                    <Button
                      variant="ghost" size="icon" className={isFav ? 'text-yellow-500' : 'text-muted-foreground'}
                      aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={() => toggleFavorite(drug)}
                    >
                      <Star className={isFav ? 'fill-current' : ''} />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Informations sur ${med.product_name}`} onClick={() => onViewInfo(drug)}><Info /></Button>
                    <Button
                      variant="ghost" size="icon" title="Vérifier les interactions"
                      aria-label={`Vérifier les interactions de ${med.product_name}`} onClick={() => onAddToInteractions(drug)}
                    >
                      <AlertTriangle />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {total > results.length && (
          <p className="text-sm text-muted-foreground">{results.length} boîtes sur {total}. Ajoutez le dosage pour préciser.</p>
        )}
      </CardContent>
    </Card>
  );
}
