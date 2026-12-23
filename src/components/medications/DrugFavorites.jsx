import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Star,
  Trash2,
  Info,
  AlertTriangle,
  Euro,
  Package
} from 'lucide-react';
import { toast } from 'sonner';
import { describeDrug, formatDrugPrice, isSameDrug, readFavorites, saveFavorites } from './favoriteDrugs';

export default function DrugFavorites({ onSelect, onAddToInteractions }) {
  const [favorites, setFavorites] = useState(readFavorites);

  const removeFavorite = (drug) => {
    const newFavorites = favorites.filter(f => !isSameDrug(f, drug));
    if (!saveFavorites(newFavorites)) {
      toast.error("Les favoris n'ont pas pu être enregistrés sur ce poste");
      return;
    }
    setFavorites(newFavorites);
    toast.success('Retiré des favoris');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" />
          Mes médicaments favoris
        </CardTitle>
      </CardHeader>
      <CardContent>
        {favorites.length > 0 ? (
          <ScrollArea className="h-[500px]">
            <div className="space-y-2">
              {favorites.map((drug, index) => (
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
                        aria-label={`Informations sur ${drug.product_name}`}
                        onClick={() => onSelect(drug)}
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
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Retirer ${drug.product_name} des favoris`}
                        onClick={() => removeFavorite(drug)}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        ) : (
          <div className="text-center py-12 text-slate-500">
            <Star className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="mb-2">Aucun médicament favori</p>
            <p className="text-sm">
              Ajoutez des médicaments depuis la recherche en cliquant sur l'étoile
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}