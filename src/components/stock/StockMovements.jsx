import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Search, ArrowUpCircle, ArrowDownCircle, ArrowUpDown, RefreshCw, AlertTriangle } from 'lucide-react';
import EmptyState from '../EmptyState';
import { LoadingRows } from '../Loading';
import { cn } from '@/lib/utils';
import { formatDateSafe } from '@/components/facturation/invoiceUtils';

const MOVEMENT_CONFIG = {
  entree: { label: 'Entrée', icon: ArrowUpCircle, color: 'text-green-700 bg-green-100' },
  sortie: { label: 'Sortie', icon: ArrowDownCircle, color: 'text-purple-700 bg-purple-100' },
  prescription: { label: 'Prescription', icon: ArrowDownCircle, color: 'text-blue-700 bg-blue-100' },
  perte: { label: 'Perte', icon: AlertTriangle, color: 'text-orange-700 bg-orange-100' },
  ajustement: { label: 'Ajustement', icon: RefreshCw, color: 'text-sky-700 bg-sky-100' },
  perime: { label: 'Périmé', icon: AlertTriangle, color: 'text-red-700 bg-red-100' }
};

export default function StockMovements() {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const { data: movements = [], isLoading, isError } = useQuery({
    queryKey: ['stockMovements'],
    queryFn: () => base44.entities.StockMovement.list('-created_date', 500)
  });

  const filteredMovements = movements.filter(m => {
    const matchSearch = !search || !!m.product_name?.toLowerCase().includes(search.toLowerCase());
    const matchType = typeFilter === 'all' || m.movement_type === typeFilter;
    return matchSearch && matchType;
  });

  return (
    <div className="space-y-4">
      {/* Filtres */}
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full sm:min-w-60 sm:flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit..." aria-label="Chercher un mouvement" className="rounded-full border-0 bg-secondary pl-10" />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger aria-label="Type de mouvement" className="w-full sm:w-48">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les types</SelectItem>
            <SelectItem value="entree">Entrées</SelectItem>
            <SelectItem value="sortie">Sorties</SelectItem>
            <SelectItem value="prescription">Prescriptions</SelectItem>
            <SelectItem value="perte">Pertes</SelectItem>
            <SelectItem value="ajustement">Ajustements</SelectItem>
            <SelectItem value="perime">Périmés</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? <LoadingRows label="Chargement des mouvements" className="rounded-3xl border p-3" /> : isError ? (
        <p role="alert" className="py-10 text-center">Impossible de charger les mouvements</p>
      ) : filteredMovements.length === 0 ? (
        <EmptyState
          icon={ArrowUpDown} tone="aqua" className="rounded-3xl bg-secondary/60" title={movements.length === 0 ? 'Aucun mouvement pour l\'instant' : 'Aucun mouvement ne correspond'}
          text={movements.length === 0 ? 'Chaque entrée et chaque sortie du stock se note ici toute seule.' : undefined}
        />
      ) : <Card className="overflow-hidden rounded-3xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Produit</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-center">Quantité</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Motif</TableHead>
              <TableHead>Utilisateur</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredMovements.map(movement => {
                const config = MOVEMENT_CONFIG[movement.movement_type] || MOVEMENT_CONFIG.sortie;
                const Icon = config.icon;
                // Un ajustement peut augmenter ou diminuer le stock.
                const isPositive = movement.quantity_before != null && movement.quantity_after != null
                  ? movement.quantity_after >= movement.quantity_before
                  : movement.movement_type === 'entree';

                return (
                  <TableRow key={movement.id}>
                    <TableCell className="text-sm">
                      {formatDateSafe(movement.created_date, 'dd/MM/yyyy HH:mm')}
                    </TableCell>
                    <TableCell className="font-medium">{movement.product_name}</TableCell>
                    <TableCell>
                      <Badge className={config.color}>
                        <Icon className="w-3 h-3 mr-1" />
                        {config.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <span className={cn('tabular font-semibold', isPositive && 'text-green-700')}>
                        {isPositive ? '+' : '-'}{Math.abs(movement.quantity || 0)}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {movement.quantity_before ?? '-'} → {movement.quantity_after ?? '-'}
                    </TableCell>
                    <TableCell className="text-sm max-w-[200px] truncate">
                      {movement.reason || '-'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {movement.user_email?.split('@')[0]}
                    </TableCell>
                  </TableRow>
                );
              })}
          </TableBody>
        </Table>
      </Card>}
    </div>
  );
}