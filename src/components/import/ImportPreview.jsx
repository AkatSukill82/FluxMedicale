import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { resetJob, startImport } from './importJob';
import { buildPlan, classify } from './matching.js';
import { addIgnored } from './parse/values.js';
import { LongList, Notice, PatientLink, personText, plural } from './importUi';
import { LOCALE } from '@/i18n/language';

const CHOICES = { create: 'Créer un dossier', complete: 'C\'est ce patient : compléter', skip: 'Laisser de côté' };

const CONTENTS = [
  ['allergies', 'allergie', 'allergies'],
  ['history', 'antécédent ou problème de santé', 'antécédents et problèmes de santé'],
  ['medications', 'traitement en cours', 'traitements en cours'],
  ['pastMedications', 'ancien traitement', 'anciens traitements'],
  ['vaccinations', 'vaccin', 'vaccins'],
  ['consultations', 'consultation', 'consultations'],
  ['vitals', 'relevé de mesures', 'relevés de mesures'],
  ['labs', 'résultat de laboratoire', 'résultats de laboratoire'],
  ['documents', 'document', 'documents'],
];

const today = () => new Date().toLocaleDateString('sv-SE');
// Pendant la frappe, le champ donne des années comme 0019
const isBirthDate = (value) => Boolean(value) && value >= '1890' && value <= today();

