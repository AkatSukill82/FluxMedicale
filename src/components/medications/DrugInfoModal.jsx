import React from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import DrugFacts, { SamDate } from './DrugFacts';
import { describeDrug } from './favoriteDrugs';
import { useSam } from './useSam';

export default function DrugInfoModal({ drug, open, onClose }) {
  const { base } = useSam();
  if (!drug) return null;
  const med = base?.byCnk(drug.cnk);
  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words pr-8 text-left" translate="no">{med?.product_name || drug.product_name}</DialogTitle>
        </DialogHeader>
        {med && <DrugFacts med={med} />}
        {base && !med && (
          <div className="space-y-3 text-sm">
            <p translate="no">{describeDrug(drug)}</p>
            <p className="text-orange-800">Cette boîte n&apos;est pas dans la liste officielle des médicaments vendus. Cherchez-la à nouveau.</p>
            <Button variant="outline" size="sm" asChild>
              <a href="https://medicinesdatabase.be" target="_blank" rel="noopener noreferrer"><ExternalLink /> Base de l&apos;AFMPS</a>
            </Button>
          </div>
        )}
        <SamDate base={base} />
      </DialogContent>
    </Dialog>
  );
}
