import React from 'react';
import { TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCents } from '@/lib/money';
import { ShortageText } from './DrugFacts';
import { useSam } from './useSam';

/** Nom et dosage, sans la taille de la boîte : « Bisoprolol EG 5 mg ». */
const nameAndStrength = (name) => /^.*?\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|ui|ie|%)/i.exec(name || '')?.[0] || '';

/**
 * Sous un médicament prescrit : boîte retirée de la vente, rupture, Chapitre IV, ou équivalent moins cher.
 *
 * @param {(medication: object) => void} [onReplace]  absent : l'avis seulement
 */
export default function PackNotice({ medication, onReplace }) {
  const { base } = useSam();
  if (!base || !medication.cnk) return null;
  const med = base.byCnk(medication.cnk);
  if (!med) {
    const name = nameAndStrength(medication.product_name || medication.nom_produit);
    const sold = onReplace && name ? base.search(name, 3).results : [];
    return (
      <div className="space-y-1.5 text-sm">
        <p className="text-orange-800">{sold.length ? "Cette boîte n'est plus dans la liste officielle des médicaments vendus. Choisissez celle qui la remplace :" : "Cette boîte n'est pas dans la liste officielle des médicaments vendus."}</p>
        {sold.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sold.map((other) => <Button key={other.cnk} type="button" variant="outline" size="sm" translate="no" onClick={() => onReplace(other)}>{other.product_name}</Button>)}
          </div>
        )}
      </div>
    );
  }
  const cheaper = onReplace && base.cheaper(medication.cnk);
  return (
    <div className="space-y-1 text-sm empty:hidden">
      {med.shortage && <p className="text-red-800"><ShortageText shortage={med.shortage} /></p>}
      {med.chapter_iv?.required && !medication.chapter_iv_request_id && (
        <p className="text-purple-800">Chapitre IV : remboursé seulement avec l&apos;accord de la mutuelle.</p>
      )}
      {cheaper && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="min-w-0 flex-1 basis-60 break-words text-green-800">
            <TrendingDown aria-hidden="true" className="mr-1.5 inline h-4 w-4" />
            Équivalent moins cher : <span translate="no">{cheaper.product_name}</span>, {formatCents(cheaper.saving)} de moins
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => onReplace(cheaper)}>Remplacer</Button>
        </div>
      )}
    </div>
  );
}
