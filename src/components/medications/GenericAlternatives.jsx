import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { TrendingDown, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

// Marques de génériques, en mots entiers : « eg » figure dans beaucoup de noms
const GENERIC_BRANDS = /\b(mylan|viatris|eg|sandoz|teva|alter)\b/i;
const isGenericProduct = (drug) => GENERIC_BRANDS.test(drug.product_name || '');

export default function GenericAlternatives({ medication, onSelectAlternative }) {
  // Sans dosage ni forme connus, une équivalence ne peut pas être affirmée
  const isComparable = !!(medication.substance_name && medication.strength && medication.form);

  const { data: alternatives = [] } = useQuery({
    queryKey: ['generic-alternatives', medication.product_name, medication.substance_name, medication.strength, medication.unit, medication.form],
    queryFn: async () => {
      const allDrugs = await base44.entities.Drug.list('-created_date', 1000);
      
      // Chercher les génériques avec la même substance active et dosage
      return allDrugs.filter(drug => 
        isGenericProduct(drug) &&
        drug.product_name !== medication.product_name &&
        drug.substance_name === medication.substance_name &&
        drug.strength === medication.strength &&
        drug.unit === medication.unit &&
        drug.form === medication.form
      );
    },
    enabled: isComparable && !isGenericProduct(medication)
  });

  // Rien à proposer : ne pas annoncer d'alternatives
  if (isGenericProduct(medication) || alternatives.length === 0) {
    return null;
  }

  return (
    <Card className="border-green-200 bg-green-50">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <TrendingDown className="w-4 h-4 text-green-600" />
          <span className="text-green-900">Alternatives génériques disponibles</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
            <p className="text-xs text-green-800 mb-3">
              Envisagez un générique pour réduire les coûts pour le patient et la mutuelle
            </p>
            {alternatives.slice(0, 3).map(alt => {
              return (
                <div
                  key={alt.id}
                  className="flex items-center justify-between gap-3 p-3 bg-white rounded-lg border border-green-200"
                >
                  <div className="flex-1">
                    <p className="font-semibold text-sm text-green-900">{alt.product_name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs bg-green-100 text-green-700 border-green-300">
                        Générique
                      </Badge>
                      {alt.cnk && (
                        <span className="text-xs text-slate-600">CNK: {alt.cnk}</span>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      onSelectAlternative(alt);
                      toast.success('Générique sélectionné');
                    }}
                    className="bg-green-600 hover:bg-green-700 h-8 text-xs"
                  >
                    <ArrowRight className="w-3 h-3 mr-1" />
                    Remplacer
                  </Button>
                </div>
              );
            })}
      </CardContent>
    </Card>
  );
}