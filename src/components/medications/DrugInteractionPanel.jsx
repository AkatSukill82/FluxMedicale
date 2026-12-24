import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  X,
  Plus,
  Shield,
  Pill,
  Trash2
} from 'lucide-react';
import { InteractionBaseNotice, InteractionList, InteractionText, LimitedListNotice } from '../clinical/DrugInteractionChecker';
import { checkPrescriptionSafety } from '../prescriptions/drugSafety';
import { useInteractionBase } from '../prescriptions/usePatientSafetyData';

const SEVERITY_CONFIG = {
  critical: { label: 'Contre-indication', color: 'bg-red-600', icon: AlertCircle, bgColor: 'bg-red-50', borderColor: 'border-red-500' },
  high: { label: 'Majeure', color: 'bg-orange-600', icon: AlertTriangle, bgColor: 'bg-orange-50', borderColor: 'border-orange-500' },
  medium: { label: 'Modérée', color: 'bg-yellow-500', icon: Info, bgColor: 'bg-yellow-50', borderColor: 'border-yellow-500' },
  low: { label: 'Mineure', color: 'bg-blue-500', icon: Info, bgColor: 'bg-blue-50', borderColor: 'border-blue-400' },
};

export default function DrugInteractionPanel({ drugs, onRemoveDrug, onClear, onAddDrug }) {
  const [customName, setCustomName] = useState('');
  const baseStatus = useInteractionBase();

  // Mêmes règles que les écrans de prescription
  const { interactions, duplicates, unknownDrugs, partialDrugs } = useMemo(
    () => checkPrescriptionSafety({ prescribed: drugs }),
    [drugs, baseStatus]
  );

  const addCustomDrug = (e) => {
    e.preventDefault();
    const name = customName.trim();
    if (!name) return;
    onAddDrug({ product_name: name });
    setCustomName('');
  };

  const hasCritical = interactions.some(i => i.severity === 'critical');
  const hasHigh = interactions.some(i => i.severity === 'high');

  const quickAddDrugs = [
    { product_name: 'Paracétamol', substance: 'Paracétamol' },
    { product_name: 'Ibuprofène', substance: 'Ibuprofène' },
    { product_name: 'Aspirine', substance: 'Aspirine' },
    { product_name: 'Warfarine', substance: 'Warfarine' },
    { product_name: 'Metformine', substance: 'Metformine' },
  ].filter(quick => !drugs.some(d => d.product_name === quick.product_name));

  return (
    <div className="space-y-4">
      {/* Médicaments sélectionnés */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2">
              <Pill className="w-5 h-5" />
              Médicaments à vérifier ({drugs.length})
            </CardTitle>
            {drugs.length > 0 && (
              <Button variant="ghost" size="sm" onClick={onClear}>
                <Trash2 className="w-4 h-4 mr-1" />
                Tout effacer
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {drugs.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {drugs.map((drug, idx) => (
                <Badge
                  key={drug.cnk || idx}
                  variant="secondary"
                  className="px-3 py-2 text-sm"
                >
                  {drug.product_name}
                  <button
                    type="button"
                    aria-label={`Retirer ${drug.product_name}`}
                    className="ml-2 hover:text-red-600"
                    onClick={() => onRemoveDrug(drug)}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-center py-4 text-slate-500">Ajoutez des médicaments pour vérifier les interactions</p>
          )}
          <form onSubmit={addCustomDrug} className="flex gap-2 mt-4">
            <Input
              aria-label="Nom du médicament à vérifier"
              placeholder="Nom ou substance…"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!customName.trim()}>
              <Plus className="w-4 h-4 mr-1" />
              Ajouter
            </Button>
          </form>
          <div className="flex flex-wrap gap-2 mt-3">
            {quickAddDrugs.map((drug) => (
              <Button
                key={drug.product_name}
                variant="outline"
                size="sm"
                onClick={() => onAddDrug(drug)}
              >
                <Plus className="w-3 h-3 mr-1" />
                {drug.product_name}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Résultat des interactions */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className={`w-5 h-5 ${hasCritical ? 'text-red-600' : hasHigh ? 'text-orange-600' : 'text-slate-400'}`} />
            Résultat de l'analyse
          </CardTitle>
        </CardHeader>
        <CardContent>
          {drugs.length >= 2 && unknownDrugs.length > 0 && (
            <Alert className="mb-3 border-orange-400 bg-orange-50">
              <AlertTriangle className="w-5 h-5 text-orange-600" />
              <AlertTitle className="text-orange-900">Vérification incomplète</AlertTitle>
              <AlertDescription className="text-orange-800">
                Absent{unknownDrugs.length > 1 ? 's' : ''} du thésaurus de l&apos;ANSM ou non reconnu{unknownDrugs.length > 1 ? 's' : ''}, donc non vérifié{unknownDrugs.length > 1 ? 's' : ''} : {unknownDrugs.join(', ')}.
              </AlertDescription>
            </Alert>
          )}
          {drugs.length >= 2 && partialDrugs.length > 0 && (
            <p className="mb-3 text-sm text-muted-foreground">Vérifié en partie, une substance est absente du thésaurus : {partialDrugs.join(', ')}.</p>
          )}
          {duplicates.map((dup, idx) => (
            <Alert key={idx} className="mb-3 border-orange-400 bg-orange-50">
              <AlertTriangle className="w-5 h-5 text-orange-600" />
              <AlertTitle className="text-orange-900">{dup.drug1Name} + {dup.drug2Name}</AlertTitle>
              <AlertDescription className="text-orange-800">{dup.desc}. {dup.action}.</AlertDescription>
            </Alert>
          ))}
          {drugs.length < 2 ? (
            <div className="text-center py-8 text-slate-500">
              <Shield className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p>Ajoutez au moins 2 médicaments pour analyser les interactions</p>
            </div>
          ) : interactions.length === 0 ? (
            <LimitedListNotice />
          ) : (
            <div className="space-y-3">
              <InteractionBaseNotice />
              <Alert className={hasCritical ? 'border-red-500 bg-red-50' : hasHigh ? 'border-orange-500 bg-orange-50' : 'border-yellow-500 bg-yellow-50'}>
                <AlertTriangle className={`w-5 h-5 ${hasCritical ? 'text-red-600' : hasHigh ? 'text-orange-600' : 'text-yellow-600'}`} />
                <AlertTitle className={hasCritical ? 'text-red-800' : hasHigh ? 'text-orange-800' : 'text-yellow-800'}>
                  {interactions.length} interaction{interactions.length > 1 ? 's' : ''} détectée{interactions.length > 1 ? 's' : ''}
                </AlertTitle>
              </Alert>

              <ScrollArea className="h-[400px]">
                <div className="space-y-3">
                  <InteractionList interactions={interactions} renderItem={(interaction) => {
                    const config = SEVERITY_CONFIG[interaction.severity];
                    const Icon = config.icon;
                    return (
                      <div key={`${interaction.drug1Name}+${interaction.drug2Name}`} className={`p-4 rounded-lg ${config.bgColor} border ${config.borderColor}`}>
                        <div className="flex items-start gap-3">
                          <Icon className="w-5 h-5 mt-0.5 flex-shrink-0" />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2 mb-2">
                              <Badge variant="outline">{interaction.drug1Name}</Badge>
                              <span className="text-slate-400">+</span>
                              <Badge variant="outline">{interaction.drug2Name}</Badge>
                              <Badge className={config.color}>{interaction.levelLabel || config.label}</Badge>
                            </div>
                            <InteractionText interaction={interaction} />
                          </div>
                        </div>
                      </div>
                    );
                  }} />
                </div>
              </ScrollArea>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}