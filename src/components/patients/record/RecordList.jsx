import React, { useEffect, useState } from 'react';
import { ChevronLeft, Loader2, Search, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { FILE_TYPES, WRITTEN_TYPES } from '../../documents/documentTypes';
import { useI18n } from '../../i18n/i18nContext';
import { flagLabel, isAbnormal } from '../../lab/labData';
import { kindOf, KINDS } from './entries';

const STEP = 60;
const NOT_ACTIVE = { DISCONTINUED: 'Arrêtée', COMPLETED: 'Terminée', ON_HOLD: 'Suspendue' };

const day = (entry) => entry.day.split('-').reverse().join('/');

/** Sous le titre : ce qui aide à choisir sans ouvrir. */
function Hint({ entry }) {
  const { t } = useI18n();
  const { kind, record } = entry;
  if (kind === 'consultation') return record.diagnostic ? <span translate="no">{record.diagnostic}</span> : <span translate="no">{record.prescriptions}</span>;
  if (kind === 'labo') {
    const abnormal = (record.results || []).filter(isAbnormal);
    if (abnormal.length === 0) return record.results?.length ? 'Rien hors normes' : 'Rapport sans valeurs';
    return abnormal.map((result, index) => (
      <React.Fragment key={`${result.name}-${index}`}>
        {index > 0 && ', '}<span translate="no">{result.name}</span> <span className="lowercase text-red-700">{flagLabel(result.flag)}</span>
      </React.Fragment>
    ));
  }
  if (kind === 'document') return record.document_type ? FILE_TYPES[record.document_type] || FILE_TYPES.autre : t(WRITTEN_TYPES[record.type] || WRITTEN_TYPES.REPORT);
  return NOT_ACTIVE[record.tracking_status] || null;
}

function Row({ entry, isSelected, onSelect }) {
  const { t } = useI18n();
  const { kind, record } = entry;
  const { label, dot } = kindOf(kind);
  return (
    <li>
      <button
        type="button" aria-current={isSelected ? 'true' : undefined} onClick={() => onSelect(entry.id)}
        className={cn('grid w-full grid-cols-[0.625rem_minmax(0,1fr)] gap-x-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', isSelected && 'bg-primary/15 hover:bg-primary/15')}
      >
        <span aria-hidden="true" className={cn('mt-1.5 h-2.5 w-2.5 rounded-full', dot)} />
        <span className="min-w-0">
          <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span>{label}</span><span className="tabular">{day(entry)}</span></span>
          <span className="line-clamp-2 break-words font-semibold leading-snug" translate="no">{entry.title || (kind === 'consultation' ? t('consultation.general') : t(`patient.kind.${kind}`))}</span>
          <span className="line-clamp-1 break-words text-sm text-muted-foreground empty:hidden"><Hint entry={entry} /></span>
          {(record.statut === 'Brouillon' || record.isOffline || (kind === 'labo' && !record.read_at)) && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {kind === 'consultation' && record.statut === 'Brouillon' && <Badge variant="outline">Brouillon</Badge>}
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
 * @param {boolean} [isLabOnly]  onglet Labo : pas de filtre par genre
 * @param {React.ReactNode} [actions]  au-dessus de la liste
 */
export default function RecordList({ record, filter, onFilter, years, shown, selectedId, onSelect, isLabOnly = false, actions }) {
  const [limit, setLimit] = useState(STEP);
  useEffect(() => { setLimit(STEP); }, [filter]);
  const isFiltered = filter.search.trim() || filter.year !== 'all' || (!isLabOnly && filter.kind !== 'all');

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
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
      {!isLabOnly && (
        <div role="group" aria-label="Que montrer" className="flex shrink-0 flex-wrap gap-1.5">
          {[{ key: 'all', filter: 'Tout' }, ...KINDS].map(({ key, filter: label }) => (
            <Button
              key={key} size="sm" variant={filter.kind === key ? 'default' : 'secondary'} aria-pressed={filter.kind === key} className="h-9 px-3 [@media(pointer:coarse)]:h-11"
              onClick={() => onFilter({ ...filter, kind: key })}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {actions}
      {record.unread.length > 0 && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-orange-50 px-3 py-2 text-sm text-orange-900">
          <p className="min-w-0 flex-1 basis-40">Pas lu{!record.isOnline && ' sans connexion'} : {record.unread.map((name, i) => <React.Fragment key={name}>{i > 0 && ', '}<span>{name}</span></React.Fragment>)}.</p>
          {record.isOnline && <Button size="sm" variant="outline" onClick={record.retry}>Réessayer</Button>}
        </div>
      )}
      {record.isLoading ? <div className="flex justify-center p-8"><Loader2 className="animate-spin" aria-label="Chargement du dossier" /></div>
        : shown.length === 0 ? (
          <div className="space-y-3 px-3 py-4 text-muted-foreground">
            <p>{isFiltered ? 'Rien ne correspond dans ce dossier.' : isLabOnly ? 'Aucun résultat pour ce patient.' : 'Rien encore dans ce dossier.'}</p>
            {isFiltered && <Button size="sm" variant="outline" onClick={() => onFilter({ kind: 'all', year: 'all', search: '' })}>Tout montrer</Button>}
          </div>
        ) : (
          <ol aria-label="Dossier du plus récent au plus ancien" className="min-h-0 space-y-0.5 md:flex-1 md:overflow-y-auto md:[scrollbar-width:thin]">
            {shown.slice(0, limit).map((entry) => <Row key={entry.id} entry={entry} isSelected={entry.id === selectedId} onSelect={onSelect} />)}
            {shown.length > limit && <li className="px-3 py-2"><Button size="sm" variant="outline" onClick={() => setLimit(limit + STEP)}>Voir la suite</Button></li>}
          </ol>
        )}
    </div>
  );
}

export const BackToList = ({ onBack }) => (
  <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={onBack}><ChevronLeft /> Retour à la liste</Button>
);
