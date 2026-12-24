import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Pill, Package, Euro, Copy, ExternalLink } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { formatDrugPrice } from './favoriteDrugs';

// Rubriques affichées seulement si le référentiel importé les contient
const SECTIONS = [
  { key: 'contraindications', title: 'Contre-indications' },
  { key: 'warnings', title: "Précautions d'emploi" },
  { key: 'side_effects', title: 'Effets indésirables' }
];

export default function DrugInfoModal({ drug, open, onClose }) {
  const { data: record } = useQuery({
    queryKey: ['drugRecord', drug?.cnk, drug?.product_name],
    queryFn: async () => {
      const found = await base44.entities.Drug.filter(
        drug.cnk ? { cnk: String(drug.cnk) } : { product_name: drug.product_name });
      return found.find((d) => d.is_current !== false) || null;
    },
    enabled: open && !!drug
  });

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copié dans le presse-papiers');
    } catch {
      toast.error("La copie n'a pas abouti");
    }
  };

  if (!drug) return null;

  const packaging = [record?.package_size, record?.package_unit].filter(Boolean).join(' ');
  const facts = [
    ['Substance', drug.substance || record?.substance_name],
    ['Forme', drug.form || record?.form],
    ['Dosage', drug.strength || [record?.strength, record?.unit].filter(Boolean).join(' ')],
    ["Voie d'administration", record?.route],
    ['Conditionnement', packaging],
    ['Code ATC', drug.atc_code || record?.atc_code]
  ].filter(([, value]) => value);
  const sections = SECTIONS.filter(({ key }) => record?.[key]?.length > 0);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pill className="w-6 h-6 shrink-0 text-blue-600" aria-hidden="true" />
            {drug.product_name}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {drug.cnk && (
              <Badge variant="outline" className="gap-1">
                <Package className="w-4 h-4" />
                CNK : {drug.cnk}
              </Badge>
            )}
            {Number.isFinite(drug.price) && (
              <Badge variant="outline" className="gap-1">
                <Euro className="w-4 h-4" />
                {formatDrugPrice(drug.price)}
              </Badge>
            )}
            {drug.reimbursed && (
              <Badge className="bg-green-600">Remboursé</Badge>
            )}
            {drug.cnk && (
              <Button variant="ghost" onClick={() => copyToClipboard(drug.cnk)}>
                <Copy />
                Copier le CNK
              </Button>
            )}
          </div>

          {facts.length > 0 && (
            <Card>
              <CardContent className="pt-4">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  {facts.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          )}

          {sections.map(({ key, title }) => (
            <div key={key}>
              <h4 className="mb-2 font-semibold">{title}</h4>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {record[key].map((text, i) => <li key={i}>{text}</li>)}
              </ul>
            </div>
          ))}
          {sections.length > 0 && (
            <p className="text-sm text-muted-foreground">
              D&apos;après le référentiel importé dans FluxMed{record.version ? `, version ${record.version}` : ''}.
            </p>
          )}

          <div className="space-y-3 rounded-2xl bg-sidebar p-4 text-sm">
            <p>
              Pour les indications, la posologie, les interactions et les contre-indications à jour, consultez le Centre belge d&apos;information pharmacothérapeutique (CBIP).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href="https://www.cbip.be" target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                  Ouvrir le CBIP
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a
                  href="https://www.fagg-afmps.be/fr/items-HOME/base_de_donnees_medicaments_a_usage_humain_et_veterinaire"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink />
                  AFMPS
                </a>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
