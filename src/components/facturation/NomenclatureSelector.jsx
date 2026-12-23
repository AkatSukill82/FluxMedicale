import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Plus, Calculator, AlertCircle, Edit2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import NomenSearch from '../nomenclature/NomenSearch';
import { useI18n } from '../i18n/i18nContext';
import AssurabilityChecker from './AssurabilityChecker';
import { centsToInput, eurosToCents, getCodeAmounts } from './invoiceUtils';

/** Champ en euros, valeur en centimes ; la frappe n'est pas reformatée en cours de saisie. */
function PriceInput({ cents, onCommit, label }) {
  const [text, setText] = useState(centsToInput(cents));

  useEffect(() => {
    setText(prev => (eurosToCents(prev) === cents ? prev : centsToInput(cents)));
  }, [cents]);

  return (
    <div>
      <Label className="text-xs text-muted-foreground mb-1 block">{label}</Label>
      <Input
        type="number"
        step="0.01"
        min="0"
        aria-label={label}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onCommit(Math.max(0, eurosToCents(e.target.value)));
        }}
        className="h-8 bg-white"
      />
    </div>
  );
}

/**
 * Quantité et prix personnalisés sont portés par chaque code sélectionné
 * (`quantity`, `custom`) : la facture créée par le parent correspond ainsi
 * exactement aux totaux affichés ici. `onCodesChange` est un setter d'état.
 */
