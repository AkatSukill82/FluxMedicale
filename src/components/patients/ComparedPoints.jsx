import React from 'react';
import { Check, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { nissValidator } from '../eid/nissValidator.js';
import { comparePoints } from './duplicates';

const frenchDate = (value) => value?.slice(0, 10).split('-').reverse().join('/') || '';

/** Le numéro entier ne se montre que s'il faut le comparer. */
const shownTexts = ({ key, state, texts }) => (key === 'niss' && state !== 'wrong' && new Set(texts.filter(Boolean)).size === 1
  ? texts.map((text) => text && nissValidator.format(text, true)) : texts);

/** Un point comparé : coché s'il est pareil partout, sinon dit en clair. */
function Point({ point }) {
  const isSame = point.state === 'same';
  const Icon = isSame ? Check : AlertTriangle;
  return (
    <span className={cn('inline-flex items-center gap-1.5', isSame ? 'text-green-800' : 'font-medium text-orange-900')}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span>{point.label}</span>{isSame && <span className="sr-only">pareil</span>}
    </span>
  );
}

/** Nom, prénom, numéro national et adresse, en une ligne. */
export function PointList({ patients, className }) {
  return (
    <ul aria-label="Points comparés" className={cn('flex flex-wrap gap-x-4 gap-y-1 text-sm', className)}>
      {comparePoints(patients).map((point) => <li key={point.key}><Point point={point} /></li>)}
    </ul>
  );
}

/**
 * Les mêmes points, avec ce que dit chaque dossier. `titles` : en-têtes, à la place de la date de création.
 * Sur téléphone, le point passe au-dessus de ses valeurs ; les rôles écrits gardent alors un vrai tableau aux lecteurs d'écran.
 */
export function PointTable({ patients, titles }) {
  const columns = { gridTemplateColumns: `repeat(${patients.length}, minmax(0, 1fr))` };
  return (
    <div className="overflow-x-auto">
      <table role="table" className="w-full table-fixed text-left max-sm:block" style={{ minWidth: `${6 * patients.length}rem` }}>
        <thead role="rowgroup" className="max-sm:block">
          <tr role="row" className="text-sm text-muted-foreground max-sm:grid" style={columns}>
            <th role="columnheader" scope="col" className="w-56 font-normal max-sm:sr-only sm:pb-2"><span className="sr-only">Point comparé</span></th>
            {patients.map((patient, index) => (
              <th key={patient.id || index} role="columnheader" scope="col" className="tabular pb-2 pr-3 font-normal">{titles ? titles[index] : <>Créé le {frenchDate(patient.created_date)}</>}</th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-sm:block">
          {comparePoints(patients).map((point) => (
            <tr key={point.key} role="row" className="border-t align-top max-sm:grid" style={columns}>
              <th role="rowheader" scope="row" className="pt-2 text-sm font-normal max-sm:col-span-full sm:py-2 sm:pr-3"><Point point={point} /></th>
              {shownTexts(point).map((text, index) => (
                <td key={index} role="cell" translate={text ? 'no' : undefined} className={cn('pb-2 pr-3 pt-1 [overflow-wrap:anywhere] sm:pt-2', !text && 'text-muted-foreground')}>{text || 'Rien'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
