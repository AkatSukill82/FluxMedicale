import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { HeartPulse, Pill } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { getDrugName } from '../prescriptions/drugSafety';

const describeDrug = (drug) => [
  getDrugName(drug), drug?.dosage, drug?.frequency || drug?.posologie,
].filter(Boolean).join(', ');

/**
 * Une ligne par médicament : quand la fiche note librement un médicament aussi prescrit,
 * les deux posologies sont réunies pour qu'il ne paraisse pas pris deux fois.
 */
function describeTreatment(drugs) {
  const prescribed = drugs.filter((d) => d?.frequency || d?.posologie || d?.dosage);
  const lines = prescribed.map((d) => ({ name: getDrugName(d).toLowerCase(), text: describeDrug(d) }));
  drugs.filter((d) => !prescribed.includes(d)).forEach((d) => {
    const noted = getDrugName(d);
    const same = lines.find(({ name }) => noted.toLowerCase().startsWith(name) && !/^[\p{L}\d]/u.test(noted.slice(name.length)));
    const rest = same && noted.slice(same.name.length).replace(/^[\s,:;-]+/, '');
    if (!same) lines.push({ name: noted.toLowerCase(), text: noted });
    else if (rest) same.text += ` (noté dans la fiche : ${rest})`;
  });
  return lines.map((l) => l.text);
}

/** Une rubrique du résumé : ce qu'on sait, ou pourquoi on ne sait pas. */
function Section({ title, icon: Icon, items, isLoading, isError, empty, onOpen }) {
  return (
    <section className="min-w-0 rounded-2xl bg-secondary p-4 text-sm">
      <div className="mb-1 flex min-h-8 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold"><Icon className="h-5 w-5" /> {title}</h3>
        {onOpen && <Button variant="ghost" size="sm" className="-mr-2" aria-label={`Modifier : ${title}`} onClick={onOpen}>Modifier</Button>}
      </div>
      {isError ? <p className="text-orange-900">Lecture impossible : à vérifier dans le dossier.</p>
        : isLoading ? <p className="text-muted-foreground">Chargement…</p>
          : items.length === 0 ? <p className="text-muted-foreground">{empty}</p>
            : <ul className="list-disc space-y-0.5 break-words pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>}
    </section>
  );
}

/**
 * Antécédents actifs et traitement en cours, l'un sous l'autre.
 *
 * @param {object} safetyData  résultat de usePatientSafetyData : traitement déclaré et ordonnances récentes
 * @param {() => void} [onOpen]  ouvre les antécédents ; sans lui, simple rappel
 */
export default function MedicalSummary({ patientId, safetyData, onOpen }) {
  const { data: records = [], isLoading, isPending } = useQuery({
    queryKey: ['medicalHistory', patientId],
    queryFn: () => base44.entities.MedicalHistory.filter({ patient_id: patientId }, '-created_date'),
    select: (all) => all.filter((r) => !r.deleted_at),
  });
  // Les allergies sont déjà dans le bandeau du dossier.
  const histories = records.filter((r) => r.type !== 'allergie' && r.is_active !== false);
  const drugs = describeTreatment(safetyData.ongoingMeds);

  return (
    <div className="grid gap-3">
      <Section title="Antécédents" icon={HeartPulse} onOpen={onOpen} isLoading={isLoading} isError={isPending && !isLoading}
        items={[...new Set(histories.map((r) => (r.type === 'antecedent_familial' ? `${r.title} (famille)` : r.title)))]}
        empty="Aucun antécédent encodé." />
      <Section title="Traitement en cours" icon={Pill} onOpen={onOpen} isLoading={safetyData.isLoading} isError={safetyData.dataUnavailable && !safetyData.isLoading}
        items={[...new Set(drugs)]}
        empty="Aucun traitement encodé." />
    </div>
  );
}
