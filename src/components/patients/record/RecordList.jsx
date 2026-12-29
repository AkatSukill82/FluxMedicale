import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Loader2, Search, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { FILE_TYPES, WRITTEN_TYPES } from '../../documents/documentTypes';
import { useI18n } from '../../i18n/i18nContext';
import { LoadingRows } from '../../Loading';
import { flagLabel, isAbnormal } from '../../lab/labData';
import { formatDate } from '../../prescriptions/drugSafety';
import { kindOf, KINDS } from './entries';
import { LookIcon, LOOKS } from './look';

const STEP = 60;
const NOT_ACTIVE = { DISCONTINUED: 'Arrêtée', COMPLETED: 'Terminée', ON_HOLD: 'Suspendue' };

/** Fiches de la même année à la suite, sous un seul titre. */
const byYear = (entries) => entries.reduce((years, entry) => {
  const year = entry.day.slice(0, 4);
  if (years.at(-1)?.year !== year) years.push({ year, entries: [] });
  years.at(-1).entries.push(entry);
  return years;
}, []);

/** Sous le titre : ce qui aide à choisir sans ouvrir. */
function Hint({ entry }) {
  const { t } = useI18n();
  const { kind, record } = entry;
  if (kind === 'consultation') return record.diagnostic ? <span translate="no">{record.diagnostic}</span> : <span translate="no">{record.prescriptions}</span>;
  if (kind === 'labo') {
    const abnormal = (record.results || []).filter(isAbnormal);
    if (abnormal.length === 0) return record.results?.length ? 'Rien hors normes' : record.notes ? 'Résultat en texte' : 'Rapport sans valeurs';
    return abnormal.map((result, index) => (
      <React.Fragment key={`${result.name}-${index}`}>
        {index > 0 && ', '}<span translate="no">{result.name}</span> <span className="lowercase text-red-700">{flagLabel(result.flag)}</span>
      </React.Fragment>
    ));
  }
  if (kind === 'soin') return <span translate="no">{record.infirmier_nom}</span>;
  if (kind === 'document') return record.document_type ? FILE_TYPES[record.document_type] || FILE_TYPES.autre : t(WRITTEN_TYPES[record.type] || WRITTEN_TYPES.REPORT);
  return NOT_ACTIVE[record.tracking_status] || null;
}

