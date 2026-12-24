import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { competenceLabels, fitOf } from '../../data/specialites';
import { formatCents } from '../facturation/invoiceUtils';
import { competencesOf } from '../facturation/tarifs';
import { useI18n } from '../i18n/i18nContext';
import { searchCodes } from './searchCodes';
import { isCodeValid, useNomenclature } from './useNomenclature';

const MAX_NAMES = 3;

/** Pour qui l'INAMI prévoit ce code, quand ce n'est pas pour ce médecin. */
function meantFor(code, specialty) {
  const competences = competencesOf(code);
  if (fitOf(competences, specialty) !== 'other') return null;
  const names = competenceLabels(competences);
  return names.slice(0, MAX_NAMES).join(', ') + (names.length > MAX_NAMES ? '…' : '');
}

/** Cherche une prestation par son nom ou son code. Celles de la spécialité du médecin viennent d'abord. */
export default function NomenSearch({ onSelect, selectedCodes = [] }) {
  const { locale } = useI18n();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const [term, setTerm] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const { data: codes, isLoading, isError, isPartial } = useNomenclature();
  const specialty = user?.specialite;

  const valid = useMemo(() => (codes || []).filter((code) => isCodeValid(code)), [codes]);
  const found = useMemo(() => searchCodes(valid, term, specialty), [valid, term, specialty]);
  const isAdded = (code) => selectedCodes.some((s) => (s.id && s.id === code.id) || s.code === code.code || s.nomenclature_code === code.code);
  const select = (code) => {
    onSelect(code);
    setTerm('');
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        aria-label="Ajouter une prestation"
        placeholder="Ajouter une prestation : nom ou code INAMI"
        value={term}
        onChange={(e) => { setTerm(e.target.value); setIsOpen(true); }}
        onFocus={() => setIsOpen(true)}
        className="pl-10"
      />

      {isOpen && term.trim().length >= 2 && (
        <div className="absolute z-50 mt-2 max-h-96 w-full overflow-y-auto rounded-2xl border bg-popover p-2 shadow-lg">
          {isLoading && <Loader2 className="mx-auto my-3 size-5 animate-spin text-primary" aria-label="Chargement" />}
          {found.map((code) => {
            const added = isAdded(code);
            const others = meantFor(code.code, specialty);
            return (
              <button
                key={code.id} type="button" disabled={added} aria-label={`Ajouter le code ${code.code}`} onClick={() => select(code)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  added ? 'bg-muted opacity-60' : 'hover:bg-muted',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex flex-wrap items-center gap-x-2">
                    <span className="tabular font-semibold">{code.code}</span>
                    <span className="tabular text-sm text-muted-foreground">{formatCents(code.honorarium || 0)}</span>
                    {added && <Badge variant="outline" className="text-xs">Ajouté</Badge>}
                  </span>
                  <span className="block text-sm">{(locale === 'nl' && code.title_nl) || code.title_fr}</span>
                  <span className="tabular mt-1 block text-xs text-muted-foreground">
                    Tarif normal : {formatCents(code.reimbursed || 0)} remboursés, reste {formatCents(code.patient_share || 0)}
                  </span>
                  {others && <span className="mt-1 block text-xs font-medium text-amber-900">En principe pour : {others}</span>}
                </span>
                {!added && <Plus className="mt-0.5 size-4 shrink-0" aria-hidden />}
              </button>
            );
          })}
          {!isLoading && found.length === 0 && !isPartial && (
            <p className="p-3 text-center text-muted-foreground">{isError ? 'Les prestations n\'ont pas pu être lues.' : 'Aucun code trouvé'}</p>
          )}
          {isPartial && <p role="alert" className="p-3 text-sm">Les codes des spécialistes n&apos;ont pas pu être lus. Vérifiez la connexion, puis rechargez la page.</p>}
        </div>
      )}
    </div>
  );
}