export default function ImportPreview({ job, queryClient }) {
  const { entries, index, report } = job;
  const [choices, setChoices] = useState({});
  const [births, setBirths] = useState({});
  const [completeKnown, setCompleteKnown] = useState(false);

  const rows = useMemo(
    () => classify(entries.map((entry) => (isBirthDate(births[entry.ref]) ? { ...entry, birthDate: births[entry.ref] } : entry)), index),
    [entries, index, births],
  );
  const plan = useMemo(() => buildPlan(rows, { choices, completeKnown }), [rows, choices, completeKnown]);

  const people = rows.filter((row) => row.status !== 'repeated');
  const count = (...statuses) => people.filter((row) => statuses.includes(row.status)).length;
  const known = count('known', 'done');
  const toCheck = people.filter((row) => row.status === 'check' || row.status === 'blocked' || births[row.ref]);
  const waiting = toCheck.filter((row) => !plan.has(row.ref)).length;

  const taken = rows.filter((row) => plan.has(row.ref));
  const total = (name) => taken.reduce((sum, row) => sum + row.counts[name], 0);
  const elements = (name) => taken.reduce((sum, row) => sum + row.elements[name], 0);
  const without = (name) => taken.filter((row) => row.missing.includes(name)).length;
  const warned = taken.filter((row) => row.warnings.length).length;
  const ignored = [];
  report.ignored.forEach((entry) => addIgnored(ignored, entry.label, entry.reason, entry.count));
  taken.forEach((row) => row.ignored.forEach((entry) => addIgnored(ignored, entry.label, entry.reason, entry.count)));

  const figures = [
    ['Patients', people.length], ['Nouveaux', count('new')], ['Déjà connus', known + count('resume')], ['À vérifier', toCheck.length],
  ];

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {figures.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-secondary px-4 py-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString(LOCALE)}</dd>
          </div>
        ))}
      </dl>

      {report.problems.map((problem, i) => (
        <Notice key={i} tone={problem.minor ? 'info' : 'alert'} icon={problem.minor ? undefined : AlertTriangle}>
          {problem.file && <strong>{problem.file} : </strong>}{problem.message}
        </Notice>
      ))}
      {count('resume') > 0 && <Notice>{plural(count('resume'), 'dossier commencé', 'dossiers commencés')} lors d'une reprise interrompue : ce qui manque sera ajouté, sans doublon.</Notice>}

      {toCheck.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium">À vérifier</h3>
          {waiting > 0 && <p className="text-sm text-muted-foreground">{plural(waiting, 'patient restera', 'patients resteront')} de côté, sauf si vous en décidez autrement.</p>}
          <LongList items={toCheck}>
            {(row) => (
              <CheckRow
                key={row.ref} row={row} value={choices[row.ref] || row.choices?.[0]} birth={births[row.ref]}
                onChoose={(choice) => setChoices({ ...choices, [row.ref]: choice })}
                onBirth={(birth) => setBirths({ ...births, [row.ref]: birth })}
              />
            )}
          </LongList>
        </section>
      )}

      {known > 0 && (
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-secondary px-4 py-3">
          <Label htmlFor="completer" className="font-normal">
            <span className="font-medium">Compléter aussi {plural(known, 'dossier déjà connu', 'dossiers déjà connus')}</span>
            <span className="block text-sm text-muted-foreground">Seuls les champs vides sont remplis et les éléments absents ajoutés. Rien n'est remplacé.</span>
          </Label>
          <Switch id="completer" checked={completeKnown} onCheckedChange={setCompleteKnown} />
        </div>
      )}

      {plan.size > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="space-y-2">
            <h3 className="font-medium">Ce qui sera repris</h3>
            <ul className="space-y-1 text-sm">
              {CONTENTS.filter(([name]) => total(name)).map(([name, one, many]) => <li key={name}>{plural(total(name), one, many)}</li>)}
              {elements('text') > 0 && <li className="text-muted-foreground">Dont {plural(elements('text'), 'élément gardé en texte', 'éléments gardés en texte')} dans les consultations ou les documents</li>}
            </ul>
          </section>
          <section className="space-y-2">
            <h3 className="font-medium">Ce qui ne le sera pas</h3>
            <ul className="space-y-1 text-sm">
              <li>Consentements et refus de partage : ils restent à demander à chaque patient</li>
              {ignored.map((entry) => <li key={`${entry.label}${entry.reason}`}>{entry.label} ({entry.count.toLocaleString(LOCALE)}) : {entry.reason}</li>)}
              {elements('duplicates') > 0 && <li>{plural(elements('duplicates'), 'élément répété', 'éléments répétés')} dans le fichier</li>}
            </ul>
          </section>
        </div>
      )}

      {(without('allergies') > 0 || without('medications') > 0 || warned > 0) && (
        <Notice icon={AlertTriangle}>
          <ul className="space-y-1">
            {without('allergies') > 0 && <li>{plural(without('allergies'), 'patient sans allergie notée', 'patients sans allergie notée')} dans le fichier. Cela ne veut pas dire qu'il n'y en a pas : à demander.</li>}
            {without('medications') > 0 && <li>{plural(without('medications'), 'patient sans traitement noté', 'patients sans traitement noté')} dans le résumé : à vérifier avec eux.</li>}
            {warned > 0 && <li>{plural(warned, 'dossier a', 'dossiers ont')} un point à relire. La liste est donnée à la fin, et dans les documents de chaque patient.</li>}
          </ul>
        </Notice>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={resetJob}>Choisir un autre fichier</Button>
        <Button type="button" disabled={!plan.size} onClick={() => startImport(plan, rows, queryClient)}>
          {plan.size ? `Reprendre ${plural(plan.size, 'dossier', 'dossiers')}` : 'Rien à reprendre'}
        </Button>
      </div>
    </div>
  );
}

function CheckRow({ row, value, birth, onChoose, onBirth }) {
  const id = `choix-${row.ref}`;
  const needsBirth = row.family && (row.status === 'blocked' || birth);
  return (
    <li className="grid items-center gap-3 rounded-2xl bg-secondary px-4 py-3 sm:grid-cols-[1fr_16rem]">
      <div className="min-w-0 text-sm">
        <p className="break-words font-medium">{personText(row)}</p>
        <p className="text-muted-foreground">
          {row.reason || 'Prêt à être créé'}
          {row.matchId && <>. <PatientLink id={row.matchId}>Voir le dossier existant</PatientLink></>}
        </p>
      </div>
      <div className="space-y-2">
        {needsBirth && (
          <Input type="date" aria-label={`Date de naissance de ${row.family}`} value={birth || ''} min="1890-01-01" max={today()} onChange={(e) => onBirth(e.target.value)} />
        )}
        {row.choices && (
          <Select value={value} onValueChange={onChoose}>
            <SelectTrigger id={id} aria-label={`Décision pour ${row.family}`} className="bg-background"><SelectValue /></SelectTrigger>
            <SelectContent>{row.choices.map((choice) => <SelectItem key={choice} value={choice}>{CHOICES[choice]}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>
    </li>
  );
}
