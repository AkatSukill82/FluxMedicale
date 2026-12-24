import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { formatDateSafe, generateInvoiceNumber, useBillingAccess } from '@/components/facturation/invoiceUtils';
import { STATUT_LABELS, downloadLotPdf, formatEuros, getExpected, round2, todayStr } from './tiersPayantUtils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Package,
  Send,
  Download,
  Eye,
  Loader2
} from 'lucide-react';

const LOT_STATUT_CONFIG = {
  en_preparation: { label: 'En préparation', color: 'bg-slate-100 text-slate-800' },
  pret: { label: 'Prêt à envoyer', color: 'bg-yellow-100 text-yellow-800' },
  envoye: { label: 'Envoyé', color: 'bg-blue-100 text-blue-800' },
  accuse_reception: { label: 'Accusé réception', color: 'bg-indigo-100 text-indigo-800' },
  traite: { label: 'Traité', color: 'bg-green-100 text-green-800' },
  paye: { label: 'Payé', color: 'bg-emerald-100 text-emerald-800' }
};

const totalOf = (factures) => round2(factures.reduce((sum, f) => sum + getExpected(f), 0));

export default function TiersPayantLotsList({ lots, factures = [] }) {
  const queryClient = useQueryClient();
  const { user, canSend } = useBillingAccess();
  const [showCreate, setShowCreate] = useState(false);
  const [mutuelleCode, setMutuelleCode] = useState('');
  const [selectedLot, setSelectedLot] = useState(null);

  // Brouillons pas encore dans un lot, regroupés par mutuelle
  const groupes = useMemo(() => {
    const parMutuelle = {};
    for (const f of factures) {
      if (f.statut !== 'brouillon' || f.lot_envoi_id || !f.mutuelle_code) continue;
      if (!parMutuelle[f.mutuelle_code]) {
        parMutuelle[f.mutuelle_code] = { code: f.mutuelle_code, nom: f.mutuelle_nom || '', factures: [] };
      }
      parMutuelle[f.mutuelle_code].factures.push(f);
    }
    return Object.values(parMutuelle);
  }, [factures]);
  const groupe = groupes.find(g => g.code === mutuelleCode);

  const facturesDuLot = (lot) => factures.filter(f => f.lot_envoi_id === lot.id);

  const rafraichir = () => {
    queryClient.invalidateQueries({ queryKey: ['tiersPayantLots'] });
    queryClient.invalidateQueries({ queryKey: ['tiersPayantFactures'] });
  };

  const creerMutation = useMutation({
    mutationFn: async ({ code, nom, factures: aClasser }) => {
      const dates = aClasser.map(f => f.date_soins).filter(Boolean).sort();
      const lot = await base44.entities.TiersPayantLot.create({
        numero_lot: generateInvoiceNumber('LOT-TP'),
        mutuelle_code: code,
        mutuelle_nom: nom,
        date_creation: todayStr(),
        ...(dates.length > 0 ? { periode_debut: dates[0], periode_fin: dates[dates.length - 1] } : {}),
        nombre_factures: aClasser.length,
        montant_total: totalOf(aClasser),
        statut: 'en_preparation',
        mode_envoi: 'mycarenet',
        medecin_email: user?.email
      });

      const classees = [];
      for (const f of aClasser) {
        try {
          await base44.entities.TiersPayantFacture.update(f.id, { lot_envoi_id: lot.id });
          classees.push(f);
        } catch (error) {
          console.error('Facture non classée dans le lot:', f.id, error);
        }
      }
      // Le lot ne reprend que les factures réellement classées.
      await base44.entities.TiersPayantLot.update(lot.id, {
        statut: classees.length > 0 ? 'pret' : 'en_preparation',
        nombre_factures: classees.length,
        montant_total: totalOf(classees)
      });
      return { classees: classees.length, echecs: aClasser.length - classees.length };
    },
    onSuccess: ({ classees, echecs }) => {
      if (echecs > 0) toast.warning(`Lot créé avec ${classees} facture(s), ${echecs} n'ont pas pu être ajoutées`);
      else toast.success(`Lot créé avec ${classees} facture(s)`);
      setShowCreate(false);
      setMutuelleCode('');
    },
    onError: (error) => toast.error('Le lot n\'a pas pu être créé', { description: plainError(error) }),
    onSettled: rafraichir
  });

  const envoyerMutation = useMutation({
    mutationFn: async (lot) => {
      const rattachees = await base44.entities.TiersPayantFacture.filter({ lot_envoi_id: lot.id });
      if (rattachees.length === 0) throw new Error('Ce lot ne contient aucune facture.');
      for (const f of rattachees.filter(f => f.statut === 'brouillon')) {
        await base44.entities.TiersPayantFacture.update(f.id, { statut: 'envoyee', date_envoi: todayStr() });
      }
      // En dernier : si une facture échoue, le lot reste « prêt » et peut être relancé.
      await base44.entities.TiersPayantLot.update(lot.id, { statut: 'envoye', date_envoi: todayStr() });
    },
    onSuccess: () => toast.success('Lot marqué comme envoyé', {
      description: 'Enregistré localement : l\'envoi à la mutuelle est simulé.'
    }),
    onError: (error) => toast.error('Le lot n\'a pas pu être envoyé entièrement', { description: plainError(error) }),
    onSettled: rafraichir
  });

  const handleEnvoyer = async (lot) => {
    if (await ask({
      title: `Marquer le lot ${lot.numero_lot || ''} comme envoyé ?`,
      text: "Ses factures seront marquées aussi. L'envoi est simulé.",
      confirm: 'Marquer comme envoyé',
    })) {
      envoyerMutation.mutate(lot);
    }
  };

  const handleTelecharger = async (lot) => {
    try {
      await downloadLotPdf(lot, facturesDuLot(lot));
    } catch (error) {
      toast.error('Le PDF n\'a pas pu être généré', { description: plainError(error) });
    }
  };

  return (
    <div className="space-y-4">
    <IntegrationStatusBanner service="myCareNet" />
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <Package className="w-5 h-5 text-blue-600" />
            Lots d'envoi
          </CardTitle>
          {canSend && (
            <Button
              onClick={() => { setMutuelleCode(groupes[0]?.code || ''); setShowCreate(true); }}
              disabled={groupes.length === 0}
              title={groupes.length === 0 ? 'Aucune facture brouillon à regrouper' : undefined}
            >
              <Package className="w-4 h-4 mr-2" />
              Créer un lot
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {lots.length === 0 ? (
          <p className="text-center text-muted-foreground py-8">
            Aucun lot d'envoi créé
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° Lot</TableHead>
                <TableHead>Mutuelle</TableHead>
                <TableHead>Période</TableHead>
                <TableHead>Factures</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lots.map((lot) => {
                const statutConfig = LOT_STATUT_CONFIG[lot.statut] || LOT_STATUT_CONFIG.en_preparation;

                return (
                  <TableRow key={lot.id}>
                    <TableCell className="font-mono">{lot.numero_lot}</TableCell>
                    <TableCell>{lot.mutuelle_nom || lot.mutuelle_code}</TableCell>
                    <TableCell>
                      {lot.periode_debut && lot.periode_fin && (
                        <span className="text-sm">
                          {formatDateSafe(lot.periode_debut, 'dd/MM')} - {formatDateSafe(lot.periode_fin, 'dd/MM/yy')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{lot.nombre_factures || 0}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatEuros(lot.montant_total)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {lot.mode_envoi?.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={statutConfig.color}>
                        {statutConfig.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => setSelectedLot(lot)} aria-label="Voir les factures du lot" title="Voir les factures du lot">
                          <Eye className="w-4 h-4" />
                        </Button>
                        {lot.statut === 'pret' && canSend && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEnvoyer(lot)}
                            disabled={envoyerMutation.isPending}
                            aria-label="Envoyer le lot"
                            title="Envoyer le lot (simulé)"
                          >
                            <Send className="w-4 h-4" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => handleTelecharger(lot)} aria-label="Télécharger le lot en PDF" title="Télécharger en PDF">
                          <Download className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>

    {/* Création d'un lot */}
    <Dialog open={showCreate} onOpenChange={setShowCreate}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Créer un lot d'envoi</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Mutuelle</Label>
            <Select value={mutuelleCode} onValueChange={setMutuelleCode}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionner..." />
              </SelectTrigger>
              <SelectContent>
                {groupes.map(g => (
                  <SelectItem key={g.code} value={g.code}>
                    {[g.code, g.nom].filter(Boolean).join(' - ')} ({g.factures.length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {groupe && (
            <p className="text-sm text-muted-foreground">
              {groupe.factures.length} facture(s) brouillon, {formatEuros(totalOf(groupe.factures))} à recevoir.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowCreate(false)}>Annuler</Button>
          <Button onClick={() => creerMutation.mutate(groupe)} disabled={!groupe || creerMutation.isPending}>
            {creerMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Créer le lot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Contenu d'un lot */}
    {selectedLot && (
      <Dialog open onOpenChange={() => setSelectedLot(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lot {selectedLot.numero_lot}</DialogTitle>
          </DialogHeader>
          {facturesDuLot(selectedLot).length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">Aucune facture rattachée à ce lot</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N° facture</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Date soins</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">À recevoir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {facturesDuLot(selectedLot).map(f => (
                  <TableRow key={f.id}>
                    <TableCell className="font-mono text-xs">{f.numero_facture || '-'}</TableCell>
                    <TableCell>{f.patient_name || '-'}</TableCell>
                    <TableCell>{formatDateSafe(f.date_soins)}</TableCell>
                    <TableCell>{STATUT_LABELS[f.statut] || f.statut}</TableCell>
                    <TableCell className="text-right">{formatEuros(getExpected(f))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    )}
    </div>
  );
}