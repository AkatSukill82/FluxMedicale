import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isMember } from '@/lib/practice';
import { readAll } from '@/lib/readAll';
import { isInPractice } from '../analysis/criteria';
import ManyExport from './ManyExport';

/** Changer de logiciel : l'administrateur du cabinet emporte tous les dossiers en PMF. */
export default function PracticeExport({ user }) {
  const [isOpen, setIsOpen] = useState(false);
  const { data: patientIds, isError, refetch } = useQuery({
    queryKey: ['practiceExport', user?.id], enabled: isOpen, staleTime: Infinity,
    queryFn: async () => (await readAll('Patient', ['id', 'created_by', 'created_by_id', 'cabinet_id', 'partage_medecin_id'])).filter((patient) => isInPractice(patient, user)).map(({ id }) => id),
  });
  const isPractice = isMember(user);
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><PackageOpen className="h-5 w-5" /> Changer de logiciel</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p>{isPractice ? 'Tous les dossiers du cabinet, en PMF : le format que lisent les autres logiciels médicaux belges. Un fichier par patient, dans des fichiers ZIP.' : 'Tous vos dossiers, en PMF : le format que lisent les autres logiciels médicaux belges. Un fichier par patient, dans des fichiers ZIP.'}</p>
        <p className="text-sm text-muted-foreground"><span>Les factures, l&apos;agenda et les messages n&apos;y sont pas.</span>{isPractice && <> <span>Si un patient refuse le partage, seul son médecin peut exporter son dossier.</span></>}</p>
        {!isOpen ? <Button variant="outline" onClick={() => setIsOpen(true)}>Préparer l&apos;export</Button>
          : isError ? <div className="flex flex-wrap items-center gap-3"><p>La liste des patients n&apos;a pas pu être lue.</p><Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></div>
            : !patientIds ? <p className="flex items-center gap-3 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Lecture des dossiers…</p>
              : <ManyExport patientIds={patientIds} action="PRACTICE_EXPORT" details="Export complet du cabinet en PMF" />}
      </CardContent>
    </Card>
  );
}
