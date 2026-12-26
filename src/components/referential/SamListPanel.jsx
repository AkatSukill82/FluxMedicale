import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { plainError } from '@/lib/plainError';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SamDate } from '@/components/medications/DrugFacts';
import { useSam } from '@/components/medications/useSam';

const PAGE_SIZE = 500;
const readOld = () => base44.entities.Drug.list('created_date', PAGE_SIZE);

/** État de la liste officielle. L'ancienne liste importée à la main ne sert plus : on peut l'effacer. */
export default function SamListPanel() {
  const queryClient = useQueryClient();
  const { base, isError, retry } = useSam();
  const [isAsking, setIsAsking] = useState(false);
  const { data: old = [] } = useQuery({ queryKey: ['drugs'], queryFn: readOld });

  const clear = useMutation({
    mutationFn: async () => {
      for (let page = await readOld(); page.length > 0; page = await readOld()) {
        for (const drug of page) await base44.entities.Drug.delete(drug.id);
      }
    },
    onSuccess: () => toast.success('Ancienne liste effacée'),
    onError: (error) => toast.error("La suppression s'est arrêtée", { description: plainError(error) }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['drugs'] }),
  });

  return (
    <Card>
      <CardHeader><CardTitle>Liste officielle des médicaments</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        {isError && (
          <div className="flex flex-wrap items-center gap-3 text-orange-800">
            La liste des médicaments n&apos;a pas pu être chargée.
            <Button variant="outline" size="sm" onClick={() => retry()}>Réessayer</Button>
          </div>
        )}
        {base && (
          <div className="space-y-1">
            <p>{base.count} boîtes vendues en Belgique, avec prix, remboursement, ruptures et Chapitre IV.</p>
            <SamDate base={base} />
          </div>
        )}
        <p className="text-muted-foreground">Une nouvelle liste est cherchée chaque jour à 5h et à 10h. Vous n&apos;avez rien à importer.</p>
        {old.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="min-w-0 flex-1 basis-60">Une ancienne liste importée est encore enregistrée. L&apos;app ne s&apos;en sert plus.</p>
            <Button variant="outline" size="sm" disabled={clear.isPending} onClick={() => setIsAsking(true)}>
              {clear.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Effacer l&apos;ancienne liste
            </Button>
          </div>
        )}
      </CardContent>
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Effacer l&apos;ancienne liste ?</AlertDialogTitle>
            <AlertDialogDescription>Les ordonnances et les dossiers ne changent pas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => clear.mutate()}>Effacer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
