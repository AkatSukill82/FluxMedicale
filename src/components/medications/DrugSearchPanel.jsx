import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Search,
  Loader2,
  Pill,
  Star,
  X,
  Info,
  AlertTriangle,
  Euro,
  Package,
  FileText
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { describeDrug, formatDrugPrice, isSameDrug, readFavorites, saveFavorites } from './favoriteDrugs';

// Résultat samV2Search → fiche affichée par ce panneau
const toPanelDrug = (med) => ({
  cnk: med.cnk ? String(med.cnk) : undefined,
  product_name: med.product_name,
  substance: med.substance_name,
  atc_code: med.atc_code,
  form: med.form,
  strength: [med.strength, med.unit].filter(Boolean).join(' '),
  price: med.reimbursement?.public_price,
  reimbursed: !!med.reimbursement?.category
});

export default function DrugSearchPanel({ onViewInfo, onAddToInteractions }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState('name');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState([]);
  // '' : résultats SAM ; 'fallback' : liste interne du serveur ; 'error' : recherche en échec
  const [resultIssue, setResultIssue] = useState('');
  const [favorites, setFavorites] = useState(readFavorites);

  // Recherche différée dans le référentiel SAM. Une réponse arrivée après une
  // nouvelle saisie est ignorée.
  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setResults([]);
      setResultIssue('');
      setIsSearching(false);
      return;
    }
    let isCurrent = true;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      let drugs = [];
      let issue = '';
      try {
        const { data } = await base44.functions.invoke('samV2Search', {
          action: 'search', query, search_type: searchType, limit: 30
        });
        if (!Array.isArray(data?.results)) throw new Error(data?.error || 'Réponse invalide');
        drugs = data.results.map(toPanelDrug);
        if (data.source === 'fallback') issue = 'fallback';
      } catch (error) {
        console.error('Search error:', error);
        issue = 'error';
      }
      if (!isCurrent) return;
      setResults(drugs);
      setResultIssue(issue);
      setIsSearching(false);
    }, 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchType]);

  const isFavorite = (drug) => favorites.some(f => isSameDrug(f, drug));

  const toggleFavorite = (drug) => {
    const isFav = isFavorite(drug);
    const newFavorites = isFav ? favorites.filter(f => !isSameDrug(f, drug)) : [...favorites, drug];
    if (!saveFavorites(newFavorites)) {
      toast.error("Les favoris n'ont pas pu être enregistrés sur ce poste");
      return;
    }
    setFavorites(newFavorites);
    toast.success(isFav ? 'Retiré des favoris' : 'Ajouté aux favoris');
  };

  return (
    <div className="space-y-4">
      {/* Barre de recherche */}
      <Card>
        <CardContent className="pt-5">
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Rechercher un médicament"
                placeholder={
                  searchType === 'name' ? 'Rechercher par nom de médicament...' :
                  searchType === 'substance' ? 'Rechercher par substance (DCI)...' :
                  'Rechercher par code CNK...'
                }
                className="pl-11 h-12 text-lg"
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-1/2 -translate-y-1/2"
                  aria-label="Effacer la recherche"
                  onClick={() => setSearchQuery('')}
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Badge
                variant={searchType === 'name' ? 'default' : 'outline'}
                className="cursor-pointer px-4 py-2"
                onClick={() => setSearchType('name')}
              >
                <Pill className="w-4 h-4 mr-2" />
                Nom commercial
              </Badge>
              <Badge
                variant={searchType === 'substance' ? 'default' : 'outline'}
                className="cursor-pointer px-4 py-2"
                onClick={() => setSearchType('substance')}
              >
                <FileText className="w-4 h-4 mr-2" />
                Substance (DCI)
              </Badge>
              <Badge
                variant={searchType === 'cnk' ? 'default' : 'outline'}
                className="cursor-pointer px-4 py-2"
                onClick={() => setSearchType('cnk')}
              >
                <Package className="w-4 h-4 mr-2" />
                Code CNK
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Résultats */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-slate-600">
            {isSearching ? 'Recherche en cours...' :
             results.length > 0 ? `${results.length} résultat(s)` :
             searchQuery.trim().length < 2 ? 'Tapez au moins 2 caractères' :
             resultIssue === 'error' ? 'Recherche en échec' : 'Aucun résultat'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {resultIssue && !isSearching && (
            <p role="status" className="flex items-start gap-2 mb-3 text-sm text-orange-800 bg-orange-50 border border-orange-200 rounded p-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              {resultIssue === 'error'
                ? "La recherche dans le référentiel a échoué : ce n'est pas une absence de résultat. Réessayez dans un instant."
                : 'Référentiel SAM indisponible ou sans résultat : liste interne réduite. Codes CNK, prix et remboursement à vérifier.'}
            </p>
          )}
          <ScrollArea className="h-[500px]">
            {isSearching ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              </div>
            ) : results.length > 0 ? (
              <div className="space-y-2">
                {results.map((drug, index) => (
                  <div
                    key={drug.cnk || index}
                    className="p-4 border rounded-lg hover:border-blue-300 hover:bg-blue-50/50 transition-all"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{drug.product_name}</h3>
                          {drug.reimbursed && (
                            <Badge variant="outline" className="text-green-700 border-green-300 bg-green-50">
                              Remboursé
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-slate-600 mt-1">
                          {describeDrug(drug)}
                        </p>
                        <div className="flex items-center gap-4 mt-2 text-sm">
                          {drug.cnk && (
                            <span className="flex items-center gap-1 text-slate-500">
                              <Package className="w-3 h-3" />
                              CNK: {drug.cnk}
                            </span>
                          )}
                          {Number.isFinite(drug.price) && (
                            <span className="flex items-center gap-1 text-slate-500">
                              <Euro className="w-3 h-3" />
                              {formatDrugPrice(drug.price)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={isFavorite(drug) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                          onClick={() => toggleFavorite(drug)}
                          className={isFavorite(drug) ? 'text-yellow-500' : 'text-slate-400'}
                        >
                          <Star className={`w-4 h-4 ${isFavorite(drug) ? 'fill-current' : ''}`} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Informations sur ${drug.product_name}`}
                          onClick={() => onViewInfo(drug)}
                        >
                          <Info className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onAddToInteractions(drug)}
                          title="Vérifier les interactions"
                          aria-label={`Vérifier les interactions de ${drug.product_name}`}
                        >
                          <AlertTriangle className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 text-slate-500">
                <Pill className="w-12 h-12 mx-auto mb-4 opacity-30" />
                <p>Recherchez un médicament par nom, substance ou code CNK</p>
              </div>
            )}
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}