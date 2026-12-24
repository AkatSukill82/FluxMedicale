import React, { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, ChevronRight, Info } from 'lucide-react';
import { CBIP_URL, FALLBACK_NOTICE, LIMITED_LIST_NOTICE, findInteractions, toDrugList } from '../prescriptions/drugSafety';
import { loadInteractionBase } from '../prescriptions/interactionBase';
import { useInteractionBase } from '../prescriptions/usePatientSafetyData';

const SEVERITY_CONFIG = {
  critical: { label: 'Contre-indication', badge: 'bg-red-600 text-white', box: 'border-red-300 bg-red-50 text-red-900' },
  high: { label: 'Majeure', badge: 'bg-orange-600 text-white', box: 'border-orange-300 bg-orange-50 text-orange-900' },
  medium: { label: 'Modérée', badge: 'bg-yellow-500 text-white', box: 'border-yellow-300 bg-yellow-50 text-yellow-900' },
  low: { label: 'Mineure', badge: 'bg-blue-500 text-white', box: 'border-blue-300 bg-blue-50 text-blue-900' },
};

const CbipLink = () => (
  <a href={CBIP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
    Vérifier sur cbip.be
  </a>
);

/** Thésaurus en cours de chargement ou non chargé : le contrôle est réduit, il faut le dire. Rien à afficher sinon. */
export function InteractionBaseNotice() {
  const status = useInteractionBase();
  if (status === 'ready') return null;
  if (status !== 'error') return <p className="px-3 text-sm text-muted-foreground" role="status">Chargement de la base d&apos;interactions…</p>;
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <span>
        <strong>Contrôle incomplet :</strong> {FALLBACK_NOTICE}{' '}
        <button type="button" className="font-semibold underline" onClick={() => loadInteractionBase()}>Réessayer</button>{' '}ou{' '}<CbipLink />
      </span>
    </p>
  );
}

/** Rien trouvé : le dire sans rassurer, et donner la source de référence. */
export function LimitedListNotice() {
  const status = useInteractionBase();
  if (status !== 'ready') return <InteractionBaseNotice />;
  return (
    <p className="flex items-start gap-2 rounded-2xl border bg-secondary p-3 text-sm" role="status">
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <span>{LIMITED_LIST_NOTICE} <CbipLink /></span>
    </p>
  );
}

/** Texte d'une alerte : risque, conduite à tenir et source, puis les autres motifs du même couple. */
export function InteractionText({ interaction }) {
  const { desc, action, note, source, official, page, more = [] } = interaction;
  return (
    <div className="space-y-1 text-sm">
      <p className="whitespace-pre-line">{desc}</p>
      {action && <p className="whitespace-pre-line"><strong>Conduite à tenir :</strong> {action}</p>}
      {note && <p>{note}</p>}
      <p className="text-xs opacity-80">{source === 'ansm' ? `Thésaurus ANSM 2023, p. ${page} : ${official}` : "Règle de l'application"}</p>
      {more.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">{more.length > 1 ? `${more.length} autres motifs` : '1 autre motif'}</summary>
          <ul className="mt-1 space-y-2 border-l pl-3">
            {more.map((other) => (
              <li key={other.official || other.desc}>
                <p className="font-semibold">{other.levelLabel || SEVERITY_CONFIG[other.severity].label}</p>
                <InteractionText interaction={other} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/**
 * Contre-indications et associations déconseillées d'emblée ; le reste sous une seule
 * ligne, pour que les alertes graves ne se perdent pas dans la liste.
 */
export function InteractionList({ interactions, renderItem }) {
  const major = interactions.filter((i) => i.severity === 'critical' || i.severity === 'high');
  const minor = interactions.filter((i) => !major.includes(i));
  return (
    <>
      {major.map(renderItem)}
      {minor.length > 0 && (
        // Peu nombreuses et seules, elles restent ouvertes.
        <details className="group" open={major.length === 0 && minor.length <= 3}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold">
            <ChevronRight className="h-5 w-5 shrink-0 transition-transform group-open:rotate-90" />
            {major.length > 0
              ? `${minor.length} ${minor.length > 1 ? 'autres précautions' : 'autre précaution'}`
              : `${minor.length} ${minor.length > 1 ? 'précautions' : 'précaution'}`}
          </summary>
          <div className="space-y-2">{minor.map(renderItem)}</div>
        </details>
      )}
    </>
  );
}

/** Interactions entre les traitements d'une liste, avec les règles communes à toute l'application. */
export default function DrugInteractionChecker({ medications = [] }) {
  const baseStatus = useInteractionBase();
  const interactions = useMemo(() => findInteractions(medications), [medications, baseStatus]);

  if (toDrugList(medications).length < 2) return null;
  if (interactions.length === 0) return <LimitedListNotice />;

  return (
    <div className="space-y-2" role="alert">
      <InteractionList
        interactions={interactions}
        renderItem={(interaction) => {
          const config = SEVERITY_CONFIG[interaction.severity];
          return (
            <div key={`${interaction.drug1Name}+${interaction.drug2Name}`} className={`rounded-2xl border p-3 text-sm ${config.box}`}>
              <p className="mb-1 flex flex-wrap items-center gap-2 font-bold">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                {interaction.drug1Name} + {interaction.drug2Name}
                <Badge className={config.badge}>{interaction.levelLabel || config.label}</Badge>
              </p>
              <InteractionText interaction={interaction} />
            </div>
          );
        }}
      />
      <InteractionBaseNotice />
    </div>
  );
}
