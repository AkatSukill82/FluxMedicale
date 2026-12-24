import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, HeartPulse, Pill } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { describeRange, flagLabel, isAbnormal } from '../lab/labData';
import { useLabResults } from '../lab/useLabResults';
import { getDrugName } from '../prescriptions/drugSafety';
import { COLON } from '@/i18n/language';
import { joinPhrases, tr } from '@/i18n/translate';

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
    // La même posologie, écrite deux fois, n'apprend rien.
    else if (rest && !same.text.toLowerCase().endsWith(rest.toLowerCase())) same.text += ` (${tr('noté dans la fiche')}${COLON}${rest})`;
  });
  return lines.map((l) => l.text);
}

/**
 * Dernier bilan : ce qui est hors normes, avec la valeur précédente. Le reste est dans
 * l'onglet Laboratoire.
 */
function describeLab({ reports, series }) {
  if (reports.length === 0) return { items: [], empty: 'Aucun résultat encodé.' };
  const date = reports[0].sample_date?.slice(0, 10).split('-').reverse().join('/');
  const items = series.filter((s) => isAbnormal(s.latest)).map(({ name, unit, latest, values }) => {
    const previous = values.at(-2);
    const range = describeRange(latest);
    const flag = joinPhrases([flagLabel(latest.flag).toLowerCase(), range && `(normes ${range})`].filter(Boolean), ' ');
    return joinPhrases([`${name} ${latest.value} ${unit}`.trim(), flag, previous && `avant ${previous.value}`].filter(Boolean), ', ');
  });
  return { items, note: date && `Dernier bilan le ${date}`, empty: 'Aucune valeur signalée hors normes.' };
}

/** Une rubrique du résumé : ce qu'on sait, ou pourquoi on ne sait pas. `isWritten` : texte du dossier, jamais traduit. */
function Section({ title, icon: Icon, items, isLoading, isError, empty, note, isWritten, onOpen, openLabel = 'Modifier' }) {
  return (
    <section className="min-w-0 rounded-2xl bg-secondary p-4 text-sm">
      <div className="mb-1 flex min-h-8 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold"><Icon className="h-5 w-5" /> {title}</h3>
        {onOpen && <Button variant="ghost" size="sm" className="-mr-2" aria-label={`${openLabel} : ${title}`} onClick={onOpen}>{openLabel}</Button>}
      </div>
      {note && !isLoading && !isError && <p className="mb-1 text-muted-foreground">{note}</p>}
      {isError ? <p className="text-orange-900">Lecture impossible : à vérifier dans le dossier.</p>
        : isLoading ? <p className="text-muted-foreground">Chargement…</p>
          : items.length === 0 ? <p className="text-muted-foreground">{empty}</p>
            : <ul className="list-disc space-y-0.5 break-words pl-5">{items.map((item) => <li key={item} translate={isWritten ? 'no' : undefined}>{item}</li>)}</ul>}
    </section>
  );
}

/**
 * Antécédents actifs, traitement en cours et dernier bilan, l'un sous l'autre.
 *
 * @param {object} safetyData  résultat de usePatientSafetyData : traitement déclaré et ordonnances récentes
 * @param {() => void} [onOpen]  ouvre les antécédents ; sans lui, simple rappel
 * @param {() => void} [onOpenLab]  ouvre le laboratoire
 */
export default function MedicalSummary({ patientId, safetyData, onOpen, onOpenLab }) {
  const labResults = useLabResults(patientId);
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
      <Section isWritten title="Antécédents" icon={HeartPulse} onOpen={onOpen} isLoading={isLoading} isError={isPending && !isLoading}
        items={[...new Set(histories.map((r) => (r.type === 'antecedent_familial' ? `${r.title} (${tr('famille')})` : r.title)))]}
        empty="Aucun antécédent encodé." />
      <Section isWritten title="Traitement en cours" icon={Pill} onOpen={onOpen} isLoading={safetyData.isLoading} isError={safetyData.dataUnavailable && !safetyData.isLoading}
        items={[...new Set(drugs)]}
        empty="Aucun traitement encodé." />
      <Section title="Laboratoire" icon={FlaskConical} onOpen={onOpenLab} openLabel="Voir" isLoading={labResults.isLoading} isError={labResults.isPending && !labResults.isLoading}
        {...describeLab(labResults)} />
    </div>
  );
}