function Row({ entry, isSelected, onSelect }) {
  const { t } = useI18n();
  const { kind, record } = entry;
  return (
    <li className="relative">
      <button
        type="button" aria-current={isSelected ? 'true' : undefined} onClick={() => onSelect(entry.id)}
        className={cn('grid w-full grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 rounded-xl p-2 pr-3 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', isSelected && 'bg-accent ring-1 ring-inset ring-blush hover:bg-accent')}
      >
        <LookIcon look={kind} className="ring-4 ring-background" />
        <span className="min-w-0">
          <span className="flex items-baseline justify-between gap-3">
            <span className="line-clamp-2 min-w-0 break-words font-semibold leading-snug" translate="no">{entry.title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}</span>
            {entry.day && <span className="tabular shrink-0 text-sm text-muted-foreground">{formatDate(entry.day, 'd MMM')}</span>}
          </span>
          <span className="line-clamp-2 break-words text-sm text-muted-foreground"><span className={cn('mr-2 font-medium', LOOKS[kind].ink)}>{kindOf(kind).label}</span><Hint entry={entry} /></span>
          {(record.statut === 'Brouillon' || record.isOffline || (kind === 'labo' && !record.read_at)) && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {kind === 'consultation' && record.statut === 'Brouillon' && <Badge variant="outline">{record.encode_par ? `Préparée par ${record.encode_par}` : 'Brouillon'}</Badge>}
              {kind === 'labo' && !record.read_at && <Badge variant="outline">À lire</Badge>}
              {record.isOffline && <Badge variant="outline" className="border-amber-300 text-amber-700"><WifiOff className="mr-1 h-4 w-4" /> Enregistrée sur cet appareil</Badge>}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * Le milieu du dossier : consultations, labos, ordonnances et documents, du plus récent au plus ancien, avec les filtres.
 *
 * @param {object} record  résultat de useRecord
 * @param {object} filter  { kind, year, search }
 * @param {object[]} shown  fiches qui passent les filtres
 * @param {'labo' | 'document'} [only]  onglet Labo ou Documents : pas de filtre par genre
 * @param {React.ReactNode} [actions]  au-dessus de la liste
 */
export default function RecordList({ record, filter, onFilter, years, shown, selectedId, onSelect, only, actions }) {
  const [limit, setLimit] = useState(STEP);
  useEffect(() => { setLimit(STEP); }, [filter]);
  // Une partie du dossier n'a pas pu être lue : un nombre serait faux.
  const isWhole = !record.isLoading && record.late.length === 0 && record.unread.length === 0;
  const counts = useMemo(() => record.entries.reduce((all, { kind }) => ({ ...all, [kind]: (all[kind] || 0) + 1 }), { all: record.entries.length }), [record.entries]);
  const isFiltered = filter.search.trim() || filter.year !== 'all' || (!only && filter.kind !== 'all');

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 [container-type:inline-size]">
      <div className="flex shrink-0 gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search" value={filter.search} onChange={(e) => onFilter({ ...filter, search: e.target.value })} placeholder="Chercher"
            aria-label="Chercher dans le dossier" className="rounded-full pl-10 pr-3"
          />
        </div>
        {years.length > 1 && (
          <Select value={filter.year} onValueChange={(year) => onFilter({ ...filter, year })}>
            <SelectTrigger aria-label="Année" className="w-28 shrink-0 rounded-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Années</SelectItem>
              {years.map((year) => <SelectItem key={year} value={year}>{year}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
      {!only && (
        <div role="group" aria-label="Que montrer" className="flex shrink-0 flex-wrap gap-1">
          {/* Sans infirmière au cabinet, pas de filtre de plus. */}
          {[{ key: 'all', filter: 'Tout' }, ...KINDS.filter(({ key }) => key !== 'soin' || counts.soin)].map(({ key, filter: label }) => {
            const Icon = LOOKS[key]?.icon;
            return (
              <Button
                key={key} size="sm" variant={filter.kind === key ? 'default' : 'secondary'} aria-pressed={filter.kind === key} className={cn('h-9 gap-1.5 px-2.5 [@media(pointer:coarse)]:h-11', counts.soin && '[@container(max-width:32.99rem)]:px-2')}
                title={label} onClick={() => onFilter({ ...filter, kind: key })}
              >
                {/* Colonne étroite : les dessins de la liste remplacent les mots, pour tenir sur une ligne. */}
                {Icon && <Icon className="h-4 w-4 [@container(min-width:33rem)]:hidden" />}
                <span className={cn(Icon && '[@container(max-width:32.99rem)]:sr-only')}>{label}</span>
                {isWhole && <span aria-hidden="true" className={cn('tabular font-normal [@container(max-width:20rem)]:hidden', filter.kind === key ? 'opacity-80' : 'text-muted-foreground')}>{counts[key] || 0}</span>}
              </Button>
            );
          })}
        </div>
      )}
      {actions}
      {record.unread.length > 0 && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-orange-50 px-3 py-2 text-sm text-orange-900">
          <p className="min-w-0 flex-1 basis-40">Pas lu{!record.isOnline && ' sans connexion'} : {record.unread.map((name, i) => <React.Fragment key={name}>{i > 0 && ', '}<span>{name}</span></React.Fragment>)}.</p>
          {record.isOnline && <Button size="sm" variant="outline" onClick={record.retry}>Réessayer</Button>}
        </div>
      )}
      {record.late.length > 0 && (
        <p role="status" className="flex shrink-0 items-start gap-2 rounded-2xl bg-secondary px-3 py-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
          <span className="min-w-0">Encore en lecture : {record.late.map((name, i) => <React.Fragment key={name}>{i > 0 && ', '}<span>{name}</span></React.Fragment>)}.</span>
        </p>
      )}
      {record.isLoading || (shown.length === 0 && record.late.length > 0) ? <LoadingRows label="Chargement du dossier" />
        : shown.length === 0 && !isWhole ? null : shown.length === 0 ? (
          <div className="space-y-3 px-3 py-4 text-muted-foreground">
            <p>{isFiltered ? 'Rien ne correspond dans ce dossier.' : only === 'labo' ? 'Aucun résultat pour ce patient.' : only === 'document' ? 'Aucun document pour ce patient.' : 'Rien encore dans ce dossier.'}</p>
            {isFiltered && <Button size="sm" variant="outline" onClick={() => onFilter({ kind: 'all', year: 'all', search: '' })}>Tout montrer</Button>}
          </div>
        ) : (
          <ol aria-label="Dossier du plus récent au plus ancien" className="min-h-0 pane:flex-1 pane:overflow-y-auto pane:[scrollbar-width:thin]">
            {byYear(shown.slice(0, limit)).map(({ year, entries }) => (
              <li key={year || 'sans-date'} className="pb-2">
                <h3 className="sticky top-0 z-10 bg-background px-2 py-1.5 text-sm font-semibold text-muted-foreground">{year || 'Sans date'}</h3>
                {/* Le trait relie les fiches de l'année, derrière leurs dessins. */}
                <ol className="relative space-y-0.5 before:absolute before:inset-y-5 before:left-[1.625rem] before:w-px before:bg-border">
                  {entries.map((entry) => <Row key={entry.id} entry={entry} isSelected={entry.id === selectedId} onSelect={onSelect} />)}
                </ol>
              </li>
            ))}
            {shown.length > limit && <li className="px-3 py-2"><Button size="sm" variant="outline" onClick={() => setLimit(limit + STEP)}>Voir la suite</Button></li>}
          </ol>
        )}
    </div>
  );
}

export const BackToList = ({ onBack }) => (
  <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={onBack}><ChevronLeft /> Retour à la liste</Button>
);
