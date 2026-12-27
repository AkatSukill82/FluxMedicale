import React from 'react';
import { format, parseISO } from 'date-fns';
import { CircleCheck, Download, Ellipsis, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordAudit } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { downloadCsv } from '../utils/csv';
import { lastCollection } from './barometers';
import { isToSend, reportFor } from './due';
import { useBarometerReports } from './reports';

const showDay = (value) => format(parseISO(value), 'dd/MM/yyyy');

/**
 * La dernière collecte d'un baromètre : le créer fige ses totaux, puis on note son envoi, fait dans un logiciel relié.
 *
 * @param {() => any[][]} [rows]  totaux calculés maintenant ; absent quand FluxMed ne sait pas les calculer
 */
export default function CollectionReport({ barometer, user, at, rows }) {
  const { reports, isError, save } = useBarometerReports(user);
  if (isError) return <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">Les baromètres déjà créés n&apos;ont pas pu être lus. Rechargez la page.</p>;
  if (!reports) return null;
  const report = reportFor(barometer, reports, at);
  const hasTotals = report?.totals?.length > 0;
  const me = user.full_name || user.email;
  const change = (changes, message) => save.mutate({ barometer, today: at, changes }, {
    onSuccess: () => toast.success(message),
    onError: (error) => toast.error("Le baromètre n'a pas été enregistré", { description: plainError(error) }),
  });
  const now = () => new Date().toISOString();
  const create = () => change({ totals: rows().map((row) => row.map(String)), cree_par: me, cree_le: now() }, 'Baromètre créé');
  const download = () => {
    downloadCsv(`barometre-${barometer.id}-${report.collecte}.csv`, report.totals);
    recordAudit({ action: 'BAROMETER_EXPORT_CSV', target_entity: 'BarometerReport', target_id: report.id, details: `Totaux sans nom : ${barometer.name}` });
  };
  const isSent = !!report?.envoye_le;
  const state = isSent ? `Envoyé le ${showDay(report.envoye_le)}, noté par ${report.envoye_par}`
    : report?.sans_suite ? 'Laissé de côté pour cette collecte'
      : hasTotals ? `Créé le ${showDay(report.cree_le)} par ${report.cree_par}. Pas encore envoyé` : rows ? 'Pas encore créé' : 'Pas encore envoyé';

  return (
    <section aria-label="Dernière collecte" className={cn('flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl px-5 py-4', isSent ? 'bg-green-50' : isToSend(barometer, reports, at) ? 'bg-orange-100' : 'bg-secondary')}>
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="flex items-center gap-2 font-semibold">{isSent && <CircleCheck className="h-5 w-5 shrink-0" />}<span>{`Collecte du ${showDay(lastCollection(barometer, at))}`}</span></h3>
        <p className="break-words text-sm">{state}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {save.isPending && <Loader2 className="h-5 w-5 animate-spin" aria-label="Enregistrement en cours" />}
        {hasTotals && <Button variant="outline" onClick={download}><Download /> Télécharger les totaux</Button>}
        {rows && !hasTotals && !isSent && !report?.sans_suite && <Button disabled={save.isPending} onClick={create}>Créer le baromètre</Button>}
        {!isSent && !report?.sans_suite && (hasTotals || !rows) && <Button disabled={save.isPending} onClick={() => change({ envoye_le: now(), envoye_par: me }, 'Envoi noté')}>Noter comme envoyé</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" disabled={save.isPending} aria-label="Autres actions pour cette collecte"><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {isSent && <DropdownMenuItem onSelect={() => change({ envoye_le: null, envoye_par: '' }, 'Noté comme pas envoyé')}>Finalement pas envoyé</DropdownMenuItem>}
            {!isSent && hasTotals && <DropdownMenuItem onSelect={create}>Créer à nouveau, avec les chiffres du jour</DropdownMenuItem>}
            {!isSent && (report?.sans_suite
              ? <DropdownMenuItem onSelect={() => change({ sans_suite: false }, 'Collecte reprise')}>Reprendre cette collecte</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => change({ sans_suite: true }, 'Collecte laissée de côté')}>Ne pas participer à cette collecte</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  );
}
