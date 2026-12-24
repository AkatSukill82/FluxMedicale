import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { continueImport, resetJob } from './importJob';
import { remainingPlan } from './importRun.js';
import { frenchDay } from './parse/values.js';
import { LongList, Notice, PatientLink, plural } from './importUi';
import { LOCALE } from '@/i18n/language';

const WRITTEN = [
  ['allergies', 'allergie', 'allergies'], ['history', 'antécédent', 'antécédents'], ['medications', 'traitement', 'traitements'], ['vaccinations', 'vaccin', 'vaccins'],
  ['consultations', 'consultation', 'consultations'], ['vitals', 'relevé de mesures', 'relevés de mesures'], ['labs', 'résultat de laboratoire', 'résultats de laboratoire'],
  ['documents', 'document', 'documents'],
];

const Person = ({ entry }) => {
  const text = [entry.name, frenchDay(entry.birthDate)].filter(Boolean).join(', ');
  return entry.patientId ? <PatientLink id={entry.patientId}>{text}</PatientLink> : <span className="font-medium">{text}</span>;
};

/** Bilan : ce qui est écrit, ce qui a échoué et ce que le médecin doit relire. */
export default function ImportResult({ job, queryClient }) {
  const { result, plan } = job;
  const left = remainingPlan(plan, result).size;
  const written = WRITTEN.filter(([name]) => result.written[name]).map(([name, one, many]) => plural(result.written[name], one, many));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-lg font-semibold">
          {plural(result.created.length, 'dossier créé', 'dossiers créés')}
          {result.completed.length > 0 && `, ${plural(result.completed.length, 'dossier complété', 'dossiers complétés')}`}
        </p>
        {written.length > 0 && <p className="text-sm text-muted-foreground">Ajoutés : {written.join(', ')}.</p>}
        {result.unchanged > 0 && <p className="text-sm text-muted-foreground">{plural(result.unchanged, 'élément était déjà', 'éléments étaient déjà')} dans les dossiers.</p>}
        {result.differences > 0 && <p className="text-sm text-muted-foreground">{plural(result.differences, 'information différente', 'informations différentes')} de la fiche : gardées dans un document du patient, sans rien remplacer.</p>}
      </div>

      {result.fatal && <Notice tone="alert" icon={AlertTriangle}>{result.fatal}</Notice>}
      {result.problems.map((problem, i) => <Notice key={i} tone="alert" icon={AlertTriangle}>{problem.file && <strong>{problem.file} : </strong>}{problem.message}</Notice>)}

      {result.failed.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">{plural(result.failed.length, 'dossier à réessayer', 'dossiers à réessayer')}</h3>
          <LongList items={result.failed}>
            {(entry, i) => (
              <li key={`${entry.ref}${i}`} className="rounded-2xl bg-secondary px-4 py-3 text-sm">
                <Person entry={entry} />
                <p className="break-words text-muted-foreground">{entry.partial ? 'Repris en partie. ' : 'Pas créé. '}{entry.message}</p>
              </li>
            )}
          </LongList>
        </section>
      )}

      {result.ignored.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">Non repris</h3>
          <ul className="space-y-1 text-sm">
            {result.ignored.map((entry) => <li key={`${entry.label}${entry.reason}`}>{entry.label} ({entry.count.toLocaleString(LOCALE)}) : {entry.reason}</li>)}
          </ul>
        </section>
      )}

      {result.review.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">{plural(result.review.length, 'dossier à relire', 'dossiers à relire')}</h3>
          <p className="text-sm text-muted-foreground">Ces points sont aussi dans le document « Autres informations de l'ancien logiciel » de chaque patient.</p>
          <LongList items={result.review}>
            {(entry) => (
              <li key={entry.ref} className="rounded-2xl bg-secondary px-4 py-3 text-sm">
                <Person entry={entry} />
                <ul className="mt-1 space-y-1 text-muted-foreground">{entry.warnings.map((warning) => <li key={warning} className="break-words">{warning}</li>)}</ul>
              </li>
            )}
          </LongList>
        </section>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={resetJob}>{left ? 'Terminer' : 'Reprendre un autre fichier'}</Button>
        {left > 0 && (
          <Button type="button" onClick={() => continueImport(queryClient)}>
            {result.stopped || result.fatal ? `Continuer : ${plural(left, 'dossier restant', 'dossiers restants')}` : `Réessayer ${plural(left, 'dossier', 'dossiers')}`}
          </Button>
        )}
      </div>
    </div>
  );
}
