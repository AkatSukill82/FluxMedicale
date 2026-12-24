import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ask } from '@/components/ask';
import { isPrivatePatient, keeperOf } from '@/lib/practice';
import { plainError } from '@/lib/plainError';
import { usePractice } from '../cabinet/usePractice';
import { LOCALE } from '@/i18n/language';

const day = (value) => new Date(value).toLocaleDateString(LOCALE);

/** Choix du patient : son dossier est-il ouvert aux autres médecins du cabinet ? */
export default function PatientSharing({ patient }) {
  const queryClient = useQueryClient();
  const { user, shared, members, nameOf } = usePractice();
  const isShared = !isPrivatePatient(patient);
  const keeperId = keeperOf(patient);
  const keeper = keeperId === user?.id ? 'vous' : members.find((m) => m.id === keeperId)?.full_name || 'le médecin du dossier';
  // Tout médecin qui suit le patient peut noter un refus ; le retour, c'est à qui garde le dossier.
  const canChange = isShared || user?.role === 'admin' || keeperId === user?.id;

  const change = useMutation({
    mutationFn: async (next) => (await base44.functions.invoke('cabinet', { action: 'share_patient', patient_id: patient.id, shared: next })).data,
    onSuccess: (data, next) => {
      const left = data?.kept || 0;
      toast.success(next ? 'Partage accepté' : 'Refus du partage noté', left > 0 ? {
        description: `${left} fiche${left > 1 ? 's' : ''} d'un médecin d'un autre cabinet reste${left > 1 ? 'nt' : ''} visible${left > 1 ? 's' : ''} par vous seul.`,
      } : undefined);
    },
    onError: (error) => toast.error(error?.response?.status < 500 ? "Le choix du patient n'est pas enregistré" : "Le choix du patient n'est pas entièrement enregistré", { description: plainError(error) }),
    onSettled: () => {
      base44.forgetPatientSharing(patient.id);
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
    },
  });

  if (!['admin', 'editor'].includes(user?.role)) return null;

  const confirmRefusal = () => ask({
    title: 'Noter que le patient refuse le partage ?',
    text: shared
      ? "Les autres médecins et le secrétariat ne verront plus son dossier. Chacun garde la lecture de ce qu'il a écrit, et les rendez-vous restent dans l'agenda."
      : 'Si vous rejoignez un cabinet, son dossier restera à vous seul.',
    confirm: 'Noter le refus',
  });

  let explanation = "Si le patient refuse, un seul médecin garde son dossier. L'administrateur y a toujours accès.";
  if (!isShared) explanation = `Le patient refuse. Accès : ${keeper}${keeper === 'vous' && user.role === 'admin' ? ' uniquement' : " et l'administrateur"}.`;
  else if (!shared) explanation = 'Vos dossiers ne sont pas partagés pour le moment. Un refus noté ici comptera si vous rejoignez un cabinet.';

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p id="partage-cabinet" className="font-medium">Partage avec les médecins du cabinet</p>
            <p className="text-sm text-muted-foreground">{explanation}</p>
            {patient.partage_note_le && (
              <p className="text-sm text-muted-foreground">
                Choix noté le {day(patient.partage_note_le)} par {patient.partage_note_par === user.email ? 'vous' : nameOf(patient.partage_note_par) || patient.partage_note_par}.
              </p>
            )}
          </div>
          <Switch
            checked={isShared} disabled={!canChange || change.isPending} aria-labelledby="partage-cabinet"
            onCheckedChange={async (next) => { if (next || await confirmRefusal()) change.mutate(next); }}
          />
        </div>
        {patient.partage_en_cours && !change.isPending && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">
            <p>Le dernier changement ne s&apos;est pas terminé : des fiches peuvent encore être visibles des collègues.</p>
            <Button variant="outline" disabled={!canChange} onClick={() => change.mutate(isShared)}>Terminer</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
