import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Pencil, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { formatDate } from '../../prescriptions/drugSafety';
import { useVaccinations } from '../../vaccinations/useVaccinations';
import { groupHistory } from '../historyTypes';
import { describeTreatment } from '../treatment';

/** Une rubrique du dossier, à gauche : ce qu'on sait, ou pourquoi on ne sait pas. `onOpen` mène là où elle se change. */
export function Section({ title, isLoading, isError, isEmpty, empty, onOpen, openLabel = 'Modifier', footer, children }) {
  const Icon = openLabel === 'Modifier' ? Pencil : ChevronRight;
  return (
    <section className="min-w-0 text-sm">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="min-w-0 text-base font-semibold">{title}</h3>
        {onOpen && <Button variant="ghost" size="icon" className="-mr-2 h-9 w-9 text-muted-foreground [&_svg]:size-4" aria-label={`${openLabel} : ${title}`} onClick={onOpen}><Icon /></Button>}
      </div>
      {isError ? <p className="text-orange-900">Lecture impossible : à vérifier dans le dossier.</p>
        : isLoading ? <p className="text-muted-foreground">Chargement…</p>
          : isEmpty ? <p className="text-muted-foreground">{empty}</p> : children}
      {footer}
    </section>
  );
}

const List = ({ children }) => <ul className="space-y-1 break-words">{children}</ul>;

/** Antécédents encore valables, par genre, et ce qui reste d'une ancienne fiche. */
export function HistorySection({ patient, onOpen }) {
  const { data: records = [], isLoading, isPending } = useQuery({
    queryKey: ['medicalHistory', patient.id],
    queryFn: () => base44.entities.MedicalHistory.filter({ patient_id: patient.id }, '-created_date'),
    select: (all) => all.filter((r) => !r.deleted_at),
  });
  const groups = groupHistory(records);
  const written = patient.antecedents_medicaux?.trim();
  return (
    <Section title="Antécédents" onOpen={onOpen} isLoading={isLoading} isError={isPending && !isLoading}
      isEmpty={groups.length === 0 && !written} empty="Aucun antécédent encodé.">
      <div className="space-y-2">
        {groups.map(({ label, items }) => (
          <div key={label}>
            <h4 className="text-muted-foreground">{label}</h4>
            <List>
              {items.map(({ title, detail }) => (
                <li key={`${title}|${detail}`}><span translate="no">{title}</span>{detail && <span className="text-muted-foreground"> {detail}</span>}</li>
              ))}
            </List>
          </div>
        ))}
        {written && (
          <div>
            {groups.length > 0 && <h4 className="text-muted-foreground">Noté sur la fiche</h4>}
            <p translate="no" className="whitespace-pre-wrap break-words">{written}</p>
          </div>
        )}
      </div>
    </Section>
  );
}

/** @param {(medications: object[]) => void} [onRenew]  prépare une ordonnance avec le traitement de fond, à relire */
export function TreatmentSection({ safetyData, onOpen, onRenew }) {
  const drugs = [...new Set(describeTreatment(safetyData.ongoingMeds))];
  return (
    <Section title="Traitement" onOpen={onOpen} isLoading={safetyData.isLoading} isError={safetyData.dataUnavailable && !safetyData.isLoading}
      isEmpty={drugs.length === 0} empty="Aucun traitement encodé."
      footer={onRenew && safetyData.renewableMeds.length > 0 && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => onRenew(safetyData.renewableMeds)}><RefreshCw /> Renouveler</Button>
      )}>
      <List>{drugs.map((drug) => <li key={drug} translate="no">{drug}</li>)}</List>
    </Section>
  );
}

/** Ce qui change une décision et ne se trouvait que dans « Identité ». Rien de noté : rien à l'écran. */
export function ProfileSection({ patient, onOpen }) {
  const trusted = patient.trusted_person;
  const facts = [
    ['Volontés de soins', patient.care_wishes],
    ['Groupe sanguin', patient.groupe_sanguin],
    ['Personne de confiance', [trusted?.name, trusted?.relation, trusted?.phone].filter(Boolean).join(', ')],
    ['Médecin traitant', patient.attending_physician],
  ].filter(([, value]) => value?.trim());
  if (facts.length === 0) return null;
  return (
    <Section title="À savoir" onOpen={onOpen}>
      <dl className="space-y-1.5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd translate="no" className="whitespace-pre-wrap break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function VaccinesSection({ patientId, onOpen }) {
  const { data = [], isLoading, isPending } = useVaccinations(patientId);
  return (
    <Section title="Vaccins" onOpen={onOpen} isLoading={isLoading} isError={isPending && !isLoading} isEmpty={data.length === 0} empty="Aucun vaccin encodé.">
      <ul className="space-y-1">
        {data.map((v) => (
          <li key={v.id} className="flex justify-between gap-3">
            <span translate="no" className="min-w-0 break-words">{v.vaccine_name}</span>
            <span className="tabular shrink-0 text-muted-foreground">{formatDate(v.vaccination_date)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
