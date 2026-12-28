import React from 'react';
import { MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatDate, GARDE_TYPES, PERIODES, typeGarde, URGENCE_LEVELS } from './gardeLook';

export const TypeBadge = ({ garde }) => <Badge className={typeGarde(garde).color}>{typeGarde(garde).label}</Badge>;

export const Counts = ({ garde }) => (
  <p className="tabular flex flex-wrap gap-x-4 text-sm text-muted-foreground">
    <span>Appels : {garde.nb_appels || 0}</span>
    <span>Visites : {garde.nb_visites || 0}</span>
    <span>Consultations : {garde.nb_consultations || 0}</span>
  </p>
);

export const Zone = ({ garde }) => garde.zone_garde && (
  <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" /> <span translate="no">{garde.zone_garde}</span></p>
);

/** Les appels reçus : l'heure, l'urgence, le patient et le motif. */
export const Calls = ({ calls }) => (
  <ul className="space-y-1.5 border-t pt-2">
    {calls.map((call, index) => (
      <li key={index} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <span className="tabular text-muted-foreground">{formatDate(call.heure, 'HH:mm')}</span>
        {URGENCE_LEVELS[call.urgence_level] && <Badge className={URGENCE_LEVELS[call.urgence_level].color}>{URGENCE_LEVELS[call.urgence_level].label}</Badge>}
        <span translate="no" className="break-words"><span className="font-semibold">{call.patient_nom}</span>{call.motif && `, ${call.motif}`}</span>
      </li>
    ))}
  </ul>
);

export const TypeAndPeriod = ({ type, onType, period, onPeriod }) => (
  <>
    <Select value={type} onValueChange={onType}>
      <SelectTrigger aria-label="Type de garde" className="w-full sm:w-48"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Tous les types</SelectItem>
        {Object.entries(GARDE_TYPES).map(([key, { label }]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
      </SelectContent>
    </Select>
    <Select value={period} onValueChange={onPeriod}>
      <SelectTrigger aria-label="Période" className="w-full sm:w-48"><SelectValue /></SelectTrigger>
      <SelectContent>{Object.entries(PERIODES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
    </Select>
  </>
);
