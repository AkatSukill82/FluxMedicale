import React, { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Info } from 'lucide-react';
import { CBIP_URL, LIMITED_LIST_NOTICE, findInteractions, toDrugList } from '../prescriptions/drugSafety';

const SEVERITY_CONFIG = {
  critical: { label: 'Contre-indication', badge: 'bg-red-600 text-white', box: 'border-red-300 bg-red-50 text-red-900' },
  high: { label: 'Majeure', badge: 'bg-orange-600 text-white', box: 'border-orange-300 bg-orange-50 text-orange-900' },
  medium: { label: 'Modérée', badge: 'bg-yellow-500 text-white', box: 'border-yellow-300 bg-yellow-50 text-yellow-900' },
  low: { label: 'Mineure', badge: 'bg-blue-500 text-white', box: 'border-blue-300 bg-blue-50 text-blue-900' },
};

/** Rien trouvé : le dire sans rassurer, et donner la source de référence. */
export function LimitedListNotice() {
  return (
    <p className="flex items-start gap-2 rounded-2xl border bg-secondary p-3 text-sm" role="status">
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <span>
        {LIMITED_LIST_NOTICE}{' '}
        <a href={CBIP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
          Vérifier sur cbip.be
        </a>
      </span>
    </p>
  );
}

/** Interactions entre les traitements d'une liste, avec les règles communes à toute l'application. */
export default function DrugInteractionChecker({ medications = [] }) {
  const interactions = useMemo(() => findInteractions(medications), [medications]);

  if (toDrugList(medications).length < 2) return null;
  if (interactions.length === 0) return <LimitedListNotice />;

  return (
    <ul className="space-y-2" role="alert">
      {interactions.map((interaction) => {
        const config = SEVERITY_CONFIG[interaction.severity];
        return (
          <li key={`${interaction.drug1Name}+${interaction.drug2Name}`} className={`rounded-2xl border p-3 text-sm ${config.box}`}>
            <p className="flex flex-wrap items-center gap-2 font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              {interaction.drug1Name} + {interaction.drug2Name}
              <Badge className={config.badge}>{config.label}</Badge>
            </p>
            <p className="mt-1">{interaction.desc}</p>
            <p><strong>Conduite à tenir :</strong> {interaction.action}</p>
          </li>
        );
      })}
    </ul>
  );
}
