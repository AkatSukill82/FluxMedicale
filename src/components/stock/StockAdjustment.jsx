import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Plus, Minus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { applyMovement, getQuantity, invalidateStock } from './stockUtils';

export default function StockAdjustment({ isOpen, onClose, stock, defaultType = 'entree' }) {
  const queryClient = useQueryClient();
  
  const [movementType, setMovementType] = useState(defaultType);
  const isInventory = defaultType === 'ajustement';
  const currentQuantity = getQuantity(stock);
  const [quantity, setQuantity] = useState(String(isInventory ? currentQuantity : 1));
  const [reason, setReason] = useState('');
  const unit = stock.unit || 'unité';

  // Un ajustement d'inventaire porte sur la quantité comptée, pas sur un écart.
  const handleTypeChange = (type) => {
    if (type === 'ajustement') setQuantity(String(currentQuantity));
    else if (movementType === 'ajustement') setQuantity('1');
    setMovementType(type);
  };

  const value = quantity === '' ? NaN : Number(quantity);
  const newQuantity = movementType === 'ajustement' ? value
    : movementType === 'entree' ? currentQuantity + value
    : currentQuantity - value;
  const error = !Number.isFinite(value) || value < 0 || (movementType !== 'ajustement' && value === 0)
    ? 'Indiquez une quantité valide'
    : newQuantity < 0
      ? `Quantité supérieure au stock disponible (${currentQuantity})`
      : null;

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const currentUser = await base44.auth.me();
      return applyMovement({
        stockId: stock.id,
        type: movementType,
        quantity: value,
        reason: reason.trim(),
        userEmail: currentUser.email
      });
    },
    onSuccess: () => {
      toast.success('Stock mis à jour');
      onClose();
    },
    onError: (err) => {
      toast.error("Le stock n'a pas été modifié", { description: plainError(err) });
    },
    onSettled: () => invalidateStock(queryClient)
  });

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ajuster le stock</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Produit */}
          <div className="p-3 bg-slate-50 rounded-lg">
            <p className="font-medium">{stock.product_name}</p>
            <p className="text-sm text-muted-foreground">
              Stock actuel: <strong>{currentQuantity} {unit}(s)</strong>
            </p>
          </div>

          {/* Type de mouvement */}
          <div className="space-y-2">
            <Label>Type de mouvement</Label>
            <Select value={movementType} onValueChange={handleTypeChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="entree">
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-green-600" />
                    Entrée (réception)
                  </div>
                </SelectItem>
                <SelectItem value="sortie">
                  <div className="flex items-center gap-2">
                    <Minus className="w-4 h-4 text-red-600" />
                    Sortie (utilisation)
                  </div>
                </SelectItem>
                <SelectItem value="perte">
                  <div className="flex items-center gap-2">
                    <Minus className="w-4 h-4 text-orange-600" />
                    Perte / Casse
                  </div>
                </SelectItem>
                <SelectItem value="perime">
                  <div className="flex items-center gap-2">
                    <Minus className="w-4 h-4 text-red-600" />
                    Produit périmé
                  </div>
                </SelectItem>
                <SelectItem value="ajustement">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-blue-600" />
                    Ajustement inventaire
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Quantité */}
          <div className="space-y-2">
            <Label htmlFor="stock-quantity">
              {movementType === 'ajustement' ? 'Quantité comptée' : 'Quantité'}
            </Label>
            <Input
              id="stock-quantity"
              type="number"
              min={movementType === 'ajustement' ? '0' : '1'}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>

          {/* Aperçu */}
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-sm text-blue-800">
              Nouveau stock après ajustement: <strong>{error ? '-' : `${newQuantity} ${unit}(s)`}</strong>
            </p>
          </div>

          {/* Motif */}
          <div className="space-y-2">
            <Label>Motif (optionnel)</Label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Livraison fournisseur, inventaire..."
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => adjustMutation.mutate()} disabled={adjustMutation.isPending || !!error}>
            {adjustMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Confirmer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}