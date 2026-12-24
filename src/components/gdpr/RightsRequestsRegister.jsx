import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Scale } from 'lucide-react';
import { fetchAll } from './fetchAll';
import { isPending, remaining } from './rightsRequests';
import RightsRequestItem from './RightsRequestItem';

/** Demandes des patients encore sans réponse, la plus urgente d'abord. */
export default function RightsRequestsRegister() {
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patientRightsRequests'],
    queryFn: () => fetchAll('PatientRightsRequest', {}, 'due_at'),
  });
  const pending = (data?.records || [])
    .filter(isPending)
    .sort((a, b) => String(a.due_at || '').localeCompare(String(b.due_at || '')));
  const late = pending.filter((request) => remaining(request).late).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Scale className="h-6 w-6 text-blue-600" />
          Demandes des patients en cours
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Une demande s'enregistre dans la fiche administrative du patient. Délai de réponse : 15 jours pour consulter
          ou copier le dossier, un mois pour le reste.
        </p>
        {isLoading && <p className="text-sm">Chargement</p>}
        {isError && (
          <div role="alert" className="text-sm text-red-700">
            Les demandes n'ont pas pu être chargées.
            <Button variant="outline" className="ml-3" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}
        {data && !data.complete && <p role="alert" className="text-sm text-red-700">La liste est incomplète.</p>}
        {data && !pending.length && <p className="text-sm">Aucune demande en attente.</p>}
        {late > 0 && (
          <p role="alert" className="font-semibold text-red-700">
            {late > 1 ? `${late} demandes à traiter sans attendre` : 'Une demande à traiter sans attendre'}
          </p>
        )}
        <ul className="space-y-3">
          {pending.map((request) => (
            <RightsRequestItem key={request.id} request={request} user={user}>
              <Link
                to={createPageUrl(`Patients?patient=${request.patient_id}&tab=admin`)}
                className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
              >
                Ouvrir la fiche du patient
              </Link>
            </RightsRequestItem>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
