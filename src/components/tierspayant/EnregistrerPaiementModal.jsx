import React, { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CreditCard,
  Euro,
  AlertTriangle,
  CheckCircle,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import {
  formatEuros,
  getExpected,
  getReceived,
  getRemaining,
  parseEuros,
  recordPayment,
  recordRefusal,
  round2,
  todayStr,
} from './tiersPayantUtils';

export default function EnregistrerPaiementModal({ facture, isOpen, onClose, onSuccess }) {
  const queryClient = useQueryClient();
  const attendu = getRemaining(facture);
  const dejaRecu = getReceived(facture);
  const [saisie, setSaisie] = useState(attendu.toFixed(2));
  const [datePaiement, setDatePaiement] = useState(todayStr);
  const [referencePaiement, setReferencePaiement] = useState('');
  const [motifEcart, setMotifEcart] = useState('');
  const [action, setAction] = useState('accepter'); // accepter, refuser

  const montantRecu = parseEuros(saisie) ?? 0;
  const ecart = round2(montantRecu - attendu);
  const hasEcart = action !== 'refuser' && ecart !== 0;

  const paiementMutation = useMutation({
    // Un refus n'enregistre ni montant ni date de paiement : rien n'a été reçu.
    mutationFn: () => action === 'refuser'
      ? recordRefusal(facture.id, motifEcart.trim())
      : recordPayment(facture.id, {
          amount: montantRecu,
          date: datePaiement,
          reference: referencePaiement.trim(),
          note: motifEcart
        }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['tiersPayantFactures'] });
      toast.success(action === 'refuser'
        ? 'Refus enregistré'
        : result.statut === 'partielle' ? 'Paiement partiel enregistré' : 'Facture payée');
      onSuccess?.();
    },
    onError: (error) => {
      toast.error(action === 'refuser' ? "Le refus n'a pas été enregistré" : "Le paiement n'a pas été enregistré", { description: plainError(error) });
    }
  });

  const handleSubmit = () => {
    if (action === 'refuser') {
      if (!motifEcart.trim()) {
        toast.error('Indiquez le motif du refus');
        return;
      }
    } else if (montantRecu <= 0) {
      toast.error('Le montant reçu doit être supérieur à 0');
      return;
    } else if (!datePaiement) {
      toast.error('Indiquez la date du paiement');
      return;
    }
    paiementMutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            Enregistrer le paiement
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Info facture */}
          <div className="p-3 bg-slate-50 rounded-lg text-sm">
            <p><strong>Facture:</strong> {facture.numero_facture}</p>
            <p><strong>Patient:</strong> {facture.patient_name}</p>
            <p><strong>Mutuelle:</strong> {facture.mutuelle_nom}</p>
            <p><strong>Montant attendu:</strong> <span className="font-bold text-blue-600">{formatEuros(getExpected(facture))}</span></p>
            {dejaRecu > 0 && (
              <p><strong>Déjà reçu:</strong> {formatEuros(dejaRecu)} — <strong>reste:</strong> {formatEuros(attendu)}</p>
            )}
          </div>

          {/* Action */}
          <div className="space-y-2">
            <Label>Réponse de la mutuelle</Label>
            <Select value={action} onValueChange={setAction}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="accepter">
                  <span className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-600" />
                    Paiement reçu (total ou partiel)
                  </span>
                </SelectItem>
                <SelectItem value="refuser">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    Refus de paiement
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {action !== 'refuser' && (
            <>
              {/* Montant reçu */}
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Euro className="w-4 h-4" />
                  Montant reçu
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  aria-label="Montant reçu (€)"
                  value={saisie}
                  onChange={(e) => setSaisie(e.target.value)}
                />
              </div>

              {/* Alerte écart */}
              {hasEcart && (
                <Alert className={ecart < 0 ? 'bg-red-50 border-red-200' : 'bg-orange-50 border-orange-200'}>
                  <AlertTriangle className={`w-4 h-4 ${ecart < 0 ? 'text-red-600' : 'text-orange-600'}`} />
                  <AlertDescription>
                    <strong>Écart détecté:</strong> {ecart > 0 ? '+' : ''}{formatEuros(ecart)}
                    <p className="text-sm mt-1">
                      {ecart < 0
                        ? 'Montant inférieur au prévu : la facture sera en paiement partiel.'
                        : 'Montant supérieur au prévu : la facture sera marquée payée.'}
                    </p>
                  </AlertDescription>
                </Alert>
              )}

              {/* Date paiement */}
              <div className="space-y-2">
                <Label>Date du paiement</Label>
                <Input
                  type="date"
                  value={datePaiement}
                  onChange={(e) => setDatePaiement(e.target.value)}
                />
              </div>

              {/* Référence */}
              <div className="space-y-2">
                <Label>Référence de paiement</Label>
                <Input
                  value={referencePaiement}
                  onChange={(e) => setReferencePaiement(e.target.value)}
                  placeholder="N° virement, référence mutuelle..."
                />
              </div>
            </>
          )}

          {/* Motif (si écart ou refus) */}
          {(hasEcart || action === 'refuser') && (
            <div className="space-y-2">
              <Label>{action === 'refuser' ? 'Motif du refus' : 'Motif de l\'écart'}</Label>
              <Textarea
                value={motifEcart}
                onChange={(e) => setMotifEcart(e.target.value)}
                placeholder={action === 'refuser' ? 'Raison du refus...' : 'Explication de l\'écart...'}
                rows={2}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button 
            onClick={handleSubmit}
            disabled={paiementMutation.isPending}
            className={action === 'refuser' ? 'bg-red-600 hover:bg-red-700' : ''}
          >
            {paiementMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : null}
            {action === 'refuser' ? 'Enregistrer le refus' : 'Enregistrer le paiement'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}