import React from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatDate } from '../prescriptions/drugSafety';
import { actOf, PLACES, rhythmOf, WOUND_FIELDS } from './acts';

const today = () => formatDate(new Date(), 'yyyy-MM-dd');

export const Acts = ({ keys }) => keys.map((key, i) => <React.Fragment key={key}>{i > 0 && ', '}<span>{actOf(key).label}</span></React.Fragment>);

/** Une demande : quoi, pour quand, de qui. `name` : le patient, dans une liste qui en réunit plusieurs. */
export function OrderText({ order, name }) {
  const isActive = order.statut === 'active';
  const isLate = isActive && order.prochain_le < today();
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold leading-snug">
        {name && <span translate="no">{name}</span>}
        <span className={cn(name && 'font-medium')}>{actOf(order.acte).label}</span>
        {order.urgent && isActive && <Badge className="bg-red-600 text-white">Urgent</Badge>}
        {order.forme === 'orale' && !order.confirme_le && order.statut !== 'arretee' && <Badge className="bg-orange-100 text-orange-900">Pas encore confirmé</Badge>}
        {order.statut === 'arretee' && <Badge variant="outline">Arrêté</Badge>}
      </span>
      {order.precisions && <span translate="no" className="block whitespace-pre-wrap break-words">{order.precisions}</span>}
      <span className="flex flex-wrap gap-x-2.5 text-sm text-muted-foreground">
        {isActive && <span className={cn(isLate && 'font-semibold text-red-700')}>{isLate ? 'En retard, prévu le' : 'Prévu le'} {formatDate(order.prochain_le)}</span>}
        {order.tous_les > 0 && <span><span>{rhythmOf(order.tous_les)}</span>{order.jusqu_au && <>, <span>{`jusqu'au ${formatDate(order.jusqu_au)}`}</span></>}</span>}
        <span translate="no">{`Dr ${order.medecin_nom}`}</span>
      </span>
    </span>
  );
}

const BASES = { procedure: 'Selon la procédure écrite du cabinet', orale: 'Demandé de vive voix' };

/** Ce qui a été fait et constaté pendant un soin. */
export function CareBody({ care }) {
  const wound = WOUND_FIELDS.filter(([key]) => care.plaie?.[key]);
  return (
    <div className="space-y-3">
      {wound.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2">
          {wound.map(([key, label]) => (
            <div key={key} className="rounded-lg bg-sky-50 px-3 py-2">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd translate="no" className="break-words font-semibold">{care.plaie[key]}</dd>
            </div>
          ))}
        </dl>
      )}
      {care.observations && <p translate="no" className="whitespace-pre-wrap break-words">{care.observations}</p>}
      <p className="flex flex-wrap gap-x-2.5 text-sm text-muted-foreground">
        <span>{PLACES.find(([key]) => key === care.lieu)?.[1]}</span>
        {care.medecin_nom && <span>{care.base === 'demande' ? 'À la demande de' : 'Médecin :'} <span translate="no">{`Dr ${care.medecin_nom}`}</span></span>}
        {BASES[care.base] && <span>{BASES[care.base]}</span>}
        {care.vu_par && <span>Lu par <span translate="no">{`Dr ${care.vu_par}`}</span></span>}
        {care.corrige_le && <span>{`Corrigé le ${formatDate(care.corrige_le)}`}</span>}
      </p>
    </div>
  );
}