export default function NomenclatureSelector({ selectedCodes, onCodesChange, mutuelle, patient }) {
  const { locale } = useI18n();
  const [useCustomPrices, setUseCustomPrices] = useState(false);
  const conventioned = mutuelle?.conventioned !== false;

  const updateCode = (codeId, update) =>
    onCodesChange(codes => codes.map(c => (c.id === codeId ? { ...c, ...update(c) } : c)));

  const handleAddCode = (code) => {
    onCodesChange(codes => [...codes, { ...code, quantity: 1 }]);
  };

  const handleRemoveCode = (codeId) => {
    onCodesChange(codes => codes.filter(c => c.id !== codeId));
  };

  const handleQuantityChange = (codeId, quantity) => {
    updateCode(codeId, () => ({ quantity: Math.min(99, Math.max(1, parseInt(quantity) || 1)) }));
  };

  // Modifier un montant ajuste les autres : honoraire = remboursé + ticket modérateur.
  const handleCustomPriceChange = (codeId, field, cents) => {
    updateCode(codeId, (code) => {
      const { honorarium, reimbursed } = getCodeAmounts(code, conventioned);
      if (field === 'honorarium') return { custom: { honorarium: cents, reimbursed: Math.min(reimbursed, cents) } };
      const value = Math.min(cents, honorarium);
      return { custom: { honorarium, reimbursed: field === 'reimbursed' ? value : honorarium - value } };
    });
  };

  const handlePriceCorrection = (codeId, { honorarium, reimbursed }) => {
    updateCode(codeId, () => ({ custom: { honorarium, reimbursed } }));
  };

  const handleToggleCustomPrices = (enabled) => {
    setUseCustomPrices(enabled);
    if (!enabled) onCodesChange(codes => codes.map(c => ({ ...c, custom: undefined })));
  };

  const customPrices = Object.fromEntries(
    selectedCodes.filter(c => c.custom).map(c => [c.id, getCodeAmounts(c, conventioned)])
  );

  const { totalHonorarium, totalReimbursed, totalPatientShare } = selectedCodes.reduce((totals, code) => {
    const amounts = getCodeAmounts(code, conventioned);
    return {
      totalHonorarium: totals.totalHonorarium + amounts.honorarium * amounts.quantity,
      totalReimbursed: totals.totalReimbursed + amounts.reimbursed * amounts.quantity,
      totalPatientShare: totals.totalPatientShare + amounts.patient_share * amounts.quantity
    };
  }, { totalHonorarium: 0, totalReimbursed: 0, totalPatientShare: 0 });

  const formatAmount = (cents) => {
    if (!cents) return '0,00 €';
    return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
  };


  return (
    <div className="space-y-4">
      <div>
        <Label className="text-sm font-semibold mb-2 block">
          Rechercher un code INAMI
        </Label>
        <NomenSearch onSelect={handleAddCode} selectedCodes={selectedCodes} />
      </div>

      {selectedCodes.length > 0 && (
        <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg border">
          <div className="flex items-center gap-2">
            <Edit2 className="w-4 h-4 text-slate-600" />
            <Label htmlFor="custom-prices" className="text-sm font-medium cursor-pointer">
              Utiliser des prix personnalisés
            </Label>
          </div>
          <Switch
            id="custom-prices"
            checked={useCustomPrices}
            onCheckedChange={handleToggleCustomPrices}
          />
        </div>
      )}

      {selectedCodes.length > 0 && (
        <div className="space-y-3">
          <Label className="text-sm font-semibold">Prestations sélectionnées</Label>
          {selectedCodes.map(code => {
            const title = (locale === 'nl' && code.title_nl) || code.title_fr;
            const { quantity: qty, honorarium, reimbursed, patient_share } = getCodeAmounts(code, conventioned);

            return (
              <Card key={code.id} className="p-4">
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
                      <Badge variant="outline" className="font-mono">
                        {code.code}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {code.category}
                      </Badge>
                      {useCustomPrices && (
                        <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-300">
                          <Edit2 className="w-3 h-3 mr-1" />
                          Prix personnalisé
                        </Badge>
                      )}
                      {code.tiers_payant_allowed === false && (
                        <Badge variant="destructive" className="text-xs">
                          <AlertCircle className="w-3 h-3 mr-1" />
                          Pas de tiers payant
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-medium mb-1">{title}</p>
                    
                    {useCustomPrices ? (
                      <div className="grid grid-cols-3 gap-2 text-xs mt-2">
                        <PriceInput
                          label="Honoraire (€)"
                          cents={honorarium}
                          onCommit={(cents) => handleCustomPriceChange(code.id, 'honorarium', cents)}
                        />
                        <PriceInput
                          label="Remboursé (€)"
                          cents={reimbursed}
                          onCommit={(cents) => handleCustomPriceChange(code.id, 'reimbursed', cents)}
                        />
                        <PriceInput
                          label="Ticket mod. (€)"
                          cents={patient_share}
                          onCommit={(cents) => handleCustomPriceChange(code.id, 'patient_share', cents)}
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 text-xs mt-2">
                        <div>
                          <span className="text-muted-foreground">Honoraire:</span>
                          <p className="font-semibold">
                            {formatAmount(honorarium * qty)}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Remboursé:</span>
                          <p className="font-semibold text-green-600">
                            {formatAmount(reimbursed * qty)}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Ticket mod.:</span>
                          <p className="font-semibold text-orange-600">
                            {formatAmount(patient_share * qty)}
                          </p>
                        </div>
                      </div>
                    )}

                    {code.frequency_limit && (
                      <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {code.frequency_limit}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div>
                      <Label className="text-xs mb-1 block">Qté</Label>
                      <Input
                        type="number"
                        min="1"
                        max="99"
                        value={qty}
                        onChange={(e) => handleQuantityChange(code.id, e.target.value)}
                        className="w-16 h-9 text-center"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveCode(code.id)}
                      aria-label={`Retirer le code ${code.code}`}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 mt-5"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}

          {/* Vérification d'assurabilité */}
          {useCustomPrices && (
            <AssurabilityChecker
              patient={patient}
              selectedCodes={selectedCodes}
              customPrices={customPrices}
              onPriceCorrection={handlePriceCorrection}
            />
          )}

          {/* Total récapitulatif */}
          <Card className="p-4 bg-blue-50 border-blue-200">
            <div className="flex items-center gap-2 mb-3">
              <Calculator className="w-5 h-5 text-blue-600" />
              <h3 className="font-semibold text-blue-900">Total de la facture</h3>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-blue-700 mb-1">Honoraire total</p>
                <p className="text-xl font-bold text-blue-900">
                  {formatAmount(totalHonorarium)}
                </p>
              </div>
              <div>
                <p className="text-xs text-green-700 mb-1">Part mutuelle</p>
                <p className="text-xl font-bold text-green-700">
                  {formatAmount(totalReimbursed)}
                </p>
              </div>
              <div>
                <p className="text-xs text-orange-700 mb-1">Part patient</p>
                <p className="text-xl font-bold text-orange-700">
                  {formatAmount(totalPatientShare)}
                </p>
              </div>
            </div>
            {mutuelle?.conventioned === false && (
              <p className="text-xs text-amber-700 mt-3 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Mutuelle non conventionnée - remboursement réduit appliqué (75%)
              </p>
            )}
          </Card>
        </div>
      )}

      {selectedCodes.length === 0 && (
        <Card className="p-8 text-center border-dashed">
          <Plus className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-50" />
          <p className="text-sm text-muted-foreground">
            Recherchez et ajoutez des codes INAMI pour créer la facture
          </p>
        </Card>
      )}
    </div>
  );
}