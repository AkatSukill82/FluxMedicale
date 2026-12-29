import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordPatientAccess } from '@/lib/auditLog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Eye, Loader2, Printer } from 'lucide-react';
import { format } from 'date-fns';
import { fetchAll } from './fetchAll';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { paragraphs, printDoc, table } from './printDoc';
import { named } from './readableCodes';

const ACTIONS = {
  VIEW: 'Lecture',
  CREATE: 'Ajout',
  UPDATE: 'Modification',
  DELETE: 'Suppression',
  EXPORT: 'Export ou envoi',
  PRINT: 'Impression',
};

const STEP = 20;

const LIMITS = "Cette liste reprend les accès que l'application a enregistrés. Elle peut ne pas les contenir tous.";

const showTime = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? format(date, 'dd/MM/yyyy HH:mm') : 'Date inconnue';
};

/** « Qui a consulté ce dossier », pour l'administrateur : lui seul lit le journal. */
export default function PatientAccessHistory({ patient }) {
  const patientId = patient.id;
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState(STEP);

  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const isAdmin = user?.role === 'admin';

  const { data, isFetching, isError } = useQuery({
    queryKey: ['patientAccessHistory', patientId],
    queryFn: async () => {
      // Avant leur réunion, un double de ce dossier a pu être ouvert aussi.
      const merged = await base44.entities.Patient.filter({ fusionne_dans: patientId }, 'created_date', 100, 0, ['id']);
      const [log, users] = await Promise.all([
        fetchAll('DataAccessLog', { patient_id: { $in: [patientId, ...merged.map(({ id }) => id)] } }, '-timestamp'),
        // Sans les noms, l'adresse de connexion suffit à identifier la personne.
        base44.entities.User.list().catch(() => []),
      ]);
      const names = Object.fromEntries(users.map((u) => [u.email, u.full_name]));
      return {
        complete: log.complete,
        rows: log.records.map((entry) => ({
          id: entry.id,
          cells: [
            showTime(entry.timestamp),
            names[entry.user_email] ? `${names[entry.user_email]} (${entry.user_email})` : entry.user_email,
            ACTIONS[entry.action] || entry.action,
            named('resource', entry.resource_type) || 'Dossier',
          ],
        })),
      };
    },
    enabled: isAdmin && opened,
    staleTime: 0,
  });

  if (!isAdmin) return null;

  const rows = data?.rows || [];
  const headers = ['Date', 'Personne', 'Action', 'Élément'];

  const print = () => {
    printDoc({
      title: 'Qui a consulté ce dossier',
      body: paragraphs([
        `Dossier de ${getPatientDisplayName(patient) || 'Patient sans nom'}, imprimé le ${showTime(new Date())}`,
        LIMITS,
        !data.complete && 'La liste est incomplète.',
      ]) + table(headers, rows.map((row) => row.cells)),
    });
    recordPatientAccess({ patientId, action: 'PRINT', resourceType: 'Journal' });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Eye className="h-6 w-6 text-blue-600" />
          Qui a consulté ce dossier
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{LIMITS}</p>

        {!opened && <Button variant="outline" onClick={() => setOpened(true)}>Afficher la liste</Button>}
        {opened && isFetching && !data && (
          <p className="flex items-center gap-2 text-sm"><Loader2 className="h-5 w-5 animate-spin" /> Chargement</p>
        )}
        {isError && <p role="alert" className="text-sm text-red-700">Le journal n'a pas pu être lu.</p>}
        {data && !data.complete && <p role="alert" className="text-sm text-red-700">La liste est incomplète.</p>}
        {data && !rows.length && <p className="text-sm">Aucun accès enregistré pour ce dossier.</p>}

        {rows.length > 0 && (
          <>
            <ul className="divide-y">
              {rows.slice(0, shown).map(({ id, cells: [date, person, action, resource] }) => (
                <li key={id} className="py-3 text-sm sm:grid sm:grid-cols-[9.5rem_1fr_1fr] sm:gap-4">
                  <p className="tabular text-muted-foreground">{date}</p>
                  <p className="min-w-0 break-words font-semibold">{person}</p>
                  <p>{action} : {resource}</p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3">
              {rows.length > shown && (
                <Button variant="outline" onClick={() => setShown(shown + STEP)}>
                  Afficher la suite ({rows.length - shown})
                </Button>
              )}
              <Button variant="outline" onClick={print}><Printer /> Imprimer les {rows.length} accès</Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
