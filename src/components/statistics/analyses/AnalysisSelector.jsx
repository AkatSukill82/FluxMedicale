import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Settings2, Eye, EyeOff, Trash2 } from 'lucide-react';

// Analyses prédéfinies disponibles
export const PREDEFINED_ANALYSES = [
  { id: 'barometres', label: 'Baromètres principaux', description: 'DMG, vaccinations, allergies, maladies chroniques', category: 'Vue d\'ensemble', default: true },
  { id: 'kpis', label: 'KPIs rapides', description: 'Compteurs patients, vaccinations, allergies, antécédents', category: 'Vue d\'ensemble', default: true },
  { id: 'demographie', label: 'Démographie', description: 'Pyramide des âges par genre, âge moyen, répartition H/F', category: 'Population', default: true },
  { id: 'assurance', label: 'Assurance & mutuelles', description: 'Régimes d\'assurance, statut d\'assurabilité, top mutuelles', category: 'Administration', default: true },
  { id: 'dmg', label: 'Analyse DMG', description: 'Statut des Dossiers Médicaux Globaux avec détails', category: 'Administration', default: true },
  { id: 'vaccinations', label: 'Vaccinations', description: 'Répartition par type et tendance sur 12 mois', category: 'Prévention', default: true },
  { id: 'couverture_vaccinale', label: 'Couverture vaccinale', description: 'Taux de vaccination par maladie', category: 'Prévention', default: true },
  { id: 'allergies', label: 'Analyse des allergies', description: 'Type, sévérité et top allergènes', category: 'Clinique', default: true },
  { id: 'maladies_chroniques', label: 'Maladies chroniques', description: 'Antécédents et pathologies chroniques', category: 'Clinique', default: true },
];

export default function AnalysisSelector({ selectedAnalyses, onSelectionChange, customAnalyses, onCustomAnalysesChange }) {
  const [showConfig, setShowConfig] = useState(false);
  const toggleAnalysis = (id) => {
    if (selectedAnalyses.includes(id)) {
      onSelectionChange(selectedAnalyses.filter(a => a !== id));
    } else {
      onSelectionChange([...selectedAnalyses, id]);
    }
  };

  const removeCustomAnalysis = (id) => {
    onCustomAnalysesChange(customAnalyses.filter(a => a.id !== id));
    onSelectionChange(selectedAnalyses.filter(a => a !== id));
  };

  const categories = [...new Set(PREDEFINED_ANALYSES.map(a => a.category))];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Settings2 className="w-5 h-5" />
          Graphiques affichés
        </h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowConfig(!showConfig)}>
            {showConfig ? <EyeOff className="w-4 h-4 mr-1" /> : <Eye className="w-4 h-4 mr-1" />}
            {showConfig ? 'Masquer config' : 'Configurer'}
          </Button>
        </div>
      </div>

      {showConfig && (
        <Card className="border-dashed border-2">
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground mb-4">Cochez les analyses que vous souhaitez afficher :</p>
            <div className="space-y-4">
              {categories.map(cat => (
                <div key={cat}>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">{cat}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {PREDEFINED_ANALYSES.filter(a => a.category === cat).map(analysis => (
                      <label key={analysis.id} className="flex items-start gap-3 p-3 rounded-lg border cursor-pointer hover:bg-slate-50 transition-colors">
                        <Checkbox
                          checked={selectedAnalyses.includes(analysis.id)}
                          onCheckedChange={() => toggleAnalysis(analysis.id)}
                          className="mt-0.5"
                        />
                        <div>
                          <p className="text-sm font-medium">{analysis.label}</p>
                          <p className="text-xs text-muted-foreground">{analysis.description}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              {/* Analyses personnalisées */}
              {customAnalyses.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-2">Analyses personnalisées</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {customAnalyses.map(analysis => (
                      <div key={analysis.id} className="flex items-start gap-3 p-3 rounded-lg border">
                        <Checkbox
                          checked={selectedAnalyses.includes(analysis.id)}
                          onCheckedChange={() => toggleAnalysis(analysis.id)}
                          className="mt-0.5"
                        />
                        <div className="flex-1">
                          <p className="text-sm font-medium">{analysis.name}</p>
                          {analysis.searchTerm && <p className="text-xs text-muted-foreground">{analysis.searchTerm}</p>}
                        </div>
                        <Button variant="ghost" size="icon" className="h-10 w-10 text-destructive" aria-label={`Supprimer l'analyse ${analysis.name}`} onClick={() => removeCustomAnalysis(analysis.id)}>
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}