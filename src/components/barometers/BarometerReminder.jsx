import React, { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { createPageUrl } from '@/utils';
import { lastCollection } from './barometers';
import { barometersToSend, managesBarometers } from './due';
import { useBarometerReports } from './reports';

/** Vu pendant cette connexion : il revient à la prochaine, tant que l'envoi n'est pas noté. */
export const SEEN_KEY = 'fluxmed_rappel_barometres';
const wasSeen = () => { try { return !!sessionStorage.getItem(SEEN_KEY); } catch { return true; } };

/** À la connexion, dit à l'administrateur du cabinet quels baromètres sont à envoyer. Personne d'autre ne le voit. */
export default function BarometerReminder({ user }) {
  const navigate = useNavigate();
  const [isSeen, setIsSeen] = useState(wasSeen);
  const [today] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const isForThem = managesBarometers(user) && !isSeen;
  const { reports } = useBarometerReports(isForThem ? user : null);
  const waiting = isForThem ? barometersToSend(reports, today) : [];
  if (!waiting.length) return null;
  const close = () => {
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* navigation privée : il reviendra */ }
    setIsSeen(true);
  };
  return (
    <AlertDialog open onOpenChange={(isOpen) => { if (!isOpen) close(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{waiting.length > 1 ? `${waiting.length} baromètres à envoyer` : '1 baromètre à envoyer'}</AlertDialogTitle>
          <AlertDialogDescription>FluxMed prépare les totaux. L&apos;envoi se fait encore dans un logiciel relié à healthdata.be.</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="divide-y rounded-2xl border px-4">
          {waiting.map((barometer) => <li key={barometer.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3"><span className="font-medium">{barometer.name}</span><span className="tabular text-sm text-muted-foreground">{`Collecte du ${format(parseISO(lastCollection(barometer, today)), 'dd/MM/yyyy')}`}</span></li>)}
        </ul>
        <AlertDialogFooter>
          <Button variant="outline" onClick={close}>Plus tard</Button>
          <Button onClick={() => { close(); navigate(createPageUrl(`Statistiques?onglet=barometres&barometre=${waiting[0].id}`)); }}>Voir les baromètres</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
